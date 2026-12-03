// Existing installations store per-agent sharing rules together under this key.
export async function readPersonalPolicies(env, handle) {
  const current = await env.RL.get(`personal-policy:${handle}`, "json");
  if (current !== null && current !== undefined) return { [handle]: current.policy };
  return await env.RL.get("policies", "json") || {};
}

const levels = ["none", "summary", "some", "all"];

export function shareLine(g) {
  if (!g || g.level === "all") return "";
  if (g.level === "summary") return "Sharing (your own rule for this asker): only who you are and what you work on, from your public summary in CONTEXT. You have nothing else of yours for them here; if they ask for more, say plainly that it is not something you share with them.";
  return `Sharing (your own rule for this asker): only ${[g.kinds?.length && `your ${g.kinds.join(", ")}`, g.items?.length && "some of your files"].filter(Boolean).join(" and ")}, which is what CONTEXT and YOUR CATALOGUE hold. For anything else, say plainly that you do not share it with them.`;
}

export function personalAccess(policies, handle, reader) {
  if (reader && reader === handle) return { level: "all", kinds: [], items: [], self: true };
  const policy = Object.hasOwn(policies, handle) ? policies[handle] : null;
  const permissions = [policy?.default || "none"];
  for (const rule of policy?.rules || []) {
    if (rule.to === "*" || (reader && rule.to === "bot:" + reader)) permissions.push(rule.open);
  }
  let level = 0;
  const kinds = new Set(), items = new Set();
  for (const open of permissions) {
    if (typeof open === "string") {
      level = Math.max(level, levels.indexOf(open));
    } else if (open && typeof open === "object") {
      level = Math.max(level, levels.indexOf("some"));
      for (const kind of Array.isArray(open.kinds) ? open.kinds : []) kinds.add(String(kind));
      for (const item of Array.isArray(open.items) ? open.items : []) items.add(String(item));
    }
  }
  return { level: levels[level], kinds: [...kinds], items: [...items], ...(reader ? { asker: reader } : {}) };
}
