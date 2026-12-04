import { lastJSON } from "./instant/last-json.js";

// Models sometimes put a bare ASCII quote inside a JSON string ("Alex"). Parse leniently:
// inside a string, a quote counts as the closing one only when what follows can end a value.
// A reply can also hold two objects (an answer, then a corrected one); the last whole object is the answer (lastJSON).
export function looseJSON(raw) {
  raw = String(raw ?? "");
  const t = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  try { return JSON.parse(t); } catch {}
  try { return repairJSON(t); } catch (e) {
    const last = lastJSON(raw, repairJSON);
    if (last) return last;
    throw e;
  }
}
function repairJSON(t) {
  let out = "", inStr = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr && c === "\\") { out += c + (t[i + 1] ?? ""); i++; continue; }
    if (c === '"') {
      if (!inStr) { inStr = true; out += c; continue; }
      const rest = t.slice(i + 1).match(/^\s*(.)/);
      if (!rest || ",:}]".includes(rest[1])) { inStr = false; out += c; } else out += '\\"';
      continue;
    }
    out += inStr && c === "\n" ? "\\n" : c;
  }
  return JSON.parse(out);
}

// A model's answer that has to be JSON. One path for every caller:
//   1. the call carries the shape (a JSON schema, sent as OpenRouter's response_format, which the Claude and DeepSeek
//      models follow); a shape with keys we cannot name in advance (one per person) goes without one
//   2. the reply is parsed leniently (the whole span, a repaired span, the last whole object)
//   3. it is checked: the schema's required fields and types, then the caller's own check
//   4. a reply that fails is answered once with what was wrong, and the model tries again
//   5. still wrong, the error says which call, what failed and how the reply began, and is logged as "llmjson"

// {type: "json_schema", ...} for a schema; none without one
export function responseFormat(schema, name = "answer") {
  return schema ? { type: "json_schema", json_schema: { name: String(name).replace(/[^\w-]/g, "_").slice(0, 64) || "answer", strict: true, schema } } : null;
}

// a schema in short: {points: ["string"], why: "string", ok: "boolean"} → a strict JSON schema (every key required,
// nothing else allowed); a "?" after a key makes it nullable rather than optional (strict schemas need every key)
export function shape(o) {
  if (Array.isArray(o)) return { type: "array", items: shape(o[0]) };
  if (o && typeof o === "object") {
    const properties = {}, required = [];
    for (const [k0, v] of Object.entries(o)) {
      const k = k0.replace(/\?$/, ""), s = shape(v);
      properties[k] = k0.endsWith("?") ? { anyOf: [s, { type: "null" }] } : s;
      required.push(k);
    }
    return { type: "object", properties, required, additionalProperties: false };
  }
  if (typeof o === "string" && o.includes("|")) return { type: "string", enum: o.split("|") };
  return { type: o === "int" ? "integer" : o };
}

// what is wrong with a value for a schema, or "": types and allowed values of what is there. A key left out is not wrong
// here (the model is asked for every key, but a reply without the shape may skip one the caller can do without): the
// caller's check says which it needs
export function schemaError(v, s, at = "") {
  if (!s) return "";
  if (s.anyOf) return s.anyOf.some((x) => !schemaError(v, x, at)) ? "" : `${at || "answer"}: not any of the allowed kinds`;
  const kind = Array.isArray(v) ? "array" : v === null ? "null" : Number.isInteger(v) ? "integer" : typeof v;
  const want = s.type;
  if (want && !(kind === want || (want === "number" && kind === "integer"))) return `${at || "answer"} should be ${want}, got ${kind}`;
  if (s.enum && !s.enum.includes(v)) return `${at || "answer"} should be one of ${s.enum.join(", ")}`;
  if (want === "object") {
    for (const [k, ps] of Object.entries(s.properties || {})) if (k in v) { const e = schemaError(v[k], ps, `${at ? at + "." : ""}${k}`); if (e) return e; }
  }
  if (want === "array" && s.items) for (let i = 0; i < v.length; i++) { const e = schemaError(v[i], s.items, `${at || "answer"}[${i}]`); if (e) return e; }
  return "";
}

// call(messages, format) → the reply text. parse(text) → a value or throws. o: {schema, check(v) → "" or what is wrong,
// tag, tries (2), log}
export async function askJSON(call, messages, o = {}) {
  const tries = o.tries ?? 2;
  let fmt = responseFormat(o.schema, o.tag);
  let msgs = messages, last = "", why = "";
  for (let t = 0; t < tries; t++) {
    let raw = "";
    try { raw = String(await call(msgs, fmt) ?? ""); }
    // a call that failed goes once more without the shape (a provider that refuses response_format must not fail it)
    catch (e) { why = `call: ${String(e?.message || e).slice(0, 200)}`; last = ""; fmt = null; continue; }
    last = raw;
    let v = null;
    try { v = o.parse ? o.parse(raw) : JSON.parse(raw); } catch (e) { why = `not JSON (${String(e?.message || e).slice(0, 80)})`; }
    if (v != null && typeof v !== "object") { why = "not a JSON object"; v = null; }
    if (v != null) {
      try { why = schemaError(v, o.schema) || (o.check ? String(o.check(v) || "") : ""); }
      catch (e) { why = `check: ${String(e?.message || e).slice(0, 120)}`; }
      if (!why) return v;
    } else if (!why) why = "empty reply";
    // once more, told what was wrong; a reply too long to show back is not repeated in full
    msgs = [...messages, { role: "assistant", content: raw.slice(0, 6000) || "(nothing)" }, { role: "user", content: `That reply could not be used: ${why}. Send it again as one JSON object only, nothing before or after it.` }];
  }
  const err = new Error(`${o.tag || "llm json"}: ${why}${last ? ` (reply began: ${last.replace(/\s+/g, " ").slice(0, 160)})` : ""}`);
  if (o.log) o.log("llmjson", o.tag || "", why, last.replace(/\s+/g, " ").slice(0, 300));
  else logEvent("model.json_invalid", {}, "warn");
  throw err;
}
import { logEvent } from "./observability.js";
