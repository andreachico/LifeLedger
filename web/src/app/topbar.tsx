"use client";

// Top bar with route breadcrumbs, month selection, and due-date notifications.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getBudgetPlan, getDebts } from "@/lib/api";
import { notificationsForWindow, notificationWindow, type DueNotification } from "./due-notifications";
import type { BudgetPlan, User } from "@/lib/types";

// Human-readable labels for each route segment. Segments without an entry fall
// back to a title-cased version of the segment itself (e.g. an unknown slug).
const SEGMENT_LABELS: Record<string, string> = {
  budget: "Budget Sheet",
  income: "Income",
  savings: "Savings",
  travel: "Travel",
  investments: "Investments",
  debts: "Debts",
  year: "Year at a Glance",
  habits: "Habit Tracker",
  backup: "Data Backup & Restore",
};

type Crumb = { label: string; href: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const currency = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

function titleCase(segment: string): string {
  return segment
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function monthLabelText(month: string) {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

function userInitials(user: User): string {
  const first = user.firstName.trim();
  const last = user.lastName.trim();
  if (first || last) {
    return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  }
  return user.username.slice(0, 2).toUpperCase();
}

function buildCrumbs(pathname: string): Crumb[] {
  const segments = pathname.split("/").filter(Boolean);

  // "/overview" is the Workspace dashboard itself — the "Workspace" root link
  // already represents it, so there's no extra crumb to add.
  if (segments.length === 0 || pathname === "/overview") {
    // The root route ("/") is the Variable Expense overview.
    return segments.length === 0 ? [{ label: "Overview", href: "/" }] : [];
  }

  let href = "";
  return segments.map((segment) => {
    href += `/${segment}`;
    const label = SEGMENT_LABELS[segment] ?? titleCase(segment);
    return { label, href };
  });
}

export default function TopBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const crumbs = buildCrumbs(pathname);

  const financeRoutes = new Set([
    "budget",
    "variable-expense",
    "income",
    "savings",
    "travel",
    "investments",
    "debts",
  ]);
  const firstSegment = pathname.split("/").filter(Boolean)[0];
  const monthParam = searchParams.get("month");

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const activeMonth = monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? monthParam : currentMonth;

  const monthLabel = monthLabelText(activeMonth);

  const router = useRouter();
  const monthRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => {
    const [year] = activeMonth.split("-").map(Number);
    return year;
  });
  const [dueSoon, setDueSoon] = useState<DueNotification[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationsError, setNotificationsError] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: User | null) => {
        if (active) setUser(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!monthOpen && !notificationsOpen) return;
    const outside = (event: MouseEvent) => {
      if (monthOpen && monthRef.current && !monthRef.current.contains(event.target as Node)) setMonthOpen(false);
      if (notificationsOpen && notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) setNotificationsOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMonthOpen(false);
        setNotificationsOpen(false);
      }
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [monthOpen, notificationsOpen]);

  useEffect(() => {
    let active = true;
    const window = notificationWindow(new Date());
    Promise.all([
      Promise.allSettled(window.months.map((month) => getBudgetPlan(month))),
      Promise.allSettled([getDebts()]),
    ]).then(([plans, [debts]]) => {
      if (!active) return;
      const availablePlans: Record<string, BudgetPlan> = {};
      plans.forEach((plan, index) => {
        if (plan.status === "fulfilled") availablePlans[window.months[index]] = plan.value ?? {};
      });
      setDueSoon(notificationsForWindow(
        availablePlans,
        debts.status === "fulfilled" ? debts.value : [],
        window,
      ));
      setNotificationsError(plans.some((plan) => plan.status === "rejected") || debts.status === "rejected");
      setNotificationsLoading(false);
    });
    return () => { active = false; };
  }, [activeMonth, pathname, notificationsOpen]);

  function selectMonth(year: number, month: number) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}`;
    const params = new URLSearchParams(searchParams.toString());
    params.set("month", key);
    router.push(`${pathname}?${params.toString()}`);
    setMonthOpen(false);
  }

  return (
    <header className="flex h-20 items-center justify-between border-b border-amber-900/15 bg-[#fdfcf8] px-8">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm">
        <Link
          href="/overview"
          className="flex items-center gap-2 text-amber-900/55 hover:text-amber-900"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 11l9-8 9 8" />
            <path d="M5 10v10h14V10" />
            <path d="M9 20v-6h6v6" />
          </svg>
          <span>Workspace</span>
        </Link>

        {firstSegment && (
          <>
            <span className="text-amber-900/25">›</span>
            {financeRoutes.has(firstSegment) ? (
              <span className="text-amber-900/55">Finance overview</span>
            ) : (
              <span className="text-amber-900/55">
                {firstSegment === "year"
                  ? "Year overview"
                  : firstSegment === "habits"
                  ? "Habits"
                  : titleCase(firstSegment)}
              </span>
            )}
          </>
        )}

        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <span key={crumb.href} className="flex items-center gap-3">
              <span className="text-amber-900/25">›</span>
              {isLast ? (
                <span
                  aria-current="page"
                  className="rounded-md bg-[#E5F1EA] px-2.5 py-1.5 font-medium text-[#2F625B]"
                >
                  {crumb.label}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className="text-amber-900/55 hover:text-amber-900"
                >
                  {crumb.label}
                </Link>
              )}
            </span>
          );
        })}
      </nav>

      <div className="flex items-center gap-5">
        <span className="hidden font-serif text-sm italic text-amber-900/55 lg:block">
          A little clarity goes a long way.
        </span>

        <div className="relative" ref={monthRef}>
          <button
            type="button"
            onClick={() => {
              const [year] = activeMonth.split("-").map(Number);
              setViewYear(year);
              setMonthOpen((open) => !open);
              setNotificationsOpen(false);
            }}
            className="flex h-9 items-center gap-2 rounded-lg border border-amber-900/20 bg-white px-3 text-xs text-zinc-900 shadow-sm hover:bg-amber-50"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span className="font-medium">{monthLabel}</span>
          </button>

          {monthOpen && (
            <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-amber-900/15 bg-white p-4 shadow-xl">
              <div className="mb-3 flex items-center justify-between">
                <button type="button" onClick={() => setViewYear((year) => year - 1)} aria-label="Previous year" className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900/70 hover:bg-amber-900/5">‹</button>
                <span className="text-sm font-semibold text-zinc-900">{viewYear}</span>
                <button type="button" onClick={() => setViewYear((year) => year + 1)} aria-label="Next year" className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900/70 hover:bg-amber-900/5">›</button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {MONTHS.map((label, index) => {
                  const [selectedYear, selectedMonth] = activeMonth.split("-").map(Number);
                  const selected = viewYear === selectedYear && index === selectedMonth - 1;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => selectMonth(viewYear, index)}
                      className={`flex h-9 items-center justify-center rounded-lg text-sm transition-colors ${selected ? "bg-linear-to-br from-amber-800 to-amber-600 font-semibold text-white" : "text-zinc-700 hover:bg-amber-900/5"}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="relative" ref={notificationsRef}>
          <button
            type="button"
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
            className="flex h-9 w-9 items-center justify-center rounded-full text-amber-900/70 hover:bg-amber-900/5 hover:text-amber-900"
            onClick={() => {
              setMonthOpen(false);
              if (!notificationsOpen) setNotificationsLoading(true);
              setNotificationsOpen((prev) => !prev);
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
            </svg>
            {dueSoon.length > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c06a3e] px-1 text-[10px] font-bold text-white">
                {dueSoon.length}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 top-full z-50 mt-2 w-[min(19rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-amber-900/20 bg-white text-xs shadow-xl">
              <div className="border-b border-amber-900/15 px-4 py-3">
                <h3 className="font-serif text-lg text-zinc-900">Due soon</h3>
                <p className="mt-1 text-xs text-amber-900/60">Unpaid payments due in the next 7 days, including today</p>
              </div>

              <div className="flex max-h-80 flex-col overflow-y-auto">
                {notificationsError && <p role="alert" className="px-4 pt-3 text-xs text-red-700">Some due dates could not be loaded. Reopen notifications to retry.</p>}
                <div className="flex flex-col divide-y divide-amber-900/10">
                  {notificationsLoading ? (
                    <p role="status" className="px-4 py-6 text-center text-zinc-500">Loading due dates…</p>
                  ) : dueSoon.length === 0 ? (
                    <p className="px-4 py-6 text-center text-zinc-500">{notificationsError ? "Due dates may be unavailable." : "No unpaid payments due in the next 7 days."}</p>
                  ) : (
                    dueSoon.map((item) => (
                      <div key={item.id} className="flex items-center justify-between px-4 py-3 text-zinc-900">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{item.name}</p>
                          <p className="mt-1 text-xs text-amber-900/55">Due {new Date(`${item.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
                        </div>
                        <p className="ml-3 whitespace-nowrap font-mono text-sm font-semibold tabular-nums">{currency.format(item.amount)}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#d4a24a] text-xs font-bold text-[#1b241f]">
          {user ? userInitials(user) : "··"}
        </span>
      </div>
    </header>
  );
}
