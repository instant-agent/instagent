// Personal background picker, ported from Intercontext 87ba601f.
// Drafts use only this owner's material. Nothing is published before Use.
import { TEMPLATES } from "./scene-manifest.js";
import { pickable } from "./scene-spec.js";
import { sceneVersion } from "./mcp-scene.js";
import { cleanLook, sceneOn, defaultLook } from "./scene-page.js";
import { logEvent } from "../observability.js";

const PICK_IDS = ["orbit", "bloom", "line", "script", "stars", "form", "thread", "tide", "spiro", "print", "mobile", "ripple", "dots", "bands", "poster", "boil", "horizon", "radar", "branch", "metro", "fiesta", "arcs", "grid", "reach", "prism", "surface", "traces", "align", "cells", "roots", "flight", "campus", "rail", "skyline", "postcard", "canvas", "running", "summit", "water", "racket", "teamball", "gym", "ride", "dance", "stage", "studio", "reading", "screen", "puzzle", "arcade", "code", "maker", "writing", "lingo", "food", "pets", "people", "sky", "summitflat", "petsflat", "stageflat"];
export const pickTemplates = () => PICK_IDS.filter(id => TEMPLATES.some(t => t.id === id) && pickable(id));
export const PICK_HOUR = 6, PICK_ATTEMPTS = 18, PICK_STALE = 15 * 60e3;
// Legacy starts include failed attempts. Keep them for the hard model-attempt cap;
// successful previews have their own counter so failed writes do not spend that quota.
const KEY = "scenePick", STARTS = "scenePick:starts", READY = "scenePick:ready";
const stateOf = p => p.state === "working" && Date.now() - p.at > PICK_STALE ? "failed" : p.state;
const liveLook = p => cleanLook(p.look, p.handle).look || defaultLook(p.handle);

export async function pickOptions(agent) {
  const p = await agent.ctx.storage.get("profile");
  if (!p?.name || !p.handle) return { error: "no_bot" };
  const pending = await agent.ctx.storage.get(KEY);
  return { templates: pickTemplates(), look: liveLook(p), pending: pending ? { id: pending.id, template: pending.template, state: stateOf(pending) } : null };
}

export async function pickStart(agent, template) {
  if (!pickTemplates().includes(template)) return { error: "bad_template" };
  return agent.ctx.blockConcurrencyWhile(async () => {
    if (!sceneOn(agent.env)) return { error: "not_enabled" };
    const st = agent.ctx.storage, p = await st.get("profile");
    if (!p?.name || !p.handle) return { error: "no_bot" };
    const now = Date.now(), starts = ((await st.get(STARTS)) || []).filter(t => now - t < 36e5);
    const ready = ((await st.get(READY)) || []).filter(t => now - t < 36e5);
    const limited = ready.length >= PICK_HOUR ? ready : starts.length >= PICK_ATTEMPTS ? starts : null;
    if (limited) return { error: "rate_limited", limit: limited === ready ? "previews" : "attempts", retry_after: Math.ceil((limited[0] + 36e5 - now) / 1000) };
    const pending = { id: crypto.randomUUID(), template, state: "working", expected: sceneVersion(p), material: await agent.sceneMaterialVersion(), at: now };
    await st.put({ [STARTS]: [...starts, now], [KEY]: pending });
    const due = await st.getAlarm();
    if (!due || due > now) await st.setAlarm(now);
    logEvent("scene.pick.started", { step: template, job_id: pending.id });
    return { id: pending.id, state: "working", template };
  });
}

export async function pickRun(agent) {
  const st = agent.ctx.storage;
  for (let n = 0; n < 3; n++) {
    const pending = await agent.ctx.blockConcurrencyWhile(async () => {
      const p = await st.get(KEY);
      if (!p || stateOf(p) !== "working" || p.ran) return null;
      if (!sceneOn(agent.env)) { await st.put(KEY, { ...p, state: "failed", why: "not_enabled" }); return null; }
      await st.put(KEY, { ...p, ran: Date.now() });
      // If this alarm dies during generation, the next one makes the timeout visible.
      await st.setAlarm(p.at + PICK_STALE);
      return p;
    });
    if (!pending) return;
    let draft;
    try { draft = await agent.sceneSpecDraft({ template: pending.template }); } catch { draft = { errs: ["generation_failed"] }; }
    const replaced = await agent.ctx.blockConcurrencyWhile(async () => {
      const current = await st.get(KEY);
      if (current?.id !== pending.id) return true;
      const ok = sceneOn(agent.env) && stateOf(current) === "working" && draft?.look?.template === pending.template;
      const update = { [KEY]: ok ? { ...current, state: "ready", look: draft.look, notice: draft.omitted ? "unverified_text_omitted" : null } : { ...current, state: "failed", why: draft?.empty ? "no_material" : "generation_failed" } };
      if (ok) { const now = Date.now(); update[READY] = [...((await st.get(READY)) || []).filter(t => now - t < 36e5), now]; }
      await st.put(update);
      logEvent("scene.pick.generated", { job_id: pending.id, step: pending.template, outcome: ok ? "ready" : "failed" });
      return false;
    });
    if (!replaced) return;
  }
  // Rapid replacements must not leave the newest request waiting without an alarm.
  await st.setAlarm(Date.now());
}

