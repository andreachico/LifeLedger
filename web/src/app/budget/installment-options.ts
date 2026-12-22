import type { Debt } from "../../lib/types";
import { monthlyDebtCommitment } from "../debts/schedule";

// Settled debts should not be offered as new Credit selections.
export function availableCreditDebts(debts: Debt[]): Debt[] {
  return debts.filter((debt) =>
    debt.kind === "onetime" ? debt.paidMonths === 0 : debt.kind === "installment" && debt.paidMonths < debt.termMonths,
  );
}

// Include the ID only when names collide, so plans remain independently selectable.
export function installmentOptionLabel(plan: Debt, plans: Debt[]): string {
  const name = plan.name.trim();
  const duplicates = plans.filter((item) => item.name.trim().toLowerCase() === name.toLowerCase());
  return duplicates.length > 1 ? `${name} (#${plan.id})` : name;
}

// Copy the plan's current details into the month's budget row. This is a
// snapshot, not an ongoing link to the debt record.
export function installmentRowFields(plan: Debt, month: string): { category: string; amount: string; due: string } {
  const [year, monthNumber] = (plan.kind === "onetime" ? plan.startMonth : month).split("-").map(Number);
  const validDay = Number.isInteger(plan.dueDay) && plan.dueDay > 0 && plan.dueDay <= new Date(year, monthNumber, 0).getDate();
  return {
    category: plan.name,
    amount: String(plan.kind === "onetime" ? plan.totalAmount : monthlyDebtCommitment(plan, month)),
    due: validDay ? `${String(plan.dueDay).padStart(2, "0")}/${String(monthNumber).padStart(2, "0")}/${year}` : "",
  };
}
