import { resolveRoute } from "../http-routing.js";
import { readPersonalPolicies } from "./personal-access.js";

const policyRoute = {
  id: "context.policy", path: "/admin/policy/:handle", methods: null, auth: "admin",
  match(url) {
    const match = /^\/admin\/policy\/([\w-]+)$/.exec(url.pathname);
    return match && { handle: match[1].toLowerCase() };
  },
  async handle({ request, params: { handle }, dependencies: { env, json } }) {
    if (request.method === "PUT") {
      const policy = await request.json();
      await env.RL.put(`personal-policy:${handle}`, JSON.stringify({ policy }));
      return json({ handle, policy, default: { rules: [] } });
    }
    const policies = await readPersonalPolicies(env, handle);
    return json({ handle, policy: Object.hasOwn(policies, handle) ? policies[handle] : null, default: { rules: [] } });
  },
};

export function matchPolicyRoute(request, url) {
  return resolveRoute([policyRoute], request, url);
}
