// Both public event pages obtain the destination from the production Loop integration.
// The web session, handoff and invitation still belong to the page's own relay.
export function loopOptin(request, url, relay, relayHost) {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  const target = new URL("/optin", `https://${relayHost}`);
  for (const key of ["channel", "node", "code", "lang"]) {
    if (url.searchParams.has(key)) target.searchParams.set(key, url.searchParams.get(key));
  }
  return relay.fetch(new Request(target));
}
