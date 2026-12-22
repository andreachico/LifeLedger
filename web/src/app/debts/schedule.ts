import type { Debt } from "@/lib/types";

// One row of a debt's payment schedule (one installment).
export interface ScheduleRow {
  installment: number; // 1-based installment number
  month: string; // "YYYY-MM"
  monthName: string; // e.g. "April"
  year: number; // e.g. 2025
  monthlyRate: number; // the payment due this month
  paidAmount: number; // cumulative amount paid through this month
  leftToPay: number; // remaining balance after paid installments through this month
  paid: boolean; // whether this installment has been paid
}

// addMonths returns the "YYYY-MM" key `delta` months after `month`.
export function addMonths(month: string, delta: number): string {
  const [year, m] = month.split("-").map(Number);
  const d = new Date(year, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// monthLabel formats a "YYYY-MM" key as e.g. "April 2025".
export function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

// Show the recurring due day without inventing a date in shorter months.
export function installmentDueLabel(month: string, dueDay?: number): string {
  const label = monthLabel(month);
  if (!dueDay) return label;
  const [year, m] = month.split("-").map(Number);
  if (dueDay > new Date(year, m, 0).getDate()) {
    return `${label} · Day ${dueDay} (not in this month)`;
  }
  return `${dueDay} ${label}`;
}

// Amount scheduled for a particular month, regardless of payment status.
export function monthlyDebtCommitment(debt: Debt, month: string): number {
  const [year, m] = month.split("-").map(Number);
  const [startYear, startMonth] = debt.startMonth.split("-").map(Number);
  const installment = (year - startYear) * 12 + m - startMonth;
  if (installment < 0 || installment >= debt.termMonths) return 0;
  if (debt.kind === "onetime") return debt.totalAmount;
  return debt.monthlyRate;
}

// Paid installments are a contiguous prefix of the plan's schedule. Do not
// include overdue payments from earlier months in this month's amount.
export function monthlyDebtLeftToPay(debt: Debt, month: string): number {
  if (month < addMonths(debt.startMonth, debt.paidMonths)) return 0;
  return monthlyDebtCommitment(debt, month);
}

// Latest remaining scheduled payment gives the projected debt-free month.
export function debtFreeMilestone(
  debts: Debt[],
  currentMonth: string,
): { month: string; name: string } | null {
  const outstanding = debts
    .filter((debt) => remainingBalance(debt) > 0)
    .map((debt) => {
      const finalMonth =
        debt.kind === "onetime"
          ? debt.startMonth
          : addMonths(debt.startMonth, debt.termMonths - 1);
      return {
        month: finalMonth < currentMonth ? currentMonth : finalMonth,
        name: debt.name,
      };
    })
    .sort((a, b) => a.month.localeCompare(b.month));

  return outstanding.at(-1) ?? null;
}

// buildSchedule expands an installment plan into its full month-by-month table,
// Only installments marked paid reduce the balance; future unpaid rows retain
// the balance after the last payment actually recorded.
export function buildSchedule(debt: Debt): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  for (let i = 1; i <= debt.termMonths; i++) {
    const month = addMonths(debt.startMonth, i - 1);
    const [year, m] = month.split("-").map(Number);
    const paidAmount = debt.monthlyRate * Math.min(i, debt.paidMonths);
    const leftToPay = debt.monthlyRate * Math.max(debt.termMonths - Math.min(i, debt.paidMonths), 0);
    rows.push({
      installment: i,
      month,
      monthName: new Date(year, m - 1, 1).toLocaleDateString("en-GB", {
        month: "long",
      }),
      year,
      monthlyRate: debt.monthlyRate,
      paidAmount,
      leftToPay,
      paid: i <= debt.paidMonths,
    });
  }
  return rows;
}

// Installment plans track equal scheduled payments. The original amount is
// informational and may not equal rate × term (e.g. fees or data-entry errors).
export function remainingBalance(debt: Debt): number {
  if (debt.kind === "onetime") return debt.paidMonths > 0 ? 0 : debt.totalAmount;
  return debt.monthlyRate * Math.max(debt.termMonths - debt.paidMonths, 0);
}
