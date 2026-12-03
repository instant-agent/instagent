import { handlesSet, shownCommit, shownCommitMany, shownStored } from "../handles.js";

export async function registryEditFor(agent, kind, a) {
  const run = async () => {
    if (kind === "shown") {
      const r = await shownCommit(agent.ctx.storage, agent.env.RL, a.id, a.to);
      if (r.map) handlesSet(r.map);
      return r;
    }
    if (kind === "handles") return shownStored(agent.ctx.storage, agent.env.RL);
    if (kind === "shownMany") {
      const r = await shownCommitMany(agent.ctx.storage, agent.env.RL, a.pairs);
      handlesSet(r.map);
      return { ok: true, done: r.done.length, refused: r.refused };
    }
    throw new Error(`unknown edit ${kind}`);
  };
  const p = (agent.edits || Promise.resolve()).then(run, run);
  agent.edits = p.catch(() => {});
  return p;
}
