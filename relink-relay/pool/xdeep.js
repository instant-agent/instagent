// X deep read for one account, run inside a Tabbit browser_code_run session (logged-in X, background tab).
// Paste this whole file as the `code` of one call to define the helpers, then call e.g.
//   await xdeepOne("JundeMorsenWu", "jundewu", "<stash token>")
// Posts: own timeline (jiggle scroll keeps a background tab loading). Replies: windowed search
// `from:acct filter:replies until:<oldest>`. Each reply gets the post it answers via api.fxtwitter.com,
// fetched same-origin from an fxtwitter status page (X's CSP blocks it from x.com).
// Selection when there is a lot: engagement first, then longest, then shortest, then recency.

globalThis.xdeep = globalThis.xdeep || {};

globalThis.unthrottle = async () => page.evaluate(() => {
  const s = document.createElement('script'); s.nonce = document.querySelector('script[nonce]')?.nonce || '';
  s.textContent = `(() => { if (window.__unthrottled) return; window.__unthrottled = 1;
    window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16);
    window.cancelAnimationFrame = id => clearTimeout(id);
    Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
    Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange')); })();`;
  document.documentElement.appendChild(s);
  return !!window.__unthrottled || 'injected';
});

globalThis.collectRaw = async (acct, tab, cap, maxIter = 220, maxStall = 16) => {
  await page.goto(`https://x.com/${acct}${tab === "replies" ? "/with_replies" : ""}`); await page.waitForTimeout(4500); await unthrottle();
  const got = new Map(); let stall = 0;
  for (let i = 0; i < maxIter && got.size < cap && stall < maxStall; i++) {
    const arts = await page.evaluate((a) => [...document.querySelectorAll('article[data-testid="tweet"]')].map(el => {
      const h = ([...el.querySelectorAll('a[href^="/"]')].map(x => x.getAttribute('href')).find(x => /^\/[A-Za-z0-9_]+$/.test(x)) || "").slice(1);
      const g = el.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label') || "";
      const n = re => +((g.match(re) || [])[1] || "0").replace(/,/g, "");
      return { h, own: h.toLowerCase() === a.toLowerCase(), t: el.querySelector('[data-testid="tweetText"]')?.innerText || "",
        time: el.querySelector('time')?.getAttribute('datetime') || "", link: el.querySelector('time')?.closest('a')?.getAttribute('href') || "",
        ctx: el.querySelector('[data-testid="socialContext"]')?.innerText || "", isReply: /Replying to/.test(el.innerText),
        more: !!el.querySelector('[data-testid="tweet-text-show-more-link"]'),
        eng: n(/([\d,]+) repl/) * 3 + n(/([\d,]+) repost/) * 2 + n(/([\d,]+) like/) + n(/([\d,]+) bookmark/) * 2 };
    }), acct);
    const before = got.size;
    arts.forEach((g, j) => {
      if (!g.own || !g.t || !g.link || got.has(g.link) || /repost|Pinned/i.test(g.ctx)) return;
      const prev = arts[j - 1];
      const parent = prev && prev.t && prev.link !== g.link ? { who: prev.own ? "(own earlier in thread)" : "@" + prev.h + ":", t: prev.t } : null;
      if (tab === "replies" && !parent) return;
      got.set(g.link, { ...g, parent });
    });
    stall = got.size === before ? stall + 1 : 0;
    await page.evaluate(() => window.scrollBy(0, -1800)); await page.waitForTimeout(600);
    await page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); window.dispatchEvent(new Event('scroll')); });
    await page.waitForTimeout(2000);
  }
  return [...got.values()];
};

globalThis.pick = (items, n) => {
  if (items.length <= n) return items;
  const out = new Map(), add = arr => arr.forEach(x => out.size < n && out.set(x.link, x));
  add([...items].sort((a, b) => b.eng - a.eng).slice(0, Math.ceil(n * 0.4)));
  add([...items].sort((a, b) => b.t.length - a.t.length).slice(0, Math.ceil(n * 0.25)));
  add([...items].sort((a, b) => a.t.length - b.t.length).filter(x => x.t.length > 15).slice(0, Math.ceil(n * 0.15)));
  add(items);
  return [...out.values()].sort((a, b) => b.time.localeCompare(a.time));
};

