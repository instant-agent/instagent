// Node's Venue row (11-29, the user: "node里需要加一栏把参会地点/virtual 选一下。这样可能更方便匹配", "venue"): one of the three sites or
// Virtual, saved through /self; a site becomes their conference city wherever matching reads one, Virtual says so.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const rd = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("/self takes venue: one of the sites or Virtual, checked first; city follows; Virtual empties it; nothing picked brings the papers' city back", () => {
  const s = rd("relink-relay/live/index.js");
  assert.ok(s.includes('var SELF_VENUES = ["Atlanta", "Paris", "Sydney", "Virtual"];'));
  assert.ok(s.includes('if (hasVenue && !["", ...SELF_VENUES].includes(venue)) return out({ error: "bad_value", field: "venue", expect: SELF_VENUES }, 400);'));
  assert.ok(s.includes('...hasVenue ? { venue, city: venue === "Virtual" ? "" : venue || paperCity, paper_city: paperCity } : {}'));
  assert.ok(s.includes('venue: prof?.venue || "", city: prof?.city || ""'), "the answer says what is kept");
  assert.ok(s.includes('const venues = de.venue === "Virtual" ? ["Virtual"] : city ? [city] : [];'));
  assert.equal((s.match(/city: prof\.city, \.\.\.prof\.venue \? \{ venue: prof\.venue \} : \{\}, focus:/g) || []).length, 2, "a rebuild of their row keeps it");
});

test("matching reads it: a picked site is the directory city; Virtual is said to the matcher", () => {
  const d = rd("relink-relay/live/network/discovery.js");
  assert.ok(d.includes('${e.venue === "Virtual" ? " | attends NeurIPS virtually (not on site)" : ""}'));
  assert.ok(d.includes('conference city: ${e.venue === "Virtual" ? "virtual, not on site" : e.city || "-"}'));
});

test("the page: Node offers four venues in a labelled group of choices", () => {
  const h = rd("relink-onepager/neurips-site/site/context.html");
  assert.ok(h.includes("VENUES = ['Atlanta', 'Paris', 'Sydney', 'Virtual']"));
  assert.ok(h.includes("L('参会地点', 'Venue')"));
  assert.ok(h.includes('role="radiogroup" aria-label='));
  assert.ok(h.includes('role="radio" data-venue='));
  assert.ok(!h.includes("esc(city.replace(/^ · /, ''))"), "the city no longer sits beside Role");
});
