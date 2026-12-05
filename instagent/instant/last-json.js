// The last whole JSON object in a model reply. A reply can hold two objects (an answer, then a corrected one);
// the later one is the answer. `loose` parses a segment that JSON.parse rejects.
export function lastJSON(raw, loose = null) {
  const t = String(raw || ""), found = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== "{") continue;
    let depth = 0, str = false, end = -1;
    for (let j = i; j < t.length; j++) {
      const c = t[j];
      if (str) { if (c === "\\") j++; else if (c === '"') str = false; continue; }
      if (c === '"') str = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) { end = j; break; }
    }
    if (end < 0) break;
    const seg = t.slice(i, end + 1);
    let v = null;
    try { v = JSON.parse(seg); } catch { try { v = loose ? loose(seg) : null; } catch { v = null; } }
    if (v && typeof v === "object") { found.push(v); i = end; }
  }
  return found.length ? found[found.length - 1] : null;
}
