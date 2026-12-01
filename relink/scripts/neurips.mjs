// Shared by the seed and experiment scripts: the node, its aspect vocabulary, and
// the one handle rule both must agree on.

export const NODE = {
  id: "neurips-2026",
  name: "NeurIPS 2026",
  window: { from: "2026-11-25", to: "2026-12-14" },
  roles: ["author", "attendee", "organizer"],
  admission: ["code:personal", "code:shared", "proof:program_listing"],
  after_window: "alumni_read",
};

// The event's shared directions (spec §10.2). Coarse on purpose: the owner's own
// text sits beside the aspect and carries the detail.
export const ASPECTS = [
  { id: "job-seeking", label: "looking for a job or internship", purpose: "hire", pairs: ["hiring"] },
  { id: "hiring", label: "hiring for a team, lab or startup", purpose: "hire", pairs: ["job-seeking"] },
  { id: "hard-skill", label: "learning a practical hard skill from someone who has done it", purpose: "consult", pairs: ["hard-skill"] },
  { id: "build-together", label: "an engineering partner to build or ship something", purpose: "collab", pairs: ["build-together"] },
  { id: "co-author", label: "a co-author for a paper or benchmark", purpose: "collab", pairs: ["co-author"] },
  { id: "cofounder", label: "a co-founder", purpose: "collab", pairs: ["cofounder"] },
  { id: "fundraising", label: "raising money", purpose: "invest", pairs: ["investing"] },
  { id: "investing", label: "looking for companies or people to back", purpose: "invest", pairs: ["fundraising"] },
  { id: "compute-data", label: "compute, data or infrastructure access", purpose: "other" },
  { id: "career-advice", label: "advice on a career move", purpose: "consult" },
  { id: "meetup", label: "people to meet on site: dinner, a run, a side event", purpose: "meet", pairs: ["meetup"] },
];

const HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])$/;
export function handleOf(d, file) {
  const h = String(d.handle || file.replace(/\.json$/, "")).toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 32);
  return HANDLE_RE.test(h) ? h : null;
}
