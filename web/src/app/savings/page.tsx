"use client";

// Savings page: each fund's running total combines deposits planned in the
// Budget sheet (summed per month) with withdrawals recorded here. A deposit adds
// to the total; a withdrawal subtracts from it. Funds are defined and managed in
// the Budget Sheet's Savings table; here you can only record withdrawals against
// an existing fund.
import { useCallback, useEffect, useState } from "react";
import {
  createSaving,
  deleteSaving,
  getBudgetBreakdown,
  getBudgetPlan,
  getSavings,
  getSavingsFunds,
} from "@/lib/api";
import type { BudgetPlan, Saving } from "@/lib/types";
import BudgetDropdown from "../budget-dropdown";
import DatePicker from "../date-picker";

// Friendly labels for funds that used to ship as built-ins, so a returning
// account's budget deposits keep a readable name.
const LEGACY_LABELS: Record<string, string> = {
  emergency: "Emergency Fund",
  travel: "Travel Fund",
  ph: "PH Fund",
};

// Turn a budget "savings:<id>" entry key into a display label.
function keyToLabel(entryKey: string): string {
  const id = entryKey.slice(entryKey.indexOf(":") + 1);
  if (LEGACY_LABELS[id]) return LEGACY_LABELS[id];
  const spaced = id.replace(/[-_]/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// Old malformed budget rows can leave orphan keys like "savings:custom-<id>".
// If no explicit fund/type/category exists, the fallback label becomes
// "Custom <id>"; treat those as ghosts and hide them.
function isGhostFundLabel(label: string): boolean {
  return /^Custom\s+[a-f0-9]{8}$/i.test(label.trim());
}

const currency = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});

// The current "YYYY-MM-DD" date, used to seed the withdrawal form.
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
  kind: "deposit" | "withdrawal";
  savingId?: number;
};

