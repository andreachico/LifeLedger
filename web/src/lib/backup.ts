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
import {
  addHabitCheckin,
  createDebt,
  createExpense,
  createHabit,
  createIncome,
  createInvestmentHolding,
  createInvestmentSale,
  createSaving,
  createSavingsFund,
  getBudgetPlan,
  getBudgetTypeOptions,
  getDebts,
  getInvestmentHoldings,
  getInvestmentSales,
  getSavings,
  getSavingsFunds,
  saveBudgetPlan,
  saveBudgetTypeOptions,
  saveUserDoc,
  updateDebtPaid,
} from "./api";

const FORMAT = "lifeledger-account-backup";
const VERSION = 1;
const USER_DOCS = [
  { key: "travel-destinations", localKey: "travel-destinations" },
  { key: "year-events", localKey: "year-overview:events" },
] as const;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface AccountBackup {
  format: typeof FORMAT;
  version: typeof VERSION;
  createdAt: string;
  account: Omit<User, "id">;
  incomeRange: { fromMonth: string; toMonth: string };
  expenses: Expense[];
  income: Income[];
  budgetPlans: { month: string; plan: BudgetPlan }[];
  budgetTypeOptions: Record<string, { name: string; icon?: string }[]>;
  savingsFunds: string[];
  savings: Saving[];
  investmentHoldings: string[];
  investmentSales: InvestmentSale[];
  debts: Debt[];
  habits: Habit[];
  userDocs: { key: string; value: unknown }[];
}

export interface BackupProgress {
  completed: number;
  total: number;
  message: string;
}

async function request<T>(path: string): Promise<T> {
  const res = await fetch(`/api${path}`, { cache: "no-store" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

function monthNumber(month: string): number {
  const [year, value] = month.split("-").map(Number);
  return year * 12 + value - 1;
}

function monthKeys(fromMonth: string, toMonth: string): string[] {
  if (!MONTH_PATTERN.test(fromMonth) || !MONTH_PATTERN.test(toMonth)) {
    throw new Error("Choose valid start and end months.");
  }
  const from = monthNumber(fromMonth);
  const to = monthNumber(toMonth);
  if (from > to) throw new Error("The start month must be before the end month.");
  if (to - from >= 1200) throw new Error("The income range cannot exceed 100 years.");

  return Array.from({ length: to - from + 1 }, (_, index) => {
    const value = from + index;
    return `${String(Math.floor(value / 12)).padStart(4, "0")}-${String((value % 12) + 1).padStart(2, "0")}`;
  });
}

async function mapLimit<T, R>(
  values: T[],
  limit: number,
  run: (value: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, values.length) }, async () => {
      while (next < values.length) {
        const index = next++;
        results[index] = await run(values[index]);
      }
    }),
  );
  return results;
}

async function readUserDocs(user: User): Promise<AccountBackup["userDocs"]> {
  const docs: AccountBackup["userDocs"] = [];
  for (const { key, localKey } of USER_DOCS) {
    const value = await request<unknown | null>(
      `/userdoc/${encodeURIComponent(key)}`,
    );
    if (value !== null) {
      docs.push({ key, value });
      continue;
    }

    // Recover older browser-only documents without deleting or changing them.
    const raw = window.localStorage.getItem(`${localKey}::u${user.id}`);
    if (raw !== null) {
      try {
        docs.push({ key, value: JSON.parse(raw) as unknown });
      } catch {
        throw new Error(`The local ${key} data is not valid JSON; it was not exported.`);
      }
    }
  }
  return docs;
}

