"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { BudgetPlan, Debt, Expense } from "@/lib/types";
import {
  getBudgetPlan,
  getBudgetTypeOptions,
  getDebts,
  getIncome,
  getInvestmentHoldings,
  getSavingsFunds,
  getUserDoc,
  deleteBudgetEntry,
  saveBudgetPlan,
  saveBudgetTypeOptions,
  type BudgetTypeOption,
} from "@/lib/api";
import SpendingCharts, { type OverviewBucket } from "../spending-charts";
import BudgetDropdown from "../budget-dropdown";
import ConfirmDialog from "../confirm-dialog";
import DatePicker from "../date-picker";
import { iconColor } from "../category-icons";
import { availableCreditDebts, installmentOptionLabel, installmentRowFields } from "./installment-options";

const currency = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});

// Render a stored amount string as formatted currency, or an em dash when empty.
// Amounts are read-only in the table and edited through the row modal.
const displayAmount = (v?: string) =>
  v != null && v !== "" && !Number.isNaN(Number(v))
    ? currency.format(Number(v))
    : "—";

// Format a "YYYY-MM" month key for display, e.g. "October" or "October 2026".
function monthLabel(month: string, opts: Intl.DateTimeFormatOptions): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleString("en-US", opts);
}

// Shift a "YYYY-MM" month key by a number of months.
function addMonths(month: string, delta: number): string {
  const [year, m] = month.split("-").map(Number);
  const d = new Date(year, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// Preset icons a user can attach to a variable-expense category. Each entry's
// `id` is stored on the type option; `paths` is the inner SVG of a 24×24,
// stroke-based (feather-style) icon. Keep this list in sync with CategoryIcon.
const CATEGORY_ICONS: { id: string; label: string; paths: React.ReactNode }[] = [
  {
    id: "cart",
    label: "Groceries",
    paths: (
      <>
        <circle cx="9" cy="21" r="1" />
        <circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
      </>
    ),
  },
  {
    id: "food",
    label: "Dining",
    paths: (
      <>
        <path d="M8 2v7" />
        <path d="M5 2v7a3 3 0 0 0 6 0V2" />
        <path d="M8 9v13" />
        <path d="M17 2c-1.5 0-3 1.5-3 5v4h3" />
        <path d="M17 2v20" />
      </>
    ),
  },
  {
    id: "car",
    label: "Transport",
    paths: (
      <>
        <path d="M5 17h14" />
        <path d="M6 17l1.5-5h9L18 17" />
        <circle cx="7.5" cy="17.5" r="1.5" />
        <circle cx="16.5" cy="17.5" r="1.5" />
      </>
    ),
  },
  {
    id: "home",
    label: "Home",
    paths: (
      <>
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </>
    ),
  },
  {
    id: "health",
    label: "Health",
    paths: (
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    ),
  },
  {
    id: "gift",
    label: "Gifts",
    paths: (
      <>
        <polyline points="20 12 20 22 4 22 4 12" />
        <rect x="2" y="7" width="20" height="5" />
        <line x1="12" y1="22" x2="12" y2="7" />
        <path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" />
        <path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" />
      </>
    ),
  },
  {
    id: "fun",
    label: "Entertainment",
    paths: (
      <>
        <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18" />
        <line x1="7" y1="2" x2="7" y2="22" />
        <line x1="17" y1="2" x2="17" y2="22" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <line x1="2" y1="7" x2="7" y2="7" />
        <line x1="2" y1="17" x2="7" y2="17" />
        <line x1="17" y1="17" x2="22" y2="17" />
        <line x1="17" y1="7" x2="22" y2="7" />
      </>
    ),
  },
  {
    id: "shopping",
    label: "Shopping",
    paths: (
      <>
        <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
        <line x1="3" y1="6" x2="21" y2="6" />
        <path d="M16 10a4 4 0 0 1-8 0" />
      </>
    ),
  },
  {
    id: "coffee",
    label: "Coffee",
    paths: (
      <>
        <path d="M18 8h1a4 4 0 0 1 0 8h-1" />
        <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" />
        <line x1="6" y1="1" x2="6" y2="4" />
        <line x1="10" y1="1" x2="10" y2="4" />
        <line x1="14" y1="1" x2="14" y2="4" />
      </>
    ),
  },
  {
    id: "travel",
    label: "Travel",
    paths: (
      <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
    ),
  },
  {
    id: "phone",
    label: "Phone",
    paths: (
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
    ),
  },
  {
    id: "wifi",
    label: "Internet",
    paths: (
      <>
        <path d="M5 12.55a11 11 0 0 1 14.08 0" />
        <path d="M1.42 9a16 16 0 0 1 21.16 0" />
        <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
        <line x1="12" y1="20" x2="12.01" y2="20" />
      </>
    ),
  },
  {
    id: "book",
    label: "Education",
    paths: (
      <>
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </>
    ),
  },
  {
    id: "music",
    label: "Music",
    paths: (
      <>
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </>
    ),
  },
  {
    id: "fitness",
    label: "Fitness",
    paths: (
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    ),
  },
  {
    id: "utilities",
    label: "Utilities",
    paths: (
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    ),
  },
  {
    id: "beauty",
    label: "Beauty",
    paths: (
      <>
        <circle cx="6" cy="6" r="3" />
        <circle cx="6" cy="18" r="3" />
        <line x1="20" y1="4" x2="8.12" y2="15.88" />
        <line x1="14.47" y1="14.48" x2="20" y2="20" />
        <line x1="8.12" y1="8.12" x2="12" y2="12" />
      </>
    ),
  },
  {
    id: "repairs",
    label: "Repairs",
    paths: (
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    ),
  },
  {
    id: "camera",
    label: "Photography",
    paths: (
      <>
        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
        <circle cx="12" cy="13" r="4" />
      </>
    ),
  },
  {
    id: "subscriptions",
    label: "Subscriptions",
    paths: (
      <>
        <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
        <line x1="1" y1="10" x2="23" y2="10" />
      </>
    ),
  },
];

// Renders a preset category icon by id, or nothing when the id is unknown/empty.
function CategoryIcon({ id, size = 16 }: { id?: string; size?: number }) {
  const icon = CATEGORY_ICONS.find((i) => i.id === id);
  if (!icon) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icon.paths}
    </svg>
  );
}

