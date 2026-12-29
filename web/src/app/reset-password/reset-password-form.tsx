"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { resetPassword } from "@/lib/api";
import { passwordProblem } from "@/lib/password";

export default function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (token) window.history.replaceState({}, "", window.location.pathname);
  }, [token]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const weak = passwordProblem(password);
    if (weak) {
      setError(weak);
      return;
    }
    if (password !== repeatPassword) {
      setError("Passwords do not match");
      return;
    }
    if (!token) {
      setError("This reset link is invalid or expired. Request a new one.");
      return;
    }

    setBusy(true);
    try {
      await resetPassword(token, password);
      router.replace("/overview");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
      setBusy(false);
    }
  }

  const fieldClass =
    "w-full rounded-xl border border-amber-900/15 bg-amber-50/40 px-3.5 py-2.5 text-sm text-zinc-900 shadow-sm placeholder:text-amber-900/30 focus:border-amber-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/20";

  return (
    <main className="flex min-h-screen w-full flex-1 items-center justify-center bg-linear-to-br from-amber-50 via-white to-amber-100/60 px-4 py-10">
      <section className="w-full max-w-sm rounded-3xl border border-amber-900/10 bg-white/90 p-6 shadow-xl shadow-amber-900/5 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Choose a new password</h1>
        <p className="mt-1 text-sm text-amber-900/60">Your other signed-in sessions will be signed out.</p>

        {!token ? (
          <div className="mt-5 rounded-xl border border-red-900/10 bg-red-50 px-4 py-3 text-sm text-red-700">
            This reset link is missing or invalid. Request a new link to continue.
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-zinc-700">New password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
                className={fieldClass}
              />
              <span className="text-xs text-amber-900/55">8–72 bytes, including uppercase, lowercase, a number, and a symbol.</span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-zinc-700">Repeat new password</span>
              <input
                type="password"
                value={repeatPassword}
                onChange={(event) => setRepeatPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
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
              {busy ? "Updating…" : "Reset password"}
            </button>
          </form>
        )}

        {(!token || /invalid|expired/i.test(error)) && (
          <Link href="/forgot-password" className="mt-4 block text-center text-sm font-medium text-emerald-800 underline-offset-4 hover:underline">
            Request another reset link
          </Link>
        )}
        <Link href="/login" className="mt-5 block text-center text-sm font-medium text-emerald-800 underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </section>
    </main>
  );
}
