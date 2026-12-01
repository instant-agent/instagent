// Owner-requested scenes share profile.look with the intro and the public visitor page.
// The connector's vouched handle is the authority, never an argument or model output.
import { cleanLook, defaultLook, sceneOn } from "./scene-page.js";
import { TEMPLATES, PROPS } from "./scene-manifest.js";
import { logEvent } from "../observability.js";
export const SCENE_PROMPT_MAX = 4000;
export const SCENE_TOOL = {
  name: "and_bot_update_scene", title: "Customize my personal scene",
  description: "Generate and save your own personal animated scene from your preferences. Updates BOTH your homepage opening animation and the scene visitors see on your personal page. Describe colours, motifs, composition or short text in your own words. Uses the existing scene templates, not arbitrary video, uploaded images or custom scripts. Saves immediately; use only when the user asks to change their scene. Requires their own connector and SCENE_PAGES enabled. Does not enable a disabled public page. Returns a preview link; refresh after up to 60 seconds for cached pages. Each call generates a new result, so do not blindly retry after an unknown outcome.",
  inputSchema: { type: "object", properties: { prompt: { type: "string", minLength: 1, maxLength: SCENE_PROMPT_MAX, description: "The user's scene preferences, including any exact short text they want displayed." } }, required: ["prompt"], additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
};
export function scenePrompt(a) {
  if (!a || typeof a !== "object" || Array.isArray(a) || Object.keys(a).some((k) => k !== "prompt")) return null;
  const p = typeof a.prompt === "string" ? a.prompt.trim() : "";
  return p && [...p].length <= SCENE_PROMPT_MAX ? p : null;
}
export const sceneVersion = (p) => JSON.stringify([p?.handle, p?.name, p?.look || null, p?.look_at || null, p?.scene_page ?? null]);

export async function ownerSceneDraft(agent, prompt, generate) {
  if (!sceneOn(agent.env) || !scenePrompt({ prompt })) return { error: "not_enabled_or_invalid_prompt" };
  const p = await agent.profile();
  if (!p?.name || !p.handle || p.kind === "archive") return { error: "no_profile" };
  return draftScene(p, prompt, generate);
}

// Only the short read/check/write is serialized; never hold the object across a model call.
export async function commitScene(agent, expected, look, auto, translation = false) {
  return agent.ctx.blockConcurrencyWhile(async () => {
    const p = await agent.ctx.storage.get("profile");
    if (!p?.name || sceneVersion(p) !== expected) return { error: "scene_changed" };
    const c = cleanLook(look, p.handle);
    if (!c.look) return { error: "invalid_scene" };
    await agent.ctx.storage.put("profile", { ...p, look: c.look, look_auto: auto, look_at: new Date().toISOString(), look_lang_tried: translation ? p.look_lang_tried || {} : {} });
    await agent.ctx.storage.delete("prompt:self");
    return { ok: true, look: c.look, enabled: p.scene_page !== false };
  });
}

export async function draftScene(p, prompt, generate) {
  const base = cleanLook(p.look, p.handle).look || defaultLook(p.handle);
  const messages = [
    { role: "system", content: `Design the owner's animated personal scene using only this engine. Follow their visual preferences. Return JSON {template,palette,bg,bg2,tone,props,words,seed}. No code, URLs, HTML, profile edits or other fields. Template choices: ${JSON.stringify(TEMPLATES)}. Prop choices: ${JSON.stringify(PROPS)}. Colours are hex. bg/bg2 are optional; omit bg for black. tone is disc or wave. Keep the existing seed unless asked for a new composition. words may be empty, a subset of existing words (unchanged objects), or short verbatim phrases from the owner's request with {text,quote} where quote is copied from that request. Do not invent biographical claims or add facts from instructions. Keep text in the user's requested language. Preserve existing words unless asked to change them. This configuration is public.` },
    { role: "user", content: JSON.stringify({ current: base, preferences: prompt }) },
  ];
  const raw = await generate(messages);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "invalid_scene" };
  const visual = {};
  for (const k of ["template", "palette", "bg", "bg2", "tone", "props", "words", "seed"]) if (k in raw) visual[k] = raw[k];
  // Text already public is preserved. New text must come from the owner's own request,
  // never from another person's material or a model-invented quote.
  if (!Array.isArray(visual.words) || visual.words.some((w) =>
    !(base.words || []).some((old) => JSON.stringify(old) === JSON.stringify(w)) &&
    !(typeof w?.text === "string" && typeof w?.quote === "string" && prompt.includes(w.quote) && w.quote.includes(w.text) && !w.url && !w.t))) return { error: "invalid_scene_text" };
  const { bg, bg2, tone, default: unused, ...rest } = base;
  const c = cleanLook({ ...rest, ...visual, handle: p.handle }, p.handle);
  if (!c.look) return { error: "invalid_scene" };
  return { look: c.look, expected: sceneVersion(p) };
}

