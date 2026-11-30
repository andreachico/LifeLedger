"use client";

// Investments page: each holding's running total combines buys planned in the
// Budget sheet (summed per month) with sells recorded here. A buy adds to the
// total; a sell subtracts from it. Holdings are defined by the user — add your
// own from the "Sell" dropdown — and persist per account. Only sells are
// editable here; buys come from the budget.
import { useCallback, useEffect, useState } from "react";
import {
  createInvestmentHolding,
  createInvestmentSale,
  deleteBudgetEntry,
  deleteInvestmentHolding,
  deleteInvestmentSale,
  getBudgetBreakdown,
  getInvestmentHoldings,
  getInvestmentSales,
  renameInvestmentHolding,
} from "@/lib/api";
import type { InvestmentSale } from "@/lib/types";
import BudgetDropdown from "../budget-dropdown";
import ConfirmDialog from "../confirm-dialog";
import DatePicker from "../date-picker";

// Friendly labels for holdings that used to ship as built-ins, so a returning
// account's budget buys keep a readable name.
const LEGACY_LABELS: Record<string, string> = {
  ethereum: "Ethereum",
  sp500: "S&P 500",
  xrp: "XRP",
};

// Turn a budget "investments:<id>" entry key into a display label.
function keyToLabel(entryKey: string): string {
  const id = entryKey.slice(entryKey.indexOf(":") + 1);
  if (LEGACY_LABELS[id]) return LEGACY_LABELS[id];
  const spaced = id.replace(/[-_]/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const currency = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});

// The current "YYYY-MM-DD" date, used to seed the sell form.
const currentDate = () => new Date().toISOString().slice(0, 10);

// Format a "YYYY-MM" key as e.g. "October 2026".
function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

type Row = {
  month: string;
  amount: number;
  kind: "buy" | "sell";
  saleId?: number;
};

