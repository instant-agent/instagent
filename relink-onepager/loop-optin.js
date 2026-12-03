// The iMessage / WhatsApp entry: the relay's /optin answers with the deployment's Loop number for the channel asked.
// The web session and the handoff stay with the page's own relay.
export function loopOptin(request, url, relay, relayHost) {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  const target = new URL("/optin", `https://${relayHost}`);
  for (const key of ["channel", "code", "lang"]) {
    if (url.searchParams.has(key)) target.searchParams.set(key, url.searchParams.get(key));
  }
  return relay.fetch(new Request(target));
}