// Icon picker grid for the row modal. Each preset shows in its own pastel color
// (shared with the Variable Expense page); the chosen one is highlighted with a
// ring. `value` is the type/category the icon is attached to.
function IconPicker({
  value,
  iconForName,
  onSetIcon,
}: {
  value: string;
  iconForName?: (name: string) => string;
  onSetIcon?: (name: string, icon: string) => void;
}) {
  const disabled = value.trim() === "";
  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2">
      <span className="text-sm font-medium text-zinc-900">Icon</span>
      {disabled && (
        <span className="text-xs text-amber-900/60">
          Enter a category name first to choose an icon.
        </span>
      )}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORY_ICONS.map((icon) => {
          const selected = iconForName?.(value) === icon.id;
          return (
            <button
              key={icon.id}
              type="button"
              title={icon.label}
              aria-label={icon.label}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onSetIcon?.(value, selected ? "" : icon.id)}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-all ${iconColor(icon.id)} ${
                selected
                  ? "border-amber-600 ring-2 ring-amber-500 ring-offset-1"
                  : "border-transparent opacity-70 hover:opacity-100"
              } ${disabled ? "cursor-not-allowed opacity-40 hover:opacity-40" : ""}`}
            >
              <CategoryIcon id={icon.id} size={18} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

const cardIcon = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

// A single planned line item. `budget`/`soll` are the seed defaults; the amounts
// are editable and persisted. `due` is an optional Fälligkeitsdatum label.
type Row = {
  id: string;
  type: string;
  category: string;
  amount: string;
  due?: string;
  // For rows generated automatically from Travel destinations. These rows can
  // have their monthly amount edited, but cannot be renamed or deleted here.
  readOnly?: boolean;
  // Legacy sinking-fund destination link. Kept for plan migration compatibility,
  // but no longer exposed in the UI.
  travel?: string;
};

// Section definitions. Every section shares the Category / Budget columns; those
// with `showDue` also render a Fälligkeitsdatum column, and `showType` (default
// on) controls the Type column.
type Section = {
  id: string;
  title: string;
  showDue: boolean;
  showType?: boolean;
  rows: Row[];
};

const FIXKOSTEN: Row[] = [];

// Built-in sections; Variable Kosten is rendered separately. Other tables are
// created and named by the user and persisted in the backend plan.
const SECTIONS: Section[] = [
  { id: "fix", title: "Fixkosten", showDue: true, showType: false, rows: FIXKOSTEN },
  { id: "others", title: "Others", showDue: false, rows: [] },
  { id: "savings", title: "Savings", showDue: false, rows: [] },
  { id: "raten", title: "Credit", showDue: true, rows: [] },
];

// The built-in tables every user starts with. Variable Kosten is rendered
// separately. Only Fixkosten and Variable Kosten cannot be removed.
const DEFAULT_SECTION_IDS = new Set(["fix", "others", "savings", "raten"]);
const PROTECTED_TABLE_IDS = new Set(["fix", "variable"]);

// Variable Kosten has its own Soll / Ist layout, kept separate from the
// Type / Category / Budget sections above.
const VARIABLE_KOSTEN: Row[] = [];

// Type-options section id used to store per-category icon choices for the
// Variable Kosten table. Kept separate from the "variable" Type options so a
// category's icon never clashes with a type's icon. The Variable Expense page
// reads this same slice to render each category's icon.
const VARIABLE_CATEGORY_SECTION = "variable-category";

// User-created tables (sections). Persisted to the backend plan under a
// "table:<id>" key so they sync across devices (per month, like custom rows).
type CustomTable = {
  id: string;
  title: string;
  showDue: boolean;
  showType: boolean;
};

// Friendly titles for sections that used to ship as built-ins, so a returning
// account's existing data keeps a readable heading after those presets became
// ordinary user tables.
const LEGACY_TITLES: Record<string, string> = {
  investments: "Investments",
  savings: "Savings",
  sinking: "Sinking Funds",
  birthdays: "Birthdays",
};

// Section ids that are never user tables: the defaults plus the synthetic ones.
const RESERVED_SECTION_IDS = new Set([
  ...DEFAULT_SECTION_IDS,
  "variable",
  "meta",
  "hidden",
]);

// Decode user tables from a backend plan. Tables are stored as "table:<id>"
// markers, but any other non-reserved section that carries data (e.g. a legacy
// preset like "savings") is surfaced as a table too, so existing data keeps a
// home and migrates into the user-table system on the next save.
function extractTables(plan: BudgetPlan): CustomTable[] {
  const tables: CustomTable[] = [];
  const seen = new Set<string>();
  for (const key of Object.keys(plan)) {
    if (!key.startsWith("table:")) continue;
    const id = key.slice("table:".length);
    // A legacy "table:<id>" marker for what is now a reserved default section
    // (e.g. "savings") must not resurface as a duplicate user table.
    if (RESERVED_SECTION_IDS.has(id)) continue;
    const entry = plan[key];
    const title = entry.category.trim().toLowerCase();
    const isLegacyCredit = title === "ratenzahlungen" || title === "ratenzahlung";
    seen.add(id);
    tables.push({
      id,
      title: isLegacyCredit ? "Credit" : entry.category,
      showDue: isLegacyCredit || entry.type === "due",
      // Tables saved before this flag existed have no marker -> keep the column.
      showType: entry.due !== "notype",
    });
  }
  for (const key of Object.keys(plan)) {
    const idx = key.indexOf(":");
    if (idx === -1) continue;
    const section = key.slice(0, idx);
    if (
      section === "table" ||
      section === "override" ||
      section === "hidden" ||
      section === "paid" ||
      RESERVED_SECTION_IDS.has(section) ||
      seen.has(section)
    )
      continue;
    seen.add(section);
    tables.push({
      id: section,
      title: LEGACY_TITLES[section] ?? section,
      showDue: false,
      showType: true,
    });
  }
  return tables;
}

// Edits a user has made to a BUILT-IN section: a renamed title and/or toggled
// Type / Due columns. Persisted under an "override:<id>" plan key (like tables)
// so the change syncs across devices, per month.
type SectionOverride = { title: string; showDue: boolean; showType: boolean };

// Decode built-in section overrides from a backend plan's "override:<id>" markers.
function extractOverrides(plan: BudgetPlan): Record<string, SectionOverride> {
  const out: Record<string, SectionOverride> = {};
  for (const key of Object.keys(plan)) {
    if (!key.startsWith("override:")) continue;
    const id = key.slice("override:".length);
    const entry = plan[key];
    out[id] = {
      title: id === "raten" && /^(ratenzahlungen|ratenzahlung)$/i.test(entry.category.trim()) ? "Credit" : entry.category,
      showDue: entry.type === "due",
      showType: entry.due !== "notype",
    };
  }
  return out;
}

// Editable amounts keyed by section id then row id.
type Values = Record<string, Record<string, string>>;

function seedValues(): Values {
  const seed: Values = {};
  // Only the default sections are seeded, so a new account starts with just the
  // defaults. Existing accounts still load their other sections from the plan.
  for (const section of SECTIONS) {
    if (!DEFAULT_SECTION_IDS.has(section.id)) continue;
    seed[section.id] = Object.fromEntries(
      section.rows.map((r) => [r.id, r.amount]),
    );
  }
  seed.variable = Object.fromEntries(
    VARIABLE_KOSTEN.map((r) => [r.id, r.amount]),
  );
  // Monthly income, kept under a synthetic "meta" section so it persists with
  // the rest of the plan.
  seed.meta = { paycheck: "" };
  return seed;
}

const sumSection = (rows: Row[], amounts: Record<string, string> = {}) =>
  rows.reduce((total, r) => total + Number(amounts[r.id] || 0), 0);

// Custom (user-added) rows kept per section id. Built-in rows live in the
// hardcoded tables above; these are the ones the user adds at runtime.
type CustomRows = Record<string, Row[]>;

// Lookup of each built-in row's labels, keyed by section id then row id, plus a
// set of built-in row ids per section so we can tell custom rows apart.
const ROW_META: Record<string, Record<string, Row>> = {};
for (const section of SECTIONS) {
  ROW_META[section.id] = Object.fromEntries(section.rows.map((r) => [r.id, r]));
}
ROW_META.variable = Object.fromEntries(VARIABLE_KOSTEN.map((r) => [r.id, r]));

const BUILTIN_IDS: Record<string, Set<string>> = {};
for (const key of Object.keys(ROW_META)) {
  BUILTIN_IDS[key] = new Set(Object.keys(ROW_META[key]));
}

// Pull user-added rows out of a backend plan: any "section:row" whose row id
// isn't a built-in one (and isn't the meta/hidden section) is a custom row.
function extractCustom(plan: BudgetPlan): CustomRows {
  const custom: CustomRows = {};
  for (const key of Object.keys(plan)) {
    const idx = key.indexOf(":");
    if (idx === -1) continue;
    const section = key.slice(0, idx);
    const row = key.slice(idx + 1);
    if (
      section === "meta" ||
      section === "hidden" ||
      section === "paid" ||
      section === "table" ||
      section === "override"
    )
      continue;
    if (BUILTIN_IDS[section]?.has(row)) continue;
    const entry = plan[key];
    // Drop legacy placeholder rows that were accidentally persisted in Savings
    // as "Custom <id>". They are not user-created categories and should not be
    // shown or carried forward.
    if (
      section === "savings" &&
      /^custom-?[a-f0-9]{8}$/i.test(row) &&
      /^Custom\s+[a-f0-9]{8}$/i.test((entry.category ?? "").trim())
    ) {
      continue;
    }
    (custom[section] ??= []).push({
      id: row,
      type: entry.type,
      category: entry.category,
      amount: String(entry.amount),
      due: entry.due?.startsWith("travel:") ? "" : entry.due,
      travel: entry.due?.startsWith("travel:") ? entry.due : undefined,
      readOnly: section === "savings" && row.startsWith("travel-"),
    });
  }
  return custom;
}

// Deleted built-in rows per section, persisted as "hidden:<section>:<row>".
// The special section "table" records removed built-in tables per month.
type Hidden = Record<string, Set<string>>;

function extractHidden(plan: BudgetPlan): Hidden {
  const hidden: Hidden = {};
  for (const key of Object.keys(plan)) {
    if (!key.startsWith("hidden:")) continue;
    const rest = key.slice("hidden:".length);
    const idx = rest.indexOf(":");
    if (idx === -1) continue;
    const section = rest.slice(0, idx);
    const row = rest.slice(idx + 1);
    (hidden[section] ??= new Set()).add(row);
  }
  return hidden;
}

// Rows the user has marked as already paid, per section. Persisted per month as
// a "paid:<section>:<row>" marker, mirroring the "hidden:" scheme.
function extractPaid(plan: BudgetPlan): Hidden {
  const paid: Hidden = {};
  for (const key of Object.keys(plan)) {
    if (!key.startsWith("paid:")) continue;
    const rest = key.slice("paid:".length);
    const idx = rest.indexOf(":");
    if (idx === -1) continue;
    const section = rest.slice(0, idx);
    const row = rest.slice(idx + 1);
    (paid[section] ??= new Set()).add(row);
  }
  return paid;
}

// Flatten the editable values + custom rows into the backend's "section:row"
// map of entries. Built-in cells persist only when filled; custom rows always
// persist (so an added row survives before an amount is typed, and deletions
// drop out of the plan). Deleted built-in rows persist as "hidden:" markers.
// The paycheck lives under "meta:paycheck".
function flatten(
  values: Values,
  customRows: CustomRows,
  hidden: Hidden,
  customTables: CustomTable[],
  sectionOverrides: Record<string, SectionOverride>,
  paid: Hidden,
): BudgetPlan {
  const plan: BudgetPlan = {};
  for (const section of Object.keys(values)) {
    for (const row of Object.keys(values[section])) {
      // Custom rows are persisted below with their labels.
      if (section !== "meta" && !BUILTIN_IDS[section]?.has(row)) continue;
      if (hidden[section]?.has(row)) continue; // deleted built-in row
      const raw = values[section][row];
      if (raw === "" || raw == null) continue;
      const n = Number(raw);
      if (Number.isNaN(n)) continue;
      const meta = ROW_META[section]?.[row];
      plan[`${section}:${row}`] = {
        type: meta?.type ?? "",
        category: meta?.category ?? "",
        amount: n,
        due: meta?.due,
      };
    }
  }
  for (const section of Object.keys(customRows)) {
    for (const r of customRows[section]) {
      plan[`${section}:${r.id}`] = {
        type: r.type,
        category: r.category,
        amount: Number(values[section]?.[r.id] || 0),
        due: r.travel ?? r.due,
      };
    }
  }
  for (const section of Object.keys(hidden)) {
    for (const row of hidden[section]) {
      plan[`hidden:${section}:${row}`] = { type: "", category: "", amount: 0 };
    }
  }
  // Persist which rows are marked as already paid this month.
  for (const section of Object.keys(paid)) {
    for (const row of paid[section]) {
      plan[`paid:${section}:${row}`] = { type: "", category: "", amount: 0 };
    }
  }
  // Persist each custom table's definition so it survives reloads even when empty.
  for (const t of customTables) {
    plan[`table:${t.id}`] = {
      type: t.showDue ? "due" : "",
      category: t.title,
      amount: 0,
      due: t.showType ? "" : "notype",
    };
  }
  // Persist edits to built-in sections (renamed title / toggled columns).
  for (const id of Object.keys(sectionOverrides)) {
    const o = sectionOverrides[id];
    plan[`override:${id}`] = {
      type: o.showDue ? "due" : "",
      category: o.title,
      amount: 0,
      due: o.showType ? "" : "notype",
    };
  }
  return plan;
}

// Apply a backend plan on top of the seed defaults, keyed by "section:row".
function mergePlan(seed: Values, plan: BudgetPlan): Values {
  const merged: Values = {};
  for (const key of Object.keys(seed)) merged[key] = { ...seed[key] };
  for (const key of Object.keys(plan)) {
    if (key.startsWith("hidden:")) continue;
    if (key.startsWith("paid:")) continue;
    if (key.startsWith("table:")) continue;
    if (key.startsWith("override:")) continue;
    const idx = key.indexOf(":");
    if (idx === -1) continue;
    const section = key.slice(0, idx);
    const row = key.slice(idx + 1);
    if (!merged[section]) merged[section] = {};
    merged[section][row] = String(plan[key].amount);
  }
  return merged;
}

export default function BudgetSheet({
  month,
  expenses,
  initialPlan,
  initialOverview,
  initialError,
}: {
  month: string;
  expenses: Expense[];
  initialPlan: BudgetPlan;
  initialOverview: OverviewBucket[];
  initialError?: string;
}) {
  const router = useRouter();

  // Seed defaults merged with the plan loaded from the backend. Both the server
  // and the client start from the same props, so there's no hydration mismatch
  // and no flash of empty inputs. The component is remounted per month (keyed on
  // it in the page), so `month` is constant for this instance's lifetime.
  const [values, setValues] = useState<Values>(() =>
    mergePlan(seedValues(), initialPlan),
  );
  // User-added rows per section, reconstructed from the loaded plan.
  const [customRows, setCustomRows] = useState<CustomRows>(() =>
    extractCustom(initialPlan),
  );
  // Built-in rows the user has deleted, so they don't reappear from the seed.
  const [hidden, setHidden] = useState<Hidden>(() => extractHidden(initialPlan));
  // Rows the user has marked as already paid this month.
  const [paid, setPaid] = useState<Hidden>(() => extractPaid(initialPlan));
  // User-created tables (sections), reconstructed from the loaded plan.
  const [customTables, setCustomTables] = useState<CustomTable[]>(() =>
    extractTables(initialPlan),
  );
  // Edits to built-in sections (renamed title / toggled columns), per section id.
  const [sectionOverrides, setSectionOverrides] = useState<
    Record<string, SectionOverride>
  >(() => extractOverrides(initialPlan));

  // Personalizable Type choices, kept separately per table (section id). Each
  // section starts empty and is loaded from the backend, so choices persist per
  // account (not per browser) and new accounts start with none.
  const [typeOptions, setTypeOptions] = useState<
    Record<string, BudgetTypeOption[]>
  >({});
  const [typeOptionsLoaded, setTypeOptionsLoaded] = useState(false);
  const [typeOptionsError, setTypeOptionsError] = useState(false);
  const [typeOptionsSaveError, setTypeOptionsSaveError] = useState(false);
  useEffect(() => {
    let active = true;
    getBudgetTypeOptions()
      .then((opts) => {
        if (active) {
          setTypeOptions(opts);
          setTypeOptionsLoaded(true);
        }
      })
      .catch(() => {
        if (active) setTypeOptionsError(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!typeOptionsLoaded) return;
    void saveBudgetTypeOptions(typeOptions)
      .then(() => setTypeOptionsSaveError(false))
      .catch(() => setTypeOptionsSaveError(true));
  }, [typeOptions, typeOptionsLoaded]);

  // Backend fund/holding catalogs managed on the Savings and Investments tabs.
  // The Savings and Investments sections here offer these same names in their
  // Type dropdown, so the dashboard choices match what those tabs show.
  const [savingsFunds, setSavingsFunds] = useState<string[]>([]);
  const [investmentHoldings, setInvestmentHoldings] = useState<string[]>([]);
  const [travelDestinationOptions, setTravelDestinationOptions] = useState<
    string[]
  >([]);
  const [installmentPlans, setInstallmentPlans] = useState<Debt[]>([]);
  const [installmentsStatus, setInstallmentsStatus] = useState<"idle" | "loaded" | "error">("idle");
  useEffect(() => {
    let active = true;
    Promise.all([getSavingsFunds(), getInvestmentHoldings()])
      .then(([funds, holdings]) => {
        if (!active) return;
        setSavingsFunds(funds);
        setInvestmentHoldings(holdings);
      })
      .catch(() => {
        // Ignore load failures; dropdowns still work from used types.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getUserDoc<{ city: string; country: string }[]>("travel-destinations")
      .then((destinations) => {
        if (!active || !destinations) return;
        const options = Array.from(
          new Set(
            destinations
              .map((destination) => {
                const city = destination.city.trim();
                return city ? `${city} Vacation` : "";
              })
              .filter(Boolean),
          ),
        ).sort((a, b) => a.localeCompare(b));
        setTravelDestinationOptions(options);
      })
      .catch(() => {
        // Keep the category field as free text when destinations can't load.
      });
    return () => {
      active = false;
    };
  }, []);

  function addTypeOption(sectionId: string, value: string) {
    const t = value.trim();
    if (!t) return;
    setTypeOptions((prev) => {
      const current = prev[sectionId] ?? [];
      if (current.some((o) => o.name.toLowerCase() === t.toLowerCase())) {
        return prev;
      }
      return {
        ...prev,
        [sectionId]: [...current, { name: t, icon: "" }].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      };
    });
  }

  // Rename a saved type option in a section, keeping its icon and updating any
  // custom rows that still reference the old name so the change is consistent.
  function renameTypeOption(
    sectionId: string,
    oldName: string,
    newName: string,
  ) {
    const next = newName.trim();
    if (!next || next === oldName) return;
    setTypeOptions((prev) => {
      const current = prev[sectionId] ?? [];
      if (
        current.some(
          (o) =>
            o.name.toLowerCase() === next.toLowerCase() &&
            o.name.toLowerCase() !== oldName.toLowerCase(),
        )
      ) {
        return prev; // target name already exists
      }
      return {
        ...prev,
        [sectionId]: current
          .map((o) => (o.name === oldName ? { ...o, name: next } : o))
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    });
    setCustomRows((prev) => {
      const rows = prev[sectionId];
      if (!rows?.some((r) => r.type === oldName)) return prev;
      setEdited(true);
      return {
        ...prev,
        [sectionId]: rows.map((r) =>
          r.type === oldName ? { ...r, type: next } : r,
        ),
      };
    });
  }

  // so it does not reappear via the "types in use" fallback.
  function deleteTypeOption(sectionId: string, name: string) {
    setTypeOptions((prev) => {
      const current = prev[sectionId] ?? [];
      return { ...prev, [sectionId]: current.filter((o) => o.name !== name) };
    });
    setCustomRows((prev) => {
      const rows = prev[sectionId];
      if (!rows?.some((r) => r.type === name)) return prev;
      setEdited(true);
      return {
        ...prev,
        [sectionId]: rows.map((r) =>
          r.type === name ? { ...r, type: "" } : r,
        ),
      };
    });
  }

  // Set (or clear) the preset icon on a saved type option. If the option is not
  // saved yet (e.g. a type only used on rows), add it so the icon persists.
  function setTypeIcon(sectionId: string, name: string, icon: string) {
    const n = name.trim();
    if (!n) return;
    setTypeOptions((prev) => {
      const current = prev[sectionId] ?? [];
      if (current.some((o) => o.name === n)) {
        return {
          ...prev,
          [sectionId]: current.map((o) =>
            o.name === n ? { ...o, icon } : o,
          ),
        };
      }
      return {
        ...prev,
        [sectionId]: [...current, { name: n, icon }].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      };
    });
  }

  // Type choices offered for a section's rows: every type the user added for this
  // table, plus any type already in use on its rows (built-in or custom). This
  // way a type added on one row is selectable in all rows of that same table.
  function typesFor(sectionId: string): string[] {
    const added = (typeOptions[sectionId] ?? []).map((o) => o.name);
    const used: string[] = [];
    const builtin =
      sectionId === "variable"
        ? VARIABLE_KOSTEN
        : (SECTIONS.find((s) => s.id === sectionId)?.rows ?? []);
    for (const r of builtin) {
      if (hidden[sectionId]?.has(r.id)) continue;
      if (r.type) used.push(r.type);
    }
    for (const r of customRows[sectionId] ?? []) {
      if (r.type) used.push(r.type);
    }
    // Investments mirror the holdings catalog from the Investments tab.
    // Savings types are user-managed in this table so delete actions actually
    // remove choices instead of being re-injected from an external catalog.
    const catalog =
      sectionId === "investments"
          ? investmentHoldings
          : [];
    return Array.from(new Set([...added, ...used, ...catalog])).sort((a, b) =>
      a.localeCompare(b),
    );
  }

  // The icon chosen for a type name within a section (empty when none).
  function iconFor(sectionId: string, name: string): string {
    return (
      (typeOptions[sectionId] ?? []).find((o) => o.name === name)?.icon ?? ""
    );
  }

  // Category option pending deletion, confirmed via a modal (null = none).
  const [pendingDeleteType, setPendingDeleteType] = useState<{
    sectionId: string;
    name: string;
  } | null>(null);

  // Fixkosten and Variable Kosten are protected; other tables can be removed.
  const [pendingDeleteTable, setPendingDeleteTable] = useState<{ id: string; title: string } | null>(null);

  // Table pending a "copy to next month", confirmed via a modal (null = none).
  const [pendingCopy, setPendingCopy] = useState<{
    id: string;
    title: string;
  } | null>(null);
  // Transient status message shown after a copy-to-next-month action.
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!copyNotice) return;
    const t = setTimeout(() => setCopyNotice(null), 3500);
    return () => clearTimeout(t);
  }, [copyNotice]);

  // Section id whose "Add row" modal is currently open (null = closed).
  const [modalSection, setModalSection] = useState<string | null>(null);
  // Row currently being edited via the modal (null = not editing).
  const [editing, setEditing] = useState<{
    sectionId: string;
    rowId: string;
    isBuiltin: boolean;
    readOnly?: boolean;
    initial: { type: string; category: string; amount: string; due: string; travel?: string };
  } | null>(null);
  // Legacy Ratenzahlungen tables use the stable "raten" id; newly created
  // tables can opt in by name. Renaming a legacy table does not break it.
  function isInstallmentSection(id: string): boolean {
    if (id === "raten") return true;
    const title = customTables.find((table) => table.id === id)?.title.trim().toLowerCase();
    return title === "credit" || title === "ratenzahlungen" || title === "ratenzahlung";
  }
  const installmentModalOpen =
    (modalSection !== null && isInstallmentSection(modalSection)) ||
    (editing !== null && isInstallmentSection(editing.sectionId));
  useEffect(() => {
    if (!installmentModalOpen) return;
    let active = true;
    getDebts()
      .then((debts) => {
        if (!active) return;
        setInstallmentPlans(availableCreditDebts(debts));
        setInstallmentsStatus("loaded");
      })
      .catch(() => {
        if (active) setInstallmentsStatus("error");
      });
    return () => { active = false; };
  }, [installmentModalOpen]);

  // Add/rename-table modal state (null = closed).
  const [modalTable, setModalTable] = useState<
    | { mode: "add" }
    | { mode: "edit"; table: CustomTable }
    | {
        mode: "edit-builtin";
        id: string;
        current: { title: string; showDue: boolean; showType: boolean };
        lockColumns?: boolean;
      }
    | null
  >(null);

  // Whether this month already had a saved plan (any real entry, ignoring the
  // meta/hidden bookkeeping keys). Used so the overview bar only reflects a month
  // the user has actually saved, not the seeded default template.
  const hasInitialData = Object.keys(initialPlan).some(
    (k) =>
      !k.startsWith("meta:") &&
      !k.startsWith("hidden:") &&
      !k.startsWith("paid:") &&
      !k.startsWith("table:") &&
      !k.startsWith("override:"),
  );
  // Flips true once the user edits anything this session, so the live bar shows
  // up as soon as they start entering amounts for a fresh month.
  const [edited, setEdited] = useState(false);

  // Monthly income (salary, side-jobs, etc.) is managed on the /income page and
  // summed here as the paycheck. Reload it whenever the month changes.
  const [incomeTotal, setIncomeTotal] = useState(0);
  useEffect(() => {
    let active = true;
    getIncome(month)
      .then((items) => {
        if (active)
          setIncomeTotal(items.reduce((sum, i) => sum + i.amount, 0));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [month]);

  // Debounced save: whenever the plan changes we wait briefly, then PUT the whole
  // month's plan to the backend, so rapid typing produces a single request. The
  // first render (initial load) is skipped so we don't immediately re-save.
  const firstRender = useRef(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveBudgetPlan(
        month,
        flatten(values, customRows, hidden, customTables, sectionOverrides, paid),
      ).catch(() => {
        // Ignore transient save errors; the next edit retries.
      });
    }, 600);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [values, customRows, hidden, customTables, sectionOverrides, paid, month]);

  // Switch months: flush the current month immediately (keepalive lets the PUT
  // finish after we navigate), then move to the new month's URL. The page
  // re-renders this component with that month's data loaded server-side. Only
  // flush when the month has real data or was edited, so merely browsing past
  // months never saves the seeded default template.
  function goToMonth(delta: number) {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (hasInitialData || edited) {
      saveBudgetPlan(
        month,
        flatten(values, customRows, hidden, customTables, sectionOverrides, paid),
      ).catch(() => {});
    }
    router.push(`/budget?month=${addMonths(month, delta)}`);
  }

  function setAmount(sectionId: string, rowId: string, value: string) {
    setEdited(true);
    setValues((prev) => ({
      ...prev,
      [sectionId]: { ...(prev[sectionId] ?? {}), [rowId]: value },
    }));
  }

  function openAddRow(sectionId: string) {
    setInstallmentsStatus("idle");
    setModalSection(sectionId);
  }

  // Add a custom row to a section from the "Add row" modal. The user fills in
  // its labels/amount in the modal; every change is persisted.
  function addRow(
    sectionId: string,
    data: { type: string; category: string; amount: string; due: string; travel?: string },
  ) {
    setEdited(true);
    const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
    setCustomRows((prev) => ({
      ...prev,
      [sectionId]: [
        ...(prev[sectionId] ?? []),
        {
          id,
          type: data.type,
          category: data.category,
          amount: data.amount,
          due: data.due,
          travel: data.travel,
        },
      ],
    }));
    setValues((prev) => ({
      ...prev,
      [sectionId]: { ...(prev[sectionId] ?? {}), [id]: data.amount },
    }));
    setModalSection(null);
    setInstallmentsStatus("idle");
  }

  // Remove a row. Custom rows are dropped entirely; built-in rows are marked
  // hidden so they stay deleted across reloads. Either way its amount is cleared.
  function deleteRow(sectionId: string, rowId: string) {
    setEdited(true);
    if (BUILTIN_IDS[sectionId]?.has(rowId)) {
      setHidden((prev) => {
        const next: Hidden = { ...prev, [sectionId]: new Set(prev[sectionId]) };
        next[sectionId].add(rowId);
        return next;
      });
    } else {
      setCustomRows((prev) => ({
        ...prev,
        [sectionId]: (prev[sectionId] ?? []).filter((r) => r.id !== rowId),
      }));
    }
    setValues((prev) => {
      const next = { ...prev, [sectionId]: { ...(prev[sectionId] ?? {}) } };
      delete next[sectionId][rowId];
      return next;
    });
  }

  // Toggle a row's "paid" marker for this month.
  function togglePaid(sectionId: string, rowId: string) {
    setEdited(true);
    setPaid((prev) => {
      const next: Hidden = { ...prev, [sectionId]: new Set(prev[sectionId]) };
      if (next[sectionId].has(rowId)) next[sectionId].delete(rowId);
      else next[sectionId].add(rowId);
      return next;
    });
  }

  // Edit a custom row's labels (type / category / due).
  function editRow(sectionId: string, rowId: string, patch: Partial<Row>) {
    setEdited(true);
    setCustomRows((prev) => ({
      ...prev,
      [sectionId]: (prev[sectionId] ?? []).map((r) =>
        r.id === rowId ? { ...r, ...patch } : r,
      ),
    }));
  }

  // Open the modal pre-filled with a row's current values for editing.
  function startEdit(
    sectionId: string,
    row: Row,
    isBuiltin: boolean,
    amount: string,
  ) {
    setInstallmentsStatus("idle");
    setEditing({
      sectionId,
      rowId: row.id,
      isBuiltin,
      readOnly: row.readOnly,
      initial: {
        type: row.type,
        category: row.category,
        amount,
        due: row.due ?? "",
        travel: row.travel,
      },
    });
  }

  // Apply changes from the edit modal. Custom rows are updated in place. For a
  // built-in row, changing only the amount updates it directly; changing a label
  // converts it into a custom row (the original is hidden) so the edit persists.
  function saveEdit(data: {
    type: string;
    category: string;
    amount: string;
    due: string;
    travel?: string;
  }) {
    if (!editing) return;
    const { sectionId, rowId, isBuiltin } = editing;
    setEdited(true);
    if (isBuiltin) {
      const meta = ROW_META[sectionId]?.[rowId];
      const labelsChanged =
        !meta ||
        data.type !== (meta.type ?? "") ||
        data.category !== (meta.category ?? "") ||
        (data.due ?? "") !== (meta.due ?? "");
      if (labelsChanged) {
        const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
        setHidden((prev) => {
          const next: Hidden = {
            ...prev,
            [sectionId]: new Set(prev[sectionId]),
          };
          next[sectionId].add(rowId);
          return next;
        });
        setCustomRows((prev) => ({
          ...prev,
          [sectionId]: [
            ...(prev[sectionId] ?? []),
            {
              id,
              type: data.type,
              category: data.category,
              amount: data.amount,
              due: data.due,
              travel: data.travel,
            },
          ],
        }));
        setValues((prev) => {
          const next = { ...prev, [sectionId]: { ...(prev[sectionId] ?? {}) } };
          delete next[sectionId][rowId];
          next[sectionId][id] = data.amount;
          return next;
        });
      } else {
        setAmount(sectionId, rowId, data.amount);
      }
    } else {
      editRow(sectionId, rowId, {
        type: data.type,
        category: data.category,
        due: data.due,
        travel: data.travel,
      });
      setAmount(sectionId, rowId, data.amount);
    }
    setEditing(null);
    setInstallmentsStatus("idle");
  }

  // Create a new user table from the add-table modal.
  function addTable(data: {
    title: string;
    showDue: boolean;
    showType: boolean;
  }) {
    setEdited(true);
    const id = `table-${crypto.randomUUID().slice(0, 8)}`;
    setCustomTables((prev) => [
      ...prev,
      {
        id,
        title: data.title.trim() || "Untitled",
        showDue: data.showDue,
        showType: data.showType,
      },
    ]);
    setModalTable(null);
  }

  // The display title for a section id (built-in override or custom table).
  function sectionTitle(id: string): string {
    if (id === "variable") {
      return sectionOverrides.variable?.title ?? "Variable Kosten";
    }
    const s = SECTIONS.find((x) => x.id === id);
    if (s) return effectiveSection(s).title;
    return customTables.find((t) => t.id === id)?.title ?? id;
  }

  // Open the confirm dialog for copying a table's rows into next month.
  function requestCopy(id: string) {
    setPendingCopy({ id, title: sectionTitle(id) });
  }

  // Copy one table's rows (and its definition/overrides) into next month's plan,
  // replacing whatever that table currently holds there. The rest of next
  // month's plan is preserved. Uses the live state so unsaved edits are included.
  async function copyTableToNextMonth(id: string) {
    const nextMonth = addMonths(month, 1);
    // Copy with no paid markers (empty paid) so copied rows start unpaid.
    const full = flatten(
      values,
      customRows,
      hidden,
      customTables,
      sectionOverrides,
      {},
    );
    const belongs = (key: string) =>
      key === `table:${id}` ||
      key === `override:${id}` ||
      key === `hidden:table:${id}` ||
      key.startsWith(`${id}:`) ||
      key.startsWith(`hidden:${id}:`) ||
      key.startsWith(`paid:${id}:`);
    try {
      const existing = await getBudgetPlan(nextMonth);
      const merged: BudgetPlan = {};
      for (const key of Object.keys(existing)) {
        if (!belongs(key)) merged[key] = existing[key];
      }
      for (const key of Object.keys(full)) {
        if (belongs(key)) merged[key] = full[key];
      }
      await saveBudgetPlan(nextMonth, merged);
      setCopyNotice(
        `Copied “${sectionTitle(id)}” to ${monthLabel(nextMonth, {
          month: "long",
          year: "numeric",
        })}.`,
      );
    } catch {
      setCopyNotice("Couldn’t copy to next month. Please try again.");
    }
  }

  // Delete this month's table data. A hidden marker keeps removable built-in
  // tables from being seeded again on reload. Type options are shared across
  // months, so leave them intact for copies of the table in other months.
  function deleteTable(id: string) {
    if (PROTECTED_TABLE_IDS.has(id)) return;
    const isBuiltin = SECTIONS.some((section) => section.id === id);
    if (!isBuiltin && !customTables.some((table) => table.id === id)) return;
    setEdited(true);
    setCustomTables((prev) => prev.filter((t) => t.id !== id));
    setCustomRows((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setValues((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setHidden((prev) => {
      const next = { ...prev };
      delete next[id];
      if (isBuiltin) next.table = new Set([...(prev.table ?? []), id]);
      return next;
    });
    setPaid((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setSectionOverrides((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  // Rename / toggle columns on a user table via the edit-table modal.
  function saveTable(
    id: string,
    data: { title: string; showDue: boolean; showType: boolean },
  ) {
    setEdited(true);
    setCustomTables((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              title: data.title.trim() || t.title,
              showDue: data.showDue,
              showType: data.showType,
            }
          : t,
      ),
    );
    setModalTable(null);
  }

  // Rename / toggle columns on a BUILT-IN section via the same edit-table modal.
  // The change is stored as an override and persisted under "override:<id>".
  function saveSectionOverride(
    id: string,
    data: { title: string; showDue: boolean; showType: boolean },
  ) {
    setEdited(true);
    setSectionOverrides((prev) => ({
      ...prev,
      [id]: {
        title: data.title.trim() || prev[id]?.title || id,
        showDue: data.showDue,
        showType: data.showType,
      },
    }));
    setModalTable(null);
  }

  // A built-in section with the user's override (if any) applied.
  function effectiveSection(base: Section): Section {
    const o = sectionOverrides[base.id];
    if (!o) return {
      ...base,
      showDue: base.id === "fix" || base.id === "raten" ? true : base.showDue,
      showType: base.id === "fix" ? false : base.id === "savings" ? true : base.showType,
    };
    return {
      ...base,
      title: o.title,
      showDue: base.id === "fix" || base.id === "raten" ? true : o.showDue,
      // Fixkosten always uses due day/month instead of the Type field.
      showType:
        base.id === "fix" ? false : base.id === "savings" ? true : o.showType,
    };
  }

  // Open the edit-table modal for a built-in section, pre-filled with its
  // effective title and column settings. `lockColumns` hides the Type/Due
  // toggles for sections with a fixed layout (e.g. Variable Kosten) so only the
  // name can be changed.
  function editBuiltin(base: Section, lockColumns = false) {
    const eff = effectiveSection(base);
    setModalTable({
      mode: "edit-builtin",
      id: base.id,
      current: {
        title: eff.title,
        showDue: eff.showDue,
        showType: eff.showType !== false,
      },
      lockColumns,
    });
  }

  // Shared modal config (labels/options) for a section, used by both the add and
  // edit modals.
  function sectionConfig(sectionId: string) {
    if (sectionId === "variable") {
      return {
        title: sectionOverrides.variable?.title ?? "Variable Kosten",
        amountLabel: "Soll (€)",
        showDue: false,
        showType: false,
      };
    }
    const s = SECTIONS.find((x) => x.id === sectionId);
    if (s) {
      const o = sectionOverrides[sectionId];
      return {
        title: o?.title ?? s.title,
        amountLabel: "Budget (€)",
        showDue: sectionId === "fix" || sectionId === "raten" ? true : o?.showDue ?? s.showDue,
        // Fixkosten always uses due day/month instead of the Type field.
        showType:
          sectionId === "fix" ? false : sectionId === "savings" ? true : o ? o.showType : s.showType !== false,
      };
    }
    const t = customTables.find((x) => x.id === sectionId);
    return {
      title: t?.title ?? "Row",
      amountLabel: "Budget (€)",
      showDue: t?.showDue ?? false,
      showType: t?.showType !== false,
    };
  }

  // Total of a section's visible built-in rows plus any custom rows.
  const sectionTotal = (sectionId: string, builtinRows: Row[]) =>
    builtinRows.reduce(
      (total, r) =>
        hidden[sectionId]?.has(r.id)
          ? total
          : total + Number(values[sectionId]?.[r.id] || 0),
      0,
    ) +
    (customRows[sectionId] ?? []).reduce(
      (total, r) => total + Number(values[sectionId]?.[r.id] || 0),
      0,
    );

  const variableTotal = sectionTotal("variable", VARIABLE_KOSTEN);
  const visibleSections = SECTIONS.filter(
    (section) => PROTECTED_TABLE_IDS.has(section.id) || !hidden.table?.has(section.id),
  );

  // "Ist" (actual spending) per category for the selected month, mirroring the
  // Variable Expense page's category table. Keyed by trimmed category name.
  const istByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of expenses) {
      if (!e.date.startsWith(month)) continue;
      const name = e.category.trim();
      if (!name) continue;
      map[name] = (map[name] ?? 0) + (Number(e.amount) || 0);
    }
    return map;
  }, [expenses, month]);

  // Overall expenses = every section plus the variable costs. Rest is whatever
  // is left of the paycheck after all planned costs.
  const overallExpenses =
    visibleSections.reduce((total, s) => total + sectionTotal(s.id, s.rows), 0) +
    customTables.reduce((total, t) => total + sectionTotal(t.id, []), 0) +
    variableTotal;
  const paycheck = incomeTotal;
  const rest = paycheck - overallExpenses;

  const paidProgressRows: { id: string; sectionId: string }[] = [];
  for (const section of visibleSections) {
    for (const row of section.rows) {
      if (!hidden[section.id]?.has(row.id)) paidProgressRows.push({ id: row.id, sectionId: section.id });
    }
    for (const row of customRows[section.id] ?? []) paidProgressRows.push({ id: row.id, sectionId: section.id });
  }
  for (const table of customTables) {
    for (const row of customRows[table.id] ?? []) paidProgressRows.push({ id: row.id, sectionId: table.id });
  }
  for (const sectionId of Object.keys(customRows)) {
    if (["variable", ...SECTIONS.map((section) => section.id), ...customTables.map((table) => table.id)].includes(sectionId)) continue;
    for (const row of customRows[sectionId] ?? []) paidProgressRows.push({ id: row.id, sectionId });
  }
  const paidRowCount = paidProgressRows.filter((row) => paid[row.sectionId]?.has(row.id)).length;
  const paidSoFar = paidProgressRows
    .filter((row) => paid[row.sectionId]?.has(row.id))
    .reduce((sum, row) => sum + Number(values[row.sectionId]?.[row.id] || 0), 0);
  const billAndFundTotal = Math.max(0, overallExpenses - variableTotal);
  const stillToPay = Math.max(billAndFundTotal - paidSoFar, 0);
  const variableSpent = Object.values(istByCategory).reduce(
    (sum, amount) => sum + amount,
    0,
  );
  const variableBudgetLeft = variableTotal - variableSpent;
  const variableProgress = variableTotal > 0
    ? Math.max(0, Math.min((variableSpent / variableTotal) * 100, 100))
    : 0;
  const [today, setToday] = useState<Date | null>(null);
  useEffect(() => {
    setToday(new Date());
  }, []);
  const currentMonth = today
    ? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`
    : "";
  const daysInSelectedMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const monthProgress = today && month === currentMonth
    ? `${daysInSelectedMonth - today.getDate()} days left · Day ${today.getDate()} of ${daysInSelectedMonth}`
    : month < currentMonth ? "Past month" : month > currentMonth && currentMonth ? "Upcoming month" : "";

  // Breakdown for the "Where it went" donut: one slice per budget section.
  const whereItWent = [
    { category: sectionTitle("fix"), amount: sectionTotal("fix", FIXKOSTEN) },
    { category: sectionTitle("variable"), amount: variableTotal },
    ...visibleSections.filter((section) => section.id !== "fix").map((section) => ({
      category: sectionTitle(section.id),
      amount: sectionTotal(section.id, section.rows),
    })),
    ...customTables.map((t) => ({
      category: t.title,
      amount: sectionTotal(t.id, []),
    })),
  ];

  // Six-month overall-expenses bar chart. The last bucket is the selected month;
  // override it with the live total only when the month has saved data or the
  // user is editing it, so months never saved stay empty (no bar).
  const overview = initialOverview.map((bucket, i) =>
    i === initialOverview.length - 1 && (hasInitialData || edited)
      ? { ...bucket, total: overallExpenses }
      : bucket,
  );

  const [rowFilter, setRowFilter] = useState<"all" | "unpaid">("all");

  return (
    <main className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8 xl:px-10">
      <div className="min-w-0 flex-1">
        {initialError && (
          <div className="mb-6 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
            {initialError}
          </div>
        )}
        {typeOptionsSaveError && (
          <div role="alert" className="mb-6 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
            Could not save category icons or type options. Make another change to retry.
          </div>
        )}

        <header className="mb-7 overflow-hidden rounded-3xl px-6 py-8 text-[#f8f3e8] sm:px-9 sm:py-10 lg:px-10" style={{ backgroundImage: "linear-gradient(180deg,rgba(255,255,255,.045) 1px,transparent 1px),radial-gradient(ellipse at 86% 0%,rgba(198,151,53,.14),transparent 42%),linear-gradient(112deg,#183f2c 0%,#173b29 58%,#24291e 100%)", backgroundSize: "100% 38px,100% 100%,100% 100%" }}>
          <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-xs font-medium text-white/85 ring-1 ring-white/10">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>
                  Monthly budget
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-1">
                  <button type="button" onClick={() => goToMonth(-1)} aria-label="Previous month" className="flex h-8 w-8 items-center justify-center rounded-md text-white/80 hover:bg-white/10"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6" /></svg></button>
                  <span className="min-w-24 text-center text-xs font-semibold text-white/90">{monthLabel(month, { month: "short", year: "numeric" })}</span>
                  <button type="button" onClick={() => goToMonth(1)} aria-label="Next month" className="flex h-8 w-8 items-center justify-center rounded-md text-white/80 hover:bg-white/10"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg></button>
                </div>
              </div>
              <h1 className="mt-6 font-serif text-4xl font-medium leading-none tracking-tight sm:text-5xl">Budget Sheet</h1>
              <p className="mt-3 text-sm text-white/70">Where {monthLabel(month, { month: "long", year: "numeric" })} income goes, what&apos;s paid and what remains.</p>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                {monthProgress && <p className="flex items-center gap-2 text-xs text-white/70"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>{monthProgress}</p>}
              </div>
            </div>
            <div className="w-full max-w-md rounded-2xl border border-white/15 bg-white/10 p-6 shadow-sm backdrop-blur-sm lg:w-[min(34%,25rem)] lg:min-w-80">
              <div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/70">Left to assign</p><span className="rounded-full bg-white/15 px-3 py-1 text-xs text-white/85">{rest < 0 ? "Over budget" : "Available"}</span></div>
              <p className={`mt-4 font-serif text-4xl font-semibold leading-none tabular-nums sm:text-5xl ${rest < 0 ? "text-red-200" : "text-[#f8f3e8]"}`}>{currency.format(rest)}</p>
              <p className="mt-4 text-xs text-white/70">{currency.format(overallExpenses)} assigned of {currency.format(paycheck)} income</p>
              <p className="mt-3 text-xs text-white/65">{rest < 0 ? "More assigned than available income." : "Income not yet allocated to a budget."}</p>
            </div>
          </div>
        </header>

        <section aria-label="Budget summary" className="mb-8 grid grid-cols-1 gap-4 border-b border-amber-900/20 pb-8 md:grid-cols-2">
          <article className="rounded-2xl border border-[#ded6c7] bg-[#fdfbf6] p-6 shadow-[0_1px_1px_rgba(54,44,28,.08),0_8px_24px_rgba(54,44,28,.04)]">
            <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold text-[#202c25]">Bills &amp; funds</h2><span className="text-xs text-[#747568]">Confirmed payments</span></div>
            <div className="mt-6 grid grid-cols-2 gap-4"><div><p className="text-xs text-[#747568]">Bills &amp; funds paid</p><p className="mt-3 font-serif text-3xl font-semibold tabular-nums text-[#367a54]">{currency.format(paidSoFar)}</p></div><div><p className="text-xs text-[#747568]">Bills still to pay</p><p className="mt-3 font-serif text-3xl font-semibold tabular-nums text-[#202c25]">{currency.format(stillToPay)}</p></div></div>
            <div className="mt-6 h-2 overflow-hidden rounded-full bg-[#ece7dd]"><div className="h-full rounded-full bg-[#367a54]" style={{ width: `${paidProgressRows.length ? (paidRowCount / paidProgressRows.length) * 100 : 0}%` }} /></div>
            <p className="mt-3 text-xs text-[#747568]">{paidRowCount} of {paidProgressRows.length} commitments paid · excludes variable budgets</p>
          </article>
          <article className="rounded-2xl border border-[#ded6c7] bg-[#fdfbf6] p-6 shadow-[0_1px_1px_rgba(54,44,28,.08),0_8px_24px_rgba(54,44,28,.04)]">
            <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold text-[#202c25]">Variable costs</h2><span className="text-xs text-[#747568]">SOLL {currency.format(variableTotal)}</span></div>
            <div className="mt-6 grid grid-cols-2 gap-4"><div><p className="text-xs text-[#747568]">Variable spent · IST</p><p className="mt-3 font-serif text-3xl font-semibold tabular-nums text-[#202c25]">{currency.format(variableSpent)}</p></div><div><p className="text-xs text-[#747568]">Variable budget left</p><p className={`mt-3 font-serif text-3xl font-semibold tabular-nums ${variableBudgetLeft < 0 ? "text-red-700" : "text-[#367a54]"}`}>{currency.format(variableBudgetLeft)}</p></div></div>
            <div className="mt-6 h-2 overflow-hidden rounded-full bg-[#ece7dd]"><div className="h-full rounded-full bg-[#c9653d]" style={{ width: `${variableProgress}%` }} /></div>
            <p className="mt-3 text-xs text-[#747568]">SOLL − IST = budget left · not an unpaid bill</p>
          </article>
        </section>

        {/* Fixkosten first, then Variable Kosten, then the remaining sections. */}
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8">
          <div className="min-w-0">
            <CostSection
              section={effectiveSection(SECTIONS[0])}
              amounts={values[SECTIONS[0].id] ?? {}}
              custom={customRows[SECTIONS[0].id] ?? []}
              hidden={hidden[SECTIONS[0].id]}
              paid={paid[SECTIONS[0].id]}
              typeOptions={typesFor(SECTIONS[0].id)}
              onAddRow={openAddRow}
              onDeleteRow={deleteRow}
              onEditRow={editRow}
              onStartEdit={startEdit}
              onTogglePaid={togglePaid}
              onAddType={(v) => addTypeOption(SECTIONS[0].id, v)}
              onEditTable={() => editBuiltin(SECTIONS[0], true)}
              onCopyNext={() => requestCopy(SECTIONS[0].id)}
              dueMonth={month}
              rowFilter={rowFilter}
            />

            <VariableSection
              rows={VARIABLE_KOSTEN}
              amounts={values.variable ?? {}}
              custom={customRows.variable ?? []}
              hidden={hidden.variable}
              total={variableTotal}
              istByCategory={istByCategory}
              title={sectionTitle("variable")}
              onAddRow={() => setModalSection("variable")}
              onDeleteRow={(rowId) => deleteRow("variable", rowId)}
              onStartEdit={(row, isBuiltin, amount) =>
                startEdit("variable", row, isBuiltin, amount)
              }
              onAddType={(v) => addTypeOption("variable", v)}
              onEditTable={() =>
                editBuiltin(
                  {
                    id: "variable",
                    title: "Variable Kosten",
                    showDue: false,
                    showType: true,
                    rows: [],
                  },
                  true,
                )
              }
              onCopyNext={() => requestCopy("variable")}
            />

            {visibleSections.filter((section) => section.id !== "fix").map((section) => (
              <CostSection
                key={section.id}
                section={effectiveSection(section)}
                amounts={values[section.id] ?? {}}
                custom={customRows[section.id] ?? []}
                hidden={hidden[section.id]}
                paid={paid[section.id]}
                typeOptions={typesFor(section.id)}
                onAddRow={openAddRow}
                onDeleteRow={deleteRow}
                onEditRow={editRow}
                onStartEdit={startEdit}
                onTogglePaid={togglePaid}
                onAddType={(v) => addTypeOption(section.id, v)}
                onEditTable={() => editBuiltin(section, section.id === "raten")}
                onDeleteTable={() => setPendingDeleteTable({ id: section.id, title: sectionTitle(section.id) })}
                onCopyNext={() => requestCopy(section.id)}
                dueMonth={month}
                rowFilter={rowFilter}
              />
            ))}

            {/* User-created tables, each rendered like a built-in cost section. */}
            {customTables.map((t) => (
              <CostSection
                key={t.id}
                section={{
                  id: t.id,
                  title: t.title,
                  showDue: t.showDue,
                  showType: t.showType,
                  rows: [],
                }}
                amounts={values[t.id] ?? {}}
                custom={customRows[t.id] ?? []}
                hidden={hidden[t.id]}
                paid={paid[t.id]}
                typeOptions={typesFor(t.id)}
                onAddRow={openAddRow}
                onDeleteRow={deleteRow}
                onEditRow={editRow}
                onStartEdit={startEdit}
                onTogglePaid={togglePaid}
                onAddType={(v) => addTypeOption(t.id, v)}
                onEditTable={() => setModalTable({ mode: "edit", table: t })}
                onDeleteTable={() => setPendingDeleteTable(t)}
                onCopyNext={() => requestCopy(t.id)}
                dueMonth={month}
                rowFilter={rowFilter}
              />
            ))}

            {/* Add a brand-new personalizable table. */}
            <button
              type="button"
              onClick={() => setModalTable({ mode: "add" })}
              className="mb-8 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-amber-900/20 bg-white/60 px-4 py-4 text-sm font-semibold text-amber-900 transition-colors hover:border-amber-600/50 hover:bg-amber-900/5"
            >
              <svg
                width={18}
                height={18}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Add table
            </button>
          </div>

          <div className="w-full shrink-0 lg:w-95">
            <SpendingCharts
              expenses={expenses}
              whereItWent={whereItWent}
              overview={overview}
            />
          </div>
        </div>

        <div className="mb-5 flex items-end justify-between border-t border-amber-900/20 pt-7">
          <p className="text-base text-zinc-900">
            <span className="font-semibold">Budget tables</span>
            <span className="ml-2 text-amber-900/55">{visibleSections.length + customTables.length + 1}</span>
          </p>
          <div className="flex itemscenter gap-1">
            <button type="button" onClick={() => setRowFilter("all")} className={`h-9 rounded-lg px-4 text-sm font-medium ${rowFilter === "all" ? "border border-emerald-800 bg-white text-zinc-900" : "border border-amber-900/15 bg-white/60 text-amber-900/65 hover:bg-white"}`}>All rows</button>
            <button type="button" onClick={() => setRowFilter("unpaid")} className={`h-9 rounded-lg px-4 text-sm font-medium ${rowFilter === "unpaid" ? "border border-emerald-800 bg-white text-zinc-900" : "border border-amber-900/15 bg-white/60 text-amber-900/65 hover:bg-white"}`}>Unpaid only</button>
          </div>
        </div>

      </div>

      {modalSection &&
        (() => {
          const cfg = sectionConfig(modalSection);
          return (
            <RowModal
              title="Add row"
              submitLabel="Add row"
              sectionTitle={cfg.title}
              amountLabel={cfg.amountLabel}
              showDue={cfg.showDue}
              showType={cfg.showType}
              dueLabel={modalSection === "fix" ? "Due Day/Month" : "Due date"}
              dueMonth={month}
              typeOptions={typesFor(modalSection)}
              onAddType={(t) => addTypeOption(modalSection, t)}
              onRenameType={(oldName, newName) =>
                renameTypeOption(modalSection, oldName, newName)
              }
              onDeleteType={(name) =>
                setPendingDeleteType({ sectionId: modalSection, name })
              }
              showIcons={modalSection === "variable"}
              iconsAvailable={typeOptionsLoaded}
              iconsError={typeOptionsError}
              iconSubject="category"
              iconForName={(name) => iconFor(VARIABLE_CATEGORY_SECTION, name)}
              onSetTypeIcon={(name, icon) =>
                setTypeIcon(VARIABLE_CATEGORY_SECTION, name, icon)
              }
              onClose={() => { setModalSection(null); setInstallmentsStatus("idle"); }}
              onSubmit={(data) => addRow(modalSection, data)}
              installmentPlans={isInstallmentSection(modalSection) ? installmentPlans : undefined}
              installmentsStatus={installmentsStatus}
              travelDestinationOptions={
                modalSection === "savings" ? travelDestinationOptions : []
              }
            />
          );
        })()}

        {editing &&
          (() => {
            const cfg = sectionConfig(editing.sectionId);
            return (
              <RowModal
                title="Edit row"
                submitLabel="Save changes"
                sectionTitle={cfg.title}
                amountLabel={cfg.amountLabel}
                showDue={cfg.showDue}
                showType={cfg.showType}
                dueLabel={editing.sectionId === "fix" ? "Due Day/Month" : "Due date"}
                typeOptions={typesFor(editing.sectionId)}
                onAddType={(t) => addTypeOption(editing.sectionId, t)}
                onRenameType={(oldName, newName) =>
                  renameTypeOption(editing.sectionId, oldName, newName)
                }
                onDeleteType={(name) =>
                  setPendingDeleteType({ sectionId: editing.sectionId, name })
                }
                showIcons={editing.sectionId === "variable"}
                iconsAvailable={typeOptionsLoaded}
                iconsError={typeOptionsError}
                iconSubject="category"
                iconForName={(name) => iconFor(VARIABLE_CATEGORY_SECTION, name)}
                onSetTypeIcon={(name, icon) =>
                  setTypeIcon(VARIABLE_CATEGORY_SECTION, name, icon)
                }
                initial={editing.initial}
                readOnly={editing.readOnly}
                onClose={() => { setEditing(null); setInstallmentsStatus("idle"); }}
                onSubmit={saveEdit}
                dueMonth={month}
                installmentPlans={isInstallmentSection(editing.sectionId) ? installmentPlans : undefined}
                installmentsStatus={installmentsStatus}
                travelDestinationOptions={
                  editing.sectionId === "savings"
                    ? travelDestinationOptions
                    : []
                }
              />
            );
          })()}

      {modalTable && (
        <TableModal
          mode={modalTable.mode === "add" ? "add" : "edit"}
          lockColumns={
            modalTable.mode === "edit-builtin" ? modalTable.lockColumns : false
          }
          initial={
            modalTable.mode === "edit"
              ? modalTable.table
              : modalTable.mode === "edit-builtin"
                ? {
                    id: modalTable.id,
                    title: modalTable.current.title,
                    showDue: modalTable.current.showDue,
                    showType: modalTable.current.showType,
                  }
                : undefined
          }
          onClose={() => setModalTable(null)}
          onSubmit={(data) =>
            modalTable.mode === "edit"
              ? saveTable(modalTable.table.id, data)
              : modalTable.mode === "edit-builtin"
                ? saveSectionOverride(modalTable.id, data)
                : addTable(data)
          }
        />
      )}

      <ConfirmDialog
        open={pendingDeleteTable !== null}
        title="Delete table?"
        message={
          pendingDeleteTable
            ? `“${pendingDeleteTable.title}” and all its rows will be deleted from this month. Other months will not be affected.`
            : ""
        }
        confirmLabel="Delete table"
        onConfirm={() => {
          if (pendingDeleteTable) deleteTable(pendingDeleteTable.id);
          setPendingDeleteTable(null);
        }}
        onCancel={() => setPendingDeleteTable(null)}
      />

      <ConfirmDialog
        open={pendingDeleteType !== null}
        title="Delete category?"

        message={
          pendingDeleteType
            ? `"${pendingDeleteType.name}" will be removed from the list and cleared from any rows using it.`
            : ""
        }
        confirmLabel="Delete"
        onConfirm={() => {
          if (pendingDeleteType) {
            deleteTypeOption(pendingDeleteType.sectionId, pendingDeleteType.name);
          }
          setPendingDeleteType(null);
        }}
        onCancel={() => setPendingDeleteType(null)}
      />

      <ConfirmDialog
        open={pendingCopy !== null}
        title="Copy to next month?"
        message={
          pendingCopy
            ? `“${pendingCopy.title}” and its rows will be copied into ${monthLabel(
                addMonths(month, 1),
                { month: "long", year: "numeric" },
              )}, replacing that table’s current contents for that month.`
            : ""
        }
        confirmLabel="Copy"
        onConfirm={() => {
          if (pendingCopy) void copyTableToNextMonth(pendingCopy.id);
          setPendingCopy(null);
        }}
        onCancel={() => setPendingCopy(null)}
      />

      {copyNotice && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-70 -translate-x-1/2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white shadow-xl"
        >
          {copyNotice}
        </div>
      )}
    </main>
  );
}

// Modal to create a new table or rename an existing one, with optional columns.
function TableModal({
  mode,
  initial,
  onClose,
  onSubmit,
  lockColumns = false,
}: {
  mode: "add" | "edit";
  initial?: CustomTable;
  onClose: () => void;
  onSubmit: (data: { title: string; showDue: boolean; showType: boolean }) => void;
  lockColumns?: boolean;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [showDue, setShowDue] = useState(initial?.showDue ?? false);
  const [showType, setShowType] = useState(initial?.showType ?? true);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const canSubmit = title.trim() !== "";
  const fieldClass = "w-full rounded-xl border border-amber-900/15 bg-amber-50/40 px-3.5 py-2.5 text-sm text-zinc-900 shadow-sm placeholder:text-amber-900/30 focus:border-amber-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/20";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4" onClick={onClose} role="presentation">
      <div className="w-full max-w-md rounded-2xl bg-white p-7 shadow-xl" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label={mode === "edit" ? "Edit table" : "Add table"}>
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h3 className="text-2xl font-bold tracking-tight text-zinc-900">{mode === "edit" ? "Edit table" : "Add table"}</h3>
            <p className="mt-0.5 text-sm text-amber-900/60">{mode === "edit" ? lockColumns ? "Rename this table." : "Rename it or change its columns." : "Name it and pick its columns."}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900/50 hover:bg-amber-900/5">×</button>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); if (canSubmit) onSubmit({ title: title.trim(), showDue, showType }); }} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5"><span className="text-sm font-medium text-zinc-900">Table name</span><input type="text" autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Subscriptions" className={fieldClass} /></label>
          {!lockColumns && (
            <>
              <button type="button" onClick={() => setShowType((value) => !value)} className="flex items-center justify-between rounded-xl border border-amber-900/15 bg-amber-50/40 px-3.5 py-3 text-left"><span><span className="block text-sm font-medium">Type column</span><span className="block text-xs text-amber-900/60">Show a Type column in this table.</span></span><span className={`relative h-6 w-11 rounded-full ${showType ? "bg-amber-700" : "bg-amber-900/20"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow ${showType ? "left-5" : "left-0.5"}`} /></span></button>
              <button type="button" onClick={() => setShowDue((value) => !value)} className="flex items-center justify-between rounded-xl border border-amber-900/15 bg-amber-50/40 px-3.5 py-3 text-left"><span><span className="block text-sm font-medium">Due-date column</span><span className="block text-xs text-amber-900/60">Show a Fälligkeitsdatum column.</span></span><span className={`relative h-6 w-11 rounded-full ${showDue ? "bg-amber-700" : "bg-amber-900/20"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow ${showDue ? "left-5" : "left-0.5"}`} /></span></button>
            </>
          )}
          <button type="submit" disabled={!canSubmit} className="mt-2 rounded-xl bg-linear-to-r from-amber-900 to-amber-700 px-4 py-3 text-sm font-semibold text-amber-50 disabled:opacity-60">{mode === "edit" ? "Save changes" : "Add table"}</button>
        </form>
      </div>
    </div>
  );
}

// Three-dots menu for table-level actions.
function TableMenu({ title, onEdit, onDelete, onCopyNext }: { title: string; onEdit?: () => void; onDelete?: () => void; onCopyNext?: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Options for ${title}`}
        aria-expanded={open}
        className="flex h-9 w-9 items-center justify-center rounded-full text-amber-900/70 hover:bg-amber-900/5"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="12" cy="19" r="1.7" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-20 w-48 rounded-2xl border border-amber-900/10 bg-white p-1.5 shadow-xl">
          {onEdit && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onEdit(); }} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium hover:bg-amber-900/5">Edit table</button>
          )}
          {onCopyNext && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onCopyNext(); }} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium hover:bg-amber-900/5">Copy to next month</button>
          )}
          {onDelete && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onDelete(); }} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium text-red-600 hover:bg-red-50">Delete table</button>
          )}
        </div>
      )}
    </div>
  );
}

// Reusable card for fixed-cost and custom budget tables.
function CostSection({ section, amounts, custom, hidden, paid, typeOptions, onAddRow, onDeleteRow, onEditRow, onStartEdit, onTogglePaid, onAddType, onEditTable, onDeleteTable, onCopyNext, rowFilter, dueMonth }: {
  section: Section; amounts: Record<string, string>; custom: Row[]; hidden?: Set<string>; paid?: Set<string>; typeOptions: string[];
  onAddRow: (sectionId: string) => void; onDeleteRow: (sectionId: string, rowId: string) => void; onEditRow: (sectionId: string, rowId: string, patch: Partial<Row>) => void;
  onStartEdit: (sectionId: string, row: Row, isBuiltin: boolean, amount: string) => void; onTogglePaid?: (sectionId: string, rowId: string) => void;
  onAddType: (value: string) => void; onEditTable?: () => void; onDeleteTable?: () => void; onCopyNext?: () => void;
  rowFilter: "all" | "unpaid"; dueMonth: string;
}) {
  const isCredit = section.id === "raten" || /^(credit|ratenzahlungen|ratenzahlung)$/i.test(section.title.trim());
  const builtinRows = section.rows.filter((row) => !hidden?.has(row.id));
  const allRows = [...builtinRows, ...custom];
  const total = sumSection(builtinRows, amounts) + custom.reduce((sum, row) => sum + Number(amounts[row.id] || 0), 0);
  const paidCount = allRows.filter((row) => paid?.has(row.id)).length;
  const paidTotal = allRows.filter((row) => paid?.has(row.id)).reduce((sum, row) => sum + Number(amounts[row.id] || 0), 0);
  const outstanding = total - paidTotal;
  const showType = section.showType !== false;
  const colCount = 2 + (showType ? 1 : 0) + (section.showDue ? 1 : 0) + 1;

  const filteredRows = rowFilter === "unpaid" ? allRows.filter((row) => !paid?.has(row.id)) : allRows;

  return (
    <section className="mb-8 rounded-2xl border border-amber-900/20 bg-white shadow-sm">
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-serif text-2xl font-semibold text-zinc-900">{section.title}</h2>
          <div className="flex shrink-0 items-center gap-2">
            <div className="font-serif text-3xl leading-none tabular-nums text-zinc-900">{currency.format(total)}</div>
            <TableMenu title={section.title} onEdit={onEditTable} onDelete={onDeleteTable} onCopyNext={onCopyNext} />
          </div>
        </div>
        {allRows.length > 0 && (
          <>
            <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-amber-900/10">
              <div className="h-full rounded-full bg-emerald-700" style={{ width: `${(paidCount / allRows.length) * 100}%` }} />
            </div>
            <div className="mt-2 flex items-center justify-between text-sm text-amber-900/60">
              <span>{paidCount} of {allRows.length} paid</span>
              <span>{currency.format(outstanding)} still to pay</span>
            </div>
          </>
        )}
      </div>

      <div className="overflow-x-auto border-t border-amber-900/15">
        {isCredit && filteredRows.length > 0 && (
          <div className="flex min-w-110 items-center gap-3 border-b border-amber-900/15 px-6 py-2 text-[10px] font-semibold uppercase tracking-wide text-amber-900/55">
            <span className="w-7 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">Category</span>
            <span className="w-24 shrink-0 text-center">Due date</span>
            <span className="w-24 shrink-0 text-right">Budget</span>
            <span className="w-19 shrink-0" aria-hidden="true" />
          </div>
        )}
        {filteredRows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-amber-900/50">No items yet.</p>
        ) : (
          filteredRows.map((row) => {
            const isPaid = paid?.has(row.id) ?? false;
            return (
              <div key={row.id} className={`flex h-14 items-center gap-3 border-b border-amber-900/15 px-6 last:border-b-0 ${isCredit ? "min-w-110" : ""}`}>
                <button
                  type="button"
                  onClick={() => onTogglePaid?.(section.id, row.id)}
                  aria-pressed={isPaid}
                  aria-label={isPaid ? `Mark ${row.category} as unpaid` : `Mark ${row.category} as paid`}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${isPaid ? "border-emerald-700 bg-emerald-700 text-white" : "border-amber-900/20 text-transparent hover:border-emerald-600"}`}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-medium leading-tight ${isPaid ? "text-zinc-400 line-through decoration-zinc-400" : "text-zinc-900"}`}>{row.category}</p>
                  {section.id === "fix"
                    ? row.due && <p className="mt-1 text-xs text-amber-900/55">Due {formatDueDayMonth(row.due, dueMonth)}</p>
                    : row.type && <p className="mt-1 text-xs text-amber-900/55">{row.type}</p>}
                  {row.travel && <p className="mt-1 text-xs text-amber-900/55">✈ {row.travel.replace(/^travel:/, "")}</p>}
                </div>
                <div className="flex items-center gap-3">
                  {isCredit && <div className="w-24 shrink-0 text-center text-xs text-amber-900/65">{row.due || "—"}</div>}
                  <div className="text-right">
                    <p className={`${isCredit ? "w-24" : ""} font-mono text-base tabular-nums ${isPaid ? "text-emerald-700" : "text-zinc-900"}`}>{currency.format(Number(amounts[row.id] || 0))}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => onStartEdit(section.id, row, builtinRows.some((item) => item.id === row.id), amounts[row.id] ?? "")} aria-label={`Edit ${row.category}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-amber-900/55 hover:bg-amber-900/5 hover:text-amber-900">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                    </button>
                    {!row.readOnly && <button type="button" onClick={() => onDeleteRow(section.id, row.id)} aria-label={`Delete ${row.category}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-amber-900/55 hover:bg-red-50 hover:text-red-600">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                    </button>}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <button type="button" onClick={() => onAddRow(section.id)} className="flex h-12 w-full items-center gap-2.5 px-6 text-sm font-medium text-amber-900/55 hover:bg-amber-900/5">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
          Add row
        </button>
      </div>
    </section>
  );
}

// The variable expense table keeps its original Soll / Ist layout.
function VariableSection({ rows, amounts, custom, hidden, total, istByCategory, title, onAddRow, onDeleteRow, onStartEdit, onAddType, onEditTable, onCopyNext }: {
  rows: Row[]; amounts: Record<string, string>; custom: Row[]; hidden?: Set<string>; total: number; istByCategory: Record<string, number>; title: string;
  onAddRow: () => void; onDeleteRow: (rowId: string) => void; onStartEdit: (row: Row, isBuiltin: boolean, amount: string) => void; onAddType: (value: string) => void; onEditTable?: () => void; onCopyNext?: () => void;
}) {
  const builtinRows = rows.filter((row) => !hidden?.has(row.id));
  const allRows = [
    ...builtinRows.map((row) => ({ row, builtin: true })),
    ...custom.map((row) => ({ row, builtin: false })),
  ];
  const istFor = (category: string) => istByCategory[category.trim()] ?? 0;
  const filteredRows = allRows.filter(({ row }) => !hidden?.has(row.id));

  return (
    <section className="mb-8 rounded-2xl border border-amber-900/20 bg-white shadow-sm">
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-serif text-2xl font-semibold text-zinc-900">{title}</h2>
          <div className="flex shrink-0 items-center gap-2">
            <div className="font-serif text-3xl leading-none tabular-nums text-zinc-900">{currency.format(total)}</div>
            <TableMenu title={title} onEdit={onEditTable} onCopyNext={onCopyNext} />
          </div>
        </div>
        {filteredRows.length > 0 && (
          <div className="mt-4 flex items-center gap-4 border-t border-amber-900/10 pt-3 text-xs font-semibold uppercase tracking-wide text-amber-900/55">
            <span className="min-w-0 flex-1">Category</span>
            <span className="w-28 text-center">Soll</span>
            <span className="w-28 text-center">Ist</span>
            <span className="w-20" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="border-t border-amber-900/15">
        {filteredRows.map(({ row, builtin }) => {
          const soll = Number(amounts[row.id] || 0);
          const ist = istFor(row.category);
          return (
            <div key={row.id} className="flex h-14 items-center gap-4 border-b border-amber-900/15 px-6 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-tight text-zinc-900">{row.category}</p>
              </div>
              <div className="w-28 text-center">
                <p className="font-mono text-base tabular-nums text-zinc-900">{currency.format(soll)}</p>
              </div>
              <div className="w-28 text-center">
                <p className={`font-mono text-base tabular-nums ${ist > soll ? "text-red-600" : "text-emerald-700"}`}>{currency.format(ist)}</p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => onStartEdit(row, builtin, amounts[row.id] ?? "")} aria-label={`Edit ${row.category}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-amber-900/55 hover:bg-amber-900/5 hover:text-amber-900">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                </button>
                <button type="button" onClick={() => onDeleteRow(row.id)} aria-label={`Delete ${row.category}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-amber-900/55 hover:bg-red-50 hover:text-red-600">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                </button>
              </div>
            </div>
          );
        })}
        <button type="button" onClick={onAddRow} className="flex h-10 w-full items-center gap-2.5 px-6 text-sm font-medium text-amber-900/55 hover:bg-amber-900/5">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
          Add row
        </button>
      </div>
    </section>
  );
}

// Format a due-date label as Day/Month. The budget sheet stores no year,
// so support older dd/mm/yyyy-style values and reduce them to dd/mm.
function extractDueDay(value?: string): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";

  if (/^\d{1,2}$/.test(raw)) return raw.padStart(2, "0");

  const ddmm = raw.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-]\d{2,4})?$/);
  if (ddmm) return ddmm[1].padStart(2, "0");

  const iso = raw.match(/^\d{4}[.-](\d{1,2})[.-](\d{1,2})$/);
  if (iso) return iso[3].padStart(2, "0");

  return raw;
}

// Fixkosten due dates repeat every month, so display the due day with the
// month currently open in the budget sheet instead of a stored year/month.
function formatDueDayMonth(value?: string, budgetMonth?: string): string {
  const day = extractDueDay(value);
  if (!day) return "";
  const month = budgetMonth?.match(/^\d{4}-(\d{2})$/)?.[1];
  return month ? `${day}/${month}` : day;
}

// Convert a recurring due day or legacy date into an ISO date for DatePicker,
// using the month currently open in the budget sheet.
function dueDayMonthToIso(value: string, budgetMonth: string): string {
  const day = extractDueDay(value);
  if (!day || !budgetMonth) return "";
  return `${budgetMonth}-${day}`;
}

// DatePicker returns a full ISO date, but Fixkosten stores only the recurring day.
function isoToDueDayMonth(value: string): string {
  const parts = value.match(/^\d{4}-\d{2}-(\d{2})$/);
  return parts ? parts[1] : "";
}

// Row modal.
function RowModal({ title, submitLabel, sectionTitle, amountLabel, showDue, showType, dueLabel = "Due date", dueMonth, typeOptions, onAddType, onRenameType, onDeleteType, showIcons, iconsAvailable, iconsError, iconForName, onSetTypeIcon, iconSubject = "type", travelDestinationOptions = [], installmentPlans, installmentsStatus, readOnly = false, initial, onClose, onSubmit }: {
  title: string; submitLabel: string; sectionTitle: string; amountLabel: string; showDue: boolean; showType: boolean; dueLabel?: string; dueMonth?: string; typeOptions: string[]; onAddType: (type: string) => void;
  onRenameType?: (oldName: string, newName: string) => void; onDeleteType?: (name: string) => void; showIcons?: boolean; iconsAvailable?: boolean; iconsError?: boolean; iconForName?: (name: string) => string; onSetTypeIcon?: (name: string, icon: string) => void; iconSubject?: "type" | "category";
  travelDestinationOptions?: string[];
  installmentPlans?: Debt[];
  installmentsStatus?: "idle" | "loaded" | "error";
  readOnly?: boolean;
  initial?: { type: string; category: string; amount: string; due: string; travel?: string }; onClose: () => void; onSubmit: (data: { type: string; category: string; amount: string; due: string; travel?: string }) => void;
}) {
  const [type, setType] = useState(initial?.type ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [due, setDue] = useState(initial?.due ?? "");
  const [draftIcons, setDraftIcons] = useState<Record<string, string>>({});
  const [selectedInstallment, setSelectedInstallment] = useState("");
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key); }, [onClose]);
  const isTravelType = type.trim().toLowerCase() === "travel";
  const showTravelDestinationDropdown = !readOnly && isTravelType && travelDestinationOptions.length > 0;
  const isInstallmentRow = installmentPlans !== undefined && !readOnly;
  // Existing manually entered rows stay editable without silently linking them
  // to a similarly named plan. New rows must explicitly choose a plan.
  const selectedPlanValid = installmentsStatus === "loaded" && installmentPlans?.some(
    (plan) => installmentOptionLabel(plan, installmentPlans) === selectedInstallment,
  );
  const lockInstallmentFields = isInstallmentRow && Boolean(selectedPlanValid);
  const canSubmit =
    readOnly ||
    (isInstallmentRow
      ? Boolean(selectedPlanValid || (initial?.category.trim() && !selectedInstallment))
      : showTravelDestinationDropdown || (showIcons && iconSubject === "category")
      ? category.trim() !== ""
      : type.trim() !== "" || category.trim() !== "");
  const fieldClass = "w-full rounded-xl border border-amber-900/15 bg-amber-50/40 px-3.5 py-2.5 text-sm outline-none focus:border-amber-600";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-7 shadow-xl" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label={`${title} · ${sectionTitle}`}>
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h3 className="text-2xl font-bold">{title}</h3>
            <p className="text-sm text-amber-900/60">{sectionTitle}</p>
          </div>
          <button type="button" onClick={onClose} className="h-8 w-8 text-amber-900/50">×</button>
        </div>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!canSubmit) return;
          const iconName = (iconSubject === "category" ? category : type).trim();
          if (showIcons && iconsAvailable && iconName && Object.hasOwn(draftIcons, iconName)) {
            onSetTypeIcon?.(iconName, draftIcons[iconName]);
          }
          onSubmit({ type: type.trim(), category: category.trim(), amount: amount.trim(), due: due.trim() });
        }}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {installmentPlans && !readOnly && (
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-sm font-medium">Debt payment</span>
                {initial?.category && !selectedInstallment && <p className="text-xs text-amber-900/60">Existing category: {initial.category}. Select a plan to replace it, or save the existing row unchanged.</p>}
                {installmentsStatus === "loaded" && installmentPlans.length > 0 ? (
                  <BudgetDropdown
                    value={selectedInstallment}
                    options={installmentPlans.map((plan) => installmentOptionLabel(plan, installmentPlans))}
                    onChange={(label) => {
                      const plan = installmentPlans.find((item) => installmentOptionLabel(item, installmentPlans) === label);
                      if (!plan) return;
                      const fields = installmentRowFields(plan, dueMonth ?? "");
                      setSelectedInstallment(label);
                      setCategory(fields.category);
                      setAmount(fields.amount);
                      setDue(fields.due);
                    }}
                    placeholder="Select an installment or one-time debt"
                    ariaLabel="Debt payment"
                  />
                ) : <p role={installmentsStatus === "error" ? "alert" : "status"} className="text-xs text-amber-900/70">{installmentsStatus === "error" ? "Could not load debts. Close and reopen this dialog to retry." : installmentsStatus === "loaded" ? "No unpaid debts found." : "Loading debts…"}</p>}
              </div>
            )}
            {!readOnly && showType && <label className="flex flex-col gap-1.5"><span className="text-sm font-medium">Type</span><BudgetDropdown value={type} options={typeOptions.includes(type) || !type ? typeOptions : [type, ...typeOptions]} onChange={setType} onAddNew={onAddType} onRename={onRenameType} onDelete={onDeleteType} placeholder="Select a type" addLabel="Add new type…" ariaLabel="Type"/></label>}
            {!readOnly && !isInstallmentRow && !showTravelDestinationDropdown && <label className="flex flex-col gap-1.5"><span className="text-sm font-medium">Category</span><input value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Category name" className={fieldClass} /></label>}
            {!readOnly && showTravelDestinationDropdown && <label className="flex flex-col gap-1.5"><span className="text-sm font-medium">Travel destination</span><BudgetDropdown value={category} options={travelDestinationOptions.includes(category) || !category ? travelDestinationOptions : [category, ...travelDestinationOptions]} onChange={setCategory} placeholder="Select destination" ariaLabel="Travel destination" /></label>}
            <label className="flex flex-col gap-1.5"><span className="text-sm font-medium">{amountLabel}</span><input type="number" step="0.01" min="0" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" disabled={lockInstallmentFields} className={`${fieldClass} disabled:cursor-not-allowed disabled:opacity-60`} /></label>
            {!readOnly && (showDue || lockInstallmentFields) && (
              lockInstallmentFields ? (
                <label className="flex flex-col gap-1.5"><span className="text-sm font-medium">Due date</span><input value={due} disabled placeholder="No valid due date for this month" className={`${fieldClass} disabled:cursor-not-allowed disabled:opacity-60`} /></label>
              ) :
              dueLabel === "Due Day/Month" ? (
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">{dueLabel}</span>
                  <DatePicker
                    value={dueDayMonthToIso(due, dueMonth ?? "")}
                    defaultView={dueMonth}
                    onChange={(iso) => setDue(isoToDueDayMonth(iso))}
                    placeholder="Select due day/month"
                  />
                </label>
              ) : (
                <label className="flex flex-col gap-1.5"><span className="text-sm font-medium">{dueLabel}</span><input value={due} onChange={(event) => setDue(event.target.value)} placeholder="dd/mm/yyyy" className={fieldClass} /></label>
              )
            )}
            {showIcons && !readOnly && (
              iconsAvailable ? (
                <IconPicker
                  value={(iconSubject === "category" ? category : type).trim()}
                  iconForName={(name) => draftIcons[name] ?? iconForName?.(name) ?? ""}
                  onSetIcon={(name, icon) => setDraftIcons((prev) => ({ ...prev, [name]: icon }))}
                />
              ) : (
                <p role={iconsError ? "alert" : "status"} className="text-xs text-amber-900/70 sm:col-span-2">
                  {iconsError ? "Could not load category icons. Reload the page to try again." : "Loading category icons…"}
                </p>
              )
            )}
          </div>
          <button type="submit" disabled={!canSubmit} className="mt-6 w-full rounded-xl bg-linear-to-r from-amber-900 to-amber-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{submitLabel}</button>
        </form>
      </div>
    </div>
  );
}

const travelFundId = (city: string) => {
  const slug = city
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "destination";
  let hash = 0;
  for (let i = 0; i < city.length; i++) {
    hash = ((hash << 5) - hash + city.charCodeAt(i)) | 0;
  }
  return `travel-${slug}-${Math.abs(hash).toString(36)}`;
};