export default function InvestmentsPage() {
  const [breakdown, setBreakdown] = useState<
    Record<string, Record<string, number>>
  >({});
  const [sales, setSales] = useState<InvestmentSale[]>([]);
  const [holdings, setHoldings] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sellOpen, setSellOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [date, setDate] = useState(() => currentDate());
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState("");
  const [activityFilter, setActivityFilter] = useState<"all" | "buy" | "sell">(
    "all",
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [budget, recordedSales, catalog] = await Promise.all([
        getBudgetBreakdown(),
        getInvestmentSales(),
        getInvestmentHoldings(),
      ]);
      setBreakdown(budget);
      setSales(recordedSales);
      setHoldings(catalog);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "failed to load investments",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const buyKeys = Object.keys(breakdown).filter((key) => key.startsWith("investments:"));
  const holdingLabels: string[] = [];
  const seen = new Set<string>();
  const pushLabel = (label: string) => {
    const key = label.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      holdingLabels.push(label);
    }
  };
  holdings.forEach(pushLabel);
  buyKeys.forEach((key) => pushLabel(keyToLabel(key)));
  sales.forEach((sale) => pushLabel(sale.name));

  const userHoldingSet = new Set(holdings.map((holding) => holding.toLowerCase()));
  const assets = holdingLabels.map((label) => {
    const lower = label.toLowerCase();
    const buys: Row[] = buyKeys
      .filter((key) => keyToLabel(key).toLowerCase() === lower)
      .flatMap((key) => Object.entries(breakdown[key] ?? {}))
      .filter(([, value]) => value !== 0)
      .map(([month, value]) => ({ month, amount: value, kind: "buy" as const }));
    const assetSales: Row[] = sales
      .filter((sale) => sale.name.toLowerCase() === lower)
      .map((sale) => ({ month: sale.month, amount: sale.amount, kind: "sell" as const, saleId: sale.id }));
    const rows = [...buys, ...assetSales].sort((a, b) => b.month.localeCompare(a.month));
    const total = buys.reduce((sum, row) => sum + row.amount, 0) - assetSales.reduce((sum, row) => sum + row.amount, 0);
    return { label, lower, rows, total, buys, sells: assetSales };
  });

  const overallTotal = assets.reduce((sum, asset) => sum + asset.total, 0);
  const totalBuys = assets.reduce((sum, asset) => sum + asset.buys.reduce((assetSum, row) => assetSum + row.amount, 0), 0);
  const totalSells = assets.reduce((sum, asset) => sum + asset.sells.reduce((assetSum, row) => assetSum + row.amount, 0), 0);
  const allRows = assets.flatMap((asset) => asset.rows.map((row) => ({ ...row, label: asset.label })));
  const filteredRows = allRows
    .filter((row) => activityFilter === "all" || row.kind === activityFilter)
    .filter((row) => row.label.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => b.month.localeCompare(a.month));

  async function addHolding(raw: string) {
    const label = raw.trim();
    if (!label || holdings.some((holding) => holding.toLowerCase() === label.toLowerCase())) return;
    setHoldings((prev) => [...prev, label]);
    try {
      await createInvestmentHolding(label);
    } catch (err) {
      setHoldings((prev) => prev.filter((holding) => holding !== label));
      setError(err instanceof Error ? err.message : "failed to add holding");
    }
  }

  async function renameHolding(oldLabel: string, newLabel: string) {
    const trimmed = newLabel.trim();
    if (!trimmed || trimmed === oldLabel) return;
    const clash = holdings.some((holding) =>
      holding.toLowerCase() === trimmed.toLowerCase() && holding.toLowerCase() !== oldLabel.toLowerCase(),
    );
    if (clash) {
      setError("A holding with that name already exists.");
      return;
    }
    setHoldings((prev) => prev.map((holding) => (holding === oldLabel ? trimmed : holding)));
    if (name.toLowerCase() === oldLabel.toLowerCase()) setName(trimmed);
    try {
      await renameInvestmentHolding(oldLabel, trimmed);
      const affected = sales.filter((sale) => sale.name.toLowerCase() === oldLabel.toLowerCase());
      for (const sale of affected) {
        await createInvestmentSale({ name: trimmed, amount: sale.amount, month: sale.month });
        await deleteInvestmentSale(sale.id);
      }
      if (affected.length > 0) await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to rename holding");
      await load();
    }
  }

  async function deleteHolding(label: string) {
    const lower = label.toLowerCase();
    const affected = sales.filter((sale) => sale.name.toLowerCase() === lower);
    const keys = Object.keys(breakdown).filter((key) =>
      key.startsWith("investments:") && keyToLabel(key).toLowerCase() === lower,
    );
    try {
      if (holdings.some((holding) => holding.toLowerCase() === lower)) await deleteInvestmentHolding(label);
      for (const sale of affected) await deleteInvestmentSale(sale.id);
      for (const key of keys) await deleteBudgetEntry(key);
      if (name.toLowerCase() === lower) setName("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to delete holding");
      await load();
    }
  }

  async function handleSell(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const created = await createInvestmentSale({ name, amount: Number(amount), month: date.slice(0, 7) });
      setSales((prev) => [created, ...prev]);
      await addHolding(name);
      setAmount("");
      setSellOpen(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to record sale");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteSale(id: number) {
    try {
      await deleteInvestmentSale(id);
      setSales((prev) => prev.filter((sale) => sale.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to delete sale");
    }
  }

  function holdingIcon(label: string) {
    const upper = label.toUpperCase();
    if (upper.includes("S&P")) return "S&P";
    if (upper.includes("ETH")) return "ETH";
    if (upper.includes("XRP")) return "XRP";
    return upper.slice(0, 3);
  }

  return (
    <main className="mx-auto flex w-full max-w-none flex-1 flex-col px-6 py-10 lg:px-12 xl:px-16">
      <nav className="mb-5 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-orange-700">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3v18h18"/><path d="m7 16 4-4 3 3 5-7"/></svg>
        <span>Finance overview</span><span className="text-amber-900/25">/</span><span>Investments</span>
      </nav>

      <header className="mb-8 flex items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-5xl leading-none text-[#2c2420]">Investments</h1>
          <p className="mt-3 text-sm text-amber-900/65">Your contributions, holding by holding.</p>
        </div>
        <button type="button" onClick={() => setSellOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-800 px-4 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M7 17 17 7M7 7h10v10"/></svg>
          Record sell
        </button>
      </header>

      <section className="mb-10 grid border-y border-amber-900/25 py-8 sm:grid-cols-[1fr_1fr]">
        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-amber-900/55">Net invested</p>
          <p className="font-serif text-6xl leading-none text-emerald-800 tabular-nums">{currency.format(overallTotal)}</p>
          <p className="mt-4 text-sm text-amber-900/60">Buys minus sells; not market value</p>
        </div>
        <div className="mt-8 grid grid-cols-2 border-l border-amber-900/20 pl-6 sm:mt-0">
          <div>
            <p className="mb-2 text-xs text-amber-900/55">Total buys</p>
            <p className="font-serif text-3xl tabular-nums">{currency.format(totalBuys)}</p>
          </div>
          <div>
            <p className="mb-2 text-xs text-amber-900/55">Total sells</p>
            <p className="font-serif text-3xl tabular-nums">{currency.format(totalSells)}</p>
          </div>
          <p className="col-span-2 mt-5 text-xs text-amber-900/55">{assets.length} holdings · {allRows.length} transactions</p>
        </div>
      </section>

      {error && <div className="mb-6 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <section>
        <div className="mb-4 flex items-end justify-between">
          <h2 className="font-serif text-3xl text-[#2c2420]">Your holdings</h2>
          <p className="text-xs text-amber-900/55">Net contributions</p>
        </div>

        {assets.length > 0 && (
          <div className="mb-3 flex h-2 overflow-hidden rounded-full bg-amber-900/10">
            {assets.map((asset, index) => {
              const colors = ["bg-emerald-800", "bg-sky-700", "bg-orange-600", "bg-amber-700", "bg-teal-600"];
              const positiveShare = overallTotal > 0 ? Math.max(0, (asset.total / overallTotal) * 100) : 0;
              return <div key={asset.label} className={colors[index % colors.length]} style={{ width: `${positiveShare}%` }} />;
            })}
          </div>
        )}

        {loading ? <p className="py-8 text-center text-sm text-amber-900/60">Loading…</p> : assets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-amber-900/25 bg-white/40 px-6 py-10 text-center text-sm text-amber-900/60">No investments yet. Record your first sell or add a holding in the budget.</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {assets.map((asset, index) => {
              const colors = ["bg-emerald-800", "bg-sky-700", "bg-orange-600", "bg-amber-700", "bg-teal-600"];
              const share = overallTotal > 0 ? (Math.max(0, asset.total) / overallTotal) * 100 : 0;
              return (
                <article key={asset.label} className="rounded-xl border border-amber-900/20 bg-white px-6 py-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3"><span className={`flex h-10 w-10 items-center justify-center rounded-lg text-xs font-bold text-white ${colors[index % colors.length]}`}>{holdingIcon(asset.label)}</span><h3 className="font-semibold">{asset.label}</h3></div>
                    <span className="text-xs tabular-nums text-amber-900/55">{share.toFixed(1)}%</span>
                  </div>
                  <p className="mt-6 font-serif text-4xl leading-none text-emerald-800 tabular-nums">{currency.format(asset.total)}</p>
                  <div className="my-5 h-px bg-amber-900/10" />
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-amber-900/55">{asset.rows.length} transaction{asset.rows.length === 1 ? "" : "s"}</p>
                    <button type="button" onClick={() => setPendingDelete(asset.label)} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900/70 hover:text-red-600">Sell <span className="text-sm">↗</span></button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-10">
        <div className="mb-4 flex items-end justify-between gap-4">
          <h2 className="font-serif text-3xl text-[#2c2420]">Activity</h2>
          <div className="flex gap-1 border-b border-amber-900/15">
            {(["all", "buy", "sell"] as const).map((filter) => <button key={filter} type="button" onClick={() => setActivityFilter(filter)} className={`border-b-2 px-4 py-2 text-xs font-medium capitalize ${activityFilter === filter ? "border-emerald-700 text-zinc-900" : "border-transparent text-amber-900/55 hover:text-zinc-900"}`}>{filter === "all" ? "All activity" : `${filter}s`}</button>)}
          </div>
        </div>
        <div className="relative mb-3 w-full max-w-sm"><svg className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-900/45" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search holdings" className="h-10 w-full rounded-lg border border-amber-900/20 bg-white pl-10 pr-3 text-sm outline-none focus:border-amber-700" /></div>
        <div className="overflow-hidden rounded-xl border border-amber-900/15 bg-white">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-amber-900/15 text-left text-xs text-amber-900/55"><th className="px-4 py-3 font-medium">Holding</th><th className="px-4 py-3 font-medium">Date</th><th className="px-4 py-3 font-medium">Type</th><th className="px-4 py-3 text-right font-medium">Amount</th></tr></thead>
            <tbody className="divide-y divide-amber-900/10">
              {filteredRows.map((row) => {
                const deleted = row.kind === "sell" && row.saleId !== undefined;
                return <tr key={`${row.kind}-${row.saleId ?? `${row.label}-${row.month}`}`} className="hover:bg-amber-900/2.5"><td className="px-4 py-4 font-medium"><span className="mr-3 text-emerald-800">{row.kind === "buy" ? "↙" : "↗"}</span>{row.label}</td><td className="px-4 py-4 text-amber-900/60">{monthLabel(row.month)}</td><td className="px-4 py-4"><span className={row.kind === "buy" ? "rounded-md bg-emerald-100 px-2 py-1 text-xs text-emerald-800" : "rounded-md bg-red-100 px-2 py-1 text-xs text-red-700"}>{row.kind === "buy" ? "Buy" : "Sell"}</span></td><td className="px-4 py-4 text-right font-semibold tabular-nums text-emerald-800">{row.kind === "buy" ? "+" : "−"}{currency.format(row.amount)}{deleted && <button type="button" onClick={() => handleDeleteSale(row.saleId!)} aria-label={`Delete ${row.label} sell`} className="ml-3 text-xs text-amber-900/40 hover:text-red-600">×</button>}</td></tr>;
              })}
            </tbody>
          </table>
          {filteredRows.length === 0 && <p className="py-8 text-center text-sm text-amber-900/55">No transactions found.</p>}
        </div>
        <p className="mt-4 text-xs text-amber-900/55">{filteredRows.length} transaction{filteredRows.length === 1 ? "" : "s"}</p>
      </section>

      {sellOpen && <div className="fixed inset-0 z-70 flex items-center justify-center bg-zinc-900/40 p-4" onMouseDown={() => setSellOpen(false)}><div role="dialog" aria-modal="true" aria-label="Record sell" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onMouseDown={(event) => event.stopPropagation()}><div className="flex items-center justify-between"><h3 className="font-serif text-2xl">Record sell</h3><button type="button" onClick={() => setSellOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900/50 hover:bg-amber-900/5">×</button></div><form onSubmit={handleSell} className="mt-5 grid gap-4"><label className="grid gap-1.5 text-sm font-medium">Holding<BudgetDropdown value={name} options={holdingLabels} onChange={setName} onAddNew={addHolding} onRename={renameHolding} onDelete={(label) => setPendingDelete(label)} isEditable={(label) => userHoldingSet.has(label.toLowerCase())} isDeletable={() => true} placeholder="Select holding…" addLabel="Add investment…" ariaLabel="Holding to sell" /></label><label className="grid gap-1.5 text-sm font-medium">Date<DatePicker value={date} onChange={setDate} placeholder="Pick a date" /></label><label className="grid gap-1.5 text-sm font-medium">Amount (€)<input required type="number" step="0.01" min="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className="h-10 rounded-lg border border-amber-900/20 px-3 text-sm outline-none focus:border-amber-700" /></label><div className="flex justify-end"><button type="submit" disabled={submitting || !name.trim()} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{submitting ? "Saving…" : "Record sell"}</button></div></form></div></div>}

      <ConfirmDialog open={pendingDelete !== null} title="Delete investment" message={`Delete “${pendingDelete}”, its planned budget buys, and any sells recorded for it? This cannot be undone.`} confirmLabel="Delete" onCancel={() => setPendingDelete(null)} onConfirm={() => { const label = pendingDelete; setPendingDelete(null); if (label) deleteHolding(label); }} />
    </main>
  );
}
