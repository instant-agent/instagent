// Social (interest) mode of the intent experiment: the same people, nothing about
// research. The aspects are off-hours directions; parties come from data/social.
//
// NeurIPS 2026 runs in three cities (Sydney, Paris, Atlanta). A person is placed in
// one city for the run and only reads that as a fact about themselves.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const SOCIAL_ASPECTS = [
  { id: "party-buddy", label: "company for a party or social on the list", purpose: "meet", pairs: ["party-buddy", "music-night"] },
  { id: "city-explore", label: "a free afternoon or evening to see the city", purpose: "meet", pairs: ["local-tips", "city-explore"] },
  { id: "local-tips", label: "knows the city (lives or lived there) and will point people the right way", purpose: "meet", pairs: ["city-explore", "food", "day-trip"] },
  { id: "food", label: "a table to fill: a cuisine, a market, a late dinner", purpose: "meet", pairs: ["food", "local-tips"] },
  { id: "move", label: "a morning run, swim, climb or hike", purpose: "meet", pairs: ["move"] },
  { id: "music-night", label: "live music, a gig, a late bar", purpose: "meet", pairs: ["music-night", "party-buddy"] },
  { id: "culture", label: "a museum, a show, a bookshop, architecture", purpose: "meet", pairs: ["culture", "local-tips"] },
  { id: "quiet", label: "a quiet coffee or a walk, no shop talk", purpose: "meet", pairs: ["quiet"] },
  { id: "home-language", label: "people from where I am from, or who speak my language", purpose: "meet", pairs: ["home-language"] },
  { id: "day-trip", label: "a day trip before or after the conference", purpose: "meet", pairs: ["day-trip", "local-tips"] },
];

// Weighted towards what people actually do in the evenings of a conference week.
export const SOCIAL_WEIGHTS = { "party-buddy": 5, food: 3, "city-explore": 3, "local-tips": 2, move: 2, "music-night": 2, culture: 1, quiet: 1, "home-language": 1, "day-trip": 1 };

export const CITIES = [
  { id: "atlanta", name: "Atlanta", w: 5, dates: { from: "2026-12-06", to: "2026-12-12" } },
  { id: "sydney", name: "Sydney", w: 4, dates: { from: "2026-12-06", to: "2026-12-12" } },
  { id: "paris", name: "Paris", w: 1, dates: { from: "2026-12-06", to: "2026-12-12" } },
];

// data/social/parties.json (the real list, not committed) wins over parties.sample.json.
export function loadParties(dir = "data/social") {
  const real = join(dir, "parties.json"), sample = join(dir, "parties.sample.json");
  const file = existsSync(real) ? real : sample;
  const list = JSON.parse(readFileSync(file, "utf8"));
  return { file, parties: list.map((p, i) => ({ id: p.id || `p${i + 1}`, ...p })) };
}

export function partiesFor(parties, city, n, rand) {
  const pool = parties.filter((p) => !p.city || p.city === city);
  return pool.map((p) => [rand(), p]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
}
