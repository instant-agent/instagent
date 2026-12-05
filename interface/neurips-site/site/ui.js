import { RULES } from "/ui-map.js";

const BUILD_VERSION = "__UI_VER__";
const VERSION = /^[a-f0-9]{4,40}$/.test(BUILD_VERSION) ? BUILD_VERSION : "dev";
const CANDIDATE = "a,button,summary,label,input,select,form,[role=button],[data-ui],[tabindex]";
const CHANGE = "input[type=checkbox],input[type=file],input[type=range],select";
const ID = /^[a-z0-9-]{6,40}$/;
const PROP = /^[A-Za-z0-9_.:@/+-]{1,64}$/;
const VIA = new Set(["click", "esc", "backdrop"]);
const BUCKETS = new Set(["0", "1-20", "21-100", "100+"]);
const FLUSH_SIZE = 20;
const MAX_QUEUED = 40;

const safely = (fn) => (...args) => {
  try { fn(...args); } catch { /* telemetry is optional */ }
};

function stored(storage, key) {
  try { return window[storage].getItem(key); } catch { return null; }
}

function store(storage, key, value) {
  try { window[storage].setItem(key, value); } catch { /* use page memory */ }
}

function browserId() {
  for (const key of ["nr-web", "ui-vid"]) {
    const current = stored("localStorage", key);
    if (ID.test(current ?? "")) return current;
  }
  const id = "v-" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  store("localStorage", "ui-vid", id);
  return id;
}

function rangeValue(el) {
  if (el.matches('input[type="range"]')) return el.valueAsNumber;
}

function derived(el, source, target) {
  if (source.startsWith("data-")) return el.closest(`[${source}]`)?.getAttribute(source);
  if (source === "checked") return el.checked;
  if (source === "open") return el.open;
  if (source === "aria-expanded") return el.getAttribute(source);
  if (source === "host") return el.hostname;
  if (source === "len") {
    const n = (el.matches("textarea") ? el : el.querySelector("textarea"))?.textLength;
    if (Number.isInteger(n)) return n === 0 ? "0" : n <= 20 ? "1-20" : n <= 100 ? "21-100" : "100+";
  }
  if (source === "index") {
    return Array.from(el.parentElement?.children ?? []).filter((sibling) => sibling.localName === el.localName).indexOf(el);
  }
  if (source === "via") return target === el && !el.matches("a,button,[role=button]") ? "backdrop" : "click";
  if (source === "value") return rangeValue(el);
}

function propsOf(rule, read) {
  const props = {};
  for (const [field, source] of Object.entries(rule.keep ?? {})) {
    const value = read(field, source);
    if (source === "len" && !BUCKETS.has(value)) continue;
    if (source === "via" && !VIA.has(value)) continue;
    if (source === "index" && !(Number.isSafeInteger(value) && value >= 0)) continue;
    if (typeof value === "string" ? !PROP.test(value) : !(typeof value === "boolean" || Number.isFinite(value))) continue;
    const pattern = rule.patterns?.[field];
    if (pattern && (typeof value !== "string" || !pattern.test(value))) continue;
    props[field] = value;
  }
  return props;
}

function structure(el) {
  const tag = el.localName;
  const attrs = el.getAttributeNames().filter((name) => /^(?:data-[a-z0-9_-]+|role|type)$/.test(name)).sort().join(",");
  const region = el.parentElement?.closest("[id]")?.id ?? "";
  return {
    .../^[a-z][a-z0-9-]{0,63}$/.test(tag) && { tag },
    ...attrs.length <= 200 && { attrs },
    .../^[\w-]{1,40}$/.test(region) && { region },
  };
}

function matchRule(target, kind) {
  for (const rule of RULES) {
    if (!rule.sel || (rule.kind ?? "click") !== kind) continue;
    const el = target?.closest?.(rule.sel);
    if (el) return { rule, el };
  }
}

function clickHasFollowup(el) {
  if (el.matches("summary")) return matchRule(el.parentElement, "toggle");
  const control = el.matches("label") ? el.control : el;
  if (control?.matches(CHANGE)) return matchRule(control, "change");
  if (control?.type === "submit" && control.form) return matchRule(control.form, "submit");
}

