// The directory's one writer (11-29, split from person-agent.js): the _registry PersonAgent serialises every edit of the
// directory rows, display names and event member lists through here (registryEdit), one at a time per object.
import { dirBlurbNow, dirLifeNow, dirPublish, dirRows, entryPacked, removeFromDirectoryNow, upsertDirectoryNow } from "../dir-store.js";
import { handlesSet, shownAliasCommit, shownCommit, shownCommitMany, shownStored } from "../handles.js";
import { invalidateNodeState, nodeMembersEditNow } from "./scope.js";

export async function registryEditFor(agent, kind, a) {
  const run = async () => {
    if (kind === "upsert") return upsertDirectoryNow(agent.env, a.e, a.vec, agent.ctx.storage, a.lvec);
    if (kind === "life") return dirLifeNow(agent.env, a.items || [], agent.ctx.storage);
    if (kind === "blurbs") return dirBlurbNow(agent.env, a.items || [], agent.ctx.storage);
    if (kind === "remove") return removeFromDirectoryNow(agent.env, a.handle, agent.ctx.storage);
    if (kind === "members") return nodeMembersEditNow(agent.ctx.storage, agent.env, a.id, a.add || [], a.remove || []);
    // a live bot's new name to go by (handles.js): the one KV key "handles", nothing else
    // the map lives in agent object's own storage, which reads back what was written (KV only publishes it): the
    // same check and the edit are made here, on that copy, one at a time, and the answer is what was stored
    if (kind === "shown") {
      const r = await shownCommit(agent.ctx.storage, agent.env.RL, a.id, a.to);
      if (r.map) handlesSet(r.map);
      return r;
    }
    if (kind === "handles") return shownStored(agent.ctx.storage, agent.env.RL);
    // a bot folded into another (network/fold.js): <from> and its names become <to>'s (handles.js shownAlias)
    if (kind === "alias") {
      const r = await shownAliasCommit(agent.ctx.storage, agent.env.RL, a.from, a.to);
      if (r.map) handlesSet(r.map);
      return r.error ? r : { ok: true, names: r.names, ...r.same ? { same: true } : {} };
    }
    if (kind === "shownMany") {
      const r = await shownCommitMany(agent.ctx.storage, agent.env.RL, a.pairs);
      handlesSet(r.map);
      return { ok: true, done: r.done.length, refused: r.refused };
    }
    if (kind === "patch") {
      const st = agent.ctx.storage;
      await dirRows(st, agent.env);
      const cur = await st.get(`dr:${a.handle}`);
      if (!cur) return false;
      await st.put(`dr:${a.handle}`, entryPacked({ ...cur, ...a.fields }));
      await dirPublish(st, agent.env);
      return true;
    }
    if (kind === "layers") {
      const cur = await agent.env.RL.get(`node:${a.id}:layers`, "json") || {};
      for (const [h, v] of Object.entries(a.layers || {})) { if (v === null) delete cur[h.toLowerCase()]; else cur[h.toLowerCase()] = { ...cur[h.toLowerCase()] || {}, ...v }; }
      await agent.env.RL.put(`node:${a.id}:layers`, JSON.stringify(cur));
      invalidateNodeState();
      return Object.keys(cur).length;
    }
    throw new Error(`unknown edit ${kind}`);
  };
  const p = (agent.edits || Promise.resolve()).then(run, run);
  agent.edits = p.catch(() => {});
  return p;
}
