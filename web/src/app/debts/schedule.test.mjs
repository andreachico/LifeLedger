import test from "node:test";
import assert from "node:assert/strict";
import { buildSchedule, debtFreeMilestone, installmentDueLabel, monthlyDebtCommitment, monthlyDebtLeftToPay, remainingBalance } from "./schedule.ts";

const debt = {
  id: 1,
  kind: "installment",
  name: "Laptop",
  totalAmount: 250,
  monthlyRate: 100,
  termMonths: 3,
  startMonth: "2026-01",
  paidMonths: 0,
  dueDay: 15,
};

test("unpaid installments do not reduce balances", () => {
  const rows = buildSchedule(debt);
  assert.deepEqual(rows.map((row) => row.leftToPay), [300, 300, 300]);
  assert.deepEqual(rows.map((row) => row.paidAmount), [0, 0, 0]);
  assert.equal(remainingBalance(debt), 300);
});

test("balances decrease only for installments marked paid", () => {
  const partiallyPaid = { ...debt, paidMonths: 2 };
  const rows = buildSchedule(partiallyPaid);
  assert.deepEqual(rows.map((row) => row.leftToPay), [200, 100, 100]);
  assert.deepEqual(rows.map((row) => row.paid), [true, true, false]);
  assert.equal(remainingBalance(partiallyPaid), 100);
  assert.deepEqual(buildSchedule({ ...debt, paidMonths: 3 }).map((row) => row.leftToPay), [200, 100, 0]);
  assert.deepEqual(buildSchedule({ ...debt, paidMonths: 1 }).map((row) => row.leftToPay), [200, 200, 200]);
});

test("next installment shows the due day without inventing dates", () => {
  assert.equal(installmentDueLabel("2028-02", 29), "29 February 2028");
  assert.equal(installmentDueLabel("2027-02", 31), "February 2027 · Day 31 (not in this month)");
  assert.equal(installmentDueLabel("2027-02", 0), "February 2027");
});

test("monthly commitment includes only payments scheduled in the month", () => {
  assert.equal(monthlyDebtCommitment(debt, "2025-12"), 0);
  assert.equal(monthlyDebtCommitment(debt, "2026-01"), 100);
  assert.equal(monthlyDebtCommitment({ ...debt, paidMonths: 2 }, "2026-02"), 100);
  assert.equal(monthlyDebtCommitment(debt, "2026-03"), 100);
  assert.equal(monthlyDebtCommitment(debt, "2026-04"), 0);
  const oneTime = { ...debt, kind: "onetime", termMonths: 1, totalAmount: 75, monthlyRate: 75, startMonth: "2026-02" };
  assert.equal(monthlyDebtCommitment(oneTime, "2026-01"), 0);
  assert.equal(monthlyDebtCommitment(oneTime, "2026-02"), 75);
  assert.equal(monthlyDebtCommitment({ ...oneTime, paidMonths: 1 }, "2026-02"), 75);
  assert.equal(monthlyDebtCommitment(oneTime, "2026-03"), 0);
});

test("monthly amount left excludes paid payments and other months", () => {
  assert.equal(monthlyDebtLeftToPay(debt, "2026-01"), 100);
  assert.equal(monthlyDebtLeftToPay({ ...debt, paidMonths: 1 }, "2026-01"), 0);
  assert.equal(monthlyDebtLeftToPay({ ...debt, paidMonths: 1 }, "2026-02"), 100);
  assert.equal(monthlyDebtLeftToPay({ ...debt, paidMonths: 2 }, "2026-03"), 100);
  assert.equal(monthlyDebtLeftToPay({ ...debt, paidMonths: 3 }, "2026-03"), 0);
  assert.equal(monthlyDebtLeftToPay(debt, "2026-04"), 0);
  const oneTime = { ...debt, kind: "onetime", termMonths: 1, totalAmount: 75, monthlyRate: 75, startMonth: "2026-02" };
  assert.equal(monthlyDebtLeftToPay(oneTime, "2026-02"), 75);
  assert.equal(monthlyDebtLeftToPay({ ...oneTime, paidMonths: 1 }, "2026-02"), 0);
  assert.equal(monthlyDebtLeftToPay(oneTime, "2026-03"), 0);
});

test("debt-free milestone is the latest remaining scheduled payment", () => {
  const second = { ...debt, id: 2, name: "Phone", startMonth: "2026-03", termMonths: 5 };
  assert.deepEqual(debtFreeMilestone([debt, second], "2026-01"), { month: "2026-07", name: "Phone" });
  assert.deepEqual(debtFreeMilestone([{ ...debt, kind: "onetime", startMonth: "2025-01" }], "2026-12"), { month: "2026-12", name: "Laptop" });
  assert.equal(debtFreeMilestone([{ ...debt, paidMonths: debt.termMonths }], "2026-01"), null);
});

test("an unpaid final installment remains due even when prior rates exceed the original amount", () => {
  const plan = { ...debt, totalAmount: 450.60, monthlyRate: 90.13, termMonths: 6, paidMonths: 5, startMonth: "2026-07" };
  assert.equal(remainingBalance(plan), 90.13);
  assert.equal(monthlyDebtCommitment(plan, "2026-12"), 90.13);
  assert.equal(monthlyDebtLeftToPay(plan, "2026-12"), 90.13);
  assert.equal(buildSchedule(plan)[5].leftToPay, 90.13);
  assert.equal(remainingBalance({ ...plan, paidMonths: 6 }), 0);
  assert.equal(monthlyDebtLeftToPay({ ...plan, paidMonths: 6 }, "2026-12"), 0);
});
