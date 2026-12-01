// A director invites its own person first. Older gatherings predate simFor and
// can outlive the director state when their person switches to Still.
export function resetOwnsGathering(g, scope) {
  if (g.owner === scope.person) return true; // only the simulated guest leaves this person's table
  if (!g.sim) return false;
  if (g.simFor) return g.simFor === scope.person;
  return scope.gathers.has(g.id) || g.invited?.[0]?.pk === scope.person;
}

export async function editSimLedger(kv, bot, add, remove) {
  const key = `simled:${bot}`;
  const old = await kv.get(key, "json") || { pairs: [], gathers: [] };
  const next = {};
  for (const field of ["pairs", "gathers"]) {
    const values = new Set(old[field]);
    for (const value of remove?.[field] || []) values.delete(value);
    for (const value of add?.[field] || []) values.add(value);
    next[field] = [...values];
  }
  const empty = !next.pairs.length && !next.gathers.length;
  if (JSON.stringify(next) !== JSON.stringify(old)) {
    if (empty) await kv.delete(key);
    else await kv.put(key, JSON.stringify(next));
  }
  return empty;
}
