import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Compile the actual TypeScript modules in memory so the test also works on
// Node versions that do not resolve extensionless TypeScript imports.
const compile = async (path) => ts.transpileModule(
  await readFile(new URL(path, import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText;
const moduleUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const scheduleUrl = moduleUrl(await compile("./debts/schedule.ts"));
const source = (await compile("./due-notifications.ts")).replace('"./debts/schedule"', JSON.stringify(scheduleUrl));
const { dueNotifications, notificationWindow, notificationsForWindow } = await import(moduleUrl(source));

const entry = (category, due, amount = 10) => ({ type: "", category, due, amount });
const debt = { id: 1, kind: "installment", name: "Laptop", totalAmount: 300, monthlyRate: 100, termMonths: 3, startMonth: "2026-11", paidMonths: 1, dueDay: 15 };

test("only unpaid real rows with valid due dates for the selected month are listed", () => {
  const plan = {
    "fix:rent": entry("Rent", "05"),
    "fix:paid": entry("Paid bill", "07"),
    "paid:fix:paid": entry("", ""),
    "fix:hidden": entry("Hidden bill", "08"),
    "hidden:fix:hidden": entry("", ""),
    "other:bill": entry("Bill", "22/12/2026", 0),
    "other:future": entry("Next month", "2027-01-03"),
    "other:malformed": entry("Not a date", "sometime"),
    "other:travel": entry("Travel metadata", "travel:Berlin"),
    "table:some-id": entry("Table marker", "2026-12-01"),
    "override:others": entry("Override marker", "2026-12-01"),
    "gone:item": entry("Deleted table", "2026-12-01"),
    "hidden:table:gone": entry("", ""),
  };
  const debts = [debt, { ...debt, id: 2, name: "No day", dueDay: 0 }, { ...debt, id: 3, name: "Already paid", paidMonths: 2 }, { ...debt, id: 4, name: "One-time", kind: "onetime", startMonth: "2026-12", termMonths: 1, paidMonths: 0, dueDay: 3, totalAmount: 50 }];
  const result = dueNotifications(plan, debts, "2026-12");
  assert.deepEqual(result.map((item) => [item.name, item.date, item.amount]), [
    ["One-time", "2026-12-03", 50],
    ["Rent", "2026-12-05", 10],
    ["Laptop", "2026-12-15", 100],
    ["Bill", "2026-12-22", 0],
  ]);
});

test("rejects impossible dates and respects each month's schedule", () => {
  const plan = { "fix:bad": entry("Invalid", "31"), "others:bad": entry("Invalid", "2027-02-29"), "others:leap": entry("Leap", "29/02/2028") };
  assert.deepEqual(dueNotifications(plan, [{ ...debt, startMonth: "2027-01", dueDay: 31, paidMonths: 0 }], "2027-02"), []);
  assert.deepEqual(dueNotifications(plan, [], "2028-02").map((item) => item.date), ["2028-02-29"]);
  assert.deepEqual(dueNotifications({}, [{ ...debt, startMonth: "2027-03", paidMonths: 0 }], "2026-12"), []);
});

test("seven-day window includes today through day six, across months and years", () => {
  const window = notificationWindow(new Date(2026, 11, 28, 23, 55));
  assert.deepEqual(window, { start: "2026-12-28", end: "2027-01-03", months: ["2026-12", "2027-01"] });
  const plans = {
    "2026-12": { "fix:before": entry("Past", "27"), "fix:today": entry("Today", "28"), "fix:year-end": entry("Year end", "31") },
    "2027-01": { "fix:tomorrow": entry("New year", "01"), "fix:last": entry("Last day", "03"), "fix:after": entry("Too late", "04"), "fix:today": entry("Another month", "28") },
  };
  const result = notificationsForWindow(plans, [], window);
  assert.deepEqual(result.map((item) => item.date), ["2026-12-28", "2026-12-31", "2027-01-01", "2027-01-03"]);
  assert.equal(new Set(result.map((item) => item.id)).size, result.length);
});

test("seven-day window crosses leap day and uses each month's paid status", () => {
  const window = notificationWindow(new Date(2028, 1, 26, 12));
  assert.deepEqual(window, { start: "2028-02-26", end: "2028-03-03", months: ["2028-02", "2028-03"] });
  const plans = {
    "2028-02": { "fix:bill": entry("Leap bill", "29"), "paid:fix:bill": entry("", "") },
    "2028-03": { "fix:bill": entry("March bill", "02") },
  };
  assert.deepEqual(notificationsForWindow(plans, [], window).map((item) => item.name), ["March bill"]);
});
