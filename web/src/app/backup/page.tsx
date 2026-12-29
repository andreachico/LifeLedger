"use client";

import { useState } from "react";
import {
  backupFileName,
  createAccountBackup,
  parseAccountBackup,
  restoreAccountBackup,
  type AccountBackup,
  type BackupProgress,
} from "@/lib/backup";

const now = new Date();
const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

function countBackupRecords(backup: AccountBackup): number {
  return (
    backup.expenses.length +
    backup.income.length +
    backup.budgetPlans.length +
    backup.savingsFunds.length +
    backup.savings.length +
    backup.investmentHoldings.length +
    backup.investmentSales.length +
    backup.debts.length +
    backup.habits.length +
    backup.userDocs.length
  );
}

export default function BackupPage() {
  const [fromMonth, setFromMonth] = useState("2000-01");
  const [toMonth, setToMonth] = useState(currentMonth);
  const [exporting, setExporting] = useState(false);
  const [backup, setBackup] = useState<AccountBackup | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleExport() {
    setError("");
    setSuccess("");
    setExporting(true);
    try {
      const data = await createAccountBackup(fromMonth, toMonth);
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = backupFileName(data.account.username);
      anchor.click();
      URL.revokeObjectURL(url);
      setSuccess(
        `Downloaded backup for ${data.account.username}: ${countBackupRecords(data)} records. Keep this file somewhere safe.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the backup.");
    } finally {
      setExporting(false);
    }
  }

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    setError("");
    setSuccess("");
    setBackup(null);
    setConfirmed(false);
    setProgress(null);
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) {
      setError("The selected file is larger than 100 MB.");
      return;
    }
    try {
      setBackup(parseAccountBackup(JSON.parse(await file.text()) as unknown));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read this backup file.");
    }
  }

  async function handleRestore() {
    if (!backup || !confirmed) return;
    setError("");
    setSuccess("");
    setProgress(null);
    setRestoring(true);
    let progressed = false;
    try {
      await restoreAccountBackup(backup, (nextProgress) => {
        progressed = true;
        setProgress(nextProgress);
      });
      setSuccess("Restore completed. Review the data in the app before stopping the old in-memory server.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not restore the backup.";
      setError(
        progressed
          ? `${message} The restore may be incomplete. Keep the original backup file and do not retry into this account.`
          : message,
      );
    } finally {
      setRestoring(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl p-4 sm:p-8">
      <header className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800/60">
          Account tools
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-[#2c2420]">
          Data backup &amp; restore
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-amber-950/65">
          Export a private JSON copy of your data in this browser, then restore
          it into a new empty account. Passwords and session credentials are
          never included.
        </p>
      </header>

      <div className="grid gap-5">
        <section className="rounded-2xl border border-amber-900/10 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800" aria-hidden="true">
              ↓
            </span>
            <div>
              <h2 className="font-serif text-xl font-semibold">Create a backup</h2>
              <p className="mt-1 text-sm leading-6 text-amber-950/60">
                Includes expenses, budgets, income, savings, investments, debts,
                habits, and saved travel/year documents. Income is fetched one
                month at a time, so select a range that covers all of your
                history.
              </p>
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="grid gap-1.5 text-sm font-medium">
              First income month
              <input
                type="month"
                value={fromMonth}
                onChange={(event) => setFromMonth(event.target.value)}
                className="h-10 rounded-lg border border-amber-900/15 px-3 font-normal"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Last income month
              <input
                type="month"
                value={toMonth}
                onChange={(event) => setToMonth(event.target.value)}
                className="h-10 rounded-lg border border-amber-900/15 px-3 font-normal"
              />
            </label>
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="h-10 rounded-lg bg-emerald-800 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {exporting ? "Preparing backup…" : "Download backup"}
            </button>
          </div>
          {exporting && (
            <p className="mt-3 text-xs text-amber-950/55" role="status">
              Reading data from the signed-in account. Keep this page open.
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-amber-900/10 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-900" aria-hidden="true">
              ↑
            </span>
            <div>
              <h2 className="font-serif text-xl font-semibold">Restore a backup</h2>
              <p className="mt-1 text-sm leading-6 text-amber-950/60">
                Register and sign in to a new account with the same username,
                email, and name first. Restore refuses to write if it finds
                existing account data; it does not merge or overwrite.
              </p>
            </div>
          </div>
          <label className="mt-5 grid gap-1.5 text-sm font-medium">
            Backup JSON file
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleFile}
              disabled={restoring}
              className="block w-full rounded-lg border border-amber-900/15 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-amber-50 file:px-3 file:py-1.5 file:font-medium file:text-amber-950"
            />
          </label>

          {backup && (
            <div className="mt-4 rounded-xl bg-[#f7f5ef] p-4">
              <p className="text-sm font-semibold">
                Backup for {backup.account.firstName} {backup.account.lastName} ({backup.account.username})
              </p>
              <p className="mt-1 text-xs leading-5 text-amber-950/60">
                {countBackupRecords(backup)} records · income range {backup.incomeRange.fromMonth} to {backup.incomeRange.toMonth} · created {new Date(backup.createdAt).toLocaleString()}
              </p>
              <label className="mt-3 flex items-start gap-2 text-sm leading-5">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  disabled={restoring}
                  className="mt-1 accent-emerald-800"
                />
                <span>
                  I am signed in to the matching newly registered account, and
                  I understand this restore is intended for an empty account.
                </span>
              </label>
              <button
                type="button"
                onClick={handleRestore}
                disabled={!confirmed || restoring}
                className="mt-4 h-10 rounded-lg bg-emerald-800 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {restoring ? "Restoring…" : "Restore backup"}
              </button>
              {progress && (
                <div className="mt-4" role="status" aria-live="polite">
                  <div className="mb-1 flex justify-between text-xs text-amber-950/60">
                    <span>{progress.message}</span>
                    <span>{progress.completed}/{progress.total}</span>
                  </div>
                  <progress
                    className="h-2 w-full accent-emerald-800"
                    max={progress.total}
                    value={progress.completed}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="rounded-xl border border-amber-800/15 bg-amber-50/70 px-4 py-3 text-sm leading-6 text-amber-950/75">
          Keep the downloaded file safe and private. Do not stop or restart the
          old in-memory server until you have restored the backup and verified
          the new account.
        </aside>

        {error && (
          <p role="alert" className="rounded-xl border border-red-800/15 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="rounded-xl border border-emerald-800/15 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {success}
          </p>
        )}
      </div>
    </main>
  );
}
