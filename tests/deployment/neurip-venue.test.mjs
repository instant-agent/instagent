import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const rd = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
test("the page: Node offers four venues in a labelled group of choices", () => {
  const h = rd("relink-onepager/neurips-site/site/context.html");
  assert.ok(h.includes("VENUES = ['Atlanta', 'Paris', 'Sydney', 'Virtual']"));
  assert.ok(h.includes("L('参会地点', 'Venue')"));
  assert.ok(h.includes('role="radiogroup" aria-label='));
  assert.ok(h.includes('role="radio" data-venue='));
  assert.ok(!h.includes("esc(city.replace(/^ · /, ''))"), "the city no longer sits beside Role");
});
