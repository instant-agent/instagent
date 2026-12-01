import { DirEntry, Env, cosine, embedDocs, embedQueries, httpError, llm, terms } from "./shared";

// The directory is the only cross-person store: one summary + vector per agent,
// used by the finder. Full chunks stay inside each person's Durable Object.

export async function upsertDirectory(env: Env, e: Omit<DirEntry, "vec">, summary: string) {
  const [vec] = await embedDocs(env, [summary]);
  const full: DirEntry[] = ((await env.RL.get("dir:full", "json")) as DirEntry[] | null) || [];
  const next = [...full.filter((x) => x.handle !== e.handle), { ...e, vec }];
  await env.RL.put("dir:full", JSON.stringify(next));
  await env.RL.put("dir", JSON.stringify(next.map(({ vec: _v, ...rest }) => rest)));
}

export async function removeFromDirectory(env: Env, handle: string) {
  const full: DirEntry[] = ((await env.RL.get("dir:full", "json")) as DirEntry[] | null) || [];
  const next = full.filter((x) => x.handle !== handle);
  await env.RL.put("dir:full", JSON.stringify(next));
  await env.RL.put("dir", JSON.stringify(next.map(({ vec: _v, ...rest }) => rest)));
}

export async function find(env: Env, query: string, exclude: string[] = [], lang?: "zh" | "en") {
  if (!query.trim()) throw httpError("query required", 400);
  const full: DirEntry[] = ((await env.RL.get("dir:full", "json")) as DirEntry[] | null) || [];
  const [q] = await embedQueries(env, [query]);
  // The whole pool goes to the model (cosine order is only a hint); it decides who fits and how many.
  const shortlist = full.filter((e) => !exclude.includes(e.handle)).map((e) => ({ e, s: cosine(q, e.vec) })).sort((a, b) => b.s - a.s);
  const roster = shortlist.map(({ e }) => `@${e.handle} | ${e.name} | ${e.affiliation || ""} | ${e.city || ""} | ${e.blurb || e.focus || ""}${e.blurb && e.focus ? ` | NeurIPS: ${e.focus}` : ""}`).join("\n");
  const zh = lang ? lang === "zh" : /[一-鿿]/.test(query);
  const raw = await llm(env, [
    { role: "system", content: `You match people in a NeurIPS 2026 attendee pool to a request. Judge each person on their actual work. Return ONLY JSON:
{"intro":"one short sentence leading into the list","matches":[{"handle":"...","fit":"strong|partial","why":"one short sentence, specific to their work"}]}
- Include everyone who genuinely fits — no fixed number. One person is fine; fifteen is fine. Don't pad with people who don't fit.
- fit=strong when their own work is directly on the request; partial when it is adjacent but worth knowing. Order: most useful first.
- intro: say plainly what you found (e.g. that only two work on this directly, or that nobody does but these are close). ${exclude.length ? "The user asked for more people beyond those already shown." : ""}
- Keep technical terms in English (agent, memory, RL…); never translate agent as 代理 or 智能体.
- Never guess gender from a name: in Chinese use the name, 其, or drop the subject — 他/她 only if pronouns are stated; in English use the name or they/them.
- If nobody fits: {"intro":"…say so…","matches":[]}.` },
    { role: "user", content: `Request: ${query}\n\nRoster:\n${roster}\n\nWrite intro and every "why" in ${zh ? "Chinese (简体中文)" : "English"}.` },
  ], 1500);
  let intro = "";
  let matches: { handle: string; why: string; fit?: string }[] = [];
  try { const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); matches = j.matches || []; intro = j.intro || ""; } catch {
    // truncated JSON → salvage complete {handle, why} pairs
    matches = [...raw.matchAll(/"handle"\s*:\s*"([^"]+)"\s*,\s*"fit"\s*:\s*"(\w+)"\s*,\s*"why"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => ({ handle: m[1], fit: m[2], why: m[3] }));
    intro = (raw.match(/"intro"\s*:\s*"((?:[^"\\]|\\.)*)"/) || [])[1] || "";
  }
  const by = new Map(full.map((e) => [e.handle, e]));
  matches = matches.map((m) => ({ ...m, handle: String(m.handle).replace(/^@/, "").toLowerCase() })).filter((m) => by.has(m.handle));
  const lines = matches.map((m, i) => {
    const e = by.get(m.handle)!;
    const tag = m.fit === "partial" ? (zh ? "〔沾边〕" : "[adjacent] ") : "";
    return `${i + 1}. ${tag}${e.name}（${e.affiliation || "?"}，${e.city || "?"}）\n   ${terms(m.why)}\n   @${e.handle}`;
  });
  const answer = (intro ? terms(intro) : "") + (matches.length ? "\n\n" + lines.join("\n\n") +
    (zh ? "\n\n想问谁就直接说名字或数字，也可以让这几位一起回答。" : "\n\nName anyone (or a number) to ask them, or ask them all at once.") : "");
  return {
    matches: matches.map((m) => ({ ...m, name: by.get(m.handle)!.name })),
    shortlist: shortlist.map(({ e, s }) => ({ handle: e.handle, score: +s.toFixed(3) })),
    answer,
  };
}
