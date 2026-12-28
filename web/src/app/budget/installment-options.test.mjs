import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./installment-options.ts", import.meta.url), "utf8");
const scheduleSource = await readFile(new URL("../debts/schedule.ts", import.meta.url), "utf8");
const options = { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } };
const schedule = ts.transpileModule(scheduleSource, options).outputText;
const scheduleUrl = `data:text/javascript;base64,${Buffer.from(schedule).toString("base64")}`;
const code = ts.transpileModule(source, options).outputText.replace('"../debts/schedule"', JSON.stringify(scheduleUrl));
const { availableCreditDebts, installmentOptionLabel, installmentRowFields } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const plan = { id: 1, kind: "installment", name: "Laptop", totalAmount: 1081.56, monthlyRate: 90.13, termMonths: 12, startMonth: "2026-01", paidMonths: 0, dueDay: 15 };

test("copies installment details into a budget row", () => {
  assert.deepEqual(installmentRowFields(plan, "2026-12"), { category: "Laptop", amount: "90.13", due: "15/12/2026" });
  assert.equal(installmentRowFields({ ...plan, dueDay: 31 }, "2027-02").due, "");
  assert.equal(installmentRowFields({ ...plan, dueDay: 0 }, "2026-12").due, "");
  assert.equal(installmentRowFields({ ...plan, dueDay: 29 }, "2028-02").due, "29/02/2028");
  assert.equal(installmentRowFields(plan, "2027-01").amount, "0");
  assert.equal(installmentRowFields(plan, "2025-12").amount, "0");
  assert.equal(installmentRowFields({ ...plan, paidMonths: 12 }, "2026-12").amount, "90.13");
});

test("distinguishes plans with the same name", () => {
  const plans = [plan, { ...plan, id: 2, name: "laptop" }, { ...plan, id: 3, name: "Phone" }];
  assert.equal(installmentOptionLabel(plans[0], plans), "Laptop (#1)");
  assert.equal(installmentOptionLabel(plans[1], plans), "laptop (#2)");
  assert.equal(installmentOptionLabel(plans[2], plans), "Phone");
});

test("one-time debts fill their actual amount and due date regardless of budget month", () => {
  const oneTime = { ...plan, id: 2, kind: "onetime", name: "Bill", totalAmount: 125, monthlyRate: 125, termMonths: 1, startMonth: "2026-12", dueDay: 18 };
  assert.deepEqual(installmentRowFields(oneTime, "2026-12"), { category: "Bill", amount: "125", due: "18/12/2026" });
  assert.deepEqual(installmentRowFields(oneTime, "2027-01"), { category: "Bill", amount: "125", due: "18/12/2026" });
  assert.deepEqual(installmentRowFields({ ...oneTime, dueDay: 0 }, "2026-12"), { category: "Bill", amount: "125", due: "" });
  const duplicates = [plan, { ...oneTime, name: "Laptop" }];
  assert.equal(installmentOptionLabel(duplicates[0], duplicates), "Laptop (#1)");
  assert.equal(installmentOptionLabel(duplicates[1], duplicates), "Laptop (#2)");
});

test("only unpaid debts are offered", () => {
  const unpaid = { ...plan, id: 2, kind: "onetime", paidMonths: 0 };
  const paid = { ...unpaid, id: 3, paidMonths: 1 };
  const paidInstallment = { ...plan, id: 4, paidMonths: plan.termMonths };
  assert.deepEqual(availableCreditDebts([plan, unpaid, paid, paidInstallment]).map((debt) => debt.id), [1, 2]);
  assert.deepEqual(availableCreditDebts([paid]), []);
});