export async function createAccountBackup(
  fromMonth: string,
  toMonth: string,
): Promise<AccountBackup> {
  const months = monthKeys(fromMonth, toMonth);
  const [account, expenses, breakdown, budgetTypeOptions, savingsFunds, savings,
    investmentHoldings, investmentSales, debts, habits, userDocs] =
    await Promise.all([
      request<User>("/auth/me"),
      request<Expense[]>("/expenses"),
      request<Record<string, Record<string, number>>>("/budget/breakdown"),
      getBudgetTypeOptions(),
      getSavingsFunds(),
      getSavings(),
      getInvestmentHoldings(),
      getInvestmentSales(),
      getDebts(),
      request<Habit[]>("/habits"),
      request<User>("/auth/me").then(readUserDocs),
    ]);

  const planMonths = [...new Set(
    Object.values(breakdown).flatMap((values) => Object.keys(values)),
  )]
    .filter((month) => MONTH_PATTERN.test(month))
    .sort();
  const budgetPlans = await Promise.all(
    planMonths.map(async (month) => ({
      month,
      plan: await getBudgetPlan(month),
    })),
  );
  const incomeByMonth = await mapLimit(months, 8, async (month) =>
    request<Income[] | null>(`/income?month=${month}`),
  );
  const income = incomeByMonth.flatMap((items) => items ?? []);

  return {
    format: FORMAT,
    version: VERSION,
    createdAt: new Date().toISOString(),
    account: {
      username: account.username,
      email: account.email,
      firstName: account.firstName,
      lastName: account.lastName,
    },
    incomeRange: { fromMonth, toMonth },
    expenses,
    income,
    budgetPlans,
    budgetTypeOptions,
    savingsFunds,
    savings,
    investmentHoldings,
    investmentSales,
    debts,
    habits,
    userDocs,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseAccountBackup(value: unknown): AccountBackup {
  if (!isRecord(value) || value.format !== FORMAT || value.version !== VERSION) {
    throw new Error("This is not a supported LifeLedger backup file.");
  }
  if (
    !isRecord(value.account) ||
    typeof value.account.username !== "string" ||
    typeof value.account.email !== "string" ||
    typeof value.account.firstName !== "string" ||
    typeof value.account.lastName !== "string" ||
    !isRecord(value.incomeRange) ||
    typeof value.incomeRange.fromMonth !== "string" ||
    typeof value.incomeRange.toMonth !== "string"
  ) {
    throw new Error("The backup file is missing required account or range information.");
  }

  for (const key of [
    "expenses",
    "income",
    "budgetPlans",
    "savingsFunds",
    "savings",
    "investmentHoldings",
    "investmentSales",
    "debts",
    "habits",
    "userDocs",
  ]) {
    if (!Array.isArray(value[key])) {
      throw new Error(`The backup file has an invalid ${key} section.`);
    }
  }
  if (!isRecord(value.budgetTypeOptions)) {
    throw new Error("The backup file has invalid budget type options.");
  }
  monthKeys(value.incomeRange.fromMonth, value.incomeRange.toMonth);
  return value as unknown as AccountBackup;
}

async function ensureEmptyAccount(backup: AccountBackup): Promise<void> {
  const user = await request<User>("/auth/me");
  if (
    user.username.toLowerCase() !== backup.account.username.toLowerCase() ||
    user.email.toLowerCase() !== backup.account.email.toLowerCase() ||
    user.firstName.trim().toLowerCase() !== backup.account.firstName.trim().toLowerCase() ||
    user.lastName.trim().toLowerCase() !== backup.account.lastName.trim().toLowerCase()
  ) {
    throw new Error(
      "Sign in to a newly registered account with the same username, email, first name, and last name as the backup before restoring.",
    );
  }

  const [expenses, income, breakdown, budgetTypeOptions, savingsFunds, savings,
    investmentHoldings, investmentSales, debts, habits, docs] =
    await Promise.all([
      request<Expense[]>("/expenses"),
      request<Income[]>("/income"),
      request<Record<string, Record<string, number>>>("/budget/breakdown"),
      getBudgetTypeOptions(),
      getSavingsFunds(),
      getSavings(),
      getInvestmentHoldings(),
      getInvestmentSales(),
      getDebts(),
      request<Habit[]>("/habits"),
      Promise.all(USER_DOCS.map(({ key }) =>
        request<unknown | null>(`/userdoc/${encodeURIComponent(key)}`),
      )),
    ]);

  const hasData =
    expenses.length > 0 ||
    income.length > 0 ||
    Object.keys(breakdown).length > 0 ||
    Object.keys(budgetTypeOptions).length > 0 ||
    savingsFunds.length > 0 ||
    savings.length > 0 ||
    investmentHoldings.length > 0 ||
    investmentSales.length > 0 ||
    debts.length > 0 ||
    habits.length > 0 ||
    docs.some((doc) => doc !== null);
  if (hasData) {
    throw new Error("Restore stopped: this account already has data. Use a newly registered empty account.");
  }
}

function expenseInput(item: Expense): NewExpense {
  return {
    amount: item.amount,
    category: item.category,
    description: item.description,
    date: item.date,
  };
}

function incomeInput(item: Income): NewIncome {
  return { source: item.source, amount: item.amount, month: item.month };
}

function savingInput(item: Saving): NewSaving {
  return { name: item.name, amount: item.amount, month: item.month };
}

function investmentInput(item: InvestmentSale): NewInvestmentSale {
  return { name: item.name, amount: item.amount, month: item.month };
}

function debtInput(debt: Debt): NewDebt {
  const common = {
    name: debt.name,
    totalAmount: debt.totalAmount,
    startMonth: debt.startMonth,
    dueDay: debt.dueDay,
  };
  return debt.kind === "installment"
    ? {
        ...common,
        kind: "installment",
        monthlyRate: debt.monthlyRate,
        termMonths: debt.termMonths,
      }
    : { ...common, kind: "onetime" };
}

function habitInput(habit: Habit): NewHabit {
  return {
    name: habit.name,
    category: habit.category,
    color: habit.color,
    frequency: habit.frequency,
    weekdays: habit.weekdays,
    startMonth: habit.startMonth,
  };
}

export async function restoreAccountBackup(
  backup: AccountBackup,
  onProgress: (progress: BackupProgress) => void,
): Promise<void> {
  await ensureEmptyAccount(backup);
  const total =
    backup.debts.length +
    backup.expenses.length +
    backup.income.length +
    backup.savingsFunds.length +
    backup.savings.length +
    backup.investmentHoldings.length +
    backup.investmentSales.length +
    backup.habits.length +
    backup.habits.reduce(
      (count, habit) => count + habit.hiddenMonths.length + habit.checkins.length,
      0,
    ) +
    backup.budgetPlans.length +
    backup.userDocs.length +
    1;
  let completed = 0;
  const progress = (message: string) => {
    completed += 1;
    onProgress({ completed, total, message });
  };

  onProgress({ completed: 0, total, message: "Starting restore…" });
  for (const debt of backup.debts) {
    const created = await createDebt(debtInput(debt));
    progress(`Restored debt: ${debt.name}`);
    if (debt.paidMonths > 0) {
      await updateDebtPaid(created.id, debt.paidMonths);
    }
  }
  for (const expense of backup.expenses) {
    await createExpense(expenseInput(expense));
    progress("Restored an expense");
  }
  for (const income of backup.income) {
    await createIncome(incomeInput(income));
    progress(`Restored income for ${income.month}`);
  }
  for (const name of backup.savingsFunds) {
    await createSavingsFund(name);
    progress(`Restored savings fund: ${name}`);
  }
  for (const saving of backup.savings) {
    await createSaving(savingInput(saving));
    progress(`Restored savings withdrawal: ${saving.name}`);
  }
  for (const name of backup.investmentHoldings) {
    await createInvestmentHolding(name);
    progress(`Restored investment holding: ${name}`);
  }
  for (const sale of backup.investmentSales) {
    await createInvestmentSale(investmentInput(sale));
    progress(`Restored investment sale: ${sale.name}`);
  }
  for (const habit of backup.habits) {
    const created = await createHabit(habitInput(habit));
    progress(`Restored habit: ${habit.name}`);
    for (const month of habit.hiddenMonths) {
      const res = await fetch(`/api/habits/${created.id}/months/${month}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`Could not restore a hidden month for habit "${habit.name}" (${res.status}).`);
      progress(`Restored hidden month for ${habit.name}`);
    }
    for (const date of habit.checkins) {
      await addHabitCheckin(created.id, date);
      progress(`Restored habit check-in for ${date}`);
    }
  }

  for (const { month, plan } of backup.budgetPlans) {
    await saveBudgetPlan(month, plan);
    progress(`Restored budget for ${month}`);
  }
  if (Object.keys(backup.budgetTypeOptions).length > 0) {
    await saveBudgetTypeOptions(backup.budgetTypeOptions);
  }
  for (const { key, value } of backup.userDocs) {
    await saveUserDoc(key, value);
    progress(`Restored ${key}`);
  }
  progress("Backup restore complete");
}

export function backupFileName(username: string): string {
  const safeName = username.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  return `lifeledger-backup-${safeName}-${new Date().toISOString().slice(0, 10)}.json`;
}
