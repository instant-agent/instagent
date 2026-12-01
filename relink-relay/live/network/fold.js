// One bot folded into another by the operator (11-30, the NeurIPS phone test, B1: someone owned the prepared @shaoxuan by
// the identity registry and then built @qsx of their own; the user: fold @shaoxuan into @qsx, keep @shaoxuan as another
// name, the chat answers as @qsx). The steps of wantedMerge (index.js), without the "是" said in the chat and without
// anyone having to wait for the prepared bot:
//   - everyone waiting for `from` becomes a request to `to`;
//   - what `from` holds that `to` lacks is added to `to` (prepLinkInto);
//   - wanted:merged:<from> = to (new requests to `from` go to `to`), and each of its speaker codes marked merged;
//   - `from` leaves the presets and every event's member list; its waiting list is cleared.
// With a contact: its identity moves from `from` to `to` in the registry (foldContact), and its owner:, ownerc:<to>,
// imdraft:, review: and agentof: follow; ownerc:<from> stays, so it still reaches them.
// Then `from` becomes a whole other name of `to` (the user, 11-30: "＠shaoxuan 的所有入口都通向 ＠qsx"), as a renamed
// bot's old name is (handles.js): byShown[from] = to (shownAlias), so an @mention, ask_person, a knock, <from>.and.bot,
// /a/<from> and a card reach `to`; the registry holds the name for `to` (holdHandle fold: nobody can claim, import or
// build it; its bindings are not revoked and nothing is deleted, unlike retireHandle); and `from` leaves the directory
// (dir, dir:full and the people index: removeFromDirectory), so finding people never shows the same person twice. Its
// PERSON object and every key under it stay as they were.
//
// dry (the default) changes nothing and says what would change. Either way every key and registry record it would touch
// is read first and returned as it was (before), for the operator to keep.
//
// d: {env, registry(op, input), ownerOf(contact), isBot(handle), seekers(handle, node), knock(seeker, to), linkInto(to,
// from, zh), presetsChanged(), memberNodes(handle), membersRemove(node, handle), waiting(handle), waitClear(handle, list),
// handles() the stored name map, alias(from, to), dirEntry(handle), dirRemove(handle)}
import { shownAlias } from "../handles.js";
import { PROFILE_UNAVAILABLE } from "../context/profile-read.js";
const HANDLE = /^[a-z][a-z0-9-]{1,40}$/;

function ownerKeys(c) {
  if (c.startsWith("web-") || c.includes("@")) return [`owner:${c}`];
  const d = c.replace(/\D/g, "");
  return d.length >= 10 && d.length <= 15 ? [`owner-exact:+${d}`, `owner:${d.slice(-11)}`, `owner:${d.slice(-10)}`] : [];
}
const raw = async (env, key) => { const v = await env.RL.get(key); return v === undefined ? null : v; };
const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch { return null; } };

