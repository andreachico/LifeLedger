"use client";

import Link from "next/link";
import { useState } from "react";
import { requestPasswordReset } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await requestPasswordReset(email);
      setMessage(response.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request a reset link.");
    } finally {
      setBusy(false);
    }
  }

  const fieldClass =
    "w-full rounded-xl border border-amber-900/15 bg-amber-50/40 px-3.5 py-2.5 text-sm text-zinc-900 shadow-sm placeholder:text-amber-900/30 focus:border-amber-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/20";

  return (
    <main className="flex min-h-screen w-full flex-1 items-center justify-center bg-linear-to-br from-amber-50 via-white to-amber-100/60 px-4 py-10">
      <section className="w-full max-w-sm rounded-3xl border border-amber-900/10 bg-white/90 p-6 shadow-xl shadow-amber-900/5 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Reset your password</h1>
        <p className="mt-1 text-sm text-amber-900/60">
          Enter your account email and we’ll send a one-time reset link if it matches an account.
        </p>

        {message ? (
          <div className="mt-5 rounded-xl border border-emerald-800/15 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
            {message}
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-zinc-700">Email</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
                className={fieldClass}
              />
            </label>
            {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#28766a] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#23685e] disabled:opacity-60"
            >
              {busy ? "Sending…" : "Send reset link"}
            </button>
          </form>
        )}

        <Link href="/login" className="mt-5 block text-center text-sm font-medium text-emerald-800 underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </section>
    </main>
  );
}
