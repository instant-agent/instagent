// (11-02, run with program_build.py) one phone-width picture per session of the official programme (abstract open, the day and room above it), plus the
// sessions' data. usage: node cap.mjs <outdir> <en|zh> [only-id]   (headless Chrome listening on 9333)
import fs from 'node:fs';
const [out, lang = 'en', only] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const t = await (await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m.result || { error: m.error }); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const W = 390;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate', { url: 'https://ai.engineer/shanghai/2026/program' });
await sleep(4000);
if (lang === 'zh') { await ev(`[...document.querySelectorAll('button')].find(b => /中文/.test(b.innerText))?.click(); true`); await sleep(1500); }
// every abstract open, every photo loaded, nothing fixed floating over the content
await ev(`document.querySelectorAll('details').forEach(d => d.open = true); document.querySelectorAll('img[loading=lazy]').forEach(i => i.loading = 'eager'); true`);
await ev(`(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } scrollTo(0, 0); return true; })()`);
await sleep(1500);
// the day and the room above each session, in the page's small type, so a picture stands on its own
const rows = await ev(`[...document.querySelectorAll('li[id^="session-"]')].map(li => {
  const dayEl = li.closest('.sh-program-day'), laneEl = li.closest('.sh-program-lane');
  const day = ((dayEl && dayEl.querySelector('.sh-program-day-heading') || {}).innerText || '').split('\\n').map(x => x.trim()).find(Boolean) || '';
  const room = ((laneEl || dayEl) && (laneEl || dayEl).querySelector('h2') || {}).innerText || '';
  const tag = document.createElement('li');
  tag.textContent = [day, room].filter(Boolean).join(' · ');
  tag.style.cssText = 'list-style:none;font:600 11px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.08em;text-transform:uppercase;color:#f4d27a;padding:14px 0 0;margin:0';
  li.before(tag);
  return { id: li.id, kind: li.dataset.slotKind || '', start: (li.querySelector('time') || {}).innerText || '', end: (li.querySelector('.sh-schedule-time span') || {}).innerText || '',
    title: (li.querySelector('h3') || {}).innerText || '', byline: [...li.querySelectorAll('.sh-schedule-byline > *')].map(x => x.innerText).join(' · '),
    abstract: (li.querySelector('details p') || {}).innerText || '', day, room };
})`);
// what floats (the sticky day heading, the site's bar) is hidden only now, after its words were read
await ev(`[...document.querySelectorAll('body *')].forEach(e => { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') e.style.visibility = 'hidden'; }); true`);
// measured after every tag is in, since each one moves the rows below it
const boxes = await ev(`[...document.querySelectorAll('li[id^="session-"]')].map(li => { const a = li.previousElementSibling.getBoundingClientRect(), r = li.getBoundingClientRect(); return { x: r.left + scrollX, y: a.top + scrollY, w: r.width, h: r.bottom - a.top }; })`);
rows.forEach((x, i) => Object.assign(x, boxes[i]));
fs.writeFileSync(`${out}/sessions.json`, JSON.stringify(rows, null, 1));
let n = 0;
for (const s of rows) {
  if (only && s.id !== only) continue;
  const pad = 12, clip = { x: Math.max(0, s.x - pad), y: Math.max(0, s.y - 4), width: Math.min(W, s.w + 2 * pad), height: s.h + 4 + pad, scale: 1 };
  const shot = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  fs.writeFileSync(`${out}/${s.id}.png`, Buffer.from(shot.data, 'base64')); n++;
}
console.log(JSON.stringify({ lang, sessions: rows.length, shots: n }));
ws.close(); await fetch('http://127.0.0.1:9333/json/close/' + t.id);
