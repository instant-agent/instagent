// Wrangler dev does not deliver Cron Triggers. Use Join's authenticated queue and leases.
export function startReader(origin, key, { interval = 15000, request = fetch } = {}) {
  const base = new URL("/join/api/reader/", origin);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)) throw new Error("Reader requires loopback");
  const controller = new AbortController();
  const options = { headers: { "x-reader-key": key }, redirect: "error", signal: controller.signal };
  let timer, wasUnavailable = false;
  async function tick() {
    try {
      const response = await request(new URL("status", base), options);
      if (!response.ok) throw new Error("status unavailable");
      const state = await response.json();
      if (!state.paused && state.queued > 0) {
        const run = await request(new URL("run", base), { ...options, method: "POST" });
        if (!run.ok || !(await run.json()).ran) throw new Error("run unavailable");
      }
      wasUnavailable = false;
    } catch {
      if (!controller.signal.aborted && !wasUnavailable) console.warn("Local Join reader unavailable; will retry.");
      wasUnavailable = true;
    } finally {
      if (!controller.signal.aborted) timer = setTimeout(tick, interval);
    }
  }
  timer = setTimeout(tick, interval);
  return () => { clearTimeout(timer); controller.abort(); };
}
