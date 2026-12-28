import type { BudgetPlan, Debt } from "../lib/types";
import { monthlyDebtLeftToPay } from "./debts/schedule";

export type DueNotification = {
  id: string;
  name: string;
  amount: number;
  date: string; // YYYY-MM-DD
};

// Seven calendar days, including today, in the user's local timezone.
export function notificationWindow(today: Date): { start: string; end: string; months: string[] } {
  const iso = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const start = iso(today);
  const end = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 6));
  return { start, end, months: Array.from(new Set([start.slice(0, 7), end.slice(0, 7)])) };
}

export function notificationsForWindow(
  plans: Record<string, BudgetPlan>,
  debts: Debt[],
  window: ReturnType<typeof notificationWindow>,
): DueNotification[] {
  return window.months
    .flatMap((month) => dueNotifications(plans[month] ?? {}, debts, month)
      .filter((item) => item.date >= window.start && item.date <= window.end)
      .map((item) => ({ ...item, id: `${month}:${item.id}` })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

// Validate without Date's overflow normalization (e.g. 31 February).
function dateInMonth(month: string, day: number): string | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match || !Number.isInteger(day) || day < 1 || day > 31) return null;
  const year = Number(match[1]);
  const m = Number(match[2]);
  if (day > new Date(Date.UTC(year, m, 0)).getUTCDate()) return null;
  return `${month}-${String(day).padStart(2, "0")}`;
}

// Fixed costs recur by day of month; other budget rows store a full date or
// a day/month value in their own month's plan. Ignore metadata and free text.
function budgetDueDate(value: string | undefined, month: string, recurring: boolean): string | null {
  const raw = value?.trim() ?? "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const dayMonth = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}))?$/.exec(raw);
  if (recurring && /^\d{1,2}$/.test(raw)) return dateInMonth(month, Number(raw));
  if (iso) {
    if (!recurring && `${iso[1]}-${iso[2]}` !== month) return null;
    return dateInMonth(month, Number(iso[3]));
  }
  if (dayMonth) {
    if (!recurring && (Number(dayMonth[2]) !== Number(month.slice(5, 7)) || (dayMonth[3] && dayMonth[3] !== month.slice(0, 4)))) return null;
    return dateInMonth(month, Number(dayMonth[1]));
  }
  return null;
}

export function dueNotifications(plan: BudgetPlan, debts: Debt[], month: string): DueNotification[] {
  const result: DueNotification[] = [];
  for (const [key, entry] of Object.entries(plan)) {
    const separator = key.indexOf(":");
    if (separator <= 0) continue;
    const section = key.slice(0, separator);
    if (["meta", "table", "override", "paid", "hidden"].includes(section)) continue;
    if (plan[`hidden:table:${section}`] || plan[`hidden:${key}`] || plan[`paid:${key}`]) continue;
    const date = budgetDueDate(entry.due, month, section === "fix");
    if (!date) continue;
    result.push({ id: `budget:${key}`, name: entry.category?.trim() || entry.type?.trim() || "Budget row", amount: Number(entry.amount) || 0, date });
  }
  for (const debt of debts) {
    if (!debt.dueDay) continue;
    const date = dateInMonth(month, debt.dueDay);
    const amount = monthlyDebtLeftToPay(debt, month);
    if (!date || amount <= 0) continue;
    result.push({ id: `debt:${debt.id}`, name: debt.name, amount, date });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
