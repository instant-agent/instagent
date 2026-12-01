/**
 * OpenRouter 圖像代理 —— 同隔籬 chat/completions.ts 一樣嘅道理,換咗個端點。
 * 畀 Tiger Investival (33.and.bot) 用。
 *
 * 點解要行呢條路:Cloudflare Worker fetch 去 openrouter.ai(佢自己都喺
 * Cloudflare 後面)嗰陣,個請求唔會離開 CF 網絡,上游收到嘅 cf-ipcountry
 * 係訪客本人嘅國家。大陸用戶 → CN → 圖像 provider 回
 * 403 "Country, region, or territory not supported"。
 * 實測經 Durable Object 同唔經都一樣報 CN,所以一定要有一跳真係出咗 CF。
 *
 * 用 Node runtime 唔用 Edge:生圖要 30 秒先有第一個 byte,
 * Edge function 頂唔住;Node 開得到 maxDuration 60。
 *
 * 環境變數:
 *   TIV_OPENROUTER_KEY   Investival 專用 key(冇設就用返 OPENROUTER_API_KEY)
 *   PROXY_SECRET         同現有嗰個共用,唔使另外開
 */
export const config = { maxDuration: 60 };

/* key 嘅來源,由上而下:
   1. 呼叫方帶落嚟嘅 x-or-key —— 已經過咗 PROXY_SECRET 驗證先讀得到。
      咁樣 Investival 嗰把 key 就唔使喺 Vercel 度再放一份,繼續淨係存喺
      Cloudflare secret 入面(寫得唔讀得)。
   2. TIV_OPENROUTER_KEY  3. OPENROUTER_API_KEY(同 chat 嗰邊共用嗰把) */
const KEY = (req) => (req && req.headers["x-or-key"])
  || process.env.TIV_OPENROUTER_KEY || process.env.OPENROUTER_API_KEY;

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return res.status(204).end();
  }
  // 自我檢查:報返出口 IP,確認真係美國
  if (req.method === "GET") {
    let egress = "?";
    try {
      const j = await fetch("https://ipinfo.io/json").then((r) => r.json());
      egress = { ip: j.ip, country: j.country, city: j.city };
    } catch (e) {}
    return res.status(200).json({ ok: true, egress, hasKey: !!KEY(null),
                                  key: process.env.TIV_OPENROUTER_KEY ? "TIV" : "shared" });
  }
  if (req.method !== "POST") return res.status(405).send("Method not allowed");

  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token || token !== process.env.PROXY_SECRET) return res.status(401).send("Unauthorized");
  const orKey = KEY(req);
  if (!orKey) return res.status(500).json({ error: "冇 OpenRouter key" });

  const t0 = Date.now();
  const upstream = await fetch("https://openrouter.ai/api/v1/images", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${orKey}`,
      "HTTP-Referer": "https://33.and.bot",
      "X-Title": "Tiger Investival",
    },
    body: typeof req.body === "string" ? req.body : JSON.stringify(req.body),
  });
  const text = await upstream.text();
  res.setHeader("Content-Type", upstream.headers.get("Content-Type") || "application/json");
  res.setHeader("x-tiv-or-ms", String(Date.now() - t0));
  return res.status(upstream.status).send(text);
}
