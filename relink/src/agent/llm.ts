// The hosted agent's only LLM entry point. The relay (src/*.ts outside agent/)
// never imports this file.

import { mockDraft } from "./onboard";

export type Msg = { role: "system" | "user" | "assistant"; content: string };
export type LLMEnv = {
  LLM_MODE?: string;   // "mock" in tests
  BIO_LLM?: { chat(req: { messages: Msg[]; max_tokens?: number; model?: string }): Promise<{ ok: boolean; status: number; text: string }> };
  LLM_MODEL?: string;        // agent ↔ agent work (judging, agent dialogue); OpenRouter id, bio-proxy allowlist applies
  HUMAN_LLM_MODEL?: string;  // talking with a person; default Sonnet
  AI?: Ai;
  AI_MODEL?: string;
};

export type ChatFn = (messages: Msg[], maxTokens?: number) => Promise<string>;

export const HUMAN_DEFAULT_MODEL = "anthropic/claude-sonnet-4.6";

export function chooseLLM(env: LLMEnv, record?: (m: Msg[]) => Promise<void>, forHuman = false): ChatFn {
  const model = forHuman ? env.HUMAN_LLM_MODEL || HUMAN_DEFAULT_MODEL : env.LLM_MODEL;
  if (env.LLM_MODE === "mock") return async (m) => { await record?.(m); return mockReply(m); };
  return async (messages, maxTokens = 700) => {
    let last = "";
    if (env.BIO_LLM) {
      // Retry transient upstream failures (rate limits under concurrency) with backoff.
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          // Agent work runs uncapped (a reasoning model spends part of max_tokens thinking);
          // answers to people keep their length cap.
          const capped = forHuman || !env.LLM_MODEL;
          const r = await env.BIO_LLM.chat({ messages, ...(capped ? { max_tokens: maxTokens } : {}), ...(model ? { model } : {}) });
          if (r.ok && r.text) return r.text;
          last = `BIO_LLM status ${r.status}`;
        } catch (e) {
          last = `BIO_LLM threw: ${(e as Error).message}`;   // e.g. "Network connection lost" on the service binding
        }
        await new Promise((res) => setTimeout(res, 1500 * 2 ** attempt));
      }
      if (!env.AI) throw new Error(`LLM failed after retries (${last})`);
    }
    if (env.AI) {
      const out: any = await env.AI.run((env.AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast") as any, { messages, max_tokens: maxTokens } as any);
      const t = typeof out === "string" ? out : out?.response ?? "";
      return typeof t === "string" ? t : JSON.stringify(t);
    }
    throw new Error("no LLM configured (bind BIO_LLM or AI, or set LLM_MODE=mock)");
  };
}

export function parseJSON<T = any>(raw: string, fallback: T): T {
  try {
    const s = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

// Deterministic stand-in for tests: behaviour depends only on the ROLE tag and
// visible inputs, so tests can assert on routing, not on model quality.
function mockReply(m: Msg[]): string {
  const sys = m[0]?.content || "";
  const user = m[m.length - 1]?.content || "";
  const role = sys.match(/ROLE:([a-z-]+)/)?.[1];
  if (role === "judge-classify") {
    const id = user.match(/INTENT_IDS:\s*(\S+)/)?.[1];
    return JSON.stringify({ intent: id && id !== "none" ? id.split(",")[0] : null });
  }
  if (role === "judge-triage") {
    // Read everyone: tests assert on the dialogue loop, not on triage quality.
    return JSON.stringify({ read: [...user.matchAll(/^\[(\d+)\]/gm)].map((x) => ({ i: Number(x[1]), why: "mock" })) });
  }
  if (role === "judge-assess") {
    const overlap = /agent evaluation/i.test(user.split("CANDIDATE")[1] || "");
    return JSON.stringify({ decision: overlap ? "talk" : "skip", overlap: overlap ? ["agent evaluation"] : [], anchor: overlap ? ["q1"] : [], missing: ["whether they want collaborators"], confidence: overlap ? 0.7 : 0.1,
      touchpoints: overlap ? [{ mine: "o1", theirs: "q1", link: "our harness could test their open question" }, { mine: "private-id", theirs: "q1", link: "must be dropped" }] : [],
      questions: overlap ? ["Do they run evaluations on live sites?"] : [] });
  }
  if (role === "judge-step") {
    const turns = Number(user.match(/TURNS:\s*(\d+)/)?.[1] || 0);
    return JSON.stringify(turns >= 2
      ? { action: "end", stance: "interested", touchpoints: [{ mine: "q1", theirs: "o1", link: "confirmed", status: "confirmed" }], questions: [], outcome: { decision: "propose", summary: "Both work on agent evaluation; worth meeting.", proposal: { form: "meet" } } }
      : { action: "continue", stance: "interested", touchpoints: [{ mine: "q1", theirs: "o1", link: "their harness fits our question", status: "new" }], questions: ["How do they evaluate on live sites?"] });
  }
  if (role === "onboard-draft") return mockDraft(user);
  if (role === "experiment-interest") return JSON.stringify({ title: "Find a run buddy", topic: "easy morning run before sessions", detail: "mock", offer: "knows a flat 5k loop", parties: ["p1"], evenings: ["2026-12-08"], criteria: { must: ["mock pace"] } });
  if (role === "experiment-intent") return JSON.stringify({ title: "Find collaborators", topic: "agent evaluation on live websites", detail: "mock", who_roles: ["researcher"], offer: "a mock harness", criteria: { must: ["mock must"] } });
  if (role === "speaker") {
    if (!user.includes('Output ONLY JSON: {"text"')) return `[mock speaker] ${user.split("\n").slice(-1)[0].slice(0, 160)}`;
    // A dialogue turn: their questions are "unknown" so the owner-question path is exercised.
    const theirs = (user.split("Answer their questions")[1]?.split("\n\n")[0] || "").split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2));
    return JSON.stringify({ text: `[mock speaker] turn ${user.length}`, answers: theirs.map((q) => ({ q, a: null })) });
  }
  return "{}";
}
