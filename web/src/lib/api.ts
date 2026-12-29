import type {
  BudgetPlan,
  Debt,
  Expense,
  Habit,
  Income,
  InvestmentSale,
  NewDebt,
  NewExpense,
  NewHabit,
  NewIncome,
  NewInvestmentSale,
  NewSaving,
  Saving,
  User,
} from "./types";

// Browser-side mutations. These hit the same-origin "/api" path, which
// next.config.ts proxies to the Go backend (so no CORS). Initial listing is
// done server-side in server-api.ts instead.
const BASE = "/api/expenses";

// handle centralizes response checking: it throws the API's {"error": "..."}
// message on failure so callers can show it to the user.
async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function createExpense(input: NewExpense): Promise<Expense> {
  return handle<Expense>(
    await fetch(BASE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function deleteExpense(id: number): Promise<void> {
  // DELETE returns 204 No Content, so there's no JSON body to parse.
  const res = await fetch(`${BASE}/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}

// saveBudgetPlan replaces a month's budget plan on the backend with one PUT.
// `keepalive` lets the request complete even if the page navigates away (e.g.
// when switching months), so the last edit isn't lost.
export async function saveBudgetPlan(
  month: string,
  plan: BudgetPlan,
): Promise<void> {
  const res = await fetch(`/api/budget?month=${month}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(plan),
    keepalive: true,
  });
  if (!res.ok) throw new Error(`save failed (${res.status})`);
}

// getBudgetBreakdown returns each budget line's amount per month across every
// saved month, keyed by entry key then month (e.g.
// { "investments:ethereum": { "2026-10": 100 } }). Used by read-only views that
// show a budget line over time.
export async function getBudgetBreakdown(): Promise<
  Record<string, Record<string, number>>
> {
  return handle<Record<string, Record<string, number>>>(
    await fetch(`/api/budget/breakdown`, { cache: "no-store" }),
  );
}

// getBudgetPlan loads a single month's saved budget plan (keyed "section:row").
// Used client-side to read row labels, e.g. to match sinking-fund rows by name.
export async function getBudgetPlan(month: string): Promise<BudgetPlan> {
  return handle<BudgetPlan>(
    await fetch(`/api/budget?month=${month}`, { cache: "no-store" }),
  );
}

// deleteBudgetEntry removes an entry key (e.g. "savings:travel") from every
// month, so a savings fund or investment holding disappears from all budget
// data at once — not just the catalog.
export async function deleteBudgetEntry(key: string): Promise<void> {
  const res = await fetch(`/api/budget/entry?key=${encodeURIComponent(key)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}

// --- Budget type/category options ---
//
// The personalized Type/Category dropdown choices for the budget tables, keyed
// by section id. They persist per account (not per month) and start empty for
// new accounts. Each option carries an optional preset icon id.

export type BudgetTypeOption = { name: string; icon?: string };

export async function getBudgetTypeOptions(): Promise<
  Record<string, BudgetTypeOption[]>
> {
  return handle<Record<string, BudgetTypeOption[]>>(
    await fetch(`/api/budget/type-options`, { cache: "no-store" }),
  );
}

export async function saveBudgetTypeOptions(
  options: Record<string, BudgetTypeOption[]>,
): Promise<void> {
  const res = await fetch(`/api/budget/type-options`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options),
    keepalive: true,
  });
  if (!res.ok) throw new Error(`save failed (${res.status})`);
}

// --- Generic per-user documents ---
//
// Arbitrary JSON blobs the frontend owns, stored per account and keyed by a
// short document key (e.g. "travel-destinations"). This backs views that used to
// persist only to the browser's localStorage, so their data now follows the
// account across devices. A document that was never saved reads back as null.

export async function getUserDoc<T>(key: string): Promise<T | null> {
  return handle<T | null>(
    await fetch(`/api/userdoc/${encodeURIComponent(key)}`, {
      cache: "no-store",
    }),
  );
}

export async function saveUserDoc<T>(key: string, data: T): Promise<void> {
  const res = await fetch(`/api/userdoc/${encodeURIComponent(key)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    keepalive: true,
  });
  if (!res.ok) throw new Error(`save failed (${res.status})`);
}

// --- Authentication ---
//
// The Go API sets an HttpOnly session cookie on register/login; the browser
// sends it back automatically on every same-origin "/api" request, so there's
// no token for JavaScript to manage.

export async function register(input: {
  username: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}): Promise<User> {
  return handle<User>(
    await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function login(username: string, password: string): Promise<User> {
  return handle<User>(
    await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    }),
  );
}

export async function logout(): Promise<void> {
  const res = await fetch("/api/auth/logout", { method: "POST" });
  if (!res.ok) throw new Error(`logout failed (${res.status})`);
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  return handle<{ message: string }>(
    await fetch("/api/auth/password/reset/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }),
  );
}

export async function resetPassword(token: string, password: string): Promise<void> {
  await handle<{ message: string }>(
    await fetch("/api/auth/password/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    }),
  );
}

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await handle<{ message: string }>(
    await fetch("/api/auth/password/change", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

// --- Income ---
//
// Money received, grouped by "YYYY-MM" month. The list is loaded client-side so
// the income page and the budget sheet can refetch as the selected month
// changes.

export async function getIncome(month: string): Promise<Income[]> {
  return handle<Income[]>(
    await fetch(`/api/income?month=${month}`, { cache: "no-store" }),
  );
}

export async function createIncome(input: NewIncome): Promise<Income> {
  return handle<Income>(
    await fetch("/api/income", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function deleteIncome(id: number): Promise<void> {
  const res = await fetch(`/api/income/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}

// --- Savings ---
//
// Deposits are planned in the budget sheet; these record withdrawing from a
// fund. Each withdrawal is subtracted from a fund's running total.

export async function getSavings(): Promise<Saving[]> {
  return handle<Saving[]>(
    await fetch(`/api/savings`, { cache: "no-store" }),
  );
}

export async function createSaving(input: NewSaving): Promise<Saving> {
  return handle<Saving>(
    await fetch("/api/savings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function deleteSaving(id: number): Promise<void> {
  const res = await fetch(`/api/savings/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}

// --- Savings funds ---
//
// The user-defined catalog of fund names shown in the savings dropdown. These
// persist per account even before a fund has any activity.

export async function getSavingsFunds(): Promise<string[]> {
  return handle<string[]>(
    await fetch(`/api/savings/funds`, { cache: "no-store" }),
  );
}

export async function createSavingsFund(name: string): Promise<void> {
  const res = await fetch("/api/savings/funds", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `request failed (${res.status})`);
  }
}

export async function renameSavingsFund(
  oldName: string,
  newName: string,
): Promise<void> {
  const res = await fetch("/api/savings/funds", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ oldName, newName }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `request failed (${res.status})`);
  }
}

export async function deleteSavingsFund(name: string): Promise<void> {
  const res = await fetch(
    `/api/savings/funds?name=${encodeURIComponent(name)}`,
    { method: "DELETE" },
  );
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}

// --- Investment sales ---
//
// Buys are planned in the budget sheet; these record cashing out part of a
// holding. Each sale is subtracted from an asset's running total.

export async function getInvestmentSales(): Promise<InvestmentSale[]> {
  return handle<InvestmentSale[]>(
    await fetch(`/api/investments`, { cache: "no-store" }),
  );
}

export async function createInvestmentSale(
  input: NewInvestmentSale,
): Promise<InvestmentSale> {
  return handle<InvestmentSale>(
    await fetch("/api/investments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function deleteInvestmentSale(id: number): Promise<void> {
  const res = await fetch(`/api/investments/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}

// --- Investment holdings ---
//
// The user-defined catalog of holding names shown in the investments dropdown.
// These persist per account even before a holding has any activity.

export async function getInvestmentHoldings(): Promise<string[]> {
  return handle<string[]>(
    await fetch(`/api/investments/holdings`, { cache: "no-store" }),
  );
}

export async function createInvestmentHolding(name: string): Promise<void> {
  const res = await fetch("/api/investments/holdings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `request failed (${res.status})`);
  }
}

export async function renameInvestmentHolding(
  oldName: string,
  newName: string,
): Promise<void> {
  const res = await fetch("/api/investments/holdings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ oldName, newName }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `request failed (${res.status})`);
  }
}

export async function deleteInvestmentHolding(name: string): Promise<void> {
  const res = await fetch(
    `/api/investments/holdings?name=${encodeURIComponent(name)}`,
    { method: "DELETE" },
  );
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}

// --- Habits ---
//
// Per-user daily habits with check-ins. The list is loaded server-side (see
// server-api.ts); these mutate a single habit or toggle one day's check-in.

export async function createHabit(input: NewHabit): Promise<Habit> {
  return handle<Habit>(
    await fetch("/api/habits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function updateHabit(id: number, input: NewHabit): Promise<Habit> {
  return handle<Habit>(
    await fetch(`/api/habits/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function deleteHabit(id: number): Promise<void> {
  const res = await fetch(`/api/habits/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}

// Remove a habit from a single "YYYY-MM" month only; it stays visible in every
// other month. Used by the tracker's per-month delete.
export async function hideHabitMonth(
  id: number,
  month: string,
): Promise<void> {
  const res = await fetch(`/api/habits/${id}/months/${month}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}

// A check-in is identified by its habit and a "YYYY-MM-DD" date. Adding is
// idempotent on the server, so retries are safe.
export async function addHabitCheckin(
  id: number,
  date: string,
): Promise<void> {
  const res = await fetch(`/api/habits/${id}/checkins/${date}`, {
    method: "PUT",
  });
  if (!res.ok) throw new Error(`check-in failed (${res.status})`);
}

export async function removeHabitCheckin(
  id: number,
  date: string,
): Promise<void> {
  const res = await fetch(`/api/habits/${id}/checkins/${date}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`check-in removal failed (${res.status})`);
}

export async function getDebts(): Promise<Debt[]> {
  return handle<Debt[]>(await fetch("/api/debts", { cache: "no-store" }));
}

export async function getDebt(id: number): Promise<Debt> {
  return handle<Debt>(await fetch(`/api/debts/${id}`, { cache: "no-store" }));
}

export async function createDebt(input: NewDebt): Promise<Debt> {
  return handle<Debt>(
    await fetch("/api/debts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function updateDebt(id: number, input: NewDebt): Promise<Debt> {
  return handle<Debt>(
    await fetch(`/api/debts/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function updateDebtPaid(
  id: number,
  paidMonths: number,
): Promise<Debt> {
  return handle<Debt>(
    await fetch(`/api/debts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paidMonths }),
    }),
  );
}

export async function deleteDebt(id: number): Promise<void> {
  const res = await fetch(`/api/debts/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`delete failed (${res.status})`);
}
