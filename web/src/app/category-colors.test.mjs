import test from "node:test";
import assert from "node:assert/strict";
import { CATEGORY_PALETTE, categoryColorFor, categoryColors } from "./category-colors.ts";

test("common categories keep distinct colors independent of ordering", () => {
  const names = ["Drogerie", "Grocery", "Free Time", "Online Shopping", "Restaurant"];
  const colors = categoryColors(names);
  assert.equal(new Set(names.map((name) => categoryColorFor(colors, name).tile)).size, names.length);
  assert.deepEqual(categoryColors([...names].reverse()), colors);
  assert.equal(categoryColorFor(colors, "  DROGERIE  "), categoryColorFor(colors, "Drogerie"));
  assert.equal(categoryColorFor(colors, "Grocery"), CATEGORY_PALETTE[0]);
  assert.equal(categoryColorFor(colors, "Drogerie"), CATEGORY_PALETTE[1]);
  assert.equal(categoryColorFor(colors, "Free Time"), CATEGORY_PALETTE[2]);
  assert.equal(categoryColorFor(colors, "Online Shopping"), CATEGORY_PALETTE[3]);
});

test("unique categories use distinct colors while palette entries are available", () => {
  const names = Array.from({ length: CATEGORY_PALETTE.length }, (_, i) => `Category ${i}`);
  const colors = categoryColors(names);
  assert.equal(new Set(names.map((name) => categoryColorFor(colors, name).tile)).size, names.length);
  assert.equal(Object.keys(categoryColors(["Food", " food "])).length, 1);
});