function start() {
  const page = document.documentElement.dataset.uiPage;
  if (!page) return;
  const vid = browserId();
  let session, timer;
  let state = "initial";
  const queue = [];
  const manual = new Map(RULES.filter((rule) => rule.manual).map((rule) => [rule.ev, rule]));

  function nextSequence(now) {
    // Read on each event so a same-origin settings iframe shares the parent's counter.
    try {
      const shared = JSON.parse(stored("sessionStorage", "ui-session"));
      if (shared && typeof shared.sid === "string" && ID.test(shared.sid)
        && Number.isFinite(shared.at) && Number.isSafeInteger(shared.seq) && shared.seq >= 0
        && (!session || shared.at > session.at || (shared.sid === session.sid && shared.seq > session.seq))) session = shared;
    } catch { /* use the in-memory session */ }
    if (!session || now - session.at >= 30 * 60 * 1000) session = { sid: crypto.randomUUID(), seq: 0 };
    session.at = now;
    session.seq++;
    store("sessionStorage", "ui-session", JSON.stringify(session));
    return session;
  }

  function queueEvent(event) {
    if (state === "off" || queue.length >= MAX_QUEUED) return;
    const t = Date.now();
    const { sid, seq } = nextSequence(t);
    queue.push({ sid, event: { ...event, t, s: seq } });
    if (queue.length >= FLUSH_SIZE) flush();
    else if (timer === undefined) timer = setTimeout(flush, 5000);
  }

  async function sendFetch(payload, probe) {
    try {
      const response = await fetch("/api/ui", {
        method: "POST", body: payload, keepalive: true, headers: { "content-type": "text/plain" },
      });
      if (response.headers.get("x-ui") === "off") {
        state = "off";
        queue.length = 0;
      } else if (probe) state = "on";
    } catch {
      if (probe) state = "initial";
    }
    if (probe) flush();
  }

  const flush = safely(() => {
    clearTimeout(timer);
    timer = undefined;
    while (queue.length && state !== "checking" && state !== "off") {
      const { sid } = queue[0];
      let count = 1;
      while (count < FLUSH_SIZE && queue[count]?.sid === sid) count++;
      const ev = queue.splice(0, count).map((item) => item.event);
      const lang = /^zh(?:-|$)/i.test(document.documentElement.lang) ? "zh" : "en";
      const payload = JSON.stringify({ v: 1, page, vid, sid, lang, ver: VERSION, ev });
      if (state === "initial") {
        state = "checking";
        void sendFetch(payload, true);
      } else {
        try {
          if (navigator.sendBeacon?.("/api/ui", new Blob([payload], { type: "text/plain" }))) continue;
        } catch { /* use fetch below */ }
        void sendFetch(payload, false);
      }
    }
  });

  function hit(event, kind) {
    if (state === "off") return;
    const target = event.target;
    const candidate = kind === "click" ? target.closest?.(CANDIDATE) : target;
    if (!candidate) return;
    const match = matchRule(target, kind);
    if (match) {
      const { rule, el } = match;
      const p = propsOf(rule, (_, source) => derived(el, source, target));
      const tg = rule.tgt && el.getAttribute(rule.tgt[0]);
      const entry = { e: rule.ev, k: kind, p };
      if (typeof tg === "string" && tg.length <= 64 && rule.tgt[1].test(tg)) entry.tg = tg;
      queueEvent(entry);
      return;
    }
    // The registered change, submit or toggle owns the action triggered by this click.
    if (kind === "click" && clickHasFollowup(candidate)) return;
    if (kind !== "key") queueEvent({ e: "ui.unmapped", k: "unmapped", p: structure(candidate) });
  }

  window.nrUi = safely((ev, props) => {
    if (state === "off") return;
    const rule = manual.get(ev);
    if (rule) queueEvent({ e: ev, k: rule.kind ?? "click", p: propsOf(rule, (field) => props?.[field]) });
  });
  document.addEventListener("click", safely((event) => hit(event, "click")), true);
  document.addEventListener("submit", safely((event) => hit(event, "submit")), true);
  document.addEventListener("change", safely((event) => {
    if (event.target.matches?.(CHANGE)) hit(event, "change");
  }), true);
  document.addEventListener("toggle", safely((event) => {
    if (event.target.localName === "details") hit(event, "toggle");
  }), true);
  document.addEventListener("keydown", safely((event) => {
    if (event.key === "Enter" && !event.isComposing && !(event.shiftKey && event.target.matches?.("textarea"))) hit(event, "key");
  }), true);
  document.addEventListener("visibilitychange", safely(() => {
    if (document.visibilityState === "hidden") flush();
  }));
  window.addEventListener("pagehide", flush);
}

safely(start)();
