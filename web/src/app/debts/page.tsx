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
import { debtFreeMilestone, monthLabel, monthlyDebtCommitment, monthlyDebtLeftToPay, remainingBalance } from "./schedule";
import DatePicker from "../date-picker";
import ConfirmDialog from "../confirm-dialog";

const currency = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});

const monthKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

// An unspecified day remains empty; never invent a date for older records.
function pickerDate(month: string, day: string): string {
  if (!day) return "";
  const [year, monthNumber] = month.split("-").map(Number);
  const maxDay = new Date(year, monthNumber, 0).getDate();
  const n = Number(day);
  if (!Number.isInteger(n) || n < 1 || n > maxDay) return "";
  return `${month}-${String(n).padStart(2, "0")}`;
}

// Shared styling for the inline row-edit inputs.
const EDIT_INPUT =
  "w-full min-w-0 rounded-md border border-amber-900/20 px-2 py-1 text-sm text-zinc-900 focus:border-amber-700 focus:outline-none";

// Older API processes accept unknown fields but silently discard the due day.
function dueDaySaveError(debt: Debt, requested: number): string | null {
  if (typeof debt.dueDay !== "number") {
    return requested
      ? "The debt was saved, but its due day was not. Restart the API server, then edit the debt to enter the due day again."
      : null;
  }
  return debt.dueDay === requested
    ? null
    : "The debt was saved, but the due day did not match. Please try again.";
}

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
  const [oneDueDay, setOneDueDay] = useState("");
  const [oneBusy, setOneBusy] = useState(false);

  const [name, setName] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [monthlyRate, setMonthlyRate] = useState("");
  const [termMonths, setTermMonths] = useState("");
  const [startMonth, setStartMonth] = useState(() => monthKey(new Date()));
  const [dueDay, setDueDay] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [draft, setDraft] = useState({
    name: "",
    totalAmount: "",
    monthlyRate: "",
    termMonths: "",
    startMonth: "",
    dueDay: "",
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
  const commitmentMonth = monthKey(new Date());
  const scheduledAmounts = items.map((item) => monthlyDebtCommitment(item, commitmentMonth));
  const monthlyCommitment = scheduledAmounts.reduce((sum, amount) => sum + amount, 0);
  const monthlyDebtCount = scheduledAmounts.filter((amount) => amount > 0).length;
  const unpaidAmounts = items.map((item) => monthlyDebtLeftToPay(item, commitmentMonth));
  const monthlyLeftToPay = unpaidAmounts.reduce((sum, amount) => sum + amount, 0);
  const unpaidDebtCount = unpaidAmounts.filter((amount) => amount > 0).length;
  const paidThisMonth = Math.max(monthlyCommitment - monthlyLeftToPay, 0);
  const paidThisMonthPercent = monthlyCommitment > 0
    ? Math.min((paidThisMonth / monthlyCommitment) * 100, 100)
    : 0;
  const installmentOwed = installments.reduce((sum, item) => sum + remainingBalance(item), 0);
  const oneTimeOwed = oneTime.reduce((sum, item) => sum + remainingBalance(item), 0);
  const installmentOwedPercent = totalOwed > 0 ? (installmentOwed / totalOwed) * 100 : 0;
  const payoffMilestone = debtFreeMilestone(items, commitmentMonth);

  async function handleAddOneTime(event: React.FormEvent) {
    event.preventDefault();
    setOneBusy(true);
    try {
      const created = await createDebt({ kind: "onetime", name: oneName.trim(), totalAmount: Number(oneAmount), startMonth: oneMonth, dueDay: Number(oneDueDay) });
      setItems((prev) => [...prev, created]);
      setOneName("");
      setOneAmount("");
      setOneDueDay("");
      setError(dueDaySaveError(created, Number(oneDueDay)));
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
      const created = await createDebt({ kind: "installment", name: name.trim(), totalAmount: Number(totalAmount), monthlyRate: Number(monthlyRate), termMonths: Number(termMonths), startMonth, dueDay: Number(dueDay) });
      setItems((prev) => [...prev, created]);
      setName("");
      setTotalAmount("");
      setMonthlyRate("");
      setTermMonths("");
      setDueDay("");
      setError(dueDaySaveError(created, Number(dueDay)));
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
    setDraft({ name: debt.name, totalAmount: String(debt.totalAmount), monthlyRate: String(debt.monthlyRate), termMonths: String(debt.termMonths), startMonth: debt.startMonth, dueDay: debt.dueDay ? String(debt.dueDay) : "" });
  }

  async function saveEdit(debt: Debt) {
    if (draft.dueDay && (!Number.isInteger(Number(draft.dueDay)) || Number(draft.dueDay) < 1 || Number(draft.dueDay) > 31)) {
      setError("Due day must be between 1 and 31.");
      return;
    }
    setSavingEdit(true);
    try {
      const input: NewDebt = debt.kind === "onetime"
        ? { kind: "onetime", name: draft.name.trim(), totalAmount: Number(draft.totalAmount), startMonth: draft.startMonth, dueDay: Number(draft.dueDay) }
        : { kind: "installment", name: draft.name.trim(), totalAmount: Number(draft.totalAmount), monthlyRate: Number(draft.monthlyRate), termMonths: Number(draft.termMonths), startMonth: draft.startMonth, dueDay: Number(draft.dueDay) };
      const updated = await updateDebt(debt.id, input);
      setItems((prev) => prev.map((item) => (item.id === debt.id ? updated : item)));
      const dueDayError = dueDaySaveError(updated, Number(draft.dueDay));
      if (dueDayError) {
        setError(dueDayError);
        return;
      }
      setEditingId(null);
      setError(null);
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
    <main className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8 xl:px-10">
      <section
        className="relative isolate overflow-hidden rounded-[1.75rem] px-6 py-8 text-[#f8f3e8] shadow-sm sm:px-9 sm:py-9 lg:px-11 lg:py-10"
        style={{
          backgroundImage:
            "linear-gradient(180deg,rgba(255,255,255,.045) 1px,transparent 1px),radial-gradient(ellipse at 86% 0%,rgba(198,151,53,.14),transparent 42%),linear-gradient(112deg,#183f2c 0%,#173b29 58%,#24291e 100%)",
          backgroundSize: "100% 38px,100% 100%,100% 100%",
        }}
      >
        <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-xs font-medium text-white/85 ring-1 ring-white/10">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6M9 9h.01M15 9h.01" /></svg>
              Debt tracker
            </div>
            <h1 className="font-serif text-4xl font-medium leading-none tracking-tight sm:text-5xl">Debts</h1>
            <p className="mt-4 text-sm text-white/70">What you still owe, and what&apos;s due this month.</p>
            <div className="mt-7 flex flex-wrap gap-2.5">
              <button type="button" onClick={() => setPlanDialogOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#c9663e] px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#d5744b]">
                <span className="text-xl leading-none">+</span> Installment plan
              </button>
              <button type="button" onClick={() => setOneDialogOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#f5efe2] px-4 text-xs font-semibold text-[#263228] shadow-sm transition-colors hover:bg-white">
                <span className="text-xl leading-none">+</span> One-time debt
              </button>
            </div>
          </div>

          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-white/10 p-5 shadow-sm backdrop-blur-sm sm:p-6 lg:w-[min(34%,25rem)] lg:min-w-80">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm font-medium text-white/90">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                {monthLabel(commitmentMonth)}
              </div>
              <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium text-white/80">{unpaidDebtCount} unpaid</span>
            </div>
            <p className="mt-5 border-t border-white/10 pt-4 text-xs text-white/65">Left to pay this month</p>
            <p className="mt-1 font-serif text-3xl leading-tight tabular-nums sm:text-4xl">{currency.format(monthlyLeftToPay)}</p>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-[#d6a331] transition-[width]" style={{ width: `${paidThisMonthPercent}%` }} />
            </div>
            <p className="mt-2.5 text-xs text-white/60">{currency.format(paidThisMonth)} paid of {currency.format(monthlyCommitment)} due</p>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <article className="rounded-2xl border border-[#ded6c7] bg-[#fdfbf6] p-6 shadow-[0_1px_1px_rgba(54,44,28,.08),0_8px_24px_rgba(54,44,28,.04)] sm:p-7">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#747568]">Total still owed</p>
          <p className="mt-3 font-serif text-3xl font-semibold leading-none tabular-nums text-[#c9653d] sm:text-4xl">{currency.format(totalOwed)}</p>
          <div className="mt-6 flex h-1.5 overflow-hidden rounded-full bg-[#e8e1d5]">
            <div className="h-full bg-[#c9653d]" style={{ width: `${installmentOwedPercent}%` }} />
            <div className="h-full bg-[#d5a12f]" style={{ width: `${totalOwed > 0 ? 100 - installmentOwedPercent : 0}%` }} />
          </div>
          <div className="mt-4 flex flex-col gap-2 text-xs text-[#747568]">
            <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#c9653d]" />{installments.length} installment {installments.length === 1 ? "plan" : "plans"}</span><span className="tabular-nums">{currency.format(installmentOwed)}</span></div>
            <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#d5a12f]" />{oneTime.length} one-time</span><span className="tabular-nums">{currency.format(oneTimeOwed)}</span></div>
          </div>
        </article>

        <article className="rounded-2xl border border-[#ded6c7] bg-[#fdfbf6] p-6 shadow-[0_1px_1px_rgba(54,44,28,.08),0_8px_24px_rgba(54,44,28,.04)] sm:p-7">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#747568]">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7h-9M14 3l-4 4 4 4M4 17h9M10 13l4 4-4 4" /></svg>
            Monthly commitment
          </p>
          <p className="mt-3 font-serif text-3xl font-semibold leading-none tabular-nums text-[#202c25] sm:text-4xl">{currency.format(monthlyCommitment)}</p>
          <p className="mt-6 max-w-sm text-xs leading-5 text-[#747568]">Scheduled debt payments in {monthLabel(commitmentMonth)}, across {monthlyDebtCount} {monthlyDebtCount === 1 ? "debt" : "debts"}.</p>
        </article>

        <article className="rounded-2xl border border-[#ded6c7] bg-[#fdfbf6] p-6 shadow-[0_1px_1px_rgba(54,44,28,.08),0_8px_24px_rgba(54,44,28,.04)] sm:p-7">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#747568]">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h12v13H6a2 2 0 0 0-2 2m0 3a2 2 0 0 1 2-2h12"/><path d="m9 9 2 2 4-4"/></svg>
            Debt-free by
          </p>
          <p className="mt-3 font-serif text-3xl font-semibold leading-none text-[#367a54] sm:text-4xl">{payoffMilestone ? monthLabel(payoffMilestone.month) : "You are debt-free"}</p>
          <p className="mt-6 text-xs leading-5 text-[#747568]">{payoffMilestone ? `Last scheduled payment: ${payoffMilestone.name}` : "No outstanding debts remain."}</p>
        </article>
      </section>

      {error && <div className="mb-6 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {error && (oneDialogOpen || planDialogOpen || editingId !== null) && <div role="alert" className="fixed left-1/2 top-4 z-80 w-[min(90%,28rem)] -translate-x-1/2 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 shadow-lg">{error}</div>}

      <section>
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="font-serif text-3xl text-[#2c2420]">One-time debts</h2>
            <p className="mt-1 text-sm text-amber-900/65">A single full payment due in a month.</p>
          </div>
          <p className="text-sm text-amber-900/60">{currency.format(oneTime.reduce((sum, item) => sum + remainingBalance(item), 0))} owed</p>
        </div>

        <div className={`overflow-x-auto rounded-xl border border-dashed border-amber-900/25 bg-white/40 ${oneTime.some((item) => item.id === editingId) ? "pb-80" : ""}`}>
          {loading ? <p className="py-8 text-center text-sm text-amber-900/60">Loading…</p> : oneTime.length === 0 ? (
            <div className="flex items-center justify-between px-4 py-6">
              <p className="text-sm text-amber-900/70">No one-time debts yet.</p>
              <button type="button" onClick={() => setOneDialogOpen(true)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-amber-900/15 bg-white px-3 text-sm font-semibold"><span className="text-lg">+</span> Add one-time debt</button>
            </div>
          ) : (
            <table className="w-full min-w-160 text-sm"><thead><tr className="border-b border-amber-900/15 text-left text-xs font-semibold uppercase tracking-wide text-amber-900/70"><th className="px-4 py-3">Debt</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-center">Due date</th><th className="px-4 py-3 text-center">Status</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr></thead><tbody className="divide-y divide-amber-900/10">
              {oneTime.map((debt) => {
                const paid = debt.paidMonths >= 1;
                const editing = editingId === debt.id;
                return <tr key={debt.id} className={paid ? "bg-emerald-50/40" : ""}>
                  <td className="px-4 py-4">
                    {editing ? <input value={draft.name} onChange={(event) => setDraft((value) => ({ ...value, name: event.target.value }))} className={EDIT_INPUT} /> : <p className="font-medium">{debt.name}</p>}
                    <p className="mt-1 text-xs text-amber-900/60">{monthLabel(debt.startMonth)}</p>
                  </td>
                  <td className="px-4 py-4 text-right font-semibold tabular-nums text-rose-700">{editing ? <input type="number" value={draft.totalAmount} onChange={(event) => setDraft((value) => ({ ...value, totalAmount: event.target.value }))} className={`${EDIT_INPUT} text-right`} /> : currency.format(debt.totalAmount)}</td>
                  <td className="px-4 py-4 text-center">{editing ? <div className="min-w-48"><DatePicker ariaLabel={`Due date for ${debt.name}`} value={pickerDate(draft.startMonth, draft.dueDay)} defaultView={draft.startMonth} onChange={(date) => setDraft((value) => ({ ...value, startMonth: date.slice(0, 7), dueDay: String(Number(date.slice(8))) }))} placeholder="Select due date" />{draft.dueDay && <button type="button" className="mt-1 text-xs text-amber-900/60 underline" onClick={() => setDraft((value) => ({ ...value, dueDay: "" }))}>Clear date</button>}</div> : debt.dueDay ? `${debt.dueDay} ${monthLabel(debt.startMonth)}` : "—"}</td>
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
        <div className={`overflow-x-auto rounded-xl border border-amber-900/20 bg-white shadow-sm ${installments.some((item) => item.id === editingId) ? "pb-80" : ""}`}>
          {loading ? <p className="py-8 text-center text-sm text-amber-900/60">Loading…</p> : installments.length === 0 ? <p className="px-6 py-8 text-center text-sm text-amber-900/60">No installment plans yet.</p> : (
            <table className="w-full min-w-195 text-sm">
              <thead><tr className="border-b border-amber-900/15 text-left text-xs font-semibold uppercase tracking-wide text-amber-900/70"><th className="px-4 py-3">Plan</th><th className="px-3 py-3 text-center">Monthly rate</th><th className="px-3 py-3 text-center">Due day</th><th className="px-3 py-3 text-center">Left to pay</th><th className="px-3 py-3">Progress</th><th className="w-28 px-3 py-3" /></tr></thead>
              <tbody className="divide-y divide-amber-900/10">
                {installments.map((debt) => {
                  const editing = editingId === debt.id;
                  const left = remainingBalance(debt);
                  const done = debt.paidMonths >= debt.termMonths;
                  const progress = Math.max(0, Math.min(100, (debt.paidMonths / debt.termMonths) * 100));
                  return <tr key={debt.id} className="group hover:bg-amber-900/[0.035]">
                    <td className="px-4 py-4"><div>{editing ? <input value={draft.name} onChange={(event) => setDraft((value) => ({ ...value, name: event.target.value }))} className={EDIT_INPUT} /> : <Link href={`/debts/${debt.id}`} className="font-medium text-zinc-900 hover:text-amber-800 hover:underline">{debt.name}</Link>}<p className="mt-1 text-xs text-amber-900/55">{debt.termMonths} months · from {monthLabel(debt.startMonth)}</p>{Math.abs(debt.totalAmount - debt.monthlyRate * debt.termMonths) >= 0.01 && <p className="mt-1 text-xs text-amber-800">Scheduled total differs from original amount</p>}</div></td>
                    <td className="px-3 py-4 text-center tabular-nums">{editing ? <input type="number" value={draft.monthlyRate} onChange={(event) => setDraft((value) => ({ ...value, monthlyRate: event.target.value }))} className={`${EDIT_INPUT} text-center`} /> : currency.format(debt.monthlyRate)}</td>
                    <td className="px-3 py-4 text-center">{editing ? <div className="min-w-48"><DatePicker ariaLabel={`Due day for ${debt.name}`} value={pickerDate(draft.startMonth, draft.dueDay)} defaultView={draft.startMonth} onChange={(date) => setDraft((value) => ({ ...value, dueDay: String(Number(date.slice(8))) }))} placeholder={draft.dueDay ? `Day ${draft.dueDay} each month` : "Select due day"} />{draft.dueDay && <button type="button" className="mt-1 text-xs text-amber-900/60 underline" onClick={() => setDraft((value) => ({ ...value, dueDay: "" }))}>Clear day</button>}<p className="mt-1 text-xs text-amber-900/60">Selected day repeats monthly.</p></div> : debt.dueDay ? `${debt.dueDay} of each month` : "—"}</td>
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

      {oneDialogOpen && <DebtDialog title="Add one-time debt" onCancel={() => setOneDialogOpen(false)}><form onSubmit={handleAddOneTime} className="mt-5 grid gap-4">
        <label className="grid gap-1.5 text-sm font-medium">Name<input required value={oneName} onChange={(event) => setOneName(event.target.value)} placeholder="Tax bill, Dentist" className={EDIT_INPUT} /></label>
        <label className="grid gap-1.5 text-sm font-medium">Amount (€)<input required type="number" step="0.01" min="0.01" value={oneAmount} onChange={(event) => setOneAmount(event.target.value)} className={EDIT_INPUT} /></label>
        <label className="grid gap-1.5 text-sm font-medium">Due month<DatePicker monthOnly value={oneMonth} onChange={(month) => { setOneMonth(month); if (oneDueDay && !pickerDate(month, oneDueDay)) setOneDueDay(""); }} min={monthKey(new Date())} placeholder="Select month" /></label>
        <div className="grid gap-1.5 text-sm font-medium">Due date (optional)<DatePicker ariaLabel="Due date" value={pickerDate(oneMonth, oneDueDay)} defaultView={oneMonth} onChange={(date) => { setOneMonth(date.slice(0, 7)); setOneDueDay(String(Number(date.slice(8)))); }} placeholder="Select due date" />{oneDueDay && <button type="button" className="w-fit text-xs text-amber-900/60 underline" onClick={() => setOneDueDay("")}>Clear date</button>}</div>
        <div className="flex justify-end"><button disabled={oneBusy} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">{oneBusy ? "Adding…" : "Add one-time debt"}</button></div>
      </form></DebtDialog>}
      {planDialogOpen && <DebtDialog title="Add installment plan" onCancel={() => setPlanDialogOpen(false)}><form onSubmit={handleAddInstallment} className="mt-5 grid gap-4">
        <label className="grid gap-1.5 text-sm font-medium">Name<input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Laptop, Tickets" className={EDIT_INPUT} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-medium">Total (€)<input required type="number" step="0.01" min="0.01" value={totalAmount} onChange={(event) => setTotalAmount(event.target.value)} className={EDIT_INPUT} /></label>
          <label className="grid gap-1.5 text-sm font-medium">Monthly rate (€)<input required type="number" step="0.01" min="0.01" value={monthlyRate} onChange={(event) => setMonthlyRate(event.target.value)} className={EDIT_INPUT} /></label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-medium">Months<input required type="number" min="1" step="1" value={termMonths} onChange={(event) => setTermMonths(event.target.value)} className={EDIT_INPUT} /></label>
          <label className="grid gap-1.5 text-sm font-medium">Start<DatePicker monthOnly value={startMonth} onChange={setStartMonth} placeholder="Select month" /></label>
        </div>
        <div className="grid gap-1.5 text-sm font-medium">Due day each month (optional)<DatePicker ariaLabel="Due day each month" value={pickerDate(startMonth, dueDay)} defaultView={startMonth} onChange={(date) => setDueDay(String(Number(date.slice(8))))} placeholder={dueDay ? `Day ${dueDay} each month` : "Select due day"} />{dueDay && <button type="button" className="w-fit text-xs text-amber-900/60 underline" onClick={() => setDueDay("")}>Clear day</button>}<span className="text-xs font-normal text-amber-900/60">The selected day repeats each month, regardless of the month selected here.</span></div>
        <div className="flex justify-end"><button disabled={submitting} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">{submitting ? "Adding…" : "Add plan"}</button></div>
      </form></DebtDialog>}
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
