// Text supplied to a person's bot is kept whole for review and split into tagged chunks for search.
// Older profiles only have chunks. Their review copy is reconstructed and explicitly marked as stitched.

const ROLE_TAG = { self: "own words", lead: "first-author / own work", contrib: "co-authored" };
export const REMOVED_SOURCE_TEXT = { en: "(They removed this document.)", zh: "（本人删掉了这份资料。）" };

export function removedSourceIds(sql) {
  return new Set(sql.exec("SELECT source_id FROM srctext WHERE text IN (?, ?)", REMOVED_SOURCE_TEXT.en, REMOVED_SOURCE_TEXT.zh)
    .toArray().map((r) => r.source_id));
}

export function isRemovedSource(sql, source) {
  return !!source?.removed || Boolean(source && sql.exec(
    "SELECT 1 FROM srctext WHERE source_id = ? AND text IN (?, ?)", source.id, REMOVED_SOURCE_TEXT.en, REMOVED_SOURCE_TEXT.zh
  ).toArray().length);
}

export function chunkSource(s, who, size = 1200, overlap = 150) {
  const sections = [];
  if (/^#{1,2}\s/m.test(s.text)) {
    let cur = { heading: "", text: "" };
    for (const line of s.text.split("\n")) {
      const h = line.match(/^#{1,2}\s+(.*)/);
      if (h) {
        if (cur.text.trim()) sections.push(cur);
        cur = { heading: h[1].trim(), text: "" };
      } else cur.text += line + "\n";
    }
    if (cur.text.trim()) sections.push(cur);
  } else {
    sections.push({ heading: "", text: s.text });
  }
  const role = s.role || "self";
  const tag = ROLE_TAG[role] + (s.author_pos ? `, author ${s.author_pos}` : "");
  const out = [];
  const push = (heading, body) => out.push({ sourceId: s.id, project: s.label, url: s.url, idx: out.length, role, text: `[${who} \xB7 ${s.label} \xB7 ${tag}]${heading ? " " + heading : ""}
${body}` });
  for (const sec of sections) {
    const t = sec.text.trim();
    let buf = "";
    for (const para of t.split(/\n{2,}/)) {
      if (buf && buf.length + para.length + 2 > size) {
        push(sec.heading, buf);
        buf = "";
      }
      if (para.length > size) {
        for (let i = 0; i < para.length; i += size - overlap) push(sec.heading, para.slice(i, i + size));
      } else buf = buf ? `${buf}

${para}` : para;
    }
    if (buf.trim().length >= 40 || buf && !out.length) push(sec.heading, buf);
    // a short tail (under 40 characters) joins the piece before it instead of being dropped (11-04): nothing a source
    // says is lost, and that piece is at most a heading and 40 characters over its size
    else if (buf.trim()) { const last = out[out.length - 1], same = !sec.heading || last.text.split("\n", 1)[0].endsWith(` ${sec.heading}`); last.text += same ? `\n\n${buf}` : `\n\n## ${sec.heading}\n${buf}`; }
  }
  return out;
}

// a source's whole text, kept (or replaced) beside its chunks
export function keepSourceText(sql, id, text) { if (id && text) sql.exec("INSERT OR REPLACE INTO srctext (source_id, text) VALUES (?, ?)", String(id), String(text)); }

// older bots (built before 11-04) have no whole texts: the ones their builder still holds are put back here without
// touching the chunks (POST /admin/srctext/<h>, scripts relink-relay/pool/backfill_srctext.py); each matched to a
// source of this bot by id, else label, else url, and only where none is kept yet unless force
export function fillSourceText(sql, profile, sources, force = false) {
  const idx = profile.sourceIndex || [], have = new Set(sql.exec("SELECT source_id FROM srctext").toArray().map((r) => r.source_id));
  const out = { kept: [], skipped: [], unmatched: [] };
  for (const x of Array.isArray(sources) ? sources : []) {
    const hit = idx.find((s) => x.id && s.id === x.id && (!x.label || s.label === x.label)) || idx.find((s) => x.label && s.label === x.label) || idx.find((s) => x.url && s.url === x.url);
    if (!hit || !String(x.text || "").trim()) { out.unmatched.push(x.id || x.label || x.url || "?"); continue; }
    if (have.has(hit.id) && !force) { out.skipped.push(hit.id); continue; }
    keepSourceText(sql, hit.id, x.text); have.add(hit.id); out.kept.push(hit.id);
  }
  return out;
}

// the material this bot holds, as whole texts again (11-04, a prepared speaker's or organizer's review page: every
// source listed as read, each theirs to take out or correct): each source's chunks in order, the tag line taken off,
// the section headings back as "## …", the 150-character overlap of a long paragraph's pieces removed
export function wholeSources(sql, profile) {
  const kept = new Map(sql.exec("SELECT source_id, text FROM srctext").toArray().map((r) => [r.source_id, r.text]));
  const rows = sql.exec("SELECT source_id, idx, role, text FROM chunks ORDER BY source_id, idx").toArray(), by = new Map();
  for (const r of rows) { if (!by.has(r.source_id)) by.set(r.source_id, []); by.get(r.source_id).push(r); }
  return (profile.sourceIndex || []).map((s) => {
    const cs = (by.get(s.id) || []).sort((a, b) => a.idx - b.idx);
    if (kept.get(s.id)) return { id: s.id, label: s.label || "", url: s.url || "", role: cs[0]?.role || "self", text: String(kept.get(s.id)).trim() };
    // stitched from the chunks (a bot from before 11-04 with no kept text): a short tail may be missing, so it says so
    let out = "", head = "", prev = "";
    for (const c of cs) {
      const t = String(c.text || ""), nl = t.indexOf("\n"), first = nl < 0 ? t : t.slice(0, nl), body = nl < 0 ? "" : t.slice(nl + 1);
      const h = (first.match(/^\[[^\]]*\]\s?(.*)$/) || [])[1] || "";
      if (h && h !== head) { out += `${out ? "\n\n" : ""}## ${h}\n`; head = h; }
      let b = body;
      const tail = prev.slice(-150);
      if (tail.length === 150 && b.startsWith(tail)) b = b.slice(150);
      else if (out && !out.endsWith("\n")) out += "\n\n";
      out += b; prev = body;
    }
    return { id: s.id, label: s.label || "", url: s.url || "", role: cs[0]?.role || "self", text: out.trim(), stitched: true };
  }).filter((x) => x.text);
}

export function sourcePieces(sql, p) {
  const by = new Map();
  for (const r of sql.exec("SELECT source_id, project, url, role, idx, text FROM chunks ORDER BY source_id, url, idx").toArray()) {
    const k = `${r.source_id}|${r.url || ""}`;
    if (!by.has(k)) by.set(k, { id: r.source_id, label: r.project, url: r.url || "", role: r.role, pieces: [] });
    by.get(k).pieces.push(String(r.text || ""));
  }
  return { handle: p.handle, name: p.name, affiliation: p.affiliation || "", links: p.links || {}, index: p.sourceIndex || [], sources: [...by.values()] };
}