globalThis.scrapeSearch = async (q, maxIter = 25) => {
  await page.goto("https://x.com/search?q=" + encodeURIComponent(q) + "&f=live"); await page.waitForTimeout(4500); await unthrottle();
  const seen = new Map(); let stall = 0;
  for (let i = 0; i < maxIter && stall < 6; i++) {
    const arts = await page.evaluate(() => [...document.querySelectorAll('article[data-testid="tweet"]')].map(el => {
      const g = el.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label') || "";
      const n = re => +((g.match(re) || [])[1] || "0").replace(/,/g, "");
      return { link: el.querySelector('time')?.closest('a')?.getAttribute('href') || "", time: el.querySelector('time')?.getAttribute('datetime') || "",
        rep: (el.innerText.match(/Replying to\s+((?:@\w+[\s,and]*)+)/) || [])[1]?.trim() || "", t: el.querySelector('[data-testid="tweetText"]')?.innerText || "",
        more: !!el.querySelector('[data-testid="tweet-text-show-more-link"]'),
        eng: n(/([\d,]+) repl/) * 3 + n(/([\d,]+) repost/) * 2 + n(/([\d,]+) like/) + n(/([\d,]+) bookmark/) * 2 };
    }));
    const b = seen.size; arts.forEach(a => a.link && a.t && seen.set(a.link, a)); stall = seen.size === b ? stall + 1 : 0;
    await page.evaluate(() => window.scrollBy(0, -1500)); await page.waitForTimeout(500);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(2200);
  }
  return [...seen.values()];
};

globalThis.windowedReplies = async (acct, cap = 250, floor = "2024-06-01") => {
  const all = new Map(); let until = null;
  for (let w = 0; w < 25 && all.size < cap; w++) {
    const got = await scrapeSearch(`from:${acct} filter:replies` + (until ? ` until:${until}` : ""));
    const before = all.size; got.forEach(x => all.set(x.link, x));
    if (!got.length || all.size === before) break;
    const oldest = got.map(x => x.time).sort()[0].slice(0, 10);
    if (oldest < floor) break;
    until = oldest === until ? new Date(Date.parse(oldest) - 86400000).toISOString().slice(0, 10) : oldest;
  }
  return [...all.values()].filter(x => x.rep);
};

globalThis.fxOrigin = async () => { await page.goto("https://api.fxtwitter.com/i/status/2096006943072514230"); await page.waitForTimeout(1500); };
globalThis.fx = async (id) => page.evaluate(async (id) => {
  try { const r = await fetch(`/i/status/${id}`); if (!r.ok) return null; return (await r.json()).tweet || null; } catch { return null; }
}, id);
globalThis.parentsViaFx = async (acct, items) => {
  let ok = 0;
  for (const x of items) {
    const t = await fx(x.link.split("/").pop());
    if (t?.text && t.text.length > x.t.length) x.t = t.text;
    const pid = t?.replying_to_status;
    if (pid) {
      const p = await fx(pid);
      if (p) { const who = p.author?.screen_name || t.replying_to || "";
        x.parent = { who: who.toLowerCase() === acct.toLowerCase() ? "(own earlier in thread)" : "@" + who + ":", t: p.text || "(media / no text)" }; ok++; continue; }
    }
    if (!x.parent) x.parent = { who: "replying to " + (t?.replying_to ? "@" + t.replying_to : x.rep), t: "" };
  }
  return ok;
};
globalThis.fmtR = (acct, x) => `[${x.time.slice(0, 10)}] ↳ context — ${x.parent.who} ${(x.parent.t || "").slice(0, 400)}\n   ${acct} replied: ${x.t}` + (x.eng ? `  (engagement ${x.eng})` : "");

globalThis.stash = async (name, obj, token) => { await fxOrigin(); return page.evaluate(async ({ name, body, token }) => {
  const r = await fetch(`https://relink-relay.luckily-app.workers.dev/admin/stash/${name}?t=${token}`, { method: "POST", headers: { "content-type": "text/plain" }, body });
  return r.status + " " + await r.text();
}, { name, body: JSON.stringify(obj), token }); };

// One account end to end; result is stashed under xdeep_<handle>.json so each call is short and independent.
globalThis.xdeepOne = async (acct, handle, token, nPosts = 60, nReplies = 80) => {
  const rawP = await collectRaw(acct, "posts", 200);
  const rawR = await windowedReplies(acct, 250);
  await page.goto(`https://x.com/${acct}`); await page.waitForTimeout(3000);
  const bio = await page.evaluate(() => document.querySelector('[data-testid="UserDescription"]')?.innerText || "");
  const P = pick(rawP, nPosts), R = pick(rawR, nReplies);
  await fxOrigin();
  const ok = await parentsViaFx(acct, R);
  await parentsViaFx(acct, P.filter(x => x.more));  // untruncated text for long originals
  const d = { bio, posts: P.map(x => `[${x.time.slice(0, 10)}] ${x.t}` + (x.eng ? `  (engagement ${x.eng})` : "")),
              replies: R.filter(x => x.parent).map(x => fmtR(acct, x)) };
  xdeep[acct] = d;
  const res = await stash(`xdeep_${handle}.json`, { [handle]: { x: { account: acct, ...d } } }, token);
  return `${acct}: posts ${P.length}/${rawP.length} · replies ${R.length}/${rawR.length}, ${ok} with context · stash ${res}`;
};
return "xdeep helpers ready";
