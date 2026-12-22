// Category colors are independent of the chosen glyph, so two categories can
// use the same icon without becoming indistinguishable. Classes are explicit
// for Tailwind's static scanner.
export const CATEGORY_PALETTE = [
  { tile: "bg-emerald-100 text-emerald-800", bar: "bg-emerald-600" },
  { tile: "bg-sky-100 text-sky-800", bar: "bg-sky-600" },
  { tile: "bg-violet-100 text-violet-800", bar: "bg-violet-600" },
  { tile: "bg-orange-100 text-orange-800", bar: "bg-orange-600" },
  { tile: "bg-rose-100 text-rose-800", bar: "bg-rose-600" },
  { tile: "bg-cyan-100 text-cyan-800", bar: "bg-cyan-600" },
  { tile: "bg-amber-100 text-amber-800", bar: "bg-amber-600" },
  { tile: "bg-fuchsia-100 text-fuchsia-800", bar: "bg-fuchsia-600" },
  { tile: "bg-lime-100 text-lime-800", bar: "bg-lime-600" },
  { tile: "bg-indigo-100 text-indigo-800", bar: "bg-indigo-600" },
  { tile: "bg-teal-100 text-teal-800", bar: "bg-teal-600" },
  { tile: "bg-red-100 text-red-800", bar: "bg-red-600" },
  { tile: "bg-yellow-100 text-yellow-800", bar: "bg-yellow-600" },
  { tile: "bg-pink-100 text-pink-800", bar: "bg-pink-600" },
  { tile: "bg-blue-100 text-blue-800", bar: "bg-blue-600" },
  { tile: "bg-stone-200 text-stone-800", bar: "bg-stone-600" },
] as const;

type CategoryColor = (typeof CATEGORY_PALETTE)[number];

const normalize = (name: string) => name.trim().toLowerCase();

// Keep the familiar categories on distinct hues even when another glyph is
// selected. Other categories are assigned a different unused palette entry.
function preferredColor(name: string): number | undefined {
  if (/grocer|lebensmittel/.test(name)) return 0;
  if (/drogerie|drugstore|drug store/.test(name)) return 1;
  if (/freizeit|free[ -]?time|entertainment/.test(name)) return 2;
  if (/online|bestellung/.test(name)) return 3;
  return undefined;
}

function hashName(name: string): number {
  let hash = 2166136261;
  for (const char of name) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function categoryColors(names: string[]): Record<string, CategoryColor> {
  const normalized = Array.from(new Set(names.map(normalize).filter(Boolean))).sort();
  const reserved = normalized.filter((name) => preferredColor(name) !== undefined);
  const other = normalized.filter((name) => preferredColor(name) === undefined);
  const result: Record<string, CategoryColor> = {};
  const used = new Set<number>();
  for (const name of [...reserved, ...other]) {
    const preferred = preferredColor(name) ?? (hashName(name) % CATEGORY_PALETTE.length);
    let index = preferred;
    while (used.has(index) && used.size < CATEGORY_PALETTE.length) {
      index = (index + 1) % CATEGORY_PALETTE.length;
    }
    used.add(index);
    result[name] = CATEGORY_PALETTE[index];
  }
  return result;
}

export function categoryColorFor(colors: Record<string, CategoryColor>, name: string): CategoryColor {
  return colors[normalize(name)] ?? CATEGORY_PALETTE[hashName(normalize(name)) % CATEGORY_PALETTE.length];
}
