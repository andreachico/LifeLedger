"use client";

// Debts page: two tables — one-time debts (a single full payment due in a month)
// and installment plans (Ratenzahlungen). The total owed at the top is the sum of
// both. Data is persisted per user via the /debts API.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  createDebt,
  deleteDebt,
  getDebts,
  updateDebt,
  updateDebtPaid,
} from "@/lib/api";
import type { Debt, NewDebt } from "@/lib/types";
import { monthLabel, remainingBalance } from "./schedule";
import DatePicker from "../date-picker";
import ConfirmDialog from "../confirm-dialog";

const currency = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});

const monthKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

// Shared styling for the inline row-edit inputs.
const EDIT_INPUT =
  "w-full min-w-0 rounded-md border border-amber-900/20 px-2 py-1 text-sm text-zinc-900 focus:border-amber-700 focus:outline-none";

export default function DebtsPage() {
  const [items, setItems] = useState<Debt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [oneDialogOpen, setOneDialogOpen] = useState(false);
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [oneName, setOneName] = useState("");
  const [oneAmount, setOneAmount] = useState("");
  const [oneMonth, setOneMonth] = useState(() => monthKey(new Date()));
  const [oneBusy, setOneBusy] = useState(false);

  const [name, setName] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [monthlyRate, setMonthlyRate] = useState("");
  const [termMonths, setTermMonths] = useState("");
  const [startMonth, setStartMonth] = useState(() => monthKey(new Date()));
  const [submitting, setSubmitting] = useState(false);

  const [draft, setDraft] = useState({
    name: "",
    totalAmount: "",
    monthlyRate: "",
    termMonths: "",
    startMonth: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await getDebts());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to load debts");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const oneTime = items.filter((item) => item.kind === "onetime");
  const installments = items.filter((item) => item.kind === "installment");
  const totalOwed = items.reduce((sum, item) => sum + remainingBalance(item), 0);
  const monthlyCommitment = installments.reduce(
    (sum, item) => sum + (item.paidMonths < item.termMonths ? item.monthlyRate : 0),
    0,
  );

  async function handleAddOneTime(event: React.FormEvent) {
    event.preventDefault();
    setOneBusy(true);
    try {
      const created = await createDebt({ kind: "onetime", name: oneName.trim(), totalAmount: Number(oneAmount), startMonth: oneMonth });
      setItems((prev) => [...prev, created]);
      setOneName("");
      setOneAmount("");
      setOneDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to add debt");
    } finally {
      setOneBusy(false);
    }
  }

  async function handleAddInstallment(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const created = await createDebt({ kind: "installment", name: name.trim(), totalAmount: Number(totalAmount), monthlyRate: Number(monthlyRate), termMonths: Number(termMonths), startMonth });
      setItems((prev) => [...prev, created]);
      setName("");
      setTotalAmount("");
      setMonthlyRate("");
      setTermMonths("");
      setPlanDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to add plan");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    try {
      await deleteDebt(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setConfirmingId(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to delete debt");
    }
  }

  function startEdit(debt: Debt) {
    setEditingId(debt.id);
    setDraft({ name: debt.name, totalAmount: String(debt.totalAmount), monthlyRate: String(debt.monthlyRate), termMonths: String(debt.termMonths), startMonth: debt.startMonth });
  }

  async function saveEdit(debt: Debt) {
    setSavingEdit(true);
    try {
      const input: NewDebt = debt.kind === "onetime"
        ? { kind: "onetime", name: draft.name.trim(), totalAmount: Number(draft.totalAmount), startMonth: draft.startMonth }
        : { kind: "installment", name: draft.name.trim(), totalAmount: Number(draft.totalAmount), monthlyRate: Number(draft.monthlyRate), termMonths: Number(draft.termMonths), startMonth: draft.startMonth };
      const updated = await updateDebt(debt.id, input);
      setItems((prev) => prev.map((item) => (item.id === debt.id ? updated : item)));
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to save changes");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleTogglePaid(debt: Debt) {
    try {
      const updated = await updateDebtPaid(debt.id, debt.paidMonths >= 1 ? 0 : 1);
      setItems((prev) => prev.map((item) => (item.id === debt.id ? updated : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to update debt");
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-none flex-1 flex-col px-6 py-10 lg:px-12 xl:px-16">
      <nav className="mb-5 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-orange-700">
        <span>Finance overview</span>
        <span className="text-amber-900/25">/</span>
        <span>Debts</span>
      </nav>

      <header className="mb-8 flex items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-5xl leading-none text-[#2c2420]">Debts</h1>
          <p className="mt-3 text-sm text-amber-900/65">One-time debts and installment plans. The total is the sum of both.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setOneDialogOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-lg border border-amber-900/15 bg-white px-4 text-sm font-semibold text-zinc-800 shadow-sm hover:bg-amber-50">
            <span className="text-xl leading-none">+</span> One-time debt
          </button>
          <button type="button" onClick={() => setPlanDialogOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-800 px-4 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
            <span className="text-xl leading-none">+</span> Installment plan
          </button>
        </div>
      </header>

      <section className="mb-12 grid border-y border-amber-900/25 py-8 sm:grid-cols-2">
        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-amber-900/55">Total still owed</p>
          <p className="font-serif text-6xl leading-none text-orange-700 tabular-nums">{currency.format(totalOwed)}</p>
          <p className="mt-4 text-sm text-amber-900/60">{oneTime.length} one-time · {installments.length} installment {installments.length === 1 ? "plan" : "plans"}</p>
        </div>
        <div className="mt-8 border-l border-orange-700/70 pl-6 sm:mt-0">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
            Monthly commitment
          </p>
          <p className="font-serif text-4xl leading-none tabular-nums">{currency.format(monthlyCommitment)}</p>
          <p className="mt-3 text-sm text-amber-900/60">Across {installments.filter((item) => item.paidMonths < item.termMonths).length} active plans</p>
        </div>
      </section>

      {error && <div className="mb-6 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <section>
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="font-serif text-3xl text-[#2c2420]">One-time debts</h2>
            <p className="mt-1 text-sm text-amber-900/65">A single full payment due in a month.</p>
          </div>
          <p className="text-sm text-amber-900/60">{currency.format(oneTime.reduce((sum, item) => sum + remainingBalance(item), 0))} owed</p>
        </div>

        <div className="overflow-hidden rounded-xl border border-dashed border-amber-900/25 bg-white/40">
          {loading ? <p className="py-8 text-center text-sm text-amber-900/60">Loading…</p> : oneTime.length === 0 ? (
            <div className="flex items-center justify-between px-4 py-6">
              <p className="text-sm text-amber-900/70">No one-time debts yet.</p>
              <button type="button" onClick={() => setOneDialogOpen(true)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-amber-900/15 bg-white px-3 text-sm font-semibold"><span className="text-lg">+</span> Add one-time debt</button>
            </div>
          ) : (
            <table className="w-full text-sm"><tbody className="divide-y divide-amber-900/10">
              {oneTime.map((debt) => {
                const paid = debt.paidMonths >= 1;
                const editing = editingId === debt.id;
                return <tr key={debt.id} className={paid ? "bg-emerald-50/40" : ""}>
                  <td className="w-1/2 px-4 py-4">
                    {editing ? <input value={draft.name} onChange={(event) => setDraft((value) => ({ ...value, name: event.target.value }))} className={EDIT_INPUT} /> : <p className="font-medium">{debt.name}</p>}
                    <p className="mt-1 text-xs text-amber-900/60">{monthLabel(debt.startMonth)}</p>
                  </td>
                  <td className="px-4 py-4 text-right font-semibold tabular-nums text-rose-700">{editing ? <input type="number" value={draft.totalAmount} onChange={(event) => setDraft((value) => ({ ...value, totalAmount: event.target.value }))} className={`${EDIT_INPUT} text-right`} /> : currency.format(debt.totalAmount)}</td>
                  <td className="px-4 py-4 text-center"><button type="button" onClick={() => handleTogglePaid(debt)} className={`rounded-md px-3 py-1 text-xs font-semibold text-white ${paid ? "bg-emerald-600" : "bg-blue-600"}`}>{paid ? "Paid" : "To pay"}</button></td>
                  <td className="px-4 py-4 text-right"><RowActions editing={editing} saving={savingEdit} name={debt.name} onEdit={() => startEdit(debt)} onSave={() => saveEdit(debt)} onCancel={() => setEditingId(null)} onDelete={() => setConfirmingId(debt.id)} /></td>
                </tr>;
              })}
            </tbody></table>
          )}
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-3 flex items-end justify-between">
          <div><h2 className="font-serif text-3xl text-[#2c2420]">Installment plans <span className="font-sans text-sm font-normal text-amber-900/55">(Ratenzahlungen)</span></h2><p className="mt-1 text-sm text-amber-900/65">Paid off in fixed monthly rates. Click a plan to see its full schedule.</p></div>
          <p className="text-sm text-amber-900/60">{currency.format(totalOwed)} remaining</p>
        </div>
        <div className="overflow-x-auto rounded-xl border border-amber-900/20 bg-white shadow-sm">
          {loading ? <p className="py-8 text-center text-sm text-amber-900/60">Loading…</p> : installments.length === 0 ? <p className="px-6 py-8 text-center text-sm text-amber-900/60">No installment plans yet.</p> : (
            <table className="w-full min-w-195 text-sm">
              <thead><tr className="border-b border-amber-900/15 text-left text-xs font-semibold uppercase tracking-wide text-amber-900/70"><th className="px-4 py-3">Plan</th><th className="px-3 py-3 text-center">Monthly rate</th><th className="px-3 py-3 text-center">Left to pay</th><th className="px-3 py-3">Progress</th><th className="w-28 px-3 py-3" /></tr></thead>
              <tbody className="divide-y divide-amber-900/10">
                {installments.map((debt) => {
                  const editing = editingId === debt.id;
                  const left = remainingBalance(debt);
                  const done = debt.paidMonths >= debt.termMonths;
                  const progress = Math.max(0, Math.min(100, (debt.paidMonths / debt.termMonths) * 100));
                  return <tr key={debt.id} className="group hover:bg-amber-900/[0.035]">
                    <td className="px-4 py-4"><div>{editing ? <input value={draft.name} onChange={(event) => setDraft((value) => ({ ...value, name: event.target.value }))} className={EDIT_INPUT} /> : <Link href={`/debts/${debt.id}`} className="font-medium text-zinc-900 hover:text-amber-800 hover:underline">{debt.name}</Link>}<p className="mt-1 text-xs text-amber-900/55">{debt.termMonths} months · from {monthLabel(debt.startMonth)}</p></div></td>
                    <td className="px-3 py-4 text-center tabular-nums">{editing ? <input type="number" value={draft.monthlyRate} onChange={(event) => setDraft((value) => ({ ...value, monthlyRate: event.target.value }))} className={`${EDIT_INPUT} text-center`} /> : currency.format(debt.monthlyRate)}</td>
                    <td className="px-3 py-4 text-center font-semibold tabular-nums text-orange-700">{currency.format(left)}</td>
                    <td className="px-3 py-4"><div className="flex items-center gap-2"><div className="h-2 w-24 overflow-hidden rounded-full bg-amber-900/10"><div className={`h-full rounded-full ${done ? "bg-emerald-500" : "bg-orange-700/70"}`} style={{ width: `${progress}%` }} /></div><span className="text-xs tabular-nums text-amber-900/55">{debt.paidMonths}/{debt.termMonths}</span></div></td>
                    <td className="px-3 py-4 text-right"><RowActions editing={editing} saving={savingEdit} name={debt.name} onEdit={() => startEdit(debt)} onSave={() => saveEdit(debt)} onCancel={() => setEditingId(null)} onDelete={() => setConfirmingId(debt.id)} /></td>
                  </tr>;
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {oneDialogOpen && <DebtDialog title="Add one-time debt" onCancel={() => setOneDialogOpen(false)}><form onSubmit={handleAddOneTime} className="mt-5 grid gap-4"><label className="grid gap-1.5 text-sm font-medium">Name<input required value={oneName} onChange={(event) => setOneName(event.target.value)} placeholder="Tax bill, Dentist" className={EDIT_INPUT} /></label><label className="grid gap-1.5 text-sm font-medium">Amount (€)<input required type="number" step="0.01" min="0.01" value={oneAmount} onChange={(event) => setOneAmount(event.target.value)} className={EDIT_INPUT} /></label><label className="grid gap-1.5 text-sm font-medium">Due month<DatePicker monthOnly value={oneMonth} onChange={setOneMonth} min={monthKey(new Date())} placeholder="Select month" /></label><div className="flex justify-end"><button disabled={oneBusy} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">{oneBusy ? "Adding…" : "Add one-time debt"}</button></div></form></DebtDialog>}
      {planDialogOpen && <DebtDialog title="Add installment plan" onCancel={() => setPlanDialogOpen(false)}><form onSubmit={handleAddInstallment} className="mt-5 grid gap-4"><label className="grid gap-1.5 text-sm font-medium">Name<input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Laptop, Tickets" className={EDIT_INPUT} /></label><div className="grid grid-cols-2 gap-3"><label className="grid gap-1.5 text-sm font-medium">Total (€)<input required type="number" step="0.01" min="0.01" value={totalAmount} onChange={(event) => setTotalAmount(event.target.value)} className={EDIT_INPUT} /></label><label className="grid gap-1.5 text-sm font-medium">Monthly rate (€)<input required type="number" step="0.01" min="0.01" value={monthlyRate} onChange={(event) => setMonthlyRate(event.target.value)} className={EDIT_INPUT} /></label></div><div className="grid grid-cols-2 gap-3"><label className="grid gap-1.5 text-sm font-medium">Months<input required type="number" min="1" step="1" value={termMonths} onChange={(event) => setTermMonths(event.target.value)} className={EDIT_INPUT} /></label><label className="grid gap-1.5 text-sm font-medium">Start<DatePicker monthOnly value={startMonth} onChange={setStartMonth} min={monthKey(new Date())} placeholder="Select month" /></label></div><div className="flex justify-end"><button disabled={submitting} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">{submitting ? "Adding…" : "Add plan"}</button></div></form></DebtDialog>}
      {confirmingId !== null && <ConfirmDialog open title="Delete debt?" message="Are you sure you want to delete this debt? This action cannot be undone." onConfirm={() => handleDelete(confirmingId)} onCancel={() => setConfirmingId(null)} />}
    </main>
  );
}

function DebtDialog({ title, onCancel, children }: { title: string; onCancel: () => void; children: React.ReactNode }) {
  return <div className="fixed inset-0 z-70 flex items-center justify-center bg-zinc-900/40 p-4" onMouseDown={onCancel}><div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onMouseDown={(event) => event.stopPropagation()}><div className="flex items-center justify-between"><h3 className="font-serif text-2xl">{title}</h3><button type="button" onClick={onCancel} className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900/50 hover:bg-amber-900/5">×</button></div>{children}</div></div>;
}

// RowActions shows Edit + Delete buttons normally, and Save + Cancel while the
// row is being edited.
function RowActions({
  editing,
  saving,
  name,
  onEdit,
  onSave,
  onCancel,
  onDelete,
}: {
  editing: boolean;
  saving: boolean;
  name: string;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  if (editing) {
    return (
      <div className="flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-md border border-amber-900/20 px-2.5 py-1 text-xs font-semibold text-amber-900/70 transition-colors hover:bg-amber-900/5 disabled:opacity-60"
        >
          Cancel
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-end gap-1">
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Edit ${name}`}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900/50 transition-colors hover:bg-amber-900/5 hover:text-amber-800"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
      <DeleteButton name={name} onClick={onDelete} />
    </div>
  );
}

function DeleteButton({
  name,
  onClick,
}: {
  name: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Delete ${name}`}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900/50 transition-colors hover:bg-red-50 hover:text-red-600"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 6h18" />
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      </svg>
    </button>
  );
}