export async function pickStatus(agent, template, id) {
  const p = await agent.ctx.storage.get(KEY);
  if (!p || p.template !== template || (id && id !== p.id)) return { state: "failed", error: "not_pending" };
  const state = stateOf(p);
  return { id: p.id, template, state, ...(state === "ready" ? { look: p.look, notice: p.notice || null } : {}), ...(state === "failed" ? { error: p.why || "timeout" } : {}) };
}

export async function pickUse(agent, template, id) {
  // Share commitScene's short object lock; persist the profile and consume the draft
  // in one SQLite transaction, so failures and competing Use requests remain retryable.
  return agent.ctx.blockConcurrencyWhile(async () => {
    if (!sceneOn(agent.env)) return { error: "not_enabled" };
    const material = await agent.sceneMaterialVersion();
    return agent.ctx.storage.transactionSync(() => {
      const st = agent.ctx.storage.kv, pending = st.get(KEY), p = st.get("profile");
      if (!pending || pending.template !== template || pending.id !== id) return { error: "not_pending" };
      if (stateOf(pending) !== "ready") return { error: "not_ready" };
      if (!p?.name || sceneVersion(p) !== pending.expected) return { error: "scene_changed" };
      if (material !== pending.material) return { error: "scene_changed" };
      const look = cleanLook(pending.look, p.handle).look;
      if (!look) return { error: "invalid_scene" };
      st.put("profile", { ...p, look, look_auto: false, look_at: new Date().toISOString(), look_lang_tried: {} });
      st.delete("prompt:self"); st.delete(KEY);
      logEvent("scene.pick.saved", { step: template, job_id: id });
      return { ok: true, look, handle: p.handle };
    });
  });
}

export async function scenePickRequest(req, env, d, use = false) {
  const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...d.cors } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: d.cors });
  const enabled = sceneOn(env);
  logEvent("scene.pick.gate", { flag: "SCENE_PAGES", enabled, variant: enabled ? "on" : "off", reason: "environment" });
  if (!enabled) return out({ error: "not_found" }, 404);
  if (req.method !== "POST" && (use || req.method !== "GET")) return out({ error: "method_not_allowed" }, 405);
  if (!d.validIdentityWrite(req, env)) return out({ error: "forbidden" }, 403);
  try {
    const principal = await d.webPrincipal(req, env), session = String(principal?.contact || "");
    if (!/^web-[a-z0-9]{6,16}$/.test(session)) return out({ error: "session_required" }, 401);
    // Only the existing browser session owns a bot. No invitation or networking vouch.
    const handle = await d.ownerOf(env, session);
    if (!handle) return out({ error: "no_bot" }, 403);
    const person = d.doStub(env.PERSON, handle);
    let result;
    if (req.method === "GET") {
      const q = new URL(req.url).searchParams;
      result = q.has("template") ? await person.scenePickStatus(q.get("template"), q.get("id")) : await person.scenePickOptions();
    } else {
      const body = await req.json().catch(() => null);
      if (!body || typeof body.template !== "string" || (use && typeof body.id !== "string")) return out({ error: "invalid_request" }, 400);
      result = use ? await person.scenePickUse(body.template, body.id) : await person.scenePickStart(body.template);
    }
    return out(result, result?.error === "rate_limited" ? 429 : result?.error === "scene_changed" || result?.error === "not_pending" ? 409 : result?.error === "no_bot" ? 403 : result?.error ? 400 : 200);
  } catch {
    logEvent("scene.pick.unavailable", { outcome: "unknown" }, "warn");
    return out({ error: "unavailable" }, 503);
  }
}
