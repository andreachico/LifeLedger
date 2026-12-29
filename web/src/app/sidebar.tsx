"use client";

// Left navigation. A dark, serif-branded rail grouping the workspace views under
// "Finance Overview", "Year Overview" and "Habits", with the Dashboard pinned at
// the top and the signed-in user at the bottom. The active route is highlighted
// with the amber/terracotta accent.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { changePassword, logout } from "@/lib/api";
import { passwordProblem } from "@/lib/password";
import type { User } from "@/lib/types";

type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
};

type NavGroup = {
  title: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Finance Overview",
    items: [
      {
        href: "/budget",
        label: "Budget Sheet",
        icon: (
          <>
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="5" />
            <circle cx="12" cy="12" r="1" />
          </>
        ),
      },
      {
        href: "/variable-expense",
        label: "Variable Expense",
        icon: (
          <>
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <line x1="2" y1="10" x2="22" y2="10" />
          </>
        ),
      },
      {
        href: "/income",
        label: "Income",
        icon: (
          <>
            <line x1="12" y1="19" x2="12" y2="5" />
            <polyline points="5 12 12 5 19 12" />
          </>
        ),
      },
      {
        href: "/savings",
        label: "Savings",
        icon: (
          <>
            <path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5Z" />
            <line x1="16" y1="10" x2="16" y2="10" />
          </>
        ),
      },
      {
        href: "/travel",
        label: "Travel",
        icon: (
          <>
            <rect x="3" y="7" width="18" height="13" rx="2" />
            <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            <line x1="12" y1="11" x2="12" y2="16" />
          </>
        ),
      },
      {
        href: "/investments",
        label: "Investments",
        icon: (
          <>
            <line x1="3" y1="3" x2="3" y2="21" />
            <line x1="3" y1="21" x2="21" y2="21" />
            <polyline points="7 14 11 10 14 13 20 7" />
            <polyline points="20 11 20 7 16 7" />
          </>
        ),
      },
      {
        href: "/debts",
        label: "Debts",
        icon: (
          <>
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <line x1="2" y1="10" x2="22" y2="10" />
            <line x1="6" y1="15" x2="10" y2="15" />
          </>
        ),
      },
    ],
  },
  {
    title: "Year Overview",
    items: [
      {
        href: "/year",
        label: "Year at a Glance",
        icon: (
          <>
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </>
        ),
      },
    ],
  },
  {
    title: "Habits",
    items: [
      {
        href: "/habits",
        label: "Habit Tracker",
        icon: (
          <>
            <circle cx="12" cy="12" r="10" />
            <path d="m9 12 2 2 4-4" />
          </>
        ),
      },
    ],
  },
];

// Shared classes for a nav link, highlighting the active route with the
// terracotta accent and dimming the rest against the dark rail.
function navClass(active: boolean): string {
  return `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
    active
      ? "bg-[#c06a3e] text-white shadow-sm shadow-black/20"
      : "text-amber-50/65 hover:bg-white/5 hover:text-amber-50"
  }`;
}

function NavIcon({ children }: { children: React.ReactNode }) {
  return (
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
      {children}
    </svg>
  );
}

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto bg-[#1b241f] p-4 text-amber-50 sm:flex">
      {/* Brand */}
      <div className="my-3 flex items-center gap-3 px-2 pb-5 pt-1">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#c06a3e] text-white shadow-md shadow-black/30">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5"
          >
            <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
            <polyline points="16 7 22 7 22 13" />
          </svg>
        </span>
        <span className="flex flex-col leading-tight">
          <span className="font-serif text-xl font-semibold tracking-tight text-amber-50">
            LifeLedger
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100/40">
            Money · Habits · Year
          </span>
        </span>
      </div>

      {/* Workspace */}
      <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-amber-100/35">
        Workspace
      </div>
      <nav className="flex flex-col gap-5">
        <Link
          href="/overview"
          prefetch={true}
          aria-current={pathname === "/overview" ? "page" : undefined}
          className={navClass(pathname === "/overview")}
        >
          <NavIcon>
            <rect x="3" y="3" width="7" height="9" rx="1" />
            <rect x="14" y="3" width="7" height="5" rx="1" />
            <rect x="14" y="12" width="7" height="9" rx="1" />
            <rect x="3" y="16" width="7" height="5" rx="1" />
          </NavIcon>
          Dashboard
        </Link>
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="flex flex-col gap-1">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-amber-100/35">
              {group.title}
            </div>
            {group.items.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  aria-current={active ? "page" : undefined}
                  className={navClass(active)}
                >
                  <NavIcon>{item.icon}</NavIcon>
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <UserMenu />
    </aside>
  );
}

