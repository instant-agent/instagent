// Join owns the voice of a bot with a draft. Bots created without Join keep their original tone key.
export async function personalTone(env, handle, mode) {
  if (env.JOIN) {
    if (!env.JOIN_CLAIM_KEY) throw new Error("Join preferences are unavailable");
    const response = await env.JOIN.fetch(new Request("https://join/join/api/im/prefs", {
      method: "POST",
      headers: { "content-type": "application/json", "x-claim-key": env.JOIN_CLAIM_KEY },
      body: JSON.stringify({ handle, ...(mode ? { mode } : {}) }),
    }));
    const data = await response.json();
    if (response.ok && data.ok && data.handle === handle && ["intro", "like"].includes(data.prefs?.mode)) return data.prefs.mode;
    if (response.status !== 404 || data.error !== "no_draft") throw new Error("Join preferences are unavailable");
  }
  if (mode) await env.RL.put(`tone:${handle}`, mode);
  return mode || (await env.RL.get(`tone:${handle}`) === "intro" ? "intro" : "like");
}
