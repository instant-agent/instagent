// A deployment may publish a dedicated Loop number for owner handoffs.
export function loopPhone(env) {
  const phone = String(env.PERSONAL_LOOP_PHONE || "").trim();
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

export function loopOptin(request, url, env) {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  const phone = loopPhone(env);
  const channel = url.searchParams.get("channel") === "whatsapp" ? "whatsapp" : "sms";
  return Response.json({ channel, phone }, { headers: { "cache-control": "no-store" } });
}