// UserMenu sits at the bottom of the sidebar. It shows who's signed in and lets
// them log out, which clears the session cookie and returns to the login page.
function UserMenu() {
  const router = useRouter();
  const settingsRef = useRef<HTMLDivElement>(null);
  const [user, setUser] = useState<User | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const [changeBusy, setChangeBusy] = useState(false);
  const [changeError, setChangeError] = useState("");
  const [changeSuccess, setChangeSuccess] = useState("");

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
    if (!settingsOpen) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!settingsRef.current?.contains(event.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettingsOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [settingsOpen]);

  async function handleLogout() {
    try {
      await logout();
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault();
    setChangeError("");
    setChangeSuccess("");
    const weak = passwordProblem(newPassword);
    if (weak) {
      setChangeError(weak);
      return;
    }
    if (newPassword !== repeatPassword) {
      setChangeError("Passwords do not match");
      return;
    }
    setChangeBusy(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setRepeatPassword("");
      setChangeSuccess("Password changed. Other signed-in sessions have been signed out.");
    } catch (err) {
      setChangeError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setChangeBusy(false);
    }
  }

  return (
    <div className="mt-auto border-t border-white/10 pt-3">
      <div className="group flex items-center gap-3 px-2 py-1">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#d4a24a] text-xs font-semibold uppercase text-[#1b241f]">
          {user ? initials(user) : "··"}
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-medium text-amber-50">
            {user ? fullName(user) : "…"}
          </span>
          <span className="text-[11px] text-amber-100/40">Signed in</span>
        </span>
        <button
          type="button"
          onClick={handleLogout}
          title="Sign out"
          aria-label="Sign out"
          className="ml-auto rounded-lg p-2 text-amber-50/60 hover:bg-white/5 hover:text-amber-50"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </div>
      <div ref={settingsRef} className="relative mt-2">
        <button
          type="button"
          onClick={() => setSettingsOpen((open) => !open)}
          aria-label="Settings"
          aria-expanded={settingsOpen}
          aria-controls="settings-menu"
          className={`flex h-10 w-full items-center gap-3 rounded-xl border px-3 text-sm font-medium transition ${
            settingsOpen
              ? "border-white/10 bg-white/10 text-amber-50"
              : "border-white/5 bg-white/[0.03] text-amber-50/70 hover:bg-white/[0.07] hover:text-amber-50"
          }`}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 1 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" />
          </svg>
          Settings
          <svg
            className={`ml-auto h-4 w-4 transition-transform ${settingsOpen ? "rotate-180" : ""}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        {settingsOpen && (
          <div
            id="settings-menu"
            className="absolute bottom-full left-0 z-30 mb-2 w-full rounded-xl border border-white/10 bg-[#26332b] p-1.5 shadow-xl shadow-black/30"
          >
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setChangeError("");
                setChangeSuccess("");
                setChangeOpen(true);
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-amber-50/85 transition hover:bg-white/5 hover:text-amber-50"
            >
              <NavIcon>
                <rect x="4" y="10" width="16" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
              </NavIcon>
              Change password
            </button>
            <Link
              href="/backup"
              onClick={() => setSettingsOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-amber-50/85 transition hover:bg-white/5 hover:text-amber-50"
            >
              <NavIcon>
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </NavIcon>
              Backup &amp; Restore
            </Link>
          </div>
        )}
      </div>
      {changeOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-zinc-900/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !changeBusy) setChangeOpen(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-password-title"
            onSubmit={handleChangePassword}
            className="w-full max-w-md rounded-2xl border border-amber-900/10 bg-white p-6 text-zinc-900 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="change-password-title" className="font-serif text-2xl font-semibold">Change password</h2>
                <p className="mt-1 text-sm text-amber-900/55">Confirm your current password to continue.</p>
              </div>
              <button
                type="button"
                onClick={() => setChangeOpen(false)}
                disabled={changeBusy}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900/50 hover:bg-amber-900/5 disabled:opacity-50"
              >
                ×
              </button>
            </div>
            {changeSuccess ? (
              <div className="mt-5 rounded-xl border border-emerald-800/15 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
                {changeSuccess}
              </div>
            ) : (
              <div className="mt-5 grid gap-4">
                <label className="grid gap-1.5 text-sm font-medium">
                  Current password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    required
                    className="h-10 rounded-lg border border-amber-900/15 px-3 font-normal focus:border-amber-700 focus:outline-none"
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  New password
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    minLength={8}
                    required
                    className="h-10 rounded-lg border border-amber-900/15 px-3 font-normal focus:border-amber-700 focus:outline-none"
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Repeat new password
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={repeatPassword}
                    onChange={(event) => setRepeatPassword(event.target.value)}
                    minLength={8}
                    required
                    className="h-10 rounded-lg border border-amber-900/15 px-3 font-normal focus:border-amber-700 focus:outline-none"
                  />
                </label>
                <p className="text-xs text-amber-900/55">Use 8–72 bytes, including uppercase, lowercase, a number, and a symbol.</p>
                {changeError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{changeError}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setChangeOpen(false)} disabled={changeBusy} className="h-10 rounded-lg border border-amber-900/15 px-4 text-sm font-medium text-zinc-700 hover:bg-amber-50 disabled:opacity-50">
                    Cancel
                  </button>
                  <button type="submit" disabled={changeBusy} className="h-10 rounded-lg bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                    {changeBusy ? "Updating…" : "Update password"}
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}

// fullName prefers the person's name, falling back to the username for accounts
// created before names were collected.
function fullName(user: User): string {
  const name = `${user.firstName} ${user.lastName}`.trim();
  return name || user.username;
}

// initials builds a two-letter avatar label from the name, or the username.
function initials(user: User): string {
  const first = user.firstName.trim();
  const last = user.lastName.trim();
  if (first || last) {
    return `${first.charAt(0)}${last.charAt(0)}` || first.slice(0, 2);
  }
  return user.username.slice(0, 2);
}