// the speaker codes that lead to a handle (KV code:<code> naming it, wanted:<code> its record), merged ones too
async function wantedCodes(env, h) {
  const out = [];
  let cursor;
  do {
    const l = await env.RL.list({ prefix: "wanted:", ...cursor ? { cursor } : {} });
    for (const k of l.keys) {
      if (!/^wanted:[A-Z0-9]{4,16}$/.test(k.name)) continue;
      const code = k.name.slice(7), c = parse(await raw(env, `code:${code}`));
      if (String(c?.handle || c?.prep || "").toLowerCase() !== h) continue;
      out.push({ code, node: c.node || env.IM_NODE || "", codeRec: await raw(env, `code:${code}`), rec: await raw(env, k.name) });
    }
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  return out;
}

export async function foldBot(d, input = {}) {
  const env = d.env, from = String(input.from || "").trim().toLowerCase().replace(/^[@＠]/, ""), to = String(input.to || "").trim().toLowerCase().replace(/^[@＠]/, "");
  const contact = String(input.contact || "").trim().toLowerCase(), dry = input.dry !== false, zh = input.lang !== "en";
  if (!HANDLE.test(from) || !HANDLE.test(to) || from === to) return { status: 400, error: "from_and_to" };
  if (contact && contact.length > 80) return { status: 400, error: "bad_contact" };
  // `to` must be a live bot, never a retired handle; `from` may be anything not yet folded elsewhere
  const toStatus = await d.registry("handleStatus", { handle: to });
  if (!toStatus?.ok) return { status: 503, error: "identity_unavailable" };
  if (toStatus.retired) return { status: 409, error: "to_retired" };
  const targetExists = await d.isBot(to).catch(() => null);
  if (targetExists === null) return { status: 503, error: PROFILE_UNAVAILABLE };
  if (!targetExists) return { status: 404, error: "to_not_a_bot" };
  const merged = await raw(env, `wanted:merged:${from}`);
  if (merged && merged !== to) return { status: 409, error: "already_folded", into: merged };
  // the name: free to become `to`'s (not another bot's name, `to` not a name itself), and not held for someone else
  const handles = await d.handles(), alias = shownAlias(handles, from, to);
  if (alias.error) return { status: 409, error: alias.error, ...alias.holder ? { holder: alias.holder } : {} };
  const fromStatus = await d.registry("handleStatus", { handle: from });
  if (!fromStatus?.ok) return { status: 503, error: "identity_unavailable" };
  if (fromStatus.retired && fromStatus.heldFor !== to) return { status: 409, error: fromStatus.heldFor ? "from_held_for_another" : "from_deleted", ...fromStatus.heldFor ? { holder: fromStatus.heldFor } : {} };
  const fromBindings = (await d.registry("bindingsOf", { handle: from }))?.bindings || [];
  // the accounts that stay on `from` after this fold (the contact named here moves first): each one its own fold
  const stay = fromBindings.filter((b) => String(b.contact || "").toLowerCase() !== contact);

  // everything it would touch, as it is now
  const codes = await wantedCodes(env, from), nodes = [...new Set([...codes.map((x) => x.node), ...(await d.memberNodes(from)).map((x) => x.node)])].filter(Boolean);
  const kv = {};
  for (const k of [`wanted:merged:${from}`, "presets", `ownerc:${from}`, `ownerc:${to}`, `onboarding:${to}`, `connwait:${from}`]) kv[k] = await raw(env, k);
  for (const x of codes) { kv[`code:${x.code}`] = x.codeRec; kv[`wanted:${x.code}`] = x.rec; }
  const presets = parse(kv.presets) || {};
  kv.presets = presets[from] ? { [from]: presets[from] } : null; // only its own entry: the whole list is not this fold's
  let owner = null, reg = null;
  if (contact) {
    try { owner = await d.ownerOf(contact) || null; } catch { return { status: 503, error: "identity_unavailable" }; }
    if (owner && owner !== from && owner !== to) return { status: 409, error: "contact_owns_another", owner };
    for (const k of [...ownerKeys(contact), `imdraft:${contact}`, `review:${contact}`, `agentof:${contact}`]) kv[k] = await raw(env, k);
    reg = await d.registry("foldContact", { contact, from, to, dry: true });
    if (!reg?.ok) return { status: reg?.error === "binding_conflict" || reg?.error === "bot_retired" || reg?.error === "revoked" ? 409 : 503, error: reg?.error || "identity_unavailable", before: { kv, registry: reg?.before || null } };
  }
  const seekers = [];
  for (const node of nodes.length ? nodes : [env.IM_NODE || ""]) for (const s of await d.seekers(from, node)) if (s.state === "wait" && s.key !== to && !seekers.some((x) => x.key === s.key)) seekers.push({ ...s, node });
  const waiting = await d.waiting(from);
  const members = await d.memberNodes(from);
  const builtFrom = parse(kv[`onboarding:${to}`])?.draftId || "";
  const dirEntry = await d.dirEntry(from);
  const renames = alias.names.some((n) => handles.byShown[n] !== to) || handles.shown[from] !== undefined;
  const review = contact ? parse(kv[`review:${contact}`]) : null;

  // what it does, in order
  const plan = [
    ...contact && reg && !reg.already && reg.known !== false ? [`registry: ${contact} ${reg.before?.identity?.handle || "(no handle)"} -> ${to}`] : [],
    ...contact && reg?.known === false ? [`registry: ${contact} unknown there; KV only`] : [],
    ...contact ? ownerKeys(contact).filter((k, i) => i === 0 || kv[k] === from).filter((k) => kv[k] !== to).map((k) => `${k}: ${kv[k] ?? "(none)"} -> ${to}`) : [],
    ...contact && kv[`ownerc:${to}`] !== contact ? [`ownerc:${to}: ${kv[`ownerc:${to}`] ?? "(none)"} -> ${contact}`] : [],
    ...contact && builtFrom && kv[`imdraft:${contact}`] !== builtFrom ? [`imdraft:${contact}: ${kv[`imdraft:${contact}`] ?? "(none)"} -> ${builtFrom}`] : [],
    ...contact && review?.handle === from ? [`review:${contact}: handle ${from} -> ${to}`] : [],
    ...contact && kv[`agentof:${contact}`] === from ? [`agentof:${contact}: ${from} -> ${to}`] : [],
    ...seekers.map((s) => `request to @${to} from ${s.name || s.key} (was waiting for @${from})`),
    `sources of @${from} that @${to} lacks: added to @${to}`,
    ...kv[`wanted:merged:${from}`] !== to ? [`wanted:merged:${from} -> ${to}`] : [],
    ...codes.filter((x) => parse(x.rec)?.merged !== to).map((x) => `wanted:${x.code} merged -> ${to}`),
    ...presets[from] ? [`presets: ${from} removed`] : [],
    ...members.map((m) => `members of ${m.node}: ${from} removed`),
    ...waiting.length ? [`connwait:${from}: ${waiting.length} cleared`] : [],
    ...dirEntry ? [`directory: ${from} removed (dir, dir:full, people index)`] : [],
    ...renames ? [`names: ${alias.names.map((n) => "@" + n).join(", ")} -> @${to}`] : [],
    ...!(fromStatus.retired && fromStatus.heldFor === to) ? [`registry: name ${from} held for ${to} (bindings kept${stay.length ? `: ${stay.map((b) => b.contact).join(", ")} still bound to ${from}` : ""})`] : [],
  ];
  // the name map's entries it changes, the registry's word on `from` and who is still bound to it, its directory entry
  const names = { shown: { [from]: handles.shown[from] ?? null }, byShown: Object.fromEntries(alias.names.map((n) => [n, handles.byShown[n] ?? null])) };
  const before = { kv, registry: reg?.before || null, fromHandle: { status: fromStatus, bindings: fromBindings }, names, dir: dirEntry || null, members, seekers: seekers.map(({ av, ...s }) => s), waiting };
  if (dry) return { status: 200, ok: true, dry: true, from, to, contact: contact || null, owner, plan, before };

  // the person first: nothing else is moved if the registry does not move them
  const done = [];
  try {
    if (contact) {
      if (reg.known !== false && !reg.already) {
        const r = await d.registry("foldContact", { contact, from, to, dry: false });
        if (!r?.ok) return { status: 503, error: r?.error || "identity_unavailable", before, done };
        done.push("registry");
      }
      for (const [i, k] of ownerKeys(contact).entries()) if ((i === 0 || kv[k] === from) && kv[k] !== to) { await env.RL.put(k, to); done.push(k); }
      if (kv[`ownerc:${to}`] !== contact) { await env.RL.put(`ownerc:${to}`, contact); done.push(`ownerc:${to}`); }
      if (builtFrom && kv[`imdraft:${contact}`] !== builtFrom) { await env.RL.put(`imdraft:${contact}`, builtFrom); done.push(`imdraft:${contact}`); }
      if (review?.handle === from) { await env.RL.put(`review:${contact}`, JSON.stringify({ ...review, handle: to, ...builtFrom ? { draft: builtFrom } : {} })); done.push(`review:${contact}`); }
      if (kv[`agentof:${contact}`] === from) { await env.RL.put(`agentof:${contact}`, to); done.push(`agentof:${contact}`); }
    }
    let moved = 0;
    for (const s of seekers) if (await d.knock(s, to)) moved++;
    done.push(`requests:${moved}`);
    const linked = await d.linkInto(to, from, zh);
    done.push(`sources:${linked}`);
    await env.RL.put(`wanted:merged:${from}`, to); done.push(`wanted:merged:${from}`);
    for (const x of codes) { const rec = parse(x.rec); if (rec && rec.merged !== to) { await env.RL.put(`wanted:${x.code}`, JSON.stringify({ ...rec, merged: to })); done.push(`wanted:${x.code}`); } }
    const pres = parse(await raw(env, "presets")) || {};
    if (pres[from]) { delete pres[from]; await env.RL.put("presets", JSON.stringify(pres)); d.presetsChanged(); done.push("presets"); }
    for (const m of members) { await d.membersRemove(m.node, from); done.push(`members:${m.node}`); }
    await d.waitClear(from, waiting); done.push(`connwait:${from}`);
    if (dirEntry) { await d.dirRemove(from); done.push("directory"); }
    const al = await d.alias(from, to);
    if (!al?.ok) return { status: 500, error: "fold_incomplete", detail: `names: ${al?.error || "not written"}`, before, done };
    done.push("names");
    const held = await d.registry("holdHandle", { handle: from, for: to, fold: true });
    if (!held?.ok) return { status: 500, error: "fold_incomplete", detail: `hold: ${held?.error || "identity_unavailable"}`, before, done };
    if (!held.already) done.push("hold");
  } catch (e) {
    return { status: 500, error: "fold_incomplete", detail: String(e?.message || e).slice(0, 200), before, done };
  }
  return { status: 200, ok: true, dry: false, from, to, contact: contact || null, owner, plan, before, done };
}