export default function SavingsPage() {
  const [breakdown, setBreakdown] = useState<
    Record<string, Record<string, number>>
  >({});
  const [withdrawals, setWithdrawals] = useState<Saving[]>([]);
  const [funds, setFunds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [date, setDate] = useState(() => currentDate());
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [activityFilter, setActivityFilter] = useState<"all" | "deposit" | "withdrawal">("all");
  // Budget plans by month, used to check the paid checkbox marker for each
  // Savings row and resolve its fund label at that month.
  const [plans, setPlans] = useState<Record<string, BudgetPlan>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [b, s, f] = await Promise.all([
        getBudgetBreakdown(),
        getSavings(),
        getSavingsFunds(),
      ]);

      const months = Array.from(
        new Set(
          Object.values(b).flatMap((monthValues) => Object.keys(monthValues)),
        ),
      ).sort();
      const planPairs = await Promise.all(
        months.map(async (month) => [month, await getBudgetPlan(month)] as const),
      );

      setBreakdown(b);
      setWithdrawals(s);
      setFunds(f);
      setPlans(Object.fromEntries(planPairs));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to load savings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      void load();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [load]);

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const created = await createSaving({
        name,
        amount: Number(amount),
        month: date.slice(0, 7),
      });
      setWithdrawals((prev) => [created, ...prev]);
      setAmount("");
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "failed to record withdrawal",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    try {
      await deleteSaving(id);
      setWithdrawals((prev) => prev.filter((s) => s.id !== id));
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "failed to delete withdrawal",
      );
    }
  }

  // The funds to show: the user's saved list, plus any fund that already has
  // budget deposits or recorded withdrawals (so existing data never disappears).
  const depositKeys = Object.keys(breakdown).filter((k) =>
    k.startsWith("savings:"),
  );

  const fundOfKey = (k: string, monthPlan: BudgetPlan): string => {
    const entry = monthPlan[k];
    const c = entry?.category?.trim();
    if (c) return c;
    const t = entry?.type?.trim();
    if (t) return t;
    const fallback = keyToLabel(k);
    return isGhostFundLabel(fallback) ? "" : fallback;
  };

  // Only Savings budget amounts whose checkbox is paid count as deposits.
  const paidDeposits: { label: string; month: string; amount: number }[] = [];
  for (const k of depositKeys) {
    const rowId = k.slice(k.indexOf(":") + 1);
    for (const [month, amount] of Object.entries(breakdown[k] ?? {})) {
      if (!amount || Math.abs(amount) < 0.005) continue;
      const monthPlan = plans[month] ?? {};
      if (!monthPlan[`paid:savings:${rowId}`]) continue;
      const label = fundOfKey(k, monthPlan).trim();
      if (label) paidDeposits.push({ label, month, amount });
    }
  }

  const plannedDeposits: { label: string; month: string; amount: number }[] = [];
  for (const k of depositKeys) {
    for (const [month, amount] of Object.entries(breakdown[k] ?? {})) {
      if (!amount || Math.abs(amount) < 0.005) continue;
      const monthPlan = plans[month] ?? {};
      const label = fundOfKey(k, monthPlan).trim();
      if (label) plannedDeposits.push({ label, month, amount });
    }
  }

  const activeFundNames = new Set<string>();
  for (const deposit of paidDeposits) {
    activeFundNames.add(deposit.label.toLowerCase());
  }
  for (const s of withdrawals) {
    const label = s.name.trim();
    if (label) activeFundNames.add(label.toLowerCase());
  }

  const fundLabels: string[] = [];
  const seen = new Set<string>();
  const pushLabel = (label: string) => {
    if (!label.trim() || isGhostFundLabel(label)) return;
    const key = label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    fundLabels.push(label);
  };
  funds.forEach((label) => {
    if (activeFundNames.has(label.trim().toLowerCase())) pushLabel(label);
  });
  paidDeposits.forEach((deposit) => pushLabel(deposit.label));
  withdrawals.forEach((s) => pushLabel(s.name));

  // Build each fund's rows (paid budget deposits + recorded withdrawals) and net total.
  const fundData = fundLabels.map((label) => {
    const lower = label.toLowerCase();
    const deposits: Row[] = paidDeposits
      .filter((deposit) => deposit.label.toLowerCase() === lower)
      .map((deposit) => ({
        month: deposit.month,
        amount: deposit.amount,
        kind: "deposit" as const,
      }));
    const fundWithdrawals: Row[] = withdrawals
      .filter((s) => s.name.toLowerCase() === lower)
      .map((s) => ({
        month: s.month,
        amount: s.amount,
        kind: "withdrawal" as const,
        savingId: s.id,
      }));
    const rows = [...deposits, ...fundWithdrawals].sort((a, b) =>
      b.month.localeCompare(a.month),
    );
    const total =
      deposits.reduce((sum, r) => sum + r.amount, 0) -
      fundWithdrawals.reduce((sum, r) => sum + r.amount, 0);
    const goal = plannedDeposits
      .filter((deposit) => deposit.label.toLowerCase() === lower)
      .reduce((sum, r) => sum + r.amount, 0);
    const depositsTotal = deposits.reduce((sum, r) => sum + r.amount, 0);
    const withdrawalsTotal = fundWithdrawals.reduce((sum, r) => sum + r.amount, 0);
    const latest = fundWithdrawals[0]?.month ?? deposits[0]?.month;
    return { label, rows, total, goal, depositsTotal, withdrawalsTotal, latest };
  });

  const overallTotal = fundData.reduce((sum, f) => sum + f.total, 0);
  const depositsTotal = fundData.reduce((sum, f) => sum + f.depositsTotal, 0);
  const withdrawalsTotal = fundData.reduce((sum, f) => sum + f.withdrawalsTotal, 0);
  const totalGoal = fundData.reduce((sum, f) => sum + f.goal, 0);
  const stillToSave = Math.max(totalGoal - overallTotal, 0);
  const overallProgress = totalGoal > 0 ? Math.min((overallTotal / totalGoal) * 100, 100) : 0;

  return (
    <main className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-7 px-5 py-8 lg:px-8">
      <section className="relative overflow-hidden rounded-2xl border border-emerald-950/15 bg-[#1d4e43] px-6 py-7 text-white shadow-[0_14px_35px_rgba(36,56,49,0.12)] sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,#39715f_0%,#28564d_28%,#173c3a_58%,#13252c_100%)]" />
        <div className="relative grid gap-7 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
          <div>
            <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-100/70">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M5 10h14v8H5z" /><path d="M8 10V7a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v3" /><path d="M9 14h6" />
              </svg>
              Savings goals
            </div>
            <h1 className="font-[family-name:var(--font-fraunces)] text-4xl font-semibold tracking-tight sm:text-5xl">
              Savings
            </h1>
            <p className="mt-2 text-sm text-emerald-50/70">
              Build each fund with deposits, and keep withdrawals separate from your progress.
            </p>
            <button
              type="button"
              disabled={fundLabels.length === 0}
              onClick={() => setWithdrawOpen(true)}
              className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg border border-emerald-100/20 bg-[#c9ede0]/10 px-4 text-sm font-semibold text-white transition hover:bg-[#c9ede0]/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="m7 17 10-10M8 7h9v9" />
              </svg>
              Withdraw
            </button>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.07] px-5 py-5 shadow-inner">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-100/65">Total saved</p>
            <p className="mt-2 font-[family-name:var(--font-fraunces)] text-4xl tabular-nums">
              {currency.format(overallTotal)}
            </p>
            <p className="mt-1 text-xs text-emerald-50/55">
              Across {fundLabels.length} {fundLabels.length === 1 ? "fund" : "funds"}
            </p>
            <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-black/20">
              <div className="h-full rounded-full bg-emerald-300 transition-all" style={{ width: `${overallProgress}%` }} />
            </div>
            <p className="mt-2 text-xs text-emerald-50/60">
              {Math.round(overallProgress)}% of {currency.format(totalGoal)} total goal
            </p>
          </div>
        </div>

        <div className="relative mt-7 grid gap-5 border-t border-white/10 pt-5 sm:grid-cols-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-100/55">Deposits</p>
            <p className="mt-1 font-[family-name:var(--font-fraunces)] text-2xl tabular-nums">{currency.format(depositsTotal)}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-100/55">Withdrawals</p>
            <p className="mt-1 font-[family-name:var(--font-fraunces)] text-2xl tabular-nums">{currency.format(withdrawalsTotal)}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-100/55">Still to save</p>
            <p className="mt-1 font-[family-name:var(--font-fraunces)] text-2xl tabular-nums">{currency.format(stillToSave)}</p>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="px-6 py-12 text-center text-sm text-amber-900/60">Loading…</p>
      ) : fundLabels.length === 0 ? (
        <p className="rounded-xl border border-dashed border-amber-900/25 bg-white px-6 py-10 text-center text-sm text-amber-900/60">
          No funds yet. Add a fund in the Budget Sheet’s Savings table to get started.
        </p>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_340px]">
          <section>
            <div className="mb-3 flex items-end justify-between">
              <div>
                <h2 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold">Your funds</h2>
                <p className="mt-1 text-sm text-amber-900/55">Deposits minus withdrawals, per fund.</p>
              </div>
              <span className="rounded-full border border-amber-900/10 bg-white px-3 py-1 text-xs text-amber-900/55 shadow-sm">
                {fundLabels.length} {fundLabels.length === 1 ? "goal" : "goals"}
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {fundData.map((fund) => {
                const progress = fund.goal > 0 ? Math.min((fund.depositsTotal / fund.goal) * 100, 100) : 0;
                const travel = /travel|trip|vacation|holiday|barcelona/i.test(fund.label);
                return (
                  <article key={fund.label} className="overflow-hidden rounded-xl border border-amber-900/15 bg-white shadow-[0_8px_22px_rgba(79,64,45,0.06)]">
                    <div className="p-5 pb-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${travel ? "bg-[#c96a45] text-white" : "bg-[#3d7663] text-white"}`}>
                            {travel ? (
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                                <path d="M3 11l18-7-7 18-3-8-8-3z" /><path d="M11 14l4-4" />
                              </svg>
                            ) : (
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" />
                              </svg>
                            )}
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-zinc-900">{fund.label}</h3>
                            <p className="mt-0.5 text-xs text-amber-900/50">{travel ? "Travel goal" : "Safety net"}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => { setName(fund.label); setWithdrawOpen(true); }}
                          aria-label={`Withdraw from ${fund.label}`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-amber-900/40 transition hover:bg-amber-50 hover:text-amber-800"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                            <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3" />
                          </svg>
                        </button>
                      </div>

                      <p className="mt-5 font-[family-name:var(--font-fraunces)] text-3xl text-[#287c5a] tabular-nums">
                        {currency.format(fund.total)}
                      </p>
                      <p className="mt-1 text-xs text-amber-900/45">of {currency.format(fund.goal)} goal</p>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#eaded1]">
                        <div className="h-full rounded-full bg-[#2f7457] transition-all" style={{ width: `${progress}%` }} />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-amber-900/50">
                        <span>{Math.round(progress)}% funded</span>
                        <span>{currency.format(Math.max(fund.goal - fund.depositsTotal, 0))} to go</span>
                      </div>
                    </div>

                    <div className="border-t border-amber-900/10 px-5 py-3.5">
                      <p className="mb-3 text-xs text-amber-900/45">
                        {fund.latest ? `Latest: ${monthLabel(fund.latest)}` : "No activity yet"}
                      </p>
                      <button
                        type="button"
                        onClick={() => { setName(fund.label); setWithdrawOpen(true); }}
                        className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-amber-900/15 bg-[#fdfcf9] text-xs font-semibold text-zinc-700 transition hover:border-amber-800/30 hover:bg-amber-50"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="m7 17 10-10M8 7h9v9" />
                        </svg>
                        Withdrawal
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <aside className="rounded-xl border border-amber-900/15 bg-white p-5 shadow-[0_8px_22px_rgba(79,64,45,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold">Activity</h2>
                <p className="mt-1 text-sm text-amber-900/55">Your savings ledger</p>
              </div>
              <span className="rounded-full border border-amber-900/10 bg-[#fdfaf5] px-2.5 py-1 text-[11px] text-amber-900/55">
                {fundData.reduce((sum, f) => sum + f.rows.length, 0)} entries
              </span>
            </div>

            <div className="mt-5 grid grid-cols-3 rounded-lg border border-amber-900/10 bg-[#faf7f1] p-1">
              {(["all", "deposit", "withdrawal"] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setActivityFilter(filter)}
                  className={`h-8 rounded-md text-xs font-medium transition ${
                    activityFilter === filter
                      ? "bg-white text-zinc-900 shadow-sm"
                      : "text-amber-900/55 hover:text-zinc-800"
                  }`}
                >
                  {filter === "all" ? "All" : filter === "deposit" ? "Deposits" : "Withdrawals"}
                </button>
              ))}
            </div>

            <div className="mt-4 divide-y divide-amber-900/8">
              {fundData
                .flatMap((fund) => fund.rows.map((row) => ({ ...row, fund: fund.label })))
                .filter((row) => activityFilter === "all" || row.kind === activityFilter)
                .sort((a, b) => b.month.localeCompare(a.month))
                .slice(0, 8)
                .map((row) => (
                  <div key={`${row.kind}-${row.savingId ?? `${row.fund}-${row.month}`}`} className="flex items-center gap-3 py-3.5">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${row.kind === "deposit" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                      {row.kind === "deposit" ? (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="m7 17 10-10M8 7h9v9" />
                        </svg>
                      ) : (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="m17 7-10 10M16 17H7V8" />
                        </svg>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-zinc-800">{row.fund}</p>
                      <p className="mt-0.5 text-[11px] text-amber-900/45">
                        {row.kind === "deposit" ? "Deposit" : "Withdrawal"} · {monthLabel(row.month)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <p className={`text-xs font-semibold tabular-nums ${row.kind === "deposit" ? "text-emerald-700" : "text-red-600"}`}>
                        {row.kind === "deposit" ? "+" : "−"}{currency.format(row.amount)}
                      </p>
                      {row.kind === "withdrawal" && row.savingId !== undefined && (
                        <button
                          type="button"
                          onClick={() => handleDelete(row.savingId!)}
                          aria-label={`Delete withdrawal from ${row.fund}`}
                          className="flex h-7 w-7 items-center justify-center rounded-md text-amber-900/35 hover:bg-red-50 hover:text-red-600"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                            <path d="M3 6h18M8 6V3h8v3M19 6l-1 15H6L5 6" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </aside>
        </div>
      )}

      {withdrawOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#201d18]/35 px-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setWithdrawOpen(false); }}>
          <form onSubmit={(event) => { void handleWithdraw(event).finally(() => setWithdrawOpen(false)); }} className="w-full max-w-[500px] rounded-xl border border-amber-900/10 bg-white p-6 shadow-[0_20px_50px_rgba(44,36,32,0.22)]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold">Record withdrawal</h2>
                <p className="mt-1 text-sm text-amber-900/55">Record money taken from a savings fund.</p>
              </div>
              <button type="button" onClick={() => setWithdrawOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-md text-amber-900/45 hover:bg-amber-900/5 hover:text-amber-900" aria-label="Close">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
              </button>
            </div>
            <div className="mt-5 grid gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-zinc-700">Fund</span>
                <BudgetDropdown value={name} options={fundLabels} onChange={setName} placeholder="Select fund…" ariaLabel="Fund to withdraw from" />
              </label>
              {name && (
                <p className="-mt-2 text-xs text-amber-900/55">
                  Current balance: <span className="font-medium text-zinc-700">
                    {currency.format(fundData.find((fund) => fund.label.toLowerCase() === name.toLowerCase())?.total ?? 0)}
                  </span>
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium text-zinc-700">Date</span>
                  <DatePicker value={date} onChange={setDate} placeholder="Pick a date" />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium text-zinc-700">Amount (€)</span>
                  <input type="number" step="0.01" min="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" required className="h-[43px] rounded-xl border border-amber-900/15 bg-amber-50/40 px-3.5 text-sm tabular-nums shadow-sm placeholder:text-amber-900/30 focus:border-amber-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/20" />
                </label>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setWithdrawOpen(false)} className="h-10 rounded-lg border border-amber-900/15 bg-white px-4 text-sm font-medium text-zinc-700 shadow-sm hover:bg-amber-50">Cancel</button>
              <button type="submit" disabled={submitting || !name.trim()} className="h-10 rounded-lg bg-[#28766a] px-5 text-sm font-semibold text-white shadow-sm hover:bg-[#23685e] disabled:opacity-50">
                {submitting ? "Saving…" : "Record withdrawal"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