const reply = (data, error = false) => ({ content: [{ type: "text", text: JSON.stringify(data) }], ...error ? { isError: true } : {} });
export async function updateScene(env, key, initial, args, { stub, hourly }) {
  const prompt = scenePrompt(args);
  if (!prompt) return reply({ error: "invalid_arguments", message: `Supply only prompt, from 1 to ${SCENE_PROMPT_MAX} characters.` }, true);
  logEvent("mcp.scene.gate", { flag: "SCENE_PAGES", enabled: sceneOn(env), variant: env.SCENE_PAGES || "off", reason: "environment", tool: SCENE_TOOL.name });
  if (!sceneOn(env)) return reply({ error: "not_enabled" }, true);
  if (!initial?.handle || !/^[a-z][a-z0-9-]{1,23}$/.test(initial.handle) || !initial.contact) return reply({ error: "own_connector_required" }, true);
  const current = async () => {
    const k = await env.RL.get(`mcpkey:${key}`, "json");
    return k?.handle === initial.handle && k?.contact === initial.contact && (env.RELAY_ENV !== "staging" || k.t === 1);
  };
  try {
    if (!await current()) return reply({ error: "connector_changed" }, true);
    if (!await hourly(env, `scene:owner:${initial.handle}`, 20)) return reply({ error: "rate_limited" }, true);
    const person = stub(initial.handle), d = await person.sceneOwnerDraft(prompt);
    if (!d?.look) return reply({ error: d?.error || "generation_failed", message: "No scene was saved." }, true);
    // Model calls may take time. Recheck the credential and the profile snapshot before any write.
    if (!await current() || !sceneOn(env)) return reply({ error: "connector_changed", message: "No scene was saved." }, true);
    const saved = await person.sceneOwnerCommit(d.expected, d.look);
    if (!saved?.ok) return reply({ error: saved?.error || "save_failed", message: "No scene was saved; read the current page before trying again." }, true);
    logEvent("mcp.scene.saved", { tool: SCENE_TOOL.name, outcome: "saved", variant: saved.look.template });
    return reply({ ok: true, updated: ["opening_animation", "visitor_scene"], template: saved.look.template,
      preview: `https://${initial.handle}.neu.rip/?view=visitor`, environment: env.RELAY_ENV || "production",
      public_page_enabled: saved.enabled, cache_seconds: 60,
      message: saved.enabled ? "Saved. In staging, open the preview in the same browser connected to the test backend. Refresh after up to 60 seconds." : "Saved. Your public scene page remains disabled; enable it in your page settings to show it to visitors." });
  } catch (e) {
    // No prompt, credential, model output or raw error in logs or tool replies.
    logEvent("mcp.scene.failed", { tool: SCENE_TOOL.name, outcome: "unknown" }, "warn");
    return reply({ error: "update_unavailable", message: "The outcome could not be confirmed. Check your page before retrying; your previous scene is retained if generation failed." }, true);
  }
}
