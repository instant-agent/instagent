/* engine.js — draws a person's scene into an SVG (viewBox 0 0 400 400) from a spec.
     Scenes.renderScene(svg, spec, { mode:"page"|"card"|"node", still?:bool }) → { theme, stop() }
     Scenes.themeOf(spec) → { bg, fg, accent, light }
   Needs props.js (window.PROPS). Layout is deterministic from spec.seed.
   Entry = the scene drawing itself in; then it keeps living (page/card). node = motif + palette, drawn in once.
   prefers-reduced-motion (or still:true): the finished picture, nothing moves. */
(function (root) {
  "use strict";
  const NS = "http://www.w3.org/2000/svg", TAU = Math.PI * 2;
  const SANS = "-apple-system,BlinkMacSystemFont,'Helvetica Neue',Helvetica,Arial,sans-serif";
  const SCRIPT = "'Snell Roundhand','Savoye LET','Apple Chancery','Segoe Script','Brush Script MT',cursive";
  const f = (n) => +n.toFixed(1);
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const rgb = (h) => { h = h.replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const lum = (h) => { const [r, g, b] = rgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
  const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
  const ease = (k) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);
  const smooth = (P, closed) => {
    const n = P.length, g = (i) => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
    let d = `M${f(P[0][0])} ${f(P[0][1])}`;
    for (let i = 0, m = closed ? n : n - 1; i < m; i++) { const a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2);
      d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`; }
    return d + (closed ? "Z" : "");
  };
  let UID = 0;

  const TEMPLATES = {};
  const pal3 = (spec) => { const p = (spec.palette || []).filter((x) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(x)); return [p[0] || "#F4B63F", p[1] || p[0] || "#E8505B", p[2] || "#FFFFFF"]; };

  // WCAG relative luminance and contrast
  const rl = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = rl(a), y = rl(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hexOk = (x) => typeof x === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(x);
  // move a colour towards ink (or white) just far enough to read on every ground it is drawn on
  const legible = (col, grounds, light, min) => { for (let t = 0; t <= 1.001; t += 0.08) { const c = mix(col, light ? "#000000" : "#ffffff", Math.min(1, t)); if (grounds.every((g) => contrast(c, g) >= min)) return c; } return light ? "#000000" : "#ffffff"; };

  /* The page colour: spec.bg when given (their own homepage colour, or one chosen for them), black otherwise;
     script without bg keeps its bright page = palette[0]. Optional spec.bg2 = a second tone (a large disc behind the scene).
     Ink, line colours and the accent are derived so that they stay legible on that ground. */
  function themeOf(spec) {
    const p = pal3(spec), own = hexOk(spec.bg);
    const bg = own ? spec.bg : spec.template === "script" ? p[0] : "#000000", bg2 = hexOk(spec.bg2) ? spec.bg2 : null, grounds = bg2 ? [bg, bg2] : [bg];
    const light = contrast(bg, "#000000") > contrast(bg, "#ffffff");
    let fg = light ? mix(bg, "#000000", 0.88) : "#ffffff";
    if (!own && spec.template === "script" && contrast(p[2], bg) >= 7) fg = p[2];
    if (!grounds.every((g) => contrast(fg, g) >= 4.5)) fg = legible(fg, grounds, light, 4.5);
    const pal = p.map((c) => legible(c, grounds, light, 2.4));
    const main = !own && spec.template === "script" ? p[1] : p[0];
    const th = { bg, bg2, fg, accent: legible(main, [bg], light, 3), light, pal }, tpl = TEMPLATES[spec.template];
    // a template may name the colour its lower edge ends in, so the page can run it on under the name (fiesta: the shore)
    if (tpl && tpl.low) th.low = tpl.low(pal, fg, light);
    return th;
  }
  /* Other languages only swap the text: the base strings are English; words[].t.<lang> / tags[].t.<lang> / line_t.<lang> are
     strings, asks[].t.<lang> = { label, q }, affiliation.t.<lang> = { institution, role }, name_t.<lang> only where their own
     material writes the name in that script. <lang> = the primary subtag (zh, ja). A language is used only when the scene has
     it for every shown string; otherwise the scene stays English, never two languages in one render. */
  function localize(spec, lang) {
    const l = String(lang || "").toLowerCase().split(/[-_]/)[0]; if (!spec || !l || l === "en") return spec;
    const has = (o) => o && o.t && o.t[l] != null, af = spec.affiliation, ws = spec.words || [], tags = spec.tags || [], asks = spec.asks || [];
    const all = ws.every((w) => w && typeof w === "object" && typeof (w.t || {})[l] === "string") && tags.every(has) && asks.every(has)
      && (!af || !(af.institution || af.role) || has(af)) && (!spec.line || typeof (spec.line_t || {})[l] === "string");
    if (!all || !(ws.length || tags.length || has(af))) return spec;
    const s = Object.assign({}, spec, { lang: l });
    if (spec.name_t && typeof spec.name_t[l] === "string") s.name = spec.name_t[l];
    if (spec.line) s.line = spec.line_t[l];
    if (has(af)) s.affiliation = Object.assign({}, af, af.t[l]);
    s.words = ws.map((w) => Object.assign({}, w, { text: w.t[l] }));
    if (tags.length) s.tags = tags.map((x) => Object.assign({}, x, { text: x.t[l] }));
    if (asks.length) s.asks = asks.map((x) => Object.assign({}, x, x.t[l]));
    return s;
  }

  /* ---------- context: one per render ---------- */
  function makeCtx(svg, spec, opts) {
    const mode = opts.mode || "page";
    const reduce = opts.still != null ? opts.still : !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const rand = mulberry(spec.seed != null ? spec.seed : hash(spec.handle || spec.name || "x"));
    const P = root.PROPS || {};
    const c = {
      svg, spec, mode, node: mode === "node", card: mode === "card", still: reduce, loop: !reduce && mode !== "node",
      theme: themeOf(spec), uid: "s" + (++UID), t0: performance.now(), dead: false, visible: true, timers: [],
      words: (spec.words || []).map((w) => (typeof w === "string" ? w : w && w.text)).filter(Boolean),
      props: (spec.props || []).filter((id) => P[id]),
      daily: ((spec.daily && spec.daily.elements) || []).filter((d) => d && (P[d.prop] || d.word)).slice(0, 2),
    };
    c.pal = c.theme.pal; c.fg = c.theme.fg; c.accent = c.theme.accent;
    // the drawing box is 0..400; the svg may show more round it (viewBox bleed) — fields may fill that
    const vb = (svg.getAttribute("viewBox") || "0 0 400 400").split(/[\s,]+/).map(Number);
    c.x0 = Math.min(0, vb[0]); c.y0 = Math.min(0, vb[1]); c.x1 = Math.max(400, vb[0] + vb[2]); c.y1 = Math.max(400, vb[1] + vb[3]);
    if (c.node) { c.x0 = c.y0 = 0; c.x1 = c.y1 = 400; }
    if (!c.props.length) c.props = ["knot"];
    c.rnd = (a, b) => a + rand() * (b - a);
    c.int = (a, b) => Math.floor(c.rnd(a, b + 1));
    c.pick = (arr) => arr[Math.floor(rand() * arr.length)];
    c.shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    c.el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); (parent || svg).appendChild(e); return e; };
    c.anim = (e, frames, o) => (c.still || !e.animate ? null : e.animate(frames, o));
    // stroke a path on
    c.draw = (p, dur, delay, easing) => { if (c.still) return; p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.1";
      p.animate([{ strokeDashoffset: 1.03 }, { strokeDashoffset: 0 }], { duration: dur, delay: delay || 0, fill: "both", easing: easing || "cubic-bezier(.55,0,.25,1)" }); };
    c.fade = (e, dur, delay, to) => c.anim(e, [{ opacity: 0 }, { opacity: to == null ? 1 : to }], { duration: dur, delay: delay || 0, fill: "both", easing: "ease-out" });
    c.after = (ms, fn) => { if (c.still) return fn(); c.timers.push(setTimeout(() => { if (!c.dead) fn(); }, ms)); };
    c.every = (ms, fn) => { if (!c.loop) return; const id = setInterval(() => { if (c.dead) return; if (!svg.isConnected) return c.stop(); if (c.visible && !document.hidden) fn(); }, ms); c.timers.push(id); };
    c.frame = (fn, fps) => {
      if (!c.loop) return fn(6000);
      let last = 0; const gap = fps ? 1000 / fps - 3 : 0;
      const tick = (now) => { if (c.dead) return; if (!svg.isConnected) return c.stop(); requestAnimationFrame(tick); if (!c.visible || now - last < gap) return; last = now; fn(now - c.t0); };
      requestAnimationFrame(tick);
    };
    c.now = () => (c.loop ? performance.now() - c.t0 : 6000);
    c.stop = () => { c.dead = true; c.timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); if (c.io) c.io.disconnect(); };
    if (c.loop && root.IntersectionObserver) { c.io = new IntersectionObserver((es) => { c.visible = es[es.length - 1].isIntersecting; }); c.io.observe(svg); }
    let wi = 0, pi = 0;
    const allWords = c.words.concat(c.daily.map((d) => d.word).filter(Boolean));
    c.nextWord = () => (allWords.length ? allWords[wi++ % allWords.length] : "");
    c.isNew = (w) => c.daily.some((d) => d.word === w);
    c.nextProp = () => c.props[pi++ % c.props.length];
    return c;
  }

  /* ---------- shared pieces ---------- */

  // a prop, drawn on stroke by stroke; echo = how many offset colour lines ride along; shimmer = their colour travels along the line
  function prop(c, parent, id, x, y, size, o) {
    o = o || {};
    const P = (root.PROPS || {})[id]; if (!P) return null;
    const k = 100 / size, cols = o.colors || c.pal, w = (o.width || 1.5) * k, sp = (o.spread || 1) * Math.min(2.2, Math.max(0.9, k * 1.6));
    const g = c.el("g", { transform: `translate(${f(x - size / 2)} ${f(y - size / 2)}) scale(${(size / 100).toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, parent);
    const echo = o.echo == null ? (size >= 90 ? 2 : 1) : o.echo, dur = o.dur || 1500, delay = o.delay || 0, n = P.paths.length;
    const layers = [];
    if (echo >= 2) layers.push({ col: cols[2], tf: `translate(${f(1.3 * sp)} ${f(-0.9 * sp)}) rotate(${f(1.5 * sp)} 25 72)`, e: 2 });
    if (echo >= 1) layers.push({ col: cols[1], tf: `translate(${f(-1.1 * sp)} ${f(1.1 * sp)}) rotate(${f(-1.3 * sp)} 76 32)`, e: 1 });
    layers.push({ col: cols[0], tf: "", e: 0 });
    g._main = []; g._echo = [];
    layers.forEach((L) => {
      const lg = c.el("g", L.tf ? { transform: L.tf, stroke: L.col, "stroke-width": f(w * 0.85), opacity: 0.9 } : { stroke: L.col, "stroke-width": f(w) }, g);
      P.paths.forEach((d, i) => {
        const p = c.el("path", { d }, lg), at = delay + dur * 0.45 * (i / n) + L.e * 110;
        if (L.e && o.shimmer) {
          p.setAttribute("pathLength", 1);
          p.style.strokeDasharray = L.e === 1 ? ".17 .21 .09 .25 .12 .16" : ".11 .27 .2 .14 .07 .21";
          p.style.strokeDashoffset = L.e === 1 ? 0.1 : 0.55;
          c.anim(p, [{ strokeDashoffset: L.e === 1 ? 1 : 0 }, { strokeDashoffset: L.e === 1 ? 0 : 1 }], { duration: (L.e === 1 ? 19000 : 26000) * (i ? 0.6 : 1), iterations: Infinity });
          c.fade(p, dur * 0.7, at + dur * 0.35);
          g._echo.push(p);
        } else { c.draw(p, dur * 0.6, at); (L.e ? g._echo : g._main).push(p); if (L.e && o.shimmer === false) void 0; }
      });
    });
    g._shimmer = !!o.shimmer;
    return g;
  }
  function erase(c, g, dur) {
    if (!g) return; if (c.still) return g.remove();
    dur = dur || 800;
    g._main.concat(g._shimmer ? [] : g._echo).forEach((p) => { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.1"; p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -1.05 }], { duration: dur, fill: "forwards", easing: "cubic-bezier(.6,0,.4,1)" }); });
    if (g._shimmer) g._echo.forEach((p) => p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur * 0.6, fill: "forwards" }));
    setTimeout(() => g.remove(), dur + 60);
  }

  // four-point star
  const starD = (x, y, r) => `M${f(x)} ${f(y - r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + r)}Q${f(x)} ${f(y)} ${f(x - r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - r)}Z`;
  function sparkle(c, parent, x, y, r, fill, twinkle) {
    const s = c.el("path", { d: starD(x, y, r), fill: fill || c.fg }, parent);
    s.style.transformBox = "fill-box"; s.style.transformOrigin = "center";
    if (twinkle !== false && c.loop) s.animate([{ opacity: 0.25, transform: "scale(.5) rotate(0deg)" }, { opacity: 1, transform: "scale(1) rotate(45deg)" }, { opacity: 0.25, transform: "scale(.5) rotate(90deg)" }], { duration: c.rnd(2600, 4200), delay: -c.rnd(0, 3000), iterations: Infinity, easing: "ease-in-out" });
    else if (!c.still) c.fade(s, 600, 400);
    return s;
  }

  function text(c, parent, str, attrs, style) {
    const t = c.el("text", Object.assign({ fill: c.fg, "font-family": SANS, "font-size": 12 }, attrs), parent);
    if (style) t.setAttribute("style", style);
    if (str != null) t.textContent = str;
    return t;
  }
  // a small word beside a thing; keeps inside the box
  function label(c, parent, str, x, y, o) {
    o = o || {}; if (!str) return null;
    const size = o.size || 11.5;
    const t = text(c, parent, str, { "text-anchor": "middle", "font-size": size, "letter-spacing": 0.5, "font-weight": 500, fill: o.fill || c.fg, opacity: o.opacity == null ? 0.85 : o.opacity, stroke: c.theme.bg, "stroke-width": 4, "stroke-linejoin": "round", "paint-order": "stroke" });
    let w = 0; try { w = t.getComputedTextLength(); } catch (e) {}
    w = w || str.length * size * 0.58;
    if (o.maxW && w > o.maxW) { const q = Math.max(0.72, o.maxW / w); t.setAttribute("font-size", f(size * q)); w *= q; }
    t._hw = w / 2;
    t.put = (px, py) => { t.setAttribute("x", f(Math.min(Math.max(px, c.x0 + 6 + t._hw), c.x1 - 6 - t._hw))); t.setAttribute("y", f(py)); };
    t.put(x, y);
    c.fade(t, 700, o.delay || 0, o.opacity == null ? 0.85 : o.opacity);
    return t;
  }

  // words set round a circle, filling it; the day's new words carry the accent colour
  function ringText(c, parent, cx, cy, r, words, o) {
    o = o || {};
    const id = c.uid + "r" + (++UID), size = o.size || 15, circ = TAU * r;
    const defs = c.el("defs", {}, parent);
    c.el("path", { id, d: `M${cx} ${cy}m${-r} 0a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0` }, defs);
    const g = c.el("g", {}, parent), t = text(c, g, null, { "font-size": size, "letter-spacing": 0.6, "font-weight": 500 }), tp = c.el("textPath", { href: "#" + id }, t);
    g.style.transformBox = "view-box"; g.style.transformOrigin = `${cx}px ${cy}px`;
    const set = (ws) => {
      tp.textContent = "";
      // no words (a default scene): an empty ring; measuring nothing made reps Infinity and the loop below never ended
      if (!ws.length) return;
      const unit = (parent2) => ws.forEach((w) => { const s = c.el("tspan", c.isNew(w) ? { fill: c.accent } : {}, parent2); s.textContent = w; const dot = c.el("tspan", { opacity: 0.45 }, parent2); dot.textContent = "  ·  "; });
      unit(tp);
      let len = 0; try { len = tp.getComputedTextLength(); } catch (e) {}
      if (!len) len = ws.join("  ·  ").length * size * 0.58 + ws.length * 12;
      const reps = Math.max(1, Math.round(circ / len));
      for (let i = 1; i < reps; i++) unit(tp);
      const k = Math.max(0.6, Math.min(1.12, circ / (reps * len)));
      t.setAttribute("font-size", f(size * k));
      t.setAttribute("textLength", f(circ - 2)); t.setAttribute("lengthAdjust", "spacing");
    };
    set(words);
    if (c.loop && o.spin) g.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${o.spin < 0 ? -360 : 360}deg)` }], { duration: Math.abs(o.spin) * 1000, iterations: Infinity });
    c.fade(t, 1200, o.delay || 200);
    return { g, t, set, swap: (ws) => { if (c.still) return set(ws); t.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: "forwards" }).onfinish = () => { set(ws); t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, fill: "forwards" }); }; } };
  }

  // a word in script, writing itself letter by letter; dark pages: three offset colour lines, light pages: ink that fills in
  function scriptWord(c, parent, word, x, y, maxW, cap, o) {
    o = o || {};
    const g = c.el("g", {}, parent), probe = text(c, g, word, { "font-family": SCRIPT, "font-size": 100, opacity: 0 });
    let len = 0; try { len = probe.getComputedTextLength(); } catch (e) {}
    if (!len) len = word.length * 44;
    const size = Math.min(cap, 100 * maxW / len), k = size / 100, xs = [];
    for (let i = 0; i < word.length; i++) { let px = i * 44; try { px = probe.getStartPositionOfChar(i).x; } catch (e) {} xs.push(px * k); }
    probe.remove();
    const left = x - len * k / 2, n = word.length, step = Math.min(120, 1500 / n), dash = Math.round(size * 9), life = o.life || 0;
    const mk = (stroke, dx, dy, sw, fill, li) => {
      const t = text(c, g, null, { "font-family": SCRIPT, "font-size": f(size), "dominant-baseline": "middle", fill: fill || "none", stroke, "stroke-width": sw, "stroke-linecap": "round", "stroke-linejoin": "round" });
      for (let i = 0; i < n; i++) { if (word[i] === " ") continue; const sp = c.el("tspan", { x: f(left + xs[i] + dx), y: f(y + dy) }, t); sp.textContent = word[i];
        if (c.still) continue;
        sp.style.strokeDasharray = dash;
        sp.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1100, delay: i * step + li * 140, fill: "both", easing: "ease-in-out" });
        if (fill) sp.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 500, delay: i * step + 800, fill: "both" }); }
      return t;
    };
    if (o.light) { mk(o.under, 3, 3, 1.6, null, 1).setAttribute("opacity", 0.9); mk(c.fg, 0, 0, 1.6, c.fg, 0); }
    else [[c.pal[2], -2.5, 3], [c.pal[1], 3, -2], [c.pal[0], 0, 0]].forEach(([s, dx, dy], i) => mk(s, dx, dy, 1.5, null, i));
    if (life && c.loop) c.after(life - 700, () => g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 650, fill: "forwards", easing: "ease-in" }));
    return g;
  }

  // something new from their day comes in from the edge and takes its place
  function arrive(c, layer, d, x, y, size, i, o) {
    o = o || {};
    const acc = c.accent, g = c.el("g", {}, layer), delay = (o.delay == null ? 2300 : o.delay) + i * 900;
    const dx = x - 200, dy = y - 200, l = Math.hypot(dx, dy);
    let ux = dx / (l || 1), uy = dy / (l || 1); if (l < 30) { const a = c.rnd(0, TAU); ux = Math.cos(a); uy = Math.sin(a); }
    if (!c.still) {
      const tr = c.el("path", { d: `M${f(x + ux * 300 - uy * 130)} ${f(y + uy * 300 + ux * 130)}Q${f(x + ux * 110 + uy * 70)} ${f(y + uy * 110 - ux * 70)} ${f(x)} ${f(y)}`, fill: "none", stroke: acc, "stroke-width": 2.6, "stroke-linecap": "round", pathLength: 1 }, g);
      tr.style.strokeDasharray = ".2 1.4";
      tr.animate([{ strokeDashoffset: 0.2 }, { strokeDashoffset: -1.02 }], { duration: 760, delay, fill: "both", easing: "cubic-bezier(.3,0,.2,1)" }).onfinish = () => tr.remove();
    }
    c.after(delay + 600, () => {
      const other = c.pal.find((p) => p.toLowerCase() !== acc.toLowerCase()) || c.fg;
      if (o.hub && (d.kind === "connection" || o.link)) { const [hx, hy] = o.hub, hl = Math.hypot(hx - x, hy - y) || 1, a = size * 0.62 / hl, b = (o.hubGap || 0) / hl;
        const ln = c.el("path", { d: `M${f(x + (hx - x) * a)} ${f(y + (hy - y) * a)}L${f(hx - (hx - x) * b)} ${f(hy - (hy - y) * b)}`, stroke: acc, "stroke-width": 1.2, "stroke-linecap": "round", fill: "none", opacity: 0.8 }, g); c.draw(ln, 900, 300); if (c.still || true) ln.style.strokeDasharray = c.still ? "1 5" : ln.style.strokeDasharray; }
      if (d.kind === "event") { const ring = c.el("circle", { cx: f(x), cy: f(y), r: f(size * 0.7), fill: "none", stroke: acc, "stroke-width": 1, "stroke-dasharray": "2 6", "stroke-linecap": "round", opacity: 0.8 }, g);
        ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center"; c.fade(ring, 700, 200, 0.8); if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 30000, iterations: Infinity }); }
      if ((root.PROPS || {})[d.prop]) prop(c, g, d.prop, x, y, size, { colors: [acc, other, c.fg], echo: 1, dur: 1200, width: o.width });
      else sparkle(c, g, x, y, size * 0.4, acc);
      sparkle(c, g, x + size * 0.56, y - size * 0.52, Math.max(5, size * 0.15), c.fg);
      if (o.label !== false && d.word) label(c, g, d.word, x, y + size / 2 + 14, { fill: acc, opacity: 1, delay: 500, size: 11 });
      if (!c.still) { const fl = c.el("circle", { cx: f(x), cy: f(y), r: size * 0.2, fill: "none", stroke: acc, "stroke-width": 1.5 }, g); fl.animate([{ r: size * 0.2, opacity: 0.9 }, { r: size * 1.1, opacity: 0 }], { duration: 900, fill: "forwards", easing: "ease-out" }).onfinish = () => fl.remove(); }
    });
    return g;
  }

  /* ---------- the scenes ---------- */

  // orbit — a ring of their words turns round one line drawing; streaks fly past, stars blink
  TEMPLATES.orbit = (c) => {
    const [c1, c2, c3] = c.pal, sky = c.el("g", { fill: "none", "stroke-linecap": "round" });
    const n = c.card ? 5 : 7;
    for (let i = 0; i < n; i++) {
      const R = c.rnd(178, 262), cx = 200 + c.rnd(-26, 26), cy = 200 + c.rnd(-26, 26), circ = TAU * R, len = c.rnd(46, 130);
      const p = c.el("circle", { cx: f(cx), cy: f(cy), r: f(R), stroke: [c1, c2, c3][i % 3], "stroke-width": f(c.rnd(2.4, 4.2)), "stroke-dasharray": `${f(len)} ${f(circ - len)}`, "stroke-dashoffset": f(c.rnd(0, circ)) }, sky);
      if (c.loop) { const from = c.rnd(0, circ), dir = i % 2 ? 1 : -1; p.animate([{ strokeDashoffset: from }, { strokeDashoffset: from + dir * circ }], { duration: c.rnd(9000, 17000), iterations: Infinity }); c.fade(p, 900, i * 120); }
    }
    const a0 = c.rnd(0, TAU);
    [0, 1, 2].forEach((i) => { const a = a0 + i * TAU / 3 + c.rnd(-0.4, 0.4), r = c.rnd(196, 236); sparkle(c, sky, 200 + r * Math.cos(a) * 0.86, 200 + r * Math.sin(a) * 0.86, [17, 10, 13][i], c.fg); });
    const ring = ringText(c, c.svg, 200, 200, 143, c.words.concat(c.daily.map((d) => d.word).filter(Boolean)), { size: 15, spin: 70 });
    const centre = c.el("g"); let cur = null;
    const show = () => { erase(c, cur); cur = prop(c, centre, c.nextProp(), 200, 200, 178, { shimmer: true, dur: 2200, delay: cur ? 500 : 300, width: 1.7 }); };
    show(); if (c.props.length > 1) c.every(7000, show);
    const da = c.rnd(0, TAU), layer = c.el("g");
    c.daily.forEach((d, i) => { const a = Math.PI / 4 + Math.floor(da / (TAU / 4) + i * 2) * (TAU / 4); arrive(c, layer, d, 200 + 216 * Math.cos(a), 200 + 216 * Math.sin(a), 48, i, { hub: [200 + 150 * Math.cos(a), 200 + 150 * Math.sin(a)], label: false }); });
    void ring;
  };

  // bloom — wavy rays grow out of a small ring of words; every few seconds a new pattern
  TEMPLATES.bloom = (c) => {
    const [c1, c2, c3] = c.pal, rays = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-width": 1.5 });
    const groups = [[c3, 0.55], [c2, 0.85], [c1, 1]].map(([s, o]) => c.el("g", { stroke: s, opacity: o }, rays));
    const first = c.nextWord(), ring = ringText(c, c.svg, 200, 200, 43, [first], { size: 13.5, spin: -36 });
    const period = 7600; let s = null, paths = [];
    const fresh = (now, firstTime) => {
      s = { n: c.int(c.card ? 22 : 26, c.card ? 32 : 40), waves: c.rnd(2.6, 6.5), amp: c.rnd(6, 13), reach: c.rnd(128, 152), twist: c.rnd(-0.7, 0.7), lob: c.int(2, 5), lobAmp: c.rnd(0, 0.16), born: now };
      paths.forEach((p) => p.remove());
      paths = Array.from({ length: s.n }, (_, i) => c.el("path", {}, groups[i % 3]));
      if (!firstTime) ring.swap([c.nextWord()]);
    };
    fresh(0, true);
    c.frame((now) => {
      let life = now - s.born; if (life > period) { fresh(now); life = 0; }
      const grow = life > period - 800 ? 1 - ease((life - (period - 800)) / 800) : ease(life / 2000), ph = now / 650;
      for (let i = 0; i < s.n; i++) {
        const a0 = i / s.n * TAU, reach = s.reach * (1 + s.lobAmp * Math.sin(a0 * s.lob)); let d = "";
        let px = 0, py = 0;
        for (let q = 0; q <= 22; q++) { const u = q / 22, r = 60 + u * (reach - 60) * grow, a = a0 + s.twist * u, off = Math.sin(u * s.waves * TAU - ph + i * 0.35) * s.amp * u * grow;
          const x = 200 + r * Math.cos(a) - off * Math.sin(a), y = 200 + r * Math.sin(a) + off * Math.cos(a);
          d += !q ? "M" + f(x) + " " + f(y) : q === 22 ? "L" + f(x) + " " + f(y) : q === 1 ? "" : "Q" + f(px) + " " + f(py) + " " + f((px + x) / 2) + " " + f((py + y) / 2);
          px = x; py = y; }
        paths[i].setAttribute("d", d);
      }
    }, 30);
    const slots = c.shuffle([[56, 56], [344, 56], [56, 344], [344, 344]]), layer = c.el("g"), nb = Math.min(c.props.length, 4 - c.daily.length);
    for (let i = 0; i < nb; i++) prop(c, layer, c.props[i], slots[i][0], slots[i][1], 58, { colors: [[c1, c2, c3][i % 3], [c2, c3, c1][i % 3], c3], echo: 1, delay: 900 + i * 350 });
    c.daily.forEach((d, i) => arrive(c, layer, d, slots[nb + i][0], slots[nb + i][1] - 6, 52, i, {}));
  };

  // line — one thing drawn in a single coloured line, their word written in script across it; then the next
  TEMPLATES.line = (c) => {
    const stage = c.el("g"), period = 7600; let cur = null, wg = null;
    const a0 = c.rnd(0, TAU);
    [0, 1].forEach((i) => { const a = a0 + i * 2.2; sparkle(c, c.el("g"), 200 + 205 * Math.cos(a) * 0.85, 168 + 150 * Math.sin(a), [12, 8][i], c.fg); });
    const show = () => {
      if (cur) erase(c, cur, 700); if (wg) wg.remove();
      cur = prop(c, stage, c.nextProp(), 200, 160, 232, { shimmer: true, dur: 2600, delay: cur ? 600 : 200, width: 1.8, spread: 1.15 });
      const w = c.nextWord(); wg = w ? scriptWord(c, stage, w, 200, 322, 340, 84, { life: period }) : null;
    };
    show(); c.every(period, show);
    const layer = c.el("g");
    c.daily.forEach((d, i) => arrive(c, layer, d, i ? 46 : 354, 44, 46, i, {}));
  };

  // script — a bright page; one of their words writes itself in ink, their things drift round it
  TEMPLATES.script = (c) => {
    const ink = c.fg, under = c.spec.bg ? c.pal[0] : c.pal[1];
    const slots = c.shuffle([[72, 76], [330, 84], [326, 322], [74, 318]]), layer = c.el("g"), nb = Math.min(c.props.length, 4 - c.daily.length);
    for (let i = 0; i < nb; i++) {
      const [x, y] = slots[i], h = c.el("g", {}, layer);
      prop(c, h, c.props[i], x + c.rnd(-8, 8), y + c.rnd(-8, 8), 78, { colors: [ink, under, under], echo: 1, delay: 300 + i * 300, width: 1.7, spread: 1.5 });
      h.style.transformBox = "fill-box"; h.style.transformOrigin = "center";
      if (c.loop) h.animate([{ transform: "translateY(0) rotate(-3deg)" }, { transform: "translateY(-9px) rotate(4deg)" }], { duration: c.rnd(3600, 5200), direction: "alternate", iterations: Infinity, easing: "ease-in-out", delay: -c.rnd(0, 3000) });
    }
    const stage = c.el("g"), period = 8200; let wg = null;
    const show = () => { if (wg) wg.remove(); const w = c.nextWord(); if (w) wg = scriptWord(c, stage, w, 200, 204, 336, 150, { light: true, under, life: period }); };
    show(); c.every(period, show);
    c.daily.forEach((d, i) => arrive(c, layer, d, slots[nb + i][0], slots[nb + i][1] - 6, 54, i, {}));
  };

  // stars — their things as a constellation: thin links, a signal running, words beside the stars
  TEMPLATES.stars = (c) => {
    const [c1, c2, c3] = c.pal, bg = c.el("g", { fill: c.fg }), links = c.el("g", { fill: "none", stroke: c.fg, "stroke-width": 1, "stroke-linecap": "round" }), pulses = c.el("g", { fill: "none", "stroke-linecap": "round" }), layer = c.el("g");
    for (let i = 0; i < (c.card ? 36 : 64); i++) { const d = c.el("circle", { cx: f(c.rnd(c.x0 + 6, c.x1 - 6)), cy: f(c.rnd(c.y0 + 6, c.y1 - 6)), r: f(c.rnd(0.5, 1.3)), opacity: f(c.rnd(0.15, 0.55)) }, bg); if (c.loop && i % 5 === 0) d.animate([{ opacity: 0.1 }, { opacity: 0.8 }], { duration: c.rnd(1800, 3600), direction: "alternate", iterations: Infinity, delay: -c.rnd(0, 3000) }); }
    const k = Math.min(c.props.length, 5), m = k + c.daily.length, a0 = c.rnd(0, TAU), size = m > 4 ? 62 : 74;
    const pos = (i, r) => { const a = a0 + i * TAU / m + (i < k ? c.rnd(-0.22, 0.22) : 0); return [200 + r * Math.cos(a) * 1.06, 198 + r * Math.sin(a) * 0.98]; };
    const nodes = Array.from({ length: k }, (_, i) => ({ p: pos(i, m <= 2 ? 100 : c.rnd(112, 136)), gap: size * 0.6 }));
    const minor = []; let guard = 0;
    while (minor.length < 5 && guard++ < 200) { const p = [c.rnd(40, 360), c.rnd(40, 360)]; if (nodes.concat(minor).every((q) => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) > 58) && Math.hypot(p[0] - 200, p[1] - 196) < 175) minor.push({ p, gap: 8, minor: true }); }
    const edges = [];
    for (let i = 0; i + 1 < k; i++) edges.push([nodes[i], nodes[i + 1]]);
    if (k === 1 && minor[0]) edges.push([nodes[0], minor[0]]);
    minor.forEach((s, i) => { const near = nodes.concat(minor.slice(0, i)).map((q) => [q, Math.hypot(q.p[0] - s.p[0], q.p[1] - s.p[1])]).sort((a, b) => a[1] - b[1])[0]; if (near) edges.push([near[0], s]); });
    const seg = (a, b) => { const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], l = Math.hypot(dx, dy) || 1; return `M${f(a.p[0] + dx / l * a.gap)} ${f(a.p[1] + dy / l * a.gap)}L${f(b.p[0] - dx / l * b.gap)} ${f(b.p[1] - dy / l * b.gap)}`; };
    edges.forEach((e, i) => { e.d = seg(e[0], e[1]); const ln = c.el("path", { d: e.d, opacity: e[1].minor ? 0.28 : 0.5 }, links); c.draw(ln, 900, 500 + i * 160); });
    minor.forEach((s, i) => sparkle(c, layer, s.p[0], s.p[1], c.rnd(3.5, 7), [c.fg, c2, c3][i % 3]));
    nodes.forEach((nd, i) => {
      prop(c, layer, c.props[i], nd.p[0], nd.p[1], size, { colors: [[c1, c2, c3][i % 3], [c2, c3, c1][i % 3], c3], echo: 1, delay: 300 + i * 420 });
      const w = c.words[i]; if (w) label(c, layer, w, nd.p[0], nd.p[1] < 198 ? nd.p[1] - size / 2 - 10 : nd.p[1] + size / 2 + 18, { delay: 900 + i * 420, size: 12 });
    });
    c.every(1100, () => { const e = c.pick(edges); if (!e) return; const p = c.el("path", { d: e.d, stroke: c.pick([c1, c2]), "stroke-width": 2, pathLength: 1 }, pulses); p.style.strokeDasharray = ".12 1.2"; p.animate([{ strokeDashoffset: 0.12 }, { strokeDashoffset: -1 }], { duration: 1300, easing: "ease-in-out", fill: "forwards" }).onfinish = () => p.remove(); });
    c.daily.forEach((d, i) => { const p = pos(k + i, 122), near = nodes.map((q) => [q, Math.hypot(q.p[0] - p[0], q.p[1] - p[1])]).sort((a, b) => a[1] - b[1])[0][0];
      arrive(c, layer, d, p[0], p[1], size - 6, i, { hub: near.p, hubGap: near.gap, link: true }); });
  };

  // form — a slow turning form made of points that changes shape; their things circle it like moons
  TEMPLATES.form = (c) => {
    const [c1, c2, c3] = c.pal, N = c.card ? 200 : 250, g = c.el("g"), moonsG = c.el("g");
    const dots = Array.from({ length: N }, (_, i) => c.el("circle", { r: 1.5, fill: i % 4 === 0 ? c2 : i % 7 === 0 ? c3 : c1 }, g));
    const sphere = (i) => { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)]; };
    const forms = [sphere].concat(c.shuffle([
      (i) => { const u = i / N * TAU * 5, v = i / N * TAU * 34; return [(0.68 + 0.32 * Math.cos(v)) * Math.cos(u), 0.32 * Math.sin(v), (0.68 + 0.32 * Math.cos(v)) * Math.sin(u)]; },
      (i) => { const t = i / N * TAU, w = i * 2.39996, q = 0.09; return [0.3 * (Math.sin(t) + 2 * Math.sin(2 * t)) + q * Math.cos(w), 0.3 * (Math.cos(t) - 2 * Math.cos(2 * t)) + q * Math.sin(w), -0.36 * Math.sin(3 * t) + q * Math.sin(w * 1.7)]; },
      (i) => { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996, q = 0.8 + 0.26 * Math.sin(3 * a) * r * r + 0.12 * Math.cos(5 * y); return [q * r * Math.cos(a), q * y, q * r * Math.sin(a)]; },
      (i) => { const t = (i / N - 0.5) * 2, a = t * TAU * 4.5, r = 0.2 + 0.75 * (1 - t * t); return [r * Math.cos(a), t * 0.95, r * Math.sin(a)]; },
    ]));
    let from = forms[0], to = forms[0], fi = 0, t0 = -9999;
    const k = Math.min(c.props.length, 3), tilt = c.rnd(-0.5, 0.5), sp = c.rnd(0.9, 1.2) * (c.rnd(0, 1) < 0.5 ? -1 : 1);
    const moons = [];
    const addMoon = (g2, r, ph, born) => moons.push({ g: g2, r, ph, born, inc: tilt + c.rnd(-0.25, 0.25) });
    const labels = c.el("g"), ph0 = c.rnd(0, TAU);
    for (let i = 0; i < k; i++) { const h = c.el("g", {}, moonsG); prop(c, h, c.props[i], 0, 0, 54, { colors: [[c1, c2, c3][i % 3], [c2, c3, c1][i % 3], c3], echo: 1, delay: 700 + i * 400 }); addMoon(h, 1.24, ph0 + i * TAU / (k + c.daily.length), -1); moons[moons.length - 1].t = label(c, labels, c.words[i], 200, 200, { delay: 1200 + i * 400 }); }
    c.daily.forEach((d, i) => { const h = c.el("g", {}, moonsG); const born = 2300 + i * 900;
      addMoon(h, 1.3, ph0 + (k + i) * TAU / (k + c.daily.length), born); const mo = moons[moons.length - 1];
      c.after(born, () => { prop(c, h, d.prop, 0, 0, 46, { colors: [c.accent, c2, c.fg], echo: 1 }) || sparkle(c, h, 0, 0, 14, c.accent); sparkle(c, h, 26, -24, 6, c.fg); mo.t = label(c, labels, d.word, 200, 200, { fill: c.accent, opacity: 1, size: 11 }); }); });
    const riders = [];
    c.every(7400, () => { from = to; fi = (fi + 1) % forms.length; to = forms[fi]; t0 = c.now(); });
    const S = 122;
    c.frame((now) => {
      const e = ease((now - t0) / 1900), grow = ease(now / 1700), ay = now / 5200 * sp, ax = 0.56 + Math.sin(now / 6100) * 0.16;
      const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
      const proj = (x, y, z) => { const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = y * cx - z1 * sx, z2 = y * sx + z1 * cx, s = 3.2 / (3.2 + z2); return [200 + x1 * S * s, 198 + y1 * S * s, z2]; };
      for (let i = 0; i < N; i++) { const a = from(i), b = to(i), p = proj((a[0] + (b[0] - a[0]) * e) * grow, (a[1] + (b[1] - a[1]) * e) * grow, (a[2] + (b[2] - a[2]) * e) * grow), d = dots[i], near = 1 - (p[2] + 1) / 2;
        d.setAttribute("cx", f(p[0])); d.setAttribute("cy", f(p[1])); d.setAttribute("opacity", (0.2 + 0.8 * near).toFixed(2)); d.setAttribute("r", (0.9 + 1.2 * near).toFixed(1)); }
      moons.forEach((m) => { const a = m.ph + now / 9000 * sp, far = m.born < 0 ? 1 : 1 + 1.6 * (1 - ease((now - m.born) / 1500)), r = m.r * far;
        const x = r * Math.cos(a), z = r * Math.sin(a), y = Math.sin(a + 1) * Math.sin(m.inc) * r * 0.7, x1 = x, z1 = z, y1 = y * cx - z1 * sx * 0.55, z2 = z1, s = 3.2 / (3.2 + z2);
        const sc = 0.82 + 0.26 * (1 - (z2 / r + 1) / 2), px = 200 + x1 * S * s, py = 198 + y1 * S * s, op = (0.5 + 0.5 * (1 - (z2 / r + 1) / 2)).toFixed(2);
        m.g.setAttribute("transform", `translate(${f(px)} ${f(py)}) scale(${sc.toFixed(2)})`); m.g.setAttribute("opacity", op);
        if (m.t) { m.t.put(px, py + 40 * sc); m.t.style.opacity = op; } });
      riders.forEach((r) => { const b = to(r.idx), p = proj(b[0], b[1], b[2]); r.t.put(p[0], p[1] - 8); r.t.style.opacity = p[2] < 0.2 ? 0.9 : 0.25; });
    });
  };

  // thread — one line wanders down the page; their things hang on it, their words ride it
  TEMPLATES.thread = (c) => {
    const [c1, c2, c3] = c.pal, flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x);
    const k = Math.min(c.props.length, 4 - c.daily.length), m = k + c.daily.length, size = m <= 3 ? 76 : 64;
    const ys = Array.from({ length: m }, (_, i) => (m === 1 ? 190 : 66 + i * (262 / (m - 1)))), stops = ys.map((y, i) => [X(i % 2 ? c.rnd(78, 100) : c.rnd(300, 322)), y + c.rnd(-8, 8)]);
    const U = stops.map(([x, y]) => [x, y + size / 2 + 7]);
    const base = [[X(-40), U[0][1] + c.rnd(-10, 50)], [X(70), U[0][1] + c.rnd(10, 34)]].concat(U.slice(0, k));
    const lastB = U[k - 1], dir = (k % 2 ? 1 : -1) * (flip ? -1 : 1), tail = [lastB[0] + dir * 40, lastB[1] - 16], tail2 = [lastB[0] + dir * 58, lastB[1] - 4];
    const defs = c.el("defs"), gid = c.uid + "g";
    const gr = c.el("linearGradient", { id: gid, gradientUnits: "userSpaceOnUse", x1: 0, y1: 40, x2: 0, y2: 360 }, defs);
    [[0, c1], [0.5, c2], [1, c3]].forEach(([o, col]) => c.el("stop", { offset: o, "stop-color": col }, gr));
    const lines = c.el("g", { fill: "none", "stroke-linecap": "round" }), layer = c.el("g"), wordsG = c.el("g");
    const all = base.concat(c.daily.length ? [] : [tail, tail2]), d0 = smooth(all), total = 900 + k * 700;
    const echo = c.el("path", { d: d0, stroke: c2, "stroke-width": 1, opacity: 0.55, transform: "translate(3 5)" }, lines); c.draw(echo, total, 120, "ease-in-out");
    const main = c.el("path", { d: d0, stroke: `url(#${gid})`, "stroke-width": 1.9 }, lines); c.draw(main, total, 0, "ease-in-out");
    for (let i = 0; i < k; i++) prop(c, layer, c.props[i], stops[i][0], stops[i][1], size, { colors: [[c1, c2, c3][i % 3], [c2, c3, c1][i % 3], c3], echo: 1, delay: 500 + (i + 0.6) * (total / (k + 0.6)) * 0.8 });
    // words ride the stretches between stops (always left to right)
    const g = (i) => base[Math.max(0, Math.min(base.length - 1, i))];
    const segs = []; for (let i = 1; i + 1 < base.length; i++) segs.push(i);
    c.words.slice(0, segs.length).forEach((w, j) => {
      const i = segs[j], a = g(i - 1), b = g(i), d = g(i + 1), e = all[i + 2] || d, p1 = [b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6], p2 = [d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6];
      const ltr = b[0] < d[0], id = c.uid + "t" + j, pts = ltr ? [b, p1, p2, d] : [d, p2, p1, b];
      const tpath = c.el("path", { id, d: `M${f(pts[0][0])} ${f(pts[0][1])}C${f(pts[1][0])} ${f(pts[1][1])} ${f(pts[2][0])} ${f(pts[2][1])} ${f(pts[3][0])} ${f(pts[3][1])}` }, defs);
      const t = text(c, wordsG, null, { "font-size": 12.5, "letter-spacing": 0.6, "font-weight": 500, dy: 16, "text-anchor": "middle" }), tp = c.el("textPath", { href: "#" + id, startOffset: ltr ? "42%" : "58%" }, t);
      tp.textContent = w; c.fade(t, 800, 700 + (j + 1) * (total / (k + 1)), 0.9);
      try { const room = tpath.getTotalLength() * 0.6, len = tp.getComputedTextLength(); if (len > room) t.setAttribute("font-size", f(Math.max(9, 12.5 * room / len))); } catch (e) {}
    });
    if (c.daily.length) {
      const ext = [base[base.length - 2], lastB].concat(U.slice(k)), last = U[m - 1], dr = (m % 2 ? 1 : -1) * (flip ? -1 : 1);
      ext.push([last[0] + dr * 40, last[1] - 16]);
      const full = smooth(ext), dd = full.slice(0, full.indexOf("M") + 1) + f(lastB[0]) + " " + f(lastB[1]) + full.slice(full.indexOf("C", full.indexOf("C") + 1));
      c.after(2300, () => { const p = c.el("path", { d: dd, stroke: c.accent, "stroke-width": 1.9 }, lines); c.draw(p, 900 * c.daily.length + 500, 0, "ease-in-out"); });
      c.daily.forEach((d, i) => arrive(c, layer, d, stops[k + i][0], stops[k + i][1], size - 8, i, { delay: 2500 }));
    }
  };

  // tide — raked lines flow across the page and part round their things, like water round stones
  TEMPLATES.tide = (c) => {
    const [c1, c2, c3] = c.pal, gap = c.card ? 24 : 21.5, L = Math.max(8, Math.round((c.y1 - c.y0 - 40) / gap) + 1), Y0 = 200 - (L - 1) * gap / 2, NX = Math.ceil((c.x1 - c.x0 + 20) / 14), lines = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-width": 1.25 }), defs = c.el("defs"), wordsG = c.el("g"), layer = c.el("g");
    const k = Math.min(c.props.length, 3), m = k + c.daily.length, rho = m <= 3 ? 44 : 36, left = c.rnd(0, 1) < 0.5;
    const isl = Array.from({ length: m }, (_, i) => ({ x: (i % 2 ? !left : left) ? c.rnd(104, 136) : c.rnd(264, 296), y: m === 1 ? 200 : 82 + i * (236 / (m - 1)) + c.rnd(-10, 10), born: i < k ? 300 + i * 450 : 2300 + (i - k) * 900 + 500 }));
    const yb = (j) => Y0 + j * gap, col = (j) => { const t = j / (L - 1); return t < 0.5 ? mix(c1, c2, t * 2) : mix(c2, c3, (t - 0.5) * 2); };
    const paths = Array.from({ length: L }, (_, j) => { const p = c.el("path", { id: c.uid + "l" + j, stroke: col(j), opacity: 0.85 }, lines); c.draw(p, 1500, j * 55, "ease-out"); return p; });
    const ph = Array.from({ length: L }, () => c.rnd(0, TAU));
    // words sit on the lines that run between the stones
    const rows = isl.slice(0, k).map((s) => s.y).sort((a, b) => a - b), mids = [];
    for (let i = 0; i + 1 < rows.length; i++) mids.push((rows[i] + rows[i + 1]) / 2);
    mids.unshift(rows[0] - rho * 1.9); mids.push(rows[rows.length - 1] + rho * 1.9);
    const order = mids.length > 2 ? mids.slice(1, -1).concat([mids[0], mids[mids.length - 1]]) : mids, used = {};
    c.words.slice(0, order.length).forEach((w, i) => { let j = Math.max(0, Math.min(L - 1, Math.round((order[i] - Y0) / gap))); while (used[j] && j < L - 1) j++; used[j] = 1;
      const t = text(c, wordsG, null, { "font-size": 12.5, "letter-spacing": 0.8, "font-weight": 500, dy: -4, "text-anchor": "middle", stroke: c.theme.bg, "stroke-width": 5, "paint-order": "stroke" }), tp = c.el("textPath", { href: "#" + c.uid + "l" + j, startOffset: f(50 + c.rnd(-6, 6)) + "%" }, t);
      tp.textContent = w; c.fade(t, 900, 1300 + i * 300, 0.95); });
    c.frame((now) => {
      const r = isl.map((s) => rho * ease((now - s.born) / 1500));
      for (let j = 0; j < L; j++) { const y0 = yb(j); let d = "", px = 0, py = 0;
        for (let q = 0; q <= NX; q++) { const x = c.x0 - 10 + q * 14; let y = y0 + 4.5 * Math.sin(x * 0.017 + ph[j] * 0.35 + j * 0.42 - now / 1700);
          for (let s = 0; s < m; s++) { if (r[s] < 0.5) continue; const dy = y0 - isl[s].y, ad = Math.abs(dy); if (ad > r[s] * 4) continue; const dx = (x - isl[s].x) / (r[s] * 1.25); y += (dy < 0 ? -1 : 1) * r[s] * Math.exp(-ad / (r[s] * 1.06)) * Math.exp(-dx * dx / 2); }
          if (!q) d = "M" + f(x) + " " + f(y); else if (q === NX) d += "L" + f(x) + " " + f(y); else if (q > 1) d += "Q" + f(px) + " " + f(py) + " " + f((px + x) / 2) + " " + f((py + y) / 2);
          else d += "L" + f((px + x) / 2) + " " + f((py + y) / 2);
          px = x; py = y; }
        paths[j].setAttribute("d", d); }
    }, 24);
    for (let i = 0; i < k; i++) prop(c, layer, c.props[i], isl[i].x, isl[i].y, rho * 1.42, { colors: [[c1, c2, c3][i % 3], [c2, c3, c1][i % 3], c3], echo: 1, delay: 700 + i * 450 });
    c.daily.forEach((d, i) => arrive(c, layer, d, isl[k + i].x, isl[k + i].y - 4, rho * 1.2, i, {}));
  };

  // planet — tilted orbits round a small star; each of their things travels its own orbit with its word
  TEMPLATES.planet = (c) => {
    const [c1, c2, c3] = c.pal, orbits = c.el("g", { fill: "none", "stroke-linecap": "round" }), layer = c.el("g");
    const k = Math.min(c.props.length, 4), m = k + c.daily.length, tilt = c.rnd(-24, 24), dir = c.rnd(0, 1) < 0.5 ? 1 : -1, ratio = c.rnd(0.52, 0.66);
    sparkle(c, layer, 200, 200, 15, c.fg); const core = c.el("circle", { cx: 200, cy: 200, r: 24, fill: "none", stroke: c.fg, "stroke-opacity": 0.3, "stroke-dasharray": "1.5 5", "stroke-linecap": "round" }, orbits); c.fade(core, 800, 200);
    const bodies = [];
    const labels = c.el("g"), a00 = c.rnd(0, TAU);
    for (let i = 0; i < m; i++) {
      const rx = m === 1 ? 130 : 86 + i * (96 / (m - 1)), ry = rx * ratio, t = (tilt + c.rnd(-5, 5)) * Math.PI / 180, isNew = i >= k, born = isNew ? 2300 + (i - k) * 900 : -1;
      const e = c.el("ellipse", { cx: 200, cy: 200, rx: f(rx), ry: f(ry), transform: `rotate(${f(t * 180 / Math.PI)} 200 200)`, stroke: isNew ? c.accent : [c1, c2, c3][i % 3], "stroke-opacity": isNew ? 0.75 : 0.42, "stroke-width": 1 }, orbits);
      if (isNew && !c.still) { e.setAttribute("opacity", 0); c.after(born + 500, () => { e.setAttribute("opacity", 1); c.draw(e, 1400, 0); }); } else c.draw(e, 1400, 200 + i * 220);
      // all bodies turn at one pace, spread round the star, so they and their words never run into each other
      const h = c.el("g", {}, layer), b = { h, rx, ry, t, a0: a00 + i * TAU / m + c.rnd(-0.15, 0.15), w: dir * TAU / 64000, born };
      if (!isNew) { prop(c, h, c.props[i], 0, 0, 58, { colors: [[c1, c2, c3][i % 3], [c2, c3, c1][i % 3], c3], echo: 1, delay: 500 + i * 380 }); b.tx = label(c, labels, c.words[i], 200, 200, { delay: 1100 + i * 380 }); }
      else { const d = c.daily[i - k]; c.after(born, () => { prop(c, h, d.prop, 0, 0, 48, { colors: [c.accent, c2, c.fg], echo: 1 }) || sparkle(c, h, 0, 0, 14, c.accent); sparkle(c, h, 27, -25, 6.5, c.fg); b.tx = label(c, labels, d.word, 200, 200, { fill: c.accent, opacity: 1, size: 11 }); }); }
      bodies.push(b);
    }
    c.frame((now) => bodies.forEach((b) => { const a = b.a0 + now * b.w, far = b.born < 0 ? 1 : 1 + 1.3 * (1 - ease((now - b.born) / 1500)), x = b.rx * far * Math.cos(a), y = b.ry * far * Math.sin(a), ct = Math.cos(b.t), st = Math.sin(b.t), sc = 0.9 + 0.14 * Math.sin(a), px = 200 + x * ct - y * st, py = 200 + x * st + y * ct;
      b.h.setAttribute("transform", `translate(${f(px)} ${f(py)}) scale(${sc.toFixed(2)})`); if (b.tx) b.tx.put(px, py + 42 * sc); }), 30);
  };

  // spiro — a rosette drawn by one turning line, in three colours; a new figure every few seconds
  TEMPLATES.spiro = (c) => {
    const [c1, c2, c3] = c.pal, figs = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), centre = c.el("g"), layer = c.el("g");
    const ratios = c.shuffle([[5, 3], [7, 3], [8, 3], [7, 2], [9, 4], [10, 3], [11, 4], [12, 5], [9, 2], [13, 5], [11, 3], [8, 5]]); let ri = 0, cur = [];
    const curve = (p, q, A, d, rot) => { const n = Math.min(900, q * 110), P = []; for (let i = 0; i < n; i++) { const t = i / n * TAU * q + rot; P.push([200 + A * Math.cos(t) + d * Math.cos((p - q) / q * t - rot * 2), 200 + A * Math.sin(t) - d * Math.sin((p - q) / q * t - rot * 2)]); } return smooth(P, true); };
    const show = () => {
      const old = cur; old.forEach((g) => { if (c.still) return g.remove(); const p = g.firstChild; p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -1.05 }], { duration: 1500, fill: "forwards", easing: "ease-in" }).onfinish = () => g.remove(); });
      const [p, q] = ratios[ri++ % ratios.length], hole = c.rnd(50, 60); cur = [];
      [[c3, 0.62, 18, -1], [c2, 0.82, 9, 1], [c1, 1, 0, -1]].forEach(([col, op, shrink, sgn], i) => {
        const outer = 148 - shrink * 0.4, h = hole + shrink, A = (outer + h) / 2, d = (outer - h) / 2;
        const g = c.el("g", {}, figs), path = c.el("path", { d: curve(p, q, A, d, i * 0.05), stroke: col, "stroke-width": 1.15, opacity: op }, g);
        c.draw(path, 4200, (old.length ? 900 : 200) + i * 350, "ease-in-out");
        g.style.transformBox = "view-box"; g.style.transformOrigin = "200px 200px";
        if (c.loop) g.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${sgn * 360}deg)` }], { duration: 150000 + i * 60000, iterations: Infinity });
        cur.push(g);
      });
    };
    show(); c.every(11000, show);
    ringText(c, c.svg, 200, 200, 166, c.words.concat(c.daily.map((d) => d.word).filter(Boolean)), { size: 12.5, spin: -110 });
    let hero = null;
    const next = () => { erase(c, hero); hero = prop(c, centre, c.nextProp(), 200, 200, 70, { echo: 1, dur: 1500, delay: hero ? 500 : 900, width: 1.6 }); };
    next(); if (c.props.length > 1) c.every(6200, next);
    const slots = c.shuffle([[40, 40], [360, 40], [40, 360], [360, 360]]);
    c.daily.forEach((d, i) => arrive(c, layer, d, slots[i][0], slots[i][1], 44, i, { label: false, hub: [200 + (slots[i][0] - 200) * 0.74, 200 + (slots[i][1] - 200) * 0.74] }));
  };

  // print — colour shapes with the line drawing printed over them, slightly off register; lives on colour
  TEMPLATES.print = (c) => {
    const raw = pal3(c.spec), bg = c.theme.bg, fills = raw.map((x, i) => (contrast(x, bg) < 1.3 ? c.pal[i] : x));
    const k = Math.min(c.props.length, 3), flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), shapes = c.el("g"), layer = c.el("g");
    const slots = k === 1 ? [[200, 186, 118]] : k === 2 ? [[132, 126, 88], [270, 272, 82]] : [[116, 108, 74], [290, 192, 68], [126, 312, 62]];
    const blob = (x, y, R) => smooth(Array.from({ length: 7 }, (_, i) => { const a = i / 7 * TAU + c.rnd(-0.2, 0.2), r = R * c.rnd(0.86, 1.12); return [x + r * Math.cos(a), y + r * Math.sin(a)]; }), true);
    slots.slice(0, k).forEach(([sx, sy, R], i) => {
      const x = X(sx) + c.rnd(-8, 8), y = sy + c.rnd(-8, 8), fill = fills[i % 3], d = blob(x, y, R), g = c.el("g", {}, shapes);
      c.el("path", { d, fill }, g);
      const off = c.el("path", { d, fill: "none", stroke: c.fg, "stroke-width": 1.1, transform: "translate(5 6)", opacity: 0.85 }, g); c.draw(off, 1400, 500 + i * 300);
      g.style.transformBox = "fill-box"; g.style.transformOrigin = "center";
      if (!c.still) g.animate([{ transform: "scale(.1) rotate(-30deg)", opacity: 0 }, { transform: "scale(1) rotate(0deg)", opacity: 1 }], { duration: 900, delay: i * 260, fill: "both", easing: "cubic-bezier(.2,.9,.25,1.1)" });
      if (c.loop) c.after(1000 + i * 260, () => g.animate([{ transform: "rotate(-5deg) scale(1)" }, { transform: "rotate(6deg) scale(1.04)" }], { duration: c.rnd(5200, 7600), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
      const ink = [c.fg, bg, "#111111", "#ffffff"].sort((a, b) => contrast(b, fill) - contrast(a, fill))[0], second = contrast(c.fg, fill) > 2 && ink !== c.fg ? c.fg : fills[(i + 1) % 3];
      prop(c, layer, c.props[i], x, y, R * 1.2, { colors: [ink, second, second], echo: 1, delay: 600 + i * 300, width: 1.8, spread: 1.6 });
      if (c.words[i]) label(c, layer, c.words[i], x, y + R + 22, { delay: 1100 + i * 300, size: 12 });
    });
    const free = [[X(304), 322], [X(318), 66], [X(60), 208]];
    c.daily.forEach((d, i) => arrive(c, layer, d, free[i][0], free[i][1], 50, i, {}));
  };

  /* ---------- ten more motion grammars ---------- */
  const tri = (i) => [i % 3, (i + 1) % 3, (i + 2) % 3];
  const cols3 = (c, i) => { const t = tri(i); return [c.pal[t[0]], c.pal[t[1]], c.pal[t[2]]]; };

  // mobile — a hanging mobile: their things swing on strings from one bowed beam
  TEMPLATES.mobile = (c) => {
    const k = Math.min(c.props.length, 4 - c.daily.length), m = k + c.daily.length, size = m > 3 ? 58 : 68, stage = c.el("g"), top = c.y0 - 4;
    const beamY = (x) => { const t = (x - 52) / 296; return (1 - t) * (1 - t) * 84 + 2 * t * (1 - t) * 50 + t * t * 84; };
    c.draw(c.el("path", { d: `M200 ${f(top)}V67`, stroke: c.fg, "stroke-width": 1.1, fill: "none", opacity: 0.7 }, stage), 700, 0);
    c.draw(c.el("path", { d: "M52 84Q200 50 348 84", stroke: c.fg, "stroke-width": 1.8, fill: "none", "stroke-linecap": "round" }, stage), 1000, 400);
    stage.style.transformBox = "view-box"; stage.style.transformOrigin = `200px ${f(top)}px`;
    if (c.loop) stage.animate([{ transform: "rotate(-1.4deg)" }, { transform: "rotate(1.4deg)" }], { duration: 6400, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    const levels = c.shuffle([[66, 150], [150, 66], [108, 196], [196, 108]])[0].concat(c.shuffle([108, 196, 66, 150]));
    for (let i = 0; i < m; i++) {
      const x = 64 + (i + 0.5) * (272 / m), y0 = beamY(x), len = (m === 1 ? 150 : [levels[0], levels[1], levels[0] + 62, levels[1] + 62][i % 4]) + c.rnd(-8, 8), y = y0 + len + size / 2, g = c.el("g", {}, stage);
      g.style.transformBox = "view-box"; g.style.transformOrigin = `${f(x)}px ${f(y0)}px`;
      const isNew = i >= k, born = isNew ? 2300 + (i - k) * 900 : 600 + i * 220, d = isNew ? c.daily[i - k] : null;
      const hang = () => {
        c.draw(c.el("path", { d: `M${f(x)} ${f(y0)}V${f(y0 + len - 4)}`, stroke: isNew ? c.accent : c.fg, "stroke-width": 1, fill: "none", opacity: 0.75 }, g), 700, 0);
        c.el("circle", { cx: f(x), cy: f(y0), r: 2.2, fill: c.fg }, g);
        (isNew ? prop(c, g, d.prop, x, y, size, { colors: [c.accent, c.pal[1], c.fg], echo: 1, delay: 500 }) : prop(c, g, c.props[i], x, y, size, { colors: cols3(c, i), echo: 1, delay: 500 })) || sparkle(c, g, x, y, 14, c.accent);
        if (isNew) sparkle(c, g, x + size * 0.56, y - size * 0.5, 7, c.fg);
        label(c, g, isNew ? d.word : c.words[i], x, y + size / 2 + 15, isNew ? { fill: c.accent, opacity: 1, delay: 900, maxW: 330 / m + 34 } : { delay: 900, maxW: 330 / m + 34 });
        if (c.loop) { const A = c.rnd(3.5, 6.5); g.animate([{ transform: `rotate(${-A}deg)` }, { transform: `rotate(${A}deg)` }], { duration: c.rnd(2600, 3900) + len * 6, direction: "alternate", iterations: Infinity, easing: "ease-in-out", delay: -c.rnd(0, 3000) }); }
      };
      c.after(born, hang);
    }
  };

  // ripple — rings spread from each of their things like drops on water
  TEMPLATES.ripple = (c) => {
    const k = Math.min(c.props.length, 4), m = k + c.daily.length, a0 = c.rnd(0, TAU), size = m > 4 ? 56 : 66, rings = c.el("g", { fill: "none" }), layer = c.el("g");
    const pos = (i) => { const a = a0 + i * TAU / m + c.rnd(-0.2, 0.2), r = m === 1 ? 0 : m === 2 ? 96 : c.rnd(102, 128); return [200 + r * Math.cos(a) * 1.04, 198 + r * Math.sin(a)]; };
    const src = [];
    const add = (p, col, delay) => { [0.64, 0.9, 1.2].forEach((q, j) => { const r = c.el("circle", { cx: f(p[0]), cy: f(p[1]), r: f(size * q), stroke: col, "stroke-width": 1, opacity: [0.6, 0.34, 0.16][j] }, rings); c.draw(r, 1100, delay + j * 220); }); src.push({ p, col }); };
    for (let i = 0; i < k; i++) { const p = pos(i), cs = cols3(c, i); add(p, cs[0], 300 + i * 300); prop(c, layer, c.props[i], p[0], p[1], size, { colors: cs, echo: 1, delay: 300 + i * 300 }); label(c, layer, c.words[i], p[0], p[1] + size * 0.5 + 16, { delay: 900 + i * 300 }); }
    c.daily.forEach((d, i) => { const p = pos(k + i); arrive(c, layer, d, p[0], p[1], size - 8, i, {}); c.after(2900 + i * 900, () => add(p, c.accent, 0)); });
    c.every(850, () => { const s = c.pick(src); if (!s) return; const r = c.el("circle", { cx: f(s.p[0]), cy: f(s.p[1]), r: f(size * 0.62), stroke: s.col, "stroke-width": 1.3, "vector-effect": "non-scaling-stroke" }, rings);
      r.style.transformBox = "fill-box"; r.style.transformOrigin = "center";
      r.animate([{ transform: "scale(1)", opacity: 0.85 }, { transform: "scale(3.8)", opacity: 0 }], { duration: 4400, easing: "cubic-bezier(.15,.6,.3,1)", fill: "forwards" }).onfinish = () => r.remove(); });
  };

  // dots — a field of dots breathing in a travelling wave; their things sit in clearings
  TEMPLATES.dots = (c) => {
    const [c1, c2, c3] = c.pal, g = c.el("g"), layer = c.el("g"), sp = c.card ? 27 : 25, k = Math.min(c.props.length, 3), m = k + c.daily.length, rho = m <= 3 ? 46 : 38, left = c.rnd(0, 1) < 0.5;
    const isl = Array.from({ length: m }, (_, i) => ({ x: (i % 2 ? !left : left) ? c.rnd(100, 130) : c.rnd(270, 300), y: m === 1 ? 196 : 84 + i * (232 / (m - 1)) + c.rnd(-8, 8), born: i < k ? 200 + i * 350 : 2300 + (i - k) * 900 + 400 }));
    const ox = c.rnd(0, 1) < 0.5 ? c.x0 - 40 : c.x1 + 40, oy = c.rnd(c.y0, c.y1), dots = [];
    for (let y = 200 - Math.floor((200 - c.y0) / sp) * sp; y < c.y1 - 6; y += sp) for (let x = 200 - Math.floor((200 - c.x0) / sp) * sp + ((Math.round(y / sp) % 2) ? sp / 2 : 0); x < c.x1; x += sp) {
      const t = (y - c.y0) / (c.y1 - c.y0); dots.push({ x, y, d: Math.hypot(x - ox, y - oy), e: c.el("circle", { cx: f(x), cy: f(y), r: 0, fill: t < 0.5 ? mix(c1, c2, t * 2) : mix(c2, c3, (t - 0.5) * 2) }, g) }); }
    c.frame((now) => { const R = isl.map((s) => rho * ease((now - s.born) / 1300)), reach = now * 0.5;
      for (let i = 0; i < dots.length; i++) { const p = dots[i]; let r = p.d > reach ? 0 : 0.8 + 2.3 * (Math.sin(p.d / 36 - now / 640) + 1) / 2;
        if (r) for (let s = 0; s < m; s++) { if (R[s] < 1) continue; const q = (Math.hypot(p.x - isl[s].x, p.y - isl[s].y) - R[s]) / 16; if (q < 1) r *= Math.max(0, q); }
        p.e.setAttribute("r", r.toFixed(1)); } }, 20);
    for (let i = 0; i < k; i++) { prop(c, layer, c.props[i], isl[i].x, isl[i].y - 6, rho * 1.36, { colors: cols3(c, i), echo: 1, delay: 500 + i * 350 }); label(c, layer, c.words[i], isl[i].x, isl[i].y + rho * 0.68 + 12, { delay: 1100 + i * 350 }); }
    c.daily.forEach((d, i) => arrive(c, layer, d, isl[k + i].x, isl[k + i].y - 8, rho * 1.2, i, {}));
  };

  // bands — their words as large type running across in bands, one band of their things marching between
  TEMPLATES.bands = (c) => {
    const words = c.words.slice(0, 4 - c.daily.length).concat(c.daily.map((d) => d.word).filter(Boolean)), n = words.length + 1, H = Math.min(92, 372 / n), top = 200 - n * H / 2, W = c.x1 - c.x0 + 140, X0 = c.x0 - 70;
    const rot = f(c.rnd(-7, -3)), stage = c.el("g", { transform: `rotate(${rot} 200 200)` }), pr = Math.floor(n / 2); let wi = 0;
    for (let r = 0; r < n; r++) {
      const y = top + H * (r + 0.5), g = c.el("g", {}, stage), dir = r % 2 ? 1 : -1, whole = c.card || c.still; let U = 300, stay = false;
      if (r === pr) {
        const items = c.props.slice(0, 5).map((id) => ({ id })).concat(c.daily.filter((d) => (root.PROPS || {})[d.prop]).map((d) => ({ id: d.prop, fresh: 1 })));
        while (items.length < 3) items.push(items[items.length % Math.max(1, items.length)] || { id: c.props[0] });
        const step = H * 1.55; U = items.length * step; const reps = Math.ceil(W / U) + 1;
        for (let q = 0; q < reps; q++) items.forEach((it, j) => { const x = X0 + q * U + (j + 0.5) * step, draw = () => { prop(c, g, it.id, x, y, H * 0.8, { colors: it.fresh ? [c.accent, c.pal[1], c.fg] : cols3(c, j), echo: 1, delay: it.fresh ? 0 : 300 + j * 140, dur: 1200 }); if (it.fresh) sparkle(c, g, x + H * 0.42, y - H * 0.4, 6, c.fg); };
          if (it.fresh) c.after(2400, draw); else draw();
          c.el("path", { d: starD(x + step / 2, y, 3.2), fill: c.fg, opacity: 0.5 }, g); });
      } else {
        const w = words[wi++], fresh = c.isNew(w), solid = r === 0 || fresh, unit = w + "  •  "; let size = H * 0.8;
        const t = text(c, g, unit, { x: f(X0), y: f(y + size * 0.35), "font-size": f(size), "font-weight": 800, "letter-spacing": -1, fill: solid ? (fresh ? c.accent : c.fg) : "none", stroke: solid ? "none" : c.pal[r % 3], "stroke-width": 1.3, "stroke-linejoin": "round" });
        try { U = t.getComputedTextLength(); } catch (e) {} if (!U) U = unit.length * size * 0.56;
        // a card or a still is sent as a picture: one whole copy of the word sits in the frame (smaller if it must), the cut ones at the sides read as its repeats
        if (whole) { t.textContent = w; let ww = 0; try { ww = t.getComputedTextLength(); } catch (e) {} if (!ww) ww = w.length * size * 0.56; const room = c.x1 - c.x0 - 60;
          if (ww > room) { const q = room / ww; size *= q; ww *= q; U *= q; t.setAttribute("font-size", f(size)); t.setAttribute("letter-spacing", f(-q)); t.setAttribute("y", f(y + size * 0.35)); }
          const x1 = 200 + (y - 200) * Math.tan(rot * Math.PI / 180) - ww / 2, sx = x1 - Math.ceil((x1 - X0) / U) * U; t.setAttribute("x", f(sx)); t.textContent = unit.repeat(Math.ceil((X0 + W - sx) / U) + 1); stay = true; }
        else t.textContent = unit.repeat(Math.ceil(W / U) + 1);
      }
      if (c.loop && stay) g.animate([{ transform: `translateX(${dir * -9}px)` }, { transform: `translateX(${dir * 9}px)` }], { duration: 5200 + r * 700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      else if (c.loop) g.animate([{ transform: `translateX(${dir < 0 ? 0 : -U}px)` }, { transform: `translateX(${dir < 0 ? -U : 0}px)` }], { duration: U * (34 + r * 9), iterations: Infinity });
      if (!c.still) { const w = c.el("g", {}, stage); w.appendChild(g); w.animate([{ transform: `translateX(${dir * -120}px)`, opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], { duration: 1100, delay: r * 140, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" }); }
    }
  };

  // poster — their words set large like a poster, each line rising into place beside one of their things; the lines take turns
  TEMPLATES.poster = (c) => {
    const rowsData = c.words.slice(0, 4 - c.daily.length).map((w, i) => ({ w, p: c.props[i % c.props.length] })).concat(c.daily.map((d) => ({ w: d.word || "", p: d.prop, fresh: 1 })));
    const n = rowsData.length, H = Math.min(90, 348 / n), top = 200 - n * H / 2, defs = c.el("defs"), rules = c.el("g"), stage = c.el("g"), id = c.uid + "c";
    for (let r = 0; r < n; r++) c.el("rect", { x: f(c.x0), y: f(top + H * r), width: f(c.x1 - c.x0), height: f(H) }, c.el("clipPath", { id: id + r }, defs));
    for (let r = 0; r <= n; r++) c.draw(c.el("path", { d: `M28 ${f(top + H * r)}H372`, stroke: c.fg, "stroke-width": 1, opacity: 0.3, fill: "none" }, rules), 900, r * 110);
    let turn = 0;
    const build = (first) => { while (stage.firstChild) stage.removeChild(stage.firstChild);
      rowsData.forEach((o, r) => { const y = top + H * r, leftP = (r + turn) % 2 === 0, ps = H * 0.78, tw = 344 - ps - 16;
        const g = c.el("g", {}, c.el("g", { "clip-path": `url(#${id + r})` }, stage));
        const t = text(c, g, o.w, { "font-size": 100, "font-weight": 800, "letter-spacing": -1.5 }); let len = 0; try { len = t.getComputedTextLength(); } catch (e) {} if (!len) len = o.w.length * 56;
        const size = Math.min(H * 0.8, 100 * tw / len), style = o.fresh ? 3 : (r + turn) % 3;
        t.setAttribute("font-size", f(size)); t.setAttribute("letter-spacing", f(-size * 0.02)); t.setAttribute("x", leftP ? f(28 + ps + 16) : f(372 - ps - 16)); t.setAttribute("text-anchor", leftP ? "start" : "end"); t.setAttribute("y", f(y + H / 2 + size * 0.35));
        if (style === 1) { t.setAttribute("fill", "none"); t.setAttribute("stroke", c.pal[1]); t.setAttribute("stroke-width", 1.3); } else t.setAttribute("fill", style === 3 ? c.accent : style === 2 ? c.pal[0] : c.fg);
        const px = leftP ? 28 + ps / 2 : 372 - ps / 2;
        (prop(c, g, o.p, px, y + H / 2, ps, { colors: o.fresh ? [c.accent, c.pal[1], c.fg] : cols3(c, r), echo: 1, delay: (first ? 500 : 250) + r * 150, dur: 1100 })) || sparkle(c, g, px, y + H / 2, ps * 0.3, c.accent);
        if (o.fresh) sparkle(c, g, px + ps * 0.42, y + H / 2 - ps * 0.38, 5.5, c.fg);
        if (!c.still) g.animate([{ transform: `translateY(${f(H * 1.05)}px)` }, { transform: "translateY(0)" }], { duration: 850, delay: (first && o.fresh ? 2300 : 0) + r * 130, fill: "both", easing: "cubic-bezier(.2,.85,.2,1)" }); }); };
    build(true); c.every(8200, () => { turn++; rowsData.push(rowsData.shift()); build(false); });
  };

  // boil — hand-animated: their things keep being redrawn, the line never quite still
  TEMPLATES.boil = (c) => {
    const k = Math.min(c.props.length, 3), layer = c.el("g"), flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x);
    const slots = k === 1 ? [[200, 190, 220]] : k === 2 ? [[X(150), 150, 176], [X(292), 304, 104]] : [[X(206), 160, 178], [X(92), 318, 92], [X(312), 316, 92]], frames = [];
    const wob = (d, a) => (/[aA]/.test(d) ? d : d.replace(/-?\d+(\.\d+)?/g, (n) => f(+n + c.rnd(-a, a))));
    slots.forEach(([x, y, size], i) => {
      const cs = cols3(c, i), first = prop(c, layer, c.props[i], x, y, size, { colors: cs, echo: 1, delay: 200 + i * 350, dur: 1500, width: 1.8 });
      label(c, layer, c.words[i], x, y + size / 2 + (i ? 14 : 18), { delay: 900 + i * 350, size: i ? 11.5 : 12.5 });
      if (!c.loop) return;
      c.after(2300 + i * 350, () => { const P = root.PROPS[c.props[i]], q = 100 / size, set = [];
        for (let v = 0; v < 3; v++) { const g = c.el("g", { transform: `translate(${f(x - size / 2 + c.rnd(-0.6, 0.6))} ${f(y - size / 2 + c.rnd(-0.6, 0.6))}) scale(${(size / 100).toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round", display: v ? "none" : "inline" }, layer);
          [[cs[1], 1.3 * q, `translate(${f(1.6 * q)} ${f(1.4 * q)})`], [cs[0], 1.8 * q, ""]].forEach(([col, w, tf]) => { const lg = c.el("g", tf ? { transform: tf, stroke: col, "stroke-width": f(w), opacity: 0.85 } : { stroke: col, "stroke-width": f(w) }, g); P.paths.forEach((d) => c.el("path", { d: wob(d, 0.9) }, lg)); });
          set.push(g); }
        first.remove(); frames.push(set); });
    });
    let tick = 0; c.every(150, () => { tick++; frames.forEach((set) => set.forEach((g, v) => g.setAttribute("display", v === tick % 3 ? "inline" : "none"))); });
    const free = k === 1 ? [[60, 60], [340, 340]] : [[X(330), 70], [X(60), 110]];
    c.daily.forEach((d, i) => arrive(c, layer, d, free[i][0], free[i][1], 50, i, {}));
  };

  // horizon — a landscape in three ridges sliding past at different speeds, a sun; their things stand on the ridges
  TEMPLATES.horizon = (c) => {
    const W = c.x1 - c.x0, P = Math.max(600, Math.ceil(W * 1.5 / 12) * 12), k = Math.min(c.props.length, 3), dir = c.rnd(0, 1) < 0.5 ? -1 : 1, sunLeft = c.rnd(0, 1) < 0.5, sky = c.el("g");
    const sx = sunLeft ? c.rnd(92, 130) : c.rnd(270, 308), sun = c.el("g", {}, sky);
    c.el("circle", { cx: f(sx), cy: 118, r: 44, fill: c.pal[1], opacity: 0.9 }, sun); c.draw(c.el("circle", { cx: f(sx), cy: 118, r: 56, fill: "none", stroke: c.pal[1], "stroke-width": 1, opacity: 0.6 }, sun), 1400, 700);
    if (!c.still) sun.animate([{ transform: "translateY(150px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 1800, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });
    for (let i = 0; i < 5; i++) sparkle(c, sky, c.rnd(c.x0 + 20, c.x1 - 20), c.rnd(c.y0 + 14, 150), c.rnd(3, 6), c.fg);
    const sxs = c.shuffle([300, 104, 214]);
    for (let L = 0; L < 3; L++) {
      const base = [208, 262, 318][L], A = [30, 24, 18][L], n1 = [2, 3, 2][L], p1 = c.rnd(0, TAU), p2 = c.rnd(0, TAU), ridge = (x) => base + A * (0.7 * Math.sin(TAU * x / P * n1 + p1) + 0.42 * Math.sin(TAU * x / P * (n1 + 1) + p2));
      const mv = c.el("g"), g = c.el("g", { transform: `translate(${f(c.x0 - (dir < 0 ? 0 : P))} 0)` }, mv); let d = "";
      for (let x = 0; x <= 2 * P; x += 12) d += (x ? "L" : "M") + x + " " + f(ridge(x));
      c.el("path", { d: d + `V${f(c.y1 + 20)}H0Z`, fill: c.theme.bg, stroke: c.pal[L % 3], "stroke-width": 1.5, "stroke-linejoin": "round" }, g);
      if (L < 2) for (let x = 30; x < 2 * P; x += c.rnd(46, 110)) { const y = ridge(x); c.el("path", { d: `M${f(x)} ${f(y)}v${f(-c.rnd(8, 16))}`, stroke: c.pal[L % 3], "stroke-width": 1, opacity: 0.6, fill: "none" }, g); }
      if (L < k) { const size = [60, 64, 68][L], px = (sxs[L] - c.x0 + (dir < 0 ? 0 : P)) % P;
        [px, px + P].forEach((x) => { const y = ridge(x) - size / 2 + 5; prop(c, g, c.props[L], x, y, size, { colors: cols3(c, L), echo: 1, delay: 700 + L * 350 });
          if (c.words[L]) { const t = text(c, g, c.words[L], { x: f(x), y: f(y - size / 2 - 9), "text-anchor": "middle", "font-size": 11.5, "letter-spacing": 0.5, "font-weight": 500, stroke: c.theme.bg, "stroke-width": 4, "paint-order": "stroke", "stroke-linejoin": "round" }); c.fade(t, 800, 1200 + L * 350, 0.9);
            // a card or a still is sent as a picture: the label in the frame stays whole inside it (moved in from the edge, smaller if it is longer than the frame)
            const at = c.x0 - (dir < 0 ? 0 : P) + x; if ((c.card || c.still) && at >= c.x0 && at <= c.x1) { let len = 0; try { len = t.getComputedTextLength(); } catch (e) {} if (!len) len = c.words[L].length * 6.6; const room = c.x1 - c.x0 - 20;
              if (len > room) { t.setAttribute("font-size", f(Math.max(8, 11.5 * room / len))); len = Math.min(len, room); }
              t.setAttribute("x", f(x + Math.min(Math.max(at, c.x0 + 10 + len / 2), c.x1 - 10 - len / 2) - at)); } } }); }
      if (c.loop) mv.animate([{ transform: "translateX(0)" }, { transform: `translateX(${dir * P}px)` }], { duration: [150000, 96000, 60000][L], iterations: Infinity });
      if (!c.still) g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: L * 250, fill: "both" });
    }
    const layer = c.el("g"), free = sunLeft ? [[306, 74], [214, 44]] : [[94, 74], [190, 44]];
    c.daily.forEach((d, i) => arrive(c, layer, d, free[i][0], free[i][1], 48, i, {}));
  };

  // radar — a sweep turns over rings; each of their things lights as it passes
  TEMPLATES.radar = (c) => {
    const k = Math.min(c.props.length, 5 - c.daily.length), m = k + c.daily.length, T = 7000, size = m > 4 ? 52 : 60, grid = c.el("g", { fill: "none", stroke: c.fg }), sweep = c.el("g"), layer = c.el("g"), a0 = c.rnd(0, TAU);
    [58, 116, 174].forEach((r, i) => c.draw(c.el("circle", { cx: 200, cy: 200, r, "stroke-opacity": 0.26, "stroke-dasharray": i === 1 ? "2 5" : "none" }, grid), 1300, i * 200));
    c.draw(c.el("path", { d: "M200 20V380M20 200H380", "stroke-opacity": 0.14 }, grid), 1200, 300);
    for (let i = 0; i < 9; i++) c.el("path", { d: "M200 200V26", stroke: c.pal[0], "stroke-width": i ? 6 : 1.6, "stroke-linecap": "round", opacity: i ? f(0.16 * (1 - i / 9)) : 0.95, transform: `rotate(${-i * 4} 200 200)` }, sweep);
    c.el("circle", { cx: 200, cy: 200, r: 3.5, fill: c.pal[0] }, sweep);
    sweep.style.transformBox = "view-box"; sweep.style.transformOrigin = "200px 200px";
    if (c.loop) sweep.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: T, iterations: Infinity }); else sweep.setAttribute("transform", "rotate(40 200 200)");
    c.fade(sweep, 800, 600);
    const at = (i) => { const th = a0 + i * TAU / m + c.rnd(-0.25, 0.25), r = (i % 2 ? c.rnd(84, 104) : c.rnd(128, 148)); return [200 + r * Math.sin(th), 200 - r * Math.cos(th), ((th % TAU) + TAU) % TAU]; };
    const blink = (g, th) => { if (c.loop) g.animate([{ opacity: 1 }, { opacity: 0.4, offset: 0.62 }, { opacity: 0.4, offset: 0.96 }, { opacity: 1 }], { duration: T, delay: th / TAU * T - T, iterations: Infinity }); };
    for (let i = 0; i < k; i++) { const [x, y, th] = at(i), g = c.el("g", {}, layer); prop(c, g, c.props[i], x, y, size, { colors: cols3(c, i), echo: 1, delay: 500 + i * 300 }); blink(g, th); label(c, layer, c.words[i], x, y + size / 2 + 14, { delay: 1100 + i * 300 }); }
    c.daily.forEach((d, i) => { const [x, y] = at(k + i); arrive(c, layer, d, x, y, size - 6, i, {}); });
  };

  // branch — a tree grows up the page; their things are what it bears
  TEMPLATES.branch = (c) => {
    const k = Math.min(c.props.length, 4 - c.daily.length), m = k + c.daily.length, size = m > 3 ? 58 : 66, stage = c.el("g"), wood = c.el("g", { fill: "none", "stroke-linecap": "round" }, stage), layer = c.el("g", {}, stage);
    const split = [200 + c.rnd(-8, 8), 268], order = c.shuffle(Array.from({ length: m }, (_, i) => i)), hi = c.rnd(0, 1) < 0.5;
    const tip = (i) => { const s = order[i]; return [58 + (s + 0.5) * (284 / m) + c.rnd(-8, 8), ((s % 2 === 0) === hi ? c.rnd(62, 92) : c.rnd(132, 164)) + (m === 1 ? 40 : 0)]; };
    c.draw(c.el("path", { d: smooth([[200 + c.rnd(-10, 10), c.y1 + 12], [200 + c.rnd(-12, 12), 330], split]), stroke: c.fg, "stroke-width": 2.6 }, wood), 1000, 0, "ease-in");
    stage.style.transformBox = "view-box"; stage.style.transformOrigin = "200px 380px";
    if (c.loop) stage.animate([{ transform: "rotate(-1.1deg)" }, { transform: "rotate(1.1deg)" }], { duration: 5600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    const grow = (t, col, delay, w) => { const end = [t[0], t[1] + size / 2 + 5], P = [split, [split[0] + (t[0] - split[0]) * 0.42 + c.rnd(-12, 12), split[1] - (split[1] - end[1]) * 0.34], [t[0] - (t[0] - 200) * 0.1, end[1] + 30], end];
      c.draw(c.el("path", { d: smooth(P), stroke: col, "stroke-width": w }, wood), 1100, delay, "ease-out");
      [0.45, 0.8].forEach((q, j) => { const a = P[1], b = P[2], x = a[0] + (b[0] - a[0]) * q, y = a[1] + (b[1] - a[1]) * q, sgn = (j ? 1 : -1) * (t[0] < 200 ? 1 : -1), ex = x + sgn * c.rnd(20, 34), ey = y - c.rnd(16, 30);
        c.draw(c.el("path", { d: `M${f(x)} ${f(y)}Q${f(x + sgn * 4)} ${f(ey + 6)} ${f(ex)} ${f(ey)}`, stroke: col, "stroke-width": 1, opacity: 0.8 }, wood), 600, delay + 700 + j * 200);
        const leaf = c.el("path", { d: `M${f(ex)} ${f(ey)}q${f(sgn * 9)} -9 ${f(sgn * 3)} -15q${f(-sgn * 9)} 6 ${f(-sgn * 3)} 15Z`, fill: col, opacity: 0.85 }, wood); c.fade(leaf, 500, delay + 1200 + j * 200, 0.85); }); };
    for (let i = 0; i < k; i++) { const t = tip(i), cs = cols3(c, i); grow(t, cs[0], 700 + i * 220, 1.7); prop(c, layer, c.props[i], t[0], t[1], size, { colors: cs, echo: 1, delay: 1500 + i * 220 }); label(c, layer, c.words[i], t[0], t[1] - size / 2 - 8, { delay: 2000 + i * 220 }); }
    c.daily.forEach((d, i) => { const t = tip(k + i); c.after(2300 + i * 900, () => grow(t, c.accent, 0, 1.7)); arrive(c, layer, d, t[0], t[1], size - 8, i, { delay: 2700, label: false }); c.after(3400 + i * 900, () => label(c, layer, d.word, t[0], t[1] - size / 2 - 6, { fill: c.accent, opacity: 1, size: 11 })); });
  };

  // metro — their subjects as stations on a small transit map; three coloured lines, a train on each
  TEMPLATES.metro = (c) => {
    const fx = c.rnd(0, 1) < 0.5, fy = c.rnd(0, 1) < 0.5, X = (x) => (fx ? 400 - x : x), Y = (y) => (fy ? 400 - y : y), j = Math.round(c.rnd(-1, 1)) * 10;
    const L = c.x0 - 40, R = c.x1 + 40, T = c.y0 - 40, B = c.y1 + 40, lines = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), trains = c.el("g", { fill: "none", "stroke-linecap": "round" }), layer = c.el("g");
    const routes = [
      [[fx ? R : L, 112 + j, 1], [130, 112 + j], [220, 202 + j], [fx ? L : R, 202 + j, 1]],
      [[112, fy ? B : T, 2], [112, 176], [200, 264], [200, fy ? T : B, 2]],
      [[fx ? R : L, 300 - j, 1], [84, 300 - j], [150, 366 - j], [fx ? L : R, 366 - j, 1]],
    ].map((r) => r.map(([x, y, raw]) => [raw === 1 ? x : X(x), raw === 2 ? y : Y(y)]));
    routes.forEach((r, i) => { const d = "M" + r.map((p) => f(p[0]) + " " + f(p[1])).join("L"); c.draw(c.el("path", { d, stroke: c.pal[i], "stroke-width": 5 }, lines), 1500, i * 260, "ease-in-out");
      if (c.loop) { const t = c.el("path", { d, stroke: c.fg, "stroke-width": 2.4, pathLength: 1, opacity: 0 }, trains); t.style.strokeDasharray = ".035 1"; c.fade(t, 400, 1800); t.animate([{ strokeDashoffset: i % 2 ? -1 : 0.035 }, { strokeDashoffset: i % 2 ? 0.035 : -1 }], { duration: 9000 + i * 2600, iterations: Infinity, delay: 1800 }); } });
    // stations: [x, y, line, prop dx, prop dy]
    const st = [[62, 112 + j, 0, 0, -50], [314, 202 + j, 0, 0, -50], [200, 322, 1, -62, 0], [336, 366 - j, 2, 0, -50], [112, 50, 1, 58, 0], [175, 157 + j, 0, 60, -26]].map(([x, y, l, dx, dy]) => [X(x), Y(y), l, fx ? -dx : dx, fy ? -dy : dy]);
    const k = Math.min(c.props.length, 4), stop = (s, col, delay) => { const e = c.el("circle", { cx: f(s[0]), cy: f(s[1]), r: 6.5, fill: c.theme.bg, stroke: col, "stroke-width": 2.6 }, layer); c.fade(e, 400, delay); };
    for (let i = 0; i < k; i++) { const s = st[i], px = s[0] + s[3], py = s[1] + s[4]; stop(s, c.fg, 900 + i * 260);
      prop(c, layer, c.props[i], px, py, 54, { colors: [c.pal[s[2]], c.pal[(s[2] + 1) % 3], c.pal[(s[2] + 2) % 3]], echo: 1, delay: 1100 + i * 260 });
      label(c, layer, c.words[i], s[4] ? s[0] : px, s[4] ? s[1] + (s[4] < 0 ? 22 : -14) : py + 40, { delay: 1500 + i * 260 }); }
    c.daily.forEach((d, i) => { const s = st[(k + i) % st.length]; c.after(2800 + i * 900, () => stop(s, c.accent, 0)); arrive(c, layer, d, s[0] + s[3], s[1] + s[4], 48, i, {}); });
  };

  /* press — a front page that keeps resetting itself: the same thirty slugs of type are a newspaper column, then a product
     screen with its notes and a growth chart, then lines of code beside a network of nodes, and round again. For people
     whose path runs through stages (reporter → product → code). A typeset masthead names the stages and marks the one
     on the page; one short headline per stage; a strip of small cuts along the foot for what they do off the page.
     words[0] = the masthead, its stages divided by "·" (up to three); words[1..3] = the headline of each stage.
     props[0..2] = the drawing of each stage (in the picture, on the screen, at the hub); props[3..6] = the cuts at the foot.
     spec.still_stage (0..2, default 1) = the stage a still shows. Ground: paper and ink, palette[0] the one spot colour. */
  TEMPLATES.press = (c) => {
    const [c1, c2] = c.pal, bg = c.theme.bg, ink = c.fg, grey = mix(ink, bg, 0.58), soft = mix(c1, bg, 0.84), tint = mix(c1, bg, 0.5);
    const SERIF = "'Iowan Old Style','Palatino Linotype',Palatino,Georgia,'Times New Roman',serif";
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 6, X1 = c.x1 + 6, SX = 20, SW = 360, N = 30;
    const rulesG = c.el("g", { fill: "none", stroke: ink, "stroke-linecap": "round" }), mastG = c.el("g"), headG = c.el("g"), under = c.el("g"), slugs = c.el("g"), over = c.el("g"), footG = c.el("g"), layer = c.el("g");
    const io = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    const stage0 = c.still ? Math.max(0, Math.min(2, c.spec.still_stage == null ? 1 : +c.spec.still_stage || 0)) : 0;

    /* the masthead: metal type, letter by letter; the stage on the page is set in the spot colour and underlined */
    const raw = String(c.words[0] || "").trim(), cutM = raw.split(/\s*[·•|\/→]\s*/).filter(Boolean);
    const toks = (cutM.length > 1 ? cutM : raw.split(/\s+/).filter(Boolean)).slice(0, 3).map((t) => t.toUpperCase());
    const mAttr = { "font-family": SERIF, "font-weight": 700, "letter-spacing": 4 }, probe = text(c, mastG, null, Object.assign({ "font-size": 100, opacity: 0 }, mAttr));
    const meas = toks.map((t) => { probe.textContent = t; const xs = []; let w = 0; try { w = probe.getComputedTextLength(); for (let i = 0; i < t.length; i++) xs.push(probe.getStartPositionOfChar(i).x); } catch (e) {} if (!w) { w = t.length * 72; for (let i = 0; i < t.length; i++) xs[i] = i * 72; } return { w: w - 4, xs }; });
    probe.remove();
    const sepW = 46, totW = meas.reduce((a, m) => a + m.w, 0) + Math.max(0, toks.length - 1) * sepW, mfs = toks.length ? Math.min(tall ? 44 : 36, 352 * 100 / totW) : 0, mk = mfs / 100;
    const my = T + (tall ? 14 : 10) + mfs * 0.76, ry = toks.length ? my + mfs * 0.36 : T + 14, tokG = [], bars = [];
    let mx = 200 - totW * mk / 2, li = 0;
    toks.forEach((t, i) => { const g = c.el("g", { fill: i === stage0 && c.still ? c1 : ink }, mastG), m = meas[i]; tokG.push(g);
      Array.from(t).forEach((ch, q) => { const e = text(c, g, ch, { x: f(mx + m.xs[q] * mk), y: f(my), "font-family": SERIF, "font-weight": 700, "font-size": f(mfs), fill: "inherit" }); e.removeAttribute("fill");
        e.style.transformBox = "fill-box"; e.style.transformOrigin = "center";
        if (!c.still) e.animate([{ transform: `translateY(${-mfs * 0.5}px) scale(1.3) rotate(${li % 2 ? 7 : -7}deg)`, opacity: 0 }, { transform: "translateY(0) scale(1) rotate(0deg)", opacity: 1 }], { duration: 380, delay: 120 + li * 55, fill: "both", easing: "cubic-bezier(.3,1.6,.5,1)" }); li++; });
      const bar = c.el("rect", { x: f(mx), y: f(my + mfs * 0.13), width: f(m.w * mk), height: 3, fill: c1, opacity: i === stage0 && c.still ? 1 : 0 }, mastG); bar.style.transformBox = "fill-box"; bar.style.transformOrigin = "left center"; bars.push(bar);
      mx += m.w * mk;
      if (i < toks.length - 1) { const dx = mx + sepW * mk / 2, dy = my - mfs * 0.3, s = mfs * 0.1; c.fade(c.el("path", { d: `M${f(dx)} ${f(dy - s)}L${f(dx + s)} ${f(dy)}L${f(dx)} ${f(dy + s)}L${f(dx - s)} ${f(dy)}Z`, fill: c1 }, mastG), 300, 300 + li * 55); mx += sepW * mk; } });
    c.draw(c.el("path", { d: `M${f(X0)} ${f(ry + 6)}H${f(X1)}`, "stroke-width": 2.6 }, rulesG), 900, 150, "ease-in-out");
    c.draw(c.el("path", { d: `M${f(X1)} ${f(ry + 11)}H${f(X0)}`, "stroke-width": 0.9 }, rulesG), 900, 300, "ease-in-out");

    /* one headline per stage, set as the stage comes on */
    const hfs0 = tall ? 27 : 21, hy0 = ry + 11 + (tall ? 13 : 9) + hfs0 * 0.78, heads = [0, 1, 2].map((s) => { const w = c.words[1 + s]; if (!w) return null;
      const t = text(c, headG, null, { x: SX, y: f(hy0), "font-family": SERIF, "font-weight": 700, "font-size": hfs0, opacity: s === stage0 && c.still ? 1 : 0 }); t.textContent = w;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {} if (!len) len = w.length * hfs0 * 0.56; if (len > SW) t.setAttribute("font-size", f(hfs0 * SW / len));
      t.textContent = ""; Array.from(w).forEach((ch) => { c.el("tspan", {}, t).textContent = ch; }); return t; });

    /* the page: thirty slugs, three settings */
    const fh = tall ? 84 : 56, footPad = c.card ? 22 : 4, Fy = B - fh - footPad, S0 = hy0 + (tall ? 20 : 13), S1 = Fy - (tall ? 16 : 10), Hs = S1 - S0, u = Hs / 100;
    const A = (() => { const out = [], pw = 150, phh = Hs * 0.42, cw = 170, x2 = SX + 190, n2 = 17, n1 = N - 1 - n2, st2 = (Hs - 20 - 5) / (n2 - 1), st1 = (Hs - phh - 16 - 5) / (n1 - 1), bh = Math.max(2.6, Math.min(6, Math.min(st1, st2) * 0.46));
      out.push([x2, S0, 62, bh + 1.5, 1.5, c1, 1]);
      const col = (x, y, st, n) => { let para = 0; for (let i = 0; i < n; i++) { const start = para === 0, end = para >= 4 || i === n - 1, w = end ? cw * c.rnd(0.42, 0.78) : start ? cw - 12 : cw, bold = x === x2 && i === 8;
        out.push([x + (start && !bold ? 12 : 0), y + i * st, bold ? cw * 0.62 : w, bold ? bh + 1.4 : bh, 1.2, bold ? ink : grey, 1]); para = end || bold ? 0 : para + 1; } };
      col(SX, S0 + phh + 16, st1, n1); col(x2, S0 + 20, st2, n2); out.frame = [SX, S0, pw, phh]; out.read = [x2, S0 + 20, cw, st2, n2, bh]; return out; })();
    const Bs = (() => { const out = [], pw = Math.min(172, Hs * 0.6), px = 200 - pw / 2, pad = pw * 0.075, lw = px - 16 - SX, rx0 = px + pw + 16, rw = SX + SW - rx0, base = S0 + 62 * u, r = (x, y, w, h, col, op) => out.push([x, y, w, h, Math.min(w, h) / 2, col, op == null ? 1 : op]);
      r(200 - 17, S0 + 3.4 * u, 34, Math.max(3, 2.2 * u), ink);
      r(px + pad, S0 + 9.5 * u, 9 * u, 9 * u, c1); r(px + pad + 12 * u, S0 + 10.6 * u, pw * 0.36, 2.9 * u, ink); r(px + pad + 12 * u, S0 + 15 * u, pw * 0.24, 2.2 * u, grey);
      out.push([px + pad, S0 + 23 * u, pw - 2 * pad, 27 * u, 3.4 * u, soft, 1]);
      for (let i = 0; i < 3; i++) { const y = S0 + 55 * u + i * 9.8 * u; r(px + pad, y, 6.6 * u, 6.6 * u, tint); r(px + pad + 9.6 * u, y + 0.5 * u, pw * (0.44 - i * 0.05), 2.4 * u, ink, 0.85); r(px + pad + 9.6 * u, y + 4 * u, pw * (0.26 + i * 0.04), 1.9 * u, grey); }
      r(px + pad, S0 + 86.6 * u, pw - 2 * pad, 7.6 * u, c1);
      r(SX + 4, S0 + 13 * u, 13 * u, 13 * u, c1); r(SX + 2, S0 + 31 * u, lw * 0.82, 2.6 * u, ink, 0.85); r(SX + 2, S0 + 36 * u, lw * 0.55, 2.1 * u, grey);
      r(SX + 2, S0 + 58 * u, lw * 0.7, 2.6 * u, ink, 0.85); r(SX + 2, S0 + 63 * u, lw * 0.9, 2.1 * u, grey); r(SX + 2, S0 + 67.4 * u, lw * 0.5, 2.1 * u, grey);
      const cwd = (rw - 5 * 4) / 6; for (let i = 0; i < 6; i++) { const h = (5 + 41 * Math.pow(i / 5, 1.7)) * u; out.push([rx0 + i * (cwd + 4), base - h, cwd, h, Math.min(2.5, cwd / 2), mix(c1, bg, 0.72 - i * 0.144), 1]); }
      r(rx0, base + 1.6 * u, rw, Math.max(1.4, 1.3 * u), ink); r(rx0, base + 7 * u, rw * 0.72, 2.5 * u, ink, 0.85); r(rx0, base + 11.6 * u, rw * 0.46, 2 * u, grey);
      out.phone = [px, S0, pw, Hs, pw * 0.13]; out.card = [200, S0 + 36.5 * u, Math.min(27 * u * 0.84, pw * 0.56)]; out.badge = [SX + 4 + 6.5 * u, S0 + 19.5 * u, 6.5 * u]; out.button = [px + pad, S0 + 86.6 * u, pw - 2 * pad, 7.6 * u]; out.lead = [[SX + 2 + lw * 0.86, S0 + 32.3 * u, px, S0 + 36 * u], [SX + 2 + lw * 0.94, S0 + 64 * u, px, S0 + 60 * u]]; return out; })();
    const C = (() => { const out = [], th = Math.max(4, 3 * u), st = Math.min(11.2 * u, (Hs - th - 4) / 8), cols = [c1, ink, grey];
      [[0, [0.3, 0], [0.22, 1]], [1, [0.2, 2], [0.34, 1]], [1, [0.46, 1]], [2, [0.2, 0], [0.26, 2]], [2, [0.36, 1], [0.12, 0]], [1, [0.14, 2], [0.22, 1]], [1, [0.3, 0], [0.2, 1]], [0, [0.1, 2]], [0, [0.28, 1], [0.22, 0]]].forEach((ln, i) => { let x = SX + ln[0] * 13;
        ln.slice(1).forEach(([w, ci]) => { out.push([x, S0 + 3 + i * st, 172 * w, th, th / 2, cols[ci], ci === 1 ? 0.85 : 1]); x += 172 * w + 6; }); if (i === 8) out.caret = [x + 2, S0 + 3 + i * st - 2, th + 4]; });
      const hx = SX + 272, hyc = S0 + Hs * 0.5, r1 = Math.min(58, Hs * 0.27), rx2 = 82, ry2 = Math.min(Hs * 0.47, 165), a1 = c.rnd(0, TAU), nodes = [];
      for (let i = 0; i < 5; i++) { const a = a1 + i * TAU / 5 + c.rnd(-0.2, 0.2), d = c.rnd(16, 23); nodes.push([hx + r1 * Math.cos(a), hyc + r1 * Math.sin(a) * (ry2 > 100 ? 1.45 : 1), d, i % 2 ? tint : c1, a]); }
      for (let i = 0; i < 9; i++) { const a = a1 + 0.3 + i * TAU / 9 + c.rnd(-0.14, 0.14), d = c.rnd(8, 13); nodes.push([hx + rx2 * Math.cos(a), hyc + ry2 * Math.sin(a), d, [ink, grey, tint][i % 3], a]); }
      nodes.forEach(([x, y, d, col]) => out.push([x - d / 2, y - d / 2, d, d, d / 2, col, 1]));
      const edges = nodes.slice(0, 5).map((n) => [hx, hyc, n[0], n[1]]); nodes.slice(5).forEach((n) => { const near = nodes.slice(0, 5).map((m) => [m, Math.hypot(m[0] - n[0], m[1] - n[1])]).sort((p, q) => p[1] - q[1])[0][0]; edges.push([near[0], near[1], n[0], n[1]]); });
      out.hub = [hx, hyc]; out.edges = edges; return out; })();
    const L = [A, Bs, C];
    const put = (e, a) => { e.setAttribute("x", f(a[0])); e.setAttribute("y", f(a[1])); e.setAttribute("width", f(Math.max(0, a[2]))); e.setAttribute("height", f(Math.max(0, a[3]))); e.setAttribute("rx", f(a[4])); e.setAttribute("fill", a[5]); e.setAttribute("opacity", f(a[6])); };
    const rects = L[stage0].map((a, i) => { const e = c.el("rect", {}, slugs); put(e, a); e.style.transformBox = "fill-box"; e.style.transformOrigin = "left center";
      if (!c.still) e.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 420, delay: 700 + i * 34, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" }); return e; });

    /* what belongs to one stage only: drawn as it comes on, gone as it leaves */
    let cur = stage0, gu = null, go = null;
    const enter = (s, first) => { const d0 = first ? 900 : 0; gu = c.el("g", {}, under); go = c.el("g", {}, over);
      if (s === 0) { const [x, y, w, h] = A.frame, [rx, ryy, rw, rst, rn, rbh] = A.read, id = c.props[0], lx = x + w * 0.78, ly = y + h * 0.2, dm = Math.hypot(w, h) * 0.82, dots = c.el("g", { fill: mix(ink, bg, 0.5) }, gu);
        for (let yy = y + 6; yy < y + h - 3; yy += 6.5) for (let xx = x + 6 + ((Math.round((yy - y) / 6.5) % 2) * 3.25); xx < x + w - 3; xx += 6.5) { const q = Math.hypot(xx - lx, yy - ly) / dm; c.el("circle", { cx: f(xx), cy: f(yy), r: f(0.5 + 2.4 * Math.min(1, q * q * 1.6)) }, dots); }
        c.fade(dots, 700, d0 + 100, 0.55); if (c.still) dots.setAttribute("opacity", 0.55);
        c.draw(c.el("rect", { x: f(x), y: f(y), width: f(w), height: f(h), fill: "none", stroke: ink, "stroke-width": 1.4 }, gu), 800, d0, "ease-in-out");
        c.fade(c.el("path", { d: `M${f(SX + 180)} ${f(S0)}V${f(S1)}`, stroke: ink, "stroke-width": 0.8, opacity: 0.3 }, gu), 500, d0, 0.3);
        if (id) { const ps = Math.min(h * 0.84, w * 0.7); c.el("circle", { cx: f(x + w / 2), cy: f(y + h / 2), r: f(ps * 0.5), fill: bg, opacity: 0.86 }, go); prop(c, go, id, x + w / 2, y + h / 2, ps * 0.9, { colors: [ink, c1, c2], echo: 1, width: 1.9, delay: d0 + 300, dur: 1400 }); }
        if (c.loop) { const rd = c.el("rect", { x: f(rx - 4), y: f(ryy - 2.5), width: f(rw + 8), height: f(rbh + 5), rx: 2, fill: soft }, gu); c.fade(rd, 300, d0 + 1500); rd.animate([{ transform: "translateY(0)" }, { transform: `translateY(${f(rst * rn)}px)` }], { duration: 5600, delay: d0 + 1500, easing: `steps(${rn}, end)`, iterations: Infinity }); } }
      if (s === 1) { const [x, y, w, h, r] = Bs.phone, [cx, cy, cs] = Bs.card, [bx, byy, br] = Bs.badge, [ux, uy, uw, uh] = Bs.button;
        c.draw(c.el("rect", { x: f(x), y: f(y), width: f(w), height: f(h), rx: f(r), fill: "none", stroke: ink, "stroke-width": 1.9 }, go), 1100, d0, "ease-in-out");
        Bs.lead.forEach(([p, q, p2, q2], i) => { const e = c.el("path", { d: `M${f(p)} ${f(q)}L${f(p2 - 3)} ${f(q2)}`, stroke: grey, "stroke-width": 1, "stroke-dasharray": "2 3", fill: "none" }, gu); c.fade(e, 500, d0 + 500 + i * 150); c.fade(c.el("circle", { cx: f(p2), cy: f(q2), r: 2.4, fill: ink }, go), 300, d0 + 700 + i * 150); });
        if (c.props[1]) prop(c, go, c.props[1], cx, cy, cs, { colors: [c1, ink, c2], echo: 1, width: 2, delay: d0 + 500, dur: 1300 });
        sparkle(c, go, bx, byy, br * 0.62, bg);
        if (c.loop) { const pr = c.el("rect", { x: f(ux), y: f(uy), width: f(uw), height: f(uh), rx: f(uh / 2), fill: "none", stroke: c1, "stroke-width": 1.4 }, go); pr.style.transformBox = "fill-box"; pr.style.transformOrigin = "center"; pr.animate([{ transform: "scale(1)", opacity: 0.9 }, { transform: "scale(1.16,1.9)", opacity: 0 }], { duration: 1500, delay: d0 + 900, iterations: Infinity, easing: "ease-out" }); } }
      if (s === 2) { const [hx, hyc] = C.hub, eg = c.el("g", { fill: "none", stroke: ink, "stroke-linecap": "round" }, gu);
        C.edges.forEach(([p, q, p2, q2], i) => { const d = `M${f(p)} ${f(q)}L${f(p2)} ${f(q2)}`; c.draw(c.el("path", { d, "stroke-width": i < 5 ? 1.3 : 0.9, opacity: i < 5 ? 0.75 : 0.45 }, eg), 600, d0 + 250 + i * 45);
          if (c.loop && (i < 5 || i % 2)) { const pl = c.el("path", { d, stroke: c1, "stroke-width": 2.6, pathLength: 1, opacity: 0 }, eg); pl.style.strokeDasharray = ".12 1.2"; c.fade(pl, 200, d0 + 1200); pl.animate([{ strokeDashoffset: 0.12 }, { strokeDashoffset: -1 }], { duration: 1500 + (i % 5) * 260, delay: d0 + 1200 + i * 170, iterations: Infinity, easing: "ease-in-out" }); } });
        const ring = c.el("circle", { cx: f(hx), cy: f(hyc), r: 27, fill: bg, stroke: c1, "stroke-width": 1.8 }, go); c.fade(ring, 400, d0 + 100);
        if (c.props[2]) prop(c, go, c.props[2], hx, hyc, 40, { colors: [c1, ink, c2], echo: 1, width: 2, delay: d0 + 300, dur: 1200 });
        if (C.caret && c.loop) { const [kx, ky, kh] = C.caret, k = c.el("rect", { x: f(kx), y: f(ky), width: 2.4, height: f(kh), fill: c1 }, go); k.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.51 }, { opacity: 0 }], { duration: 900, iterations: Infinity }); } }
      const h = heads[s]; if (h) { h.setAttribute("opacity", 1); if (!c.still) { h.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1, fill: "forwards" }); Array.from(h.childNodes).forEach((sp, i) => sp.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 160, delay: d0 * 0.6 + i * 26, fill: "both" })); } }
      tokG.forEach((g, i) => { if (c.still) return; g.animate([{ fill: i === s ? ink : c1 }, { fill: i === s ? c1 : ink }], { duration: i === s ? 500 : 1, delay: i === s ? d0 * 0.6 : 0, fill: "forwards" }); bars[i].animate([{ transform: `scaleX(${i === s ? 0 : 1})`, opacity: i === s ? 1 : 0 }, { transform: `scaleX(${i === s ? 1 : 1})`, opacity: i === s ? 1 : 0 }], { duration: i === s ? 500 : 1, delay: i === s ? d0 * 0.6 : 0, fill: "both", easing: "ease-out" }); });
      if (c.still) { tokG.forEach((g, i) => g.setAttribute("fill", i === s ? c1 : ink)); } };
    const leave = (s) => { [gu, go].forEach((g) => { if (!g) return; g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" }); c.after(300, () => g.remove()); }); const h = heads[s]; if (h) h.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: "forwards" }); };
    let from = null, to = null, t0 = 0;
    const turn = () => { const nx = (cur + 1) % 3; leave(cur); from = L[cur]; to = L[nx]; t0 = c.now(); cur = nx; c.after(620, () => enter(nx)); };
    c.frame((now) => { if (!to) return; let done = true; for (let i = 0; i < N; i++) { const k = (now - t0 - i * 11) / 950, e = io(k), a = from[i], b = to[i]; if (k < 1) done = false; if (k <= 0) continue;
      put(rects[i], [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e, a[3] + (b[3] - a[3]) * e, a[4] + (b[4] - a[4]) * e, a[5] === b[5] ? b[5] : mix(a[5], b[5], e), a[6] + (b[6] - a[6]) * e]); } if (done) to = null; });
    enter(stage0, true);
    if (c.loop) c.after(5600, () => { turn(); c.every(5200, turn); });

    /* the foot of the page: small cuts of what they do off it; one at a time is drawn again */
    const cuts = c.props.slice(3, 7), fy = Fy + fh / 2 + 3, fsz = fh * 0.8, holders = [];
    c.draw(c.el("path", { d: `M${f(X0)} ${f(Fy)}H${f(X1)}`, "stroke-width": 0.9 }, rulesG), 900, 500, "ease-in-out");
    const cutAt = (i, delay) => prop(c, footG, cuts[i], 200 + (i - (cuts.length - 1) / 2) * Math.min(92, 340 / Math.max(1, cuts.length)), fy, fsz, { colors: [i % 2 ? c1 : ink, i % 2 ? ink : c1, c2], echo: 1, width: 1.9, delay, dur: 1300 });
    cuts.forEach((id, i) => { holders[i] = cutAt(i, 1500 + i * 220); if (i) c.fade(c.el("path", { d: `M${f(200 + (i - 0.5 - (cuts.length - 1) / 2) * Math.min(92, 340 / cuts.length))} ${f(fy - fsz * 0.3)}v${f(fsz * 0.6)}`, stroke: ink, "stroke-width": 0.8, opacity: 0.3, fill: "none" }, footG), 400, 1500 + i * 220, 0.3); });
    let ci = 0; if (cuts.length && c.loop) c.after(6000, () => c.every(4300, () => { const i = ci++ % cuts.length; erase(c, holders[i], 700); c.after(800, () => { holders[i] = cutAt(i, 0); }); }));

    const free = [[SX + SW - 26, S0 + 22], [SX + 26, S1 - 26]];
    c.daily.forEach((d, i) => arrive(c, layer, d, free[i][0], free[i][1], 40, i, {}));
  };

  /* fiesta — a print in two traditions at once: a rising sun with wavy rays over a seigaiha sea (indigo, vermilion), their phrase
     as the cloud layer of the sky (the letters are made of drifting cloud bands), and a shore in their main colour where their things sit.
     A route crosses the sun from one place of theirs to another; sheets in the sky feed the first thing on the shore.
     words[0] = the phrase in the sky; words[1] = the label of props[4]; words[2], words[3] = the two ends of the route.
     props[0] = the main drawing on the shore, props[1..3] = what sits beside it, props[4] = what floats and feeds it,
     props[5], props[6] = a small drawing at each end of the route (then no word is shown there). With no words at all the sky holds cloud bands only.
     palette[3] = the sun, palette[4] = the paper (lines, moon, type); both optional. */
  TEMPLATES.fiesta = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", skyInk = light ? c.fg : paper;
    const shore = c.theme.low || c1, best = (on, list) => list.slice().sort((a, b) => contrast(b, on) - contrast(a, on))[0], ink = best(shore, [paper, bg, c.fg]);
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12, flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const hs = tall ? 150 : Math.max(84, Math.min(122, H * 0.27)), shoreH = hs + (tall ? 30 : c.card ? 36 : 22), gy = B - shoreH, seaH = tall ? 92 : 52, hy = gy - seaH;
    const defs = c.el("defs"), skyG = c.el("g"), sunG = c.el("g"), routeG = c.el("g", { fill: "none", "stroke-linecap": "round" }), confG = c.el("g"), seaG = c.el("g"), shoreG = c.el("g"), layer = c.el("g"), fx = c.el("g");
    const origin = (e, x, y) => { e.style.transformBox = "view-box"; e.style.transformOrigin = `${f(x)}px ${f(y)}px`; };
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    // spec.brand = { colour, mascot }: the colour of what they build joins the print (a stream, the point on the route, rings in the sea);
    // mascot = a prop id: the product's own character, drawn like their other things with that colour as its line, beside the main drawing where the streams arrive
    const br = c.spec.brand || {}, brand = hexOk(br.colour) ? br.colour : null, mascot = brand && (root.PROPS || {})[br.mascot] ? br.mascot : null;
    const flagCols = brand ? [c1, c3, c2, paper, sunC, brand] : [c1, c3, c2, paper, sunC];
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, skyG);   // the page behind may already carry the shore's colour

    /* their phrase is the cloud layer of the sky: every letter is built from flat cloud bands with round ends (kasumi), in a
       few muted tones; the bands come in on the air, then keep sliding a little against each other, and a thinning passes
       through them now and then (words[0]; two lines where it is long enough). Nothing else floats round the words. */
    const phrase = String(c.words[0] || "").trim().toUpperCase(), toks = phrase.split(/\s+/).filter(Boolean), cloudG = c.el("g");
    const cv = document.createElement("canvas"), k2 = cv.getContext ? cv.getContext("2d", { willReadFrequently: true }) : null, FONT = (px) => `800 ${px}px ${SANS}`;
    const emOf = (t) => { let w = 0; if (k2) { k2.font = FONT(100); w = k2.measureText(t).width / 100; } return w || Array.from(t).reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e7f ? 1 : 0.66), 0); };
    let cut = toks.length;
    if (toks.length >= 4) { const em = toks.map(emOf), tot = em.reduce((a, b) => a + b, 0); let acc = 0, bestD = 1e9; em.forEach((w, i) => { acc += w; const d = Math.abs(tot - 2 * acc); if (i < toks.length - 1 && d < bestD) { bestD = d; cut = i + 1; } }); }
    const lines = (cut < toks.length ? [toks.slice(0, cut), toks.slice(cut)] : [toks]).filter((l) => l.length).map((l) => l.join(" ")), fs = lines.length ? Math.min(tall ? 52 : 40, ...lines.map((l) => 318 / emOf(l))) : 0;
    const lead = fs * 1.08, y1 = T + (tall ? 26 : 16) + fs * 0.76, by = lines.length ? y1 + (lines.length - 1) * lead + 16 : T + (tall ? 112 : 64);
    if (lines.length && k2) {
      const SC = 4, N = 9, top = y1 - fs * 0.9, tones = [mix(skyInk, bg, 0.04), mix(skyInk, bg, 0.22), mix(mix(c1, skyInk, 0.6), bg, 0.1)], order = [0, 1, 0, 0, 2, 0, 1, 0, 2, 1];
      cv.width = 400 * SC; cv.height = Math.ceil((fs * 1.1 + (lines.length - 1) * lead) * SC);
      k2.font = FONT(fs * SC); k2.textAlign = "center"; k2.textBaseline = "alphabetic"; k2.fillStyle = "#000";
      const capH = (k2.measureText("H").actualBoundingBoxAscent || fs * SC * 0.72) / SC, step = capH / N, bh = step * 0.84;
      k2.lineWidth = fs * SC * 0.045; k2.lineJoin = "round"; if ("letterSpacing" in k2) k2.letterSpacing = f(fs * SC * 0.05) + "px";
      lines.forEach((l, r) => { k2.fillText(l, 200 * SC, (y1 - top + r * lead) * SC); k2.strokeText(l, 200 * SC, (y1 - top + r * lead) * SC); });
      let px = null; try { px = k2.getImageData(0, 0, cv.width, cv.height).data; } catch (e) {}
      const on = (x, yu) => { const yy = Math.round(yu * SC); return yy >= 0 && yy < cv.height && px[(yy * cv.width + x) * 4 + 3] > 110; };
      if (px) lines.forEach((l, r) => { for (let b = 0; b <= N; b++) { const yu = y1 - top + r * lead - capH + b * step, ym = yu + step / 2; let x0 = -1;
        for (let x = 0; x <= cv.width; x++) { const hit = x < cv.width && (on(x, ym - step * 0.22) ? 1 : 0) + (on(x, ym) ? 1 : 0) + (on(x, ym + step * 0.22) ? 1 : 0) >= 2;
          if (hit && x0 < 0) x0 = x; else if (!hit && x0 >= 0) { const a = x0 / SC - c.rnd(0, 0.9), z = x / SC + c.rnd(0, 0.9), w = Math.max(bh, z - a), xm = (a + z) / 2; x0 = -1;
            const e = c.el("rect", { x: f(xm - w / 2), y: f(top + yu + (step - bh) / 2), width: f(w), height: f(bh), rx: f(bh / 2), fill: tones[order[b]] }, cloudG);
            if (!c.still) e.animate([{ transform: `translateX(${f(-(50 + c.rnd(0, 70)) * dir)}px)`, opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], { duration: 1500, delay: 250 + (dir > 0 ? xm : 400 - xm) * 3.2 + b * 40, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });
            if (c.loop) { const amp2 = c.rnd(0.5, 1.5) * (b % 2 ? 1 : -1); c.after(3200, () => { e.animate([{ transform: `translateX(${f(-amp2)}px)` }, { transform: `translateX(${f(amp2)}px)` }], { duration: c.rnd(2600, 5200), delay: -c.rnd(0, 4000), direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
              e.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.84 }, { opacity: 0.45, offset: 0.92 }, { opacity: 1, offset: 1 }], { duration: 13000, delay: -13000 + ((dir > 0 ? xm : 400 - xm) / 400 + b * 0.035) * 13000 % 13000, iterations: Infinity, easing: "linear" }); }); } } } } });
      if (c.loop) c.after(3200, () => cloudG.animate([{ transform: "translateX(0)" }, { transform: `translateX(${8 * dir}px)` }], { duration: 9000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
    }

    // no phrase: the same sky holds cloud bands only (kasumi), a few muted tones, drifting through and thinning as they go
    if (!lines.length) { const tones = [mix(skyInk, bg, 0.3), mix(mix(c1, skyInk, 0.5), bg, 0.3), mix(skyInk, bg, 0.52), mix(mix(c2, skyInk, 0.5), bg, 0.42)], bh = tall ? 9 : 7, span = X1 - X0 + 300;
      const band = (x, y, parts) => parts.map(([dx, row, w]) => `M${f(x + dx + bh / 2)} ${f(y + row * (bh + 2.5))}h${f(w - bh)}a${f(bh / 2)} ${f(bh / 2)} 0 0 1 0 ${f(bh)}h${f(-(w - bh))}a${f(bh / 2)} ${f(bh / 2)} 0 0 1 0 ${f(-bh)}Z`).join("");
      [[0.08, 0.1, [[30, 0, 96], [0, 1, 168], [52, 2, 120], [20, 3, 60]]], [0.56, 0.02, [[0, 0, 130], [40, 1, 150], [16, 2, 84]]], [0.3, 0.62, [[24, 0, 70], [0, 1, 142], [58, 2, 108]]], [0.82, 0.5, [[0, 0, 110], [30, 1, 170], [70, 2, 90], [44, 3, 54]]], [0.0, 0.86, [[10, 0, 90], [0, 1, 128]]]].forEach(([q, v, parts], i) => {
        const g = c.el("g", {}, cloudG), e = c.el("path", { d: band(X0 - 150 + span * q, T + 12 + (by - T - 12 + (tall ? 30 : 8)) * v, parts), fill: tones[i % tones.length] }, g);
        if (!c.still) e.animate([{ transform: `translateX(${-90 * dir}px)`, opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], { duration: 2400, delay: 200 + i * 220, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });
        if (c.loop) { g.animate([{ transform: `translateX(${f(-span * q * dir)}px)` }, { transform: `translateX(${f(span * (1 - q) * dir)}px)` }], { duration: 70000 + i * 13000, delay: -(70000 + i * 13000) * q, iterations: Infinity, easing: "linear" });
          c.after(3000, () => e.animate([{ opacity: 1 }, { opacity: 0.5 }], { duration: 5200 + i * 1100, direction: "alternate", iterations: Infinity, easing: "ease-in-out" })); } }); }

    /* the sky: first light at the horizon, stars, a moon going down */
    const gid = c.uid + "sky", gr = c.el("linearGradient", { id: gid, gradientUnits: "userSpaceOnUse", x1: 0, y1: f(hy - (hy - T) * 0.62), x2: 0, y2: f(hy + 10) }, defs);
    c.el("stop", { offset: 0, "stop-color": c1, "stop-opacity": 0 }, gr); c.el("stop", { offset: 0.72, "stop-color": c1, "stop-opacity": 0.3 }, gr); c.el("stop", { offset: 1, "stop-color": mix(c1, c3, 0.55), "stop-opacity": 0.62 }, gr);
    c.fade(c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(hy - T + 30), fill: `url(#${gid})` }, skyG), 2200, 500);
    for (let i = 0; i < (c.card ? 16 : 30); i++) { const d = c.el("circle", { cx: f(c.rnd(X0, X1)), cy: f(c.rnd(T + 6, hy - 40)), r: f(c.rnd(0.6, 1.5)), fill: skyInk, opacity: f(c.rnd(0.25, 0.8)) }, skyG); if (c.loop && i % 3 === 0) d.animate([{ opacity: 0.1 }, { opacity: 0.9 }], { duration: c.rnd(1500, 3200), direction: "alternate", iterations: Infinity, delay: -c.rnd(0, 3000) }); }
    const r = tall ? 96 : Math.max(52, Math.min(74, (hy - by) * 0.45)), sx = X(tall ? 186 : 182), sy = hy - r * 0.46;
    const mr = tall ? 21 : 14, mx = X(tall ? 50 : 40), my = by + (tall ? 50 : 24), moonG = c.el("g", {}, skyG);
    c.el("path", { d: `M${f(mr * 0.3)} ${f(-mr * 0.95)}A${mr} ${mr} 0 1 0 ${f(mr * 0.3)} ${f(mr * 0.95)}A${f(mr * 1.22)} ${f(mr * 1.22)} 0 0 1 ${f(mr * 0.3)} ${f(-mr * 0.95)}Z`, fill: paper, transform: `translate(${f(mx)} ${f(my)}) rotate(${-24 * dir}) scale(${dir} 1)` }, moonG);
    sparkle(c, moonG, mx + dir * mr * 1.5, my - mr * 1.1, mr * 0.3, c3); sparkle(c, skyG, X(tall ? 318 : 336), by + (tall ? 30 : 16), 5, skyInk); sparkle(c, skyG, X(118), by + (tall ? 92 : 50), 4, c2);
    if (!c.still) moonG.animate([{ transform: `translate(${34 * dir}px,-56px)`, opacity: 0 }, { transform: "translate(0,0)", opacity: 1 }], { duration: 2600, delay: 300, fill: "both", easing: "cubic-bezier(.3,0,.2,1)" });
    if (c.loop) c.after(3000, () => moonG.animate([{ transform: "translate(0,0)" }, { transform: `translate(${-3 * dir}px,5px)` }], { duration: 7000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));

    /* the sun comes up behind the sea; its rays grow out as wavy lines and keep turning */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(hy - T + 4 + (tall ? 24 : 19) * 0.7) }, c.el("clipPath", { id: c.uid + "hz" }, defs)); sunG.setAttribute("clip-path", `url(#${c.uid}hz)`);
    const rise = c.el("g", {}, sunG), raysW = c.el("g", {}, rise), raysG = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-width": 2.3 }, raysW), N = 32, len = tall ? 60 : Math.max(22, r * 0.5);
    for (let i = 0; i < N; i++) { const a = i / N * TAU, l = len * (i % 2 ? 0.56 : 1), pts = [];
      for (let q = 0; q <= 8; q++) { const u = q / 8, rad = r + 11 + l * u, off = Math.sin(u * TAU * 1.4 + i * 1.7) * 4.2 * Math.min(1, u * 3); pts.push([sx + rad * Math.cos(a) - off * Math.sin(a), sy + rad * Math.sin(a) + off * Math.cos(a)]); }
      c.draw(c.el("path", { d: smooth(pts), stroke: [c3, c1, c2][i % 3] }, raysG), 800, 1000 + ((i * 7) % N) * 30, "ease-out"); }
    origin(raysG, sx, sy); origin(raysW, sx, sy);
    if (c.loop) { raysG.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 110000, iterations: Infinity }); raysW.animate([{ transform: "scale(.96)" }, { transform: "scale(1.05)" }], { duration: 4200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    c.el("circle", { cx: f(sx), cy: f(sy), r: f(r), fill: sunC }, rise);
    c.draw(c.el("circle", { cx: f(sx), cy: f(sy), r: f(r - 8), fill: "none", stroke: c3, "stroke-width": 1.5, opacity: 0.9 }, rise), 1500, 1300);
    if (!c.still) rise.animate([{ transform: `translateY(${f(r * 1.7)}px)` }, { transform: "translateY(0)" }], { duration: 2100, delay: 200, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });

    /* the route across the sun */
    const A = [X(24), hy - (tall ? 40 : 24)], Z = [X(378), Math.max(by + 30, sy - r - (tall ? 36 : 10))], M = [sx + dir * 6, sy - r * 0.5], Cq = [2 * M[0] - (A[0] + Z[0]) / 2, 2 * M[1] - (A[1] + Z[1]) / 2];
    const rd = `M${f(A[0])} ${f(A[1])}Q${f(Cq[0])} ${f(Cq[1])} ${f(Z[0])} ${f(Z[1])}`;
    c.draw(c.el("path", { d: rd, stroke: c2, "stroke-width": 1.2, opacity: 0.85, transform: "translate(2 4)" }, routeG), 1500, 1900, "ease-in-out");
    c.draw(c.el("path", { d: rd, stroke: paper, "stroke-width": 2 }, routeG), 1500, 1800, "ease-in-out");
    [A, Z].forEach((p, i) => { c.fade(c.el("circle", { cx: f(p[0]), cy: f(p[1]), r: 4.6, fill: bg, stroke: paper, "stroke-width": 2.2 }, routeG), 300, 1800 + i * 1450);
      const mark = c.props[5 + i], ms = tall ? 44 : 32;
      if (mark) { const g = c.el("g", {}, routeG); prop(c, g, mark, Math.min(Math.max(p[0], c.x0 + ms / 2 + 4), c.x1 - ms / 2 - 4), p[1] - ms / 2 - 9, ms, { colors: [skyInk, i ? c3 : c1, c2], echo: 1, width: 1.9, delay: 2100 + i * 1450, dur: 1100 }); }
      else label(c, routeG, c.words[2 + i], p[0], i ? p[1] - 11 : p[1] - 12, { size: 10.5, delay: 2000 + i * 1450, opacity: 0.95, fill: skyInk, maxW: 120 }); });
    if (c.loop) { const tr = c.el("path", { d: rd, stroke: brand || paper, "stroke-width": brand ? 7.5 : 6, pathLength: 1, opacity: 0 }, routeG); tr.style.strokeDasharray = ".0001 2"; c.fade(tr, 300, 3300);
      tr.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -1 }], { duration: 6200, delay: 3300, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }

    /* the sea: rows of seigaiha, each sliding its own way */
    const R = tall ? 24 : 19, step = R / 2, nr = Math.ceil(seaH / step) + 3, deep = mix(bg, c2, 0.3);
    for (let j = 0; j < nr; j++) { const y = hy + R + j * step, up = c.el("g", {}, seaG), row = c.el("g", {}, up), d1 = [], d2 = [];
      for (let x = X0 - 4 * R + (j % 2 ? R : 0); x < X1 + 4 * R; x += 2 * R) { d1.push(circ(x, y, R)); d2.push(circ(x, y, R * 0.66) + circ(x, y, R * 0.33)); }
      c.el("path", { d: d1.join(""), fill: mix(deep, c2, Math.min(1, j / Math.max(1, nr - 4))), stroke: paper, "stroke-width": 1.3 }, row); c.el("path", { d: d2.join(""), fill: "none", stroke: brand && j % 3 === 1 ? brand : paper, "stroke-width": brand && j % 3 === 1 ? 1.3 : 1, opacity: 0.85 }, row);
      if (!c.still) up.animate([{ transform: "translateY(70px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 1000, delay: 500 + j * 80, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });
      if (c.loop) row.animate([{ transform: "translateX(0)" }, { transform: `translateX(${(j % 2 ? 2 : -2) * R}px)` }], { duration: Math.max(5200, 15000 - j * 900), iterations: Infinity, easing: "linear" }); }

    /* the shore in their main colour, its edge cut like paper */
    const ph = c.rnd(0, TAU), edge = (x) => gy + 5 * Math.sin(x / 47 + ph); let sd = `M${f(X0)} ${f(B + 6)}`, teeth = "";
    for (let x = X0; x <= X1 + 1; x += 13) { sd += `L${f(x)} ${f(edge(x))}`; teeth += `M${f(x)} ${f(edge(x) - 0.5)}L${f(x + 6.5)} ${f(edge(x + 6.5) + 8.5)}L${f(x + 13)} ${f(edge(x + 13) - 0.5)}Z`; }
    const sh = c.el("g", {}, shoreG); c.el("path", { d: sd + `L${f(X1 + 14)} ${f(edge(X1 + 14))}V${f(B + 6)}Z`, fill: shore }, sh); c.el("path", { d: teeth, fill: c3 }, sh);
    if (!c.still) sh.animate([{ transform: `translateY(${f(shoreH + 20)}px)` }, { transform: "translateY(0)" }], { duration: 1100, delay: 1000, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });

    /* their things on the shore */
    const base = B - (tall ? 8 : c.card ? 24 : 6), seat = [[X(146), hs, 2, 2.3], [X(314), hs * 0.64, 1, 2], [X(40), hs * 0.48, 1, 2], [X(234), hs * 0.25, 1, 1.9]], second = [bg, c3, bg, c3], hero = [seat[0][0], base - hs * 0.44];
    c.props.slice(0, 4).forEach((id, i) => { const [x, size, echo, w] = seat[i], g = c.el("g", {}, layer);
      prop(c, g, id, x, base - size * 0.44, size, { colors: [ink, second[i], i ? ink : c3], echo, width: w, spread: 0.8, delay: 2000 + i * 320, dur: i ? 1400 : 1900 });
      if (c.loop && i) { g.style.transformBox = "fill-box"; g.style.transformOrigin = "50% 100%"; g.animate([{ transform: "scaleY(1) skewX(0deg)" }, { transform: `scaleY(1.03) skewX(${i % 2 ? -1.2 : 1.2}deg)` }], { duration: 1700 + i * 380, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); } });

    /* what floats above the sea and feeds the first thing: three dashed streams that keep flowing */
    if (c.props[4]) { const fsz = tall ? 62 : 44, fxp = [X(346), hy - (tall ? 50 : 30)], fg2 = c.el("g", {}, fx), lap = [hero[0] + dir * hs * 0.1, hero[1] + hs * 0.17], ts = hs * 0.5, tile = [hero[0] + dir * hs * 0.53, base - hs * 0.6], to = mascot ? [tile[0] + dir * ts * 0.12, tile[1] - ts * 0.46] : lap;
      const st = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-width": 2.1 }, fx);
      [[paper, 0], [c3, 1], [brand || bg, 2]].forEach(([col, i]) => { const from = [fxp[0] - dir * fsz * (0.34 - i * 0.14), fxp[1] + fsz * (0.3 + i * 0.07)], bow = 26 + i * 22;
        const p = c.el("path", { d: `M${f(from[0])} ${f(from[1])}C${f(from[0] - dir * 10)} ${f(from[1] + bow + 30)} ${f(to[0] + dir * (70 - i * 16))} ${f(to[1] - bow - 34)} ${f(to[0])} ${f(to[1])}`, stroke: col, "stroke-dasharray": "2 8" }, st);
        c.fade(p, 700, 3100 + i * 160, 0.95); if (c.loop) p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -40 }], { duration: 1500 + i * 260, iterations: Infinity, easing: "linear" }); });
      prop(c, fg2, c.props[4], fxp[0], fxp[1], fsz, { colors: [skyInk, c1, c3], echo: 2, width: 1.9, delay: 2800, dur: 1300 });
      if (c.loop) fg2.animate([{ transform: "translateY(-3px)" }, { transform: "translateY(4px)" }], { duration: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      label(c, fx, c.words[1], fxp[0], fxp[1] - fsz / 2 - 9, { size: 11, delay: 3300, opacity: 0.95, fill: skyInk, maxW: 118 });
      const sp = c.el("g", {}, fx); sparkle(c, sp, lap[0], lap[1], hs * (mascot ? 0.06 : 0.085), c3); c.fade(sp, 500, 3500);
      if (mascot) { const x = tile[0], y = tile[1], MP = root.PROPS[mascot], q = MP.parts, k = ts / 100, bob = c.el("g", {}, fx), sway = c.el("g", {}, bob);
        const ln = c.el("path", { d: `M${f(x - dir * ts * 0.44)} ${f(y + ts * 0.08)}Q${f((x + lap[0]) / 2)} ${f(lap[1] + 6)} ${f(lap[0] + dir * 4)} ${f(lap[1])}`, fill: "none", stroke: brand, "stroke-width": 2.1, "stroke-linecap": "round", "stroke-dasharray": "2 6" }, st); c.fade(ln, 600, 3700); if (c.loop) ln.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -32 }], { duration: 1300, iterations: Infinity, easing: "linear" });
        if (!q) prop(c, sway, mascot, x, y, ts, { colors: [brand, bg, c3], echo: 1, width: 2, delay: 3000, dur: 1300 });
        else { const g = c.el("g", { transform: `translate(${f(x - ts / 2)} ${f(y - ts / 2)}) scale(${k.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, sway), w = 2 / k, d0 = MP.paths[q.body];
          // line only, like the others: the brand colour is its line, with one offset line beside it
          c.draw(c.el("path", { d: d0, stroke: bg, "stroke-width": f(w * 0.85), opacity: 0.9, transform: `translate(${f(-1.2 / k)} ${f(1.3 / k)})` }, g), 1300, 3110, "ease-in-out");
          c.draw(c.el("path", { d: d0, stroke: brand, "stroke-width": f(w * 1.1) }, g), 1300, 3000, "ease-in-out");
          const face = c.el("g", {}, g), eyes = c.el("g", {}, face);
          q.eyes.forEach(([ex2, ey, er, px, py, pr]) => { c.el("circle", { cx: ex2, cy: ey, r: er, stroke: brand, "stroke-width": f(w * 0.9) }, eyes); c.el("circle", { cx: px, cy: py, r: pr, fill: brand }, eyes); });
          if (q.smile != null) c.el("path", { d: MP.paths[q.smile], stroke: brand, "stroke-width": f(w * 0.95) }, face);
          c.fade(face, 500, 4000);
          eyes.style.transformBox = "fill-box"; eyes.style.transformOrigin = "center";
          if (c.loop) eyes.animate([{ transform: "scaleY(1)", offset: 0 }, { transform: "scaleY(1)", offset: 0.93 }, { transform: "scaleY(.08)", offset: 0.965 }, { transform: "scaleY(1)", offset: 1 }], { duration: 3600, delay: 4200, iterations: Infinity }); }
        sway.style.transformBox = "fill-box"; sway.style.transformOrigin = "50% 25%";
        if (c.loop) { sway.animate([{ transform: "skewX(-5deg)" }, { transform: "skewX(5deg)" }], { duration: 1500, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); bob.animate([{ transform: "translateY(-3px)" }, { transform: "translateY(4px)" }], { duration: 2100, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); } }
      c.every(2100, () => { const fl = c.el("circle", { cx: f(to[0]), cy: f(to[1]), r: 3, fill: "none", stroke: brand || c3, "stroke-width": 1.6 }, fx); fl.animate([{ r: 3, opacity: 0.9 }, { r: hs * 0.24, opacity: 0 }], { duration: 1100, fill: "forwards", easing: "ease-out" }).onfinish = () => fl.remove(); }); }

    /* while it is being built: colour streaks cross the sky; afterwards a little cut paper keeps falling */
    if (!c.still) [[c1, 0.18], [c3, 0.42], [c2, 0.3]].forEach(([col, q], i) => { const y = by + (hy - by) * q, p = c.el("path", { d: `M${f(flip ? X1 + 40 : X0 - 40)} ${f(y + 60)}Q200 ${f(y - 70)} ${f(flip ? X0 - 40 : X1 + 40)} ${f(y + 10)}`, fill: "none", stroke: col, "stroke-width": 2.6, "stroke-linecap": "round", pathLength: 1 }, confG);
      p.style.strokeDasharray = ".22 1.5"; p.animate([{ strokeDashoffset: 0.22 }, { strokeDashoffset: -1.02 }], { duration: 1100, delay: 150 + i * 260, fill: "both", easing: "cubic-bezier(.3,0,.2,1)" }).onfinish = () => p.remove(); });
    c.after(2600, () => c.every(800, () => { const sz = c.rnd(3.5, 6.5), y = c.rnd(T + 10, hy - 30), span = c.x1 - c.x0 + 60, e = c.el("rect", { x: f(dir > 0 ? c.x0 - 20 : c.x1 + 20), y: f(y), width: f(sz), height: f(sz), fill: c.pick(flagCols) }, confG);
      e.style.transformBox = "fill-box"; e.style.transformOrigin = "center";
      e.animate([{ transform: "translate(0,0) rotate(0deg)", opacity: 0 }, { opacity: 0.95, offset: 0.1 }, { opacity: 0.9, offset: 0.7 }, { transform: `translate(${f(span * dir)}px,${f(c.rnd(-30, 60))}px) rotate(${f(c.rnd(-520, 520))}deg)`, opacity: 0 }], { duration: c.rnd(5200, 8200), fill: "forwards", easing: "cubic-bezier(.3,.1,.6,1)" }).onfinish = () => e.remove(); }));

    const free = [[X(118), by + (tall ? 50 : 30)], [X(280), by + (tall ? 44 : 26)]];
    c.daily.forEach((d, i) => arrive(c, fx, d, free[i][0], free[i][1], tall ? 44 : 34, i, {}));
  };
  // the shore's colour also runs on under the name (themeOf().low): their main colour, moved just far enough for the name to read on it
  TEMPLATES.fiesta.low = (pal, fg, light) => { for (let t = 0; t <= 1.001; t += 0.08) { const x = mix(pal[0], light ? "#ffffff" : "#000000", Math.min(1, t)); if (contrast(fg, x) >= 4.5) return x; } return pal[0]; };

  /* ---------- 11-30: eight more scenes, for the subjects that crowd the first set (reasoning and agents, RL, robots,
     vision, theory, systems, safety, biology). Same rules as above: the 400 x 400 box, fields may run into the bleed,
     every word whole inside the frame, and each scene is complete with no words at all (hidden cards, empty specs).
     Word i goes with prop i (arcs: the words ride the long arcs); a word beyond the props gets a small star of its own. ---------- */
  const io = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  const things = (c, max) => { const room = Math.max(1, max - c.daily.length), k = Math.min(c.props.length, room), n = Math.max(k, Math.min(c.words.length, 4, room)); return Array.from({ length: n }, (_, i) => ({ i, id: i < k ? c.props[i] : null, w: i < 4 ? c.words[i] : null })); };
  const thing = (c, parent, it, x, y, size, delay, o) => {
    let g;
    if (it.id) g = prop(c, parent, it.id, x, y, size, Object.assign({ colors: cols3(c, it.i), echo: 1, delay }, o));
    else { const col = c.pal[it.i % 3]; g = c.el("g", {}, parent); c.fade(c.el("circle", { cx: f(x), cy: f(y), r: f(size * 0.3), fill: "none", stroke: col, "stroke-width": 1.2, "stroke-dasharray": "2 6", "stroke-linecap": "round", opacity: 0.8 }, g), 600, delay, 0.8); sparkle(c, g, x, y, size * 0.2, col); }
    if (g) g.setAttribute("data-thing", f(size));
    return g;
  };
  // labels that would sit on each other move apart: the later one steps away from its thing (down, or up where the words sit over the things); each stays whole inside the frame
  const settle = (c, ls, dir) => { ls = ls.filter(Boolean); dir = dir || 1; const num = (t, k) => +t.getAttribute(k);
    for (let pass = 0; pass < 6; pass++) for (let a = 0; a < ls.length; a++) for (let b = a + 1; b < ls.length; b++) { const A = ls[a], B = ls[b], dy = num(B, "y") - num(A, "y");
      if (Math.abs(num(A, "x") - num(B, "x")) >= A._hw + B._hw + 5 || Math.abs(dy) >= 14) continue;
      const mv = dy * dir >= 0 ? B : A, other = mv === B ? A : B; mv.put(num(mv, "x"), num(other, "y") + dir * 14); } };
  // a field keeps clear of the things standing in it: a mask with a hole at each ([x, y, r] or [x, y, r, w, h] = a rounded box)
  const holes = (c, g, list) => { const id = c.uid + "h" + (++UID), m = c.el("mask", { id, maskUnits: "userSpaceOnUse", x: -3000, y: -3000, width: 6400, height: 6400 }, c.el("defs"));
    c.el("rect", { x: -3000, y: -3000, width: 6400, height: 6400, fill: "#fff" }, m);
    list.forEach(([x, y, r, w, h]) => (w ? c.el("rect", { x: f(x), y: f(y), width: f(w), height: f(h), rx: r, fill: "#000" }, m) : c.el("circle", { cx: f(x), cy: f(y), r: f(r), fill: "#000" }, m)));
    g.setAttribute("mask", `url(#${id})`); };
  // a polyline with its corners turned
  const bent = (P, r) => { let d = `M${f(P[0][0])} ${f(P[0][1])}`;
    for (let i = 1; i < P.length - 1; i++) { const a = P[i - 1], b = P[i], e = P[i + 1], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1, q1 = Math.min(r, l1 / 2), q2 = Math.min(r, l2 / 2);
      if (Math.abs((b[0] - a[0]) * (e[1] - b[1]) - (b[1] - a[1]) * (e[0] - b[0])) < 0.01) continue;
      d += `L${f(b[0] - (b[0] - a[0]) / l1 * q1)} ${f(b[1] - (b[1] - a[1]) / l1 * q1)}Q${f(b[0])} ${f(b[1])} ${f(b[0] + (e[0] - b[0]) / l2 * q2)} ${f(b[1] + (e[1] - b[1]) / l2 * q2)}`; }
    const z = P[P.length - 1]; return d + `L${f(z[0])} ${f(z[1])}`; };
  // places in the box for one to six things standing in a field, each with a free line under it for its word
  const SLOTS = { 1: [[[200, 184]], 124], 2: [[[128, 122], [272, 262]], 88], 3: [[[110, 100], [288, 192], [122, 296]], 72], 4: [[[104, 80], [294, 146], [108, 232], [296, 308]], 60],
    5: [[[96, 70], [300, 108], [150, 188], [304, 260], [100, 304]], 54], 6: [[[92, 64], [296, 82], [178, 158], [84, 244], [304, 230], [196, 318]], 50] };
  const slots = (c, m) => { const s = SLOTS[Math.max(1, Math.min(6, m))], flip = c.rnd(0, 1) < 0.5; return { size: s[1], pts: s[0].map(([x, y]) => [(flip ? 400 - x : x) + c.rnd(-5, 5), y + c.rnd(-3, 3)]) }; };
  // label(), then measured again as it is set (label's own estimate leaves the letter-spacing out when it narrows a long word), and put back so the whole word is inside
  const lab = (c, parent, str, x, y, o) => { const t = label(c, parent, str, x, y, o); if (!t) return null; let w = 0; try { w = t.getComputedTextLength(); } catch (e) {} if (!w) return t;
    const room = c.x1 - c.x0 - 16; if (w > room) { t.setAttribute("font-size", f(+t.getAttribute("font-size") * room / w)); t.setAttribute("letter-spacing", 0.2); try { w = t.getComputedTextLength(); } catch (e) {} }
    t._hw = w / 2 + 1; t.put(x, y); return t; };
  const under = (c, layer, its, at, size, maxW, delay) => settle(c, its.map((it, i) => lab(c, layer, it.w, at(i)[0], at(i)[1] + size / 2 + 14, { delay: delay + i * 260, maxW })));

  // arcs — a sequence and what attends to what: their things stand on a line of ticks, arcs leap between them, their words ride the long arcs
  TEMPLATES.arcs = (c) => {
    const [c1, c2, c3] = c.pal, Y = 214, its = things(c, 6), n = its.length, m = n + c.daily.length;
    const size = m <= 3 ? 66 : m === 4 ? 58 : m === 5 ? 52 : 46, gap = Math.min(104, 348 / m), xs = Array.from({ length: m }, (_, i) => 200 + (i - (m - 1) / 2) * gap);
    const defs = c.el("defs"), field = c.el("g", { fill: "none", "stroke-linecap": "round" }), live = c.el("g", { fill: "none", "stroke-linecap": "round" }), wordsG = c.el("g"), layer = c.el("g");
    holes(c, field, xs.slice(0, n).map((x) => [x, Y, size / 2 + 4]));
    const arc = (a, b, up, y) => { const lo = Math.min(a, b), hi = Math.max(a, b), r = f((hi - lo) / 2), yy = y == null ? Y : f(y); return `M${f(lo)} ${yy}A${r} ${r} 0 0 ${up ? 1 : 0} ${f(hi)} ${yy}`; };
    c.draw(c.el("path", { d: `M${f(c.x0 - 10)} ${Y}H${f(c.x1 + 10)}`, stroke: c.fg, "stroke-opacity": 0.28 }, field), 1100, 0);
    const step = 14, ticks = []; for (let x = 200 - Math.floor((200 - c.x0) / step) * step; x < c.x1; x += step) ticks.push(x);
    const free = ticks.filter((x) => x > 14 && x < 386 && xs.every((px) => Math.abs(px - x) > size / 2 + 8));
    ticks.forEach((x) => c.fade(c.el("circle", { cx: f(x), cy: Y, r: 1.3, fill: c.fg, stroke: "none", opacity: 0.55 }, field), 400, 200 + Math.abs(x - 200) * 2.5, 0.55));
    // short arcs between the ticks, more above than below
    const NA = c.card ? 12 : 14;
    for (let i = 0, guard = 0; i < NA + 7 && guard < 500 && free.length > 3; guard++) { const up = i < NA, a = c.pick(free), b = c.pick(free), span = Math.abs(a - b); if (span < 28 || span > (up ? 168 : 112)) continue;
      c.draw(c.el("path", { d: arc(a, b, up), stroke: [c1, c2, c3][i % 3], "stroke-width": 1, opacity: f(up ? c.rnd(0.35, 0.75) : c.rnd(0.22, 0.42)) }, field), 800, 500 + i * 70, "ease-out"); i++; }
    // the long arcs: one each for up to four words (the longest outermost); they stand there without words too
    const words = c.words.slice(0, 4).sort((a, b) => b.length - a.length), ox = c.rnd(-6, 6);
    [[176, 1], [150, 1], [124, 1], [116, 0]].forEach(([R, up], i) => { const cx = 200 + (up ? 0 : ox), id = c.uid + "a" + i, d = arc(cx - R, cx + R, up);
      c.el("path", { id, d }, defs);
      c.draw(c.el("path", { d, stroke: [c2, c3, c1, c2][i], "stroke-width": 0.9, opacity: 0.5, transform: "translate(2.5 3.5)" }, field), 1500, 360 + i * 180, "ease-in-out");
      c.draw(c.el("path", { d, stroke: [c1, c2, c3, c3][i], "stroke-width": up ? 1.5 : 1.2, opacity: 0.92 }, field), 1500, 250 + i * 180, "ease-in-out");
      const w = words[i]; if (!w) return;
      const t = text(c, wordsG, null, { "font-size": 12.5, "letter-spacing": 0.6, "font-weight": 500, dy: up ? -6 : 15, "text-anchor": "middle", stroke: c.theme.bg, "stroke-width": 5, "paint-order": "stroke", "stroke-linejoin": "round", opacity: 0.95 }), tp = c.el("textPath", { href: "#" + id, startOffset: "50%" }, t);
      if (c.isNew(w)) t.setAttribute("fill", c.accent);
      tp.textContent = w; c.fade(t, 800, 1300 + i * 220, 0.95);
      const room = Math.PI * R * 0.6; let len = 0; try { len = tp.getComputedTextLength(); } catch (e) {} if (!len) len = w.length * 7.6;
      if (len > room) t.setAttribute("font-size", f(Math.max(8, 12.5 * room / len))); });
    // their things attend to each other
    const top = Y - size / 2 - 6;
    for (let i = 0; i < n; i++) for (let j = i + 1; j <= Math.min(n - 1, i + 2); j++) c.draw(c.el("path", { d: arc(xs[i], xs[j], true, top), stroke: c.pal[(i + j) % 3], "stroke-width": 1.3, opacity: 0.85 }, field), 900, 1100 + (i + j) * 120, "ease-in-out");
    its.forEach((it, i) => thing(c, layer, it, xs[i], Y, size, 500 + i * 240));
    c.daily.forEach((d, i) => arrive(c, layer, d, xs[n + i], Y, size - 6, i, { label: false }));
    // the sequence being read: a point walks the ticks and looks back at what came before
    if (c.loop && free.length > 3) { const dot = c.el("circle", { r: 3, cy: Y, cx: -99, fill: c.fg }, live); let at = 0;
      c.after(2600, () => c.every(430, () => { at = (at + 1) % free.length; dot.setAttribute("cx", f(free[at])); if (at < 2) return;
        for (let q = 0; q < 2; q++) { const b = free[Math.floor(c.rnd(0, at - 0.01))]; if (free[at] - b < 20) continue;
          const p = c.el("path", { d: arc(b, free[at], true), stroke: q ? c2 : c1, "stroke-width": 1.8, pathLength: 1 }, live); p.style.strokeDasharray = "1 1.1";
          p.animate([{ strokeDashoffset: -1.03, opacity: 1 }, { strokeDashoffset: 0, opacity: 1, offset: 0.45 }, { strokeDashoffset: 0, opacity: 0 }], { duration: 1500, easing: "ease-out", fill: "forwards" }).onfinish = () => p.remove(); } })); }
  };

  // grid — a gridworld: walls, goals where their things stand, the route found between them and an agent walking it
  TEMPLATES.grid = (c) => {
    const [c1, c2, c3] = c.pal, S = 44, O = 24, its = things(c, 6), n = its.length, m = n + c.daily.length, fx = c.rnd(0, 1) < 0.5;
    const sp = m === 1 ? 4 : m === 2 ? 3 : 2, size = m === 1 ? 128 : m === 2 ? 96 : m <= 4 ? 66 : 60;
    const bl = { 1: [[2, 2]], 2: [[0, 0], [4, 3]], 3: [[1, 0], [5, 2], [2, 5]], 4: [[0, 0], [5, 1], [1, 3], [5, 5]], 5: [[0, 0], [5, 1], [3, 3], [6, 4], [0, 5]], 6: [[0, 0], [5, 0], [3, 2], [0, 4], [6, 4], [3, 5]] }[m].map(([a, b]) => [fx ? 8 - sp - a : a, b]);
    const key = (i, j) => i + "," + j, block = {}, keep = {}, wall = {}, mid = ([a, b]) => [O + S * (a + sp / 2), O + S * (b + sp / 2)], ctr = ([i, j]) => [O + S * (i + 0.5), O + S * (j + 0.5)];
    bl.forEach(([a, b], q) => { for (let i = a; i < a + sp; i++) for (let j = b; j < b + sp; j++) block[key(i, j)] = q + 1; for (let i = a - 2; i < a + sp + 2; i++) keep[key(i, b + sp)] = 1; });
    const I0 = Math.floor((c.x0 - O) / S), I1 = Math.ceil((c.x1 - O) / S), J0 = Math.floor((c.y0 - O) / S), J1 = Math.ceil((c.y1 - O) / S);
    for (let i = I0; i < I1; i++) for (let j = J0; j < J1; j++) if (!block[key(i, j)] && !keep[key(i, j)] && c.rnd(0, 1) < 0.15) wall[key(i, j)] = 1 + Math.floor(c.rnd(0, 3));
    const lbl = {}; let relax = false, lo = 0, hi = 8; bl.forEach(([a, b], q) => { if (q < n && its[q].w) for (let i = a - 1; i <= a + sp; i++) lbl[key(i, b + sp)] = 1; });
    const ok = (i, j) => i >= lo && i < hi && j >= lo && j < hi && !block[key(i, j)] && !wall[key(i, j)] && (relax || !lbl[key(i, j)]);
    const around = ([a, b]) => { const l = []; for (let q = 0; q < sp; q++) l.push([a - 1, b + q], [a + sp, b + q], [a + q, b - 1], [a + q, b + sp]); return l.filter(([i, j]) => ok(i, j)); };
    const bfs = (from, to) => { const goal = {}, prev = {}, qu = from.slice(); to.forEach(([i, j]) => (goal[key(i, j)] = 1)); from.forEach(([i, j]) => (prev[key(i, j)] = 0));
      while (qu.length) { const [i, j] = qu.shift(); if (goal[key(i, j)]) { const path = []; let p = [i, j]; while (p) { path.unshift(p); p = prev[key(p[0], p[1])]; } return path; }
        [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([di, dj]) => { const a = i + di, b = j + dj; if (ok(a, b) && prev[key(a, b)] === undefined) { prev[key(a, b)] = [i, j]; qu.push([a, b]); } }); }
      return null; };
    // the start: the free cell farthest from the first goal; then one leg to each goal in turn
    const legs = []; let start = null;
    const route = () => { legs.length = 0; start = null; let best = -1; const g0 = mid(bl[0]), seen = {}, qu = around(bl[0]); qu.forEach(([i, j]) => (seen[key(i, j)] = 1));
      while (qu.length) { const [i, j] = qu.shift(); [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([di, dj]) => { const k = key(i + di, j + dj); if (ok(i + di, j + dj) && !seen[k]) { seen[k] = 1; qu.push([i + di, j + dj]); } }); }   // only cells the first goal can be reached from
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (seen[key(i, j)] && !keep[key(i, j)]) { const p = ctr([i, j]), dd = Math.hypot(p[0] - g0[0], p[1] - g0[1]) + ((i * 7 + j * 3) % 5); if (dd > best) { best = dd; start = [i, j]; } }
      if (!start) return false; let src = [start];
      for (let q = 0; q < n; q++) { const to = around(bl[q]), path = to.length ? bfs(src, to) : null; if (!path) return false; legs.push({ cells: path, q }); src = to; }
      return true; };
    // no way through inside the box: walls come down one at a time (the words' lines stay clear), then the route may use the margin, and only then cross a word's line
    if (!route()) { const ws = c.shuffle(Object.keys(wall)); let done = false; while (!done && ws.length) { delete wall[ws.pop()]; done = route(); } if (!done) { lo = -1; hi = 9; done = route(); } if (!done) { relax = true; route(); } }
    // the board keeps its walls: where some had to come down, others go up on cells the route does not use
    const used = {}; legs.forEach((L) => L.cells.forEach((p) => (used[key(p[0], p[1])] = 1))); if (start) used[key(start[0], start[1])] = 1;
    { const spare = []; let have = 0; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const k = key(i, j); if (wall[k]) have++; else if (!block[k] && !keep[k] && !used[k]) spare.push(k); }
      c.shuffle(spare).slice(0, Math.max(0, 8 - have)).forEach((k) => (wall[k] = 1 + Math.floor(c.rnd(0, 3)))); }
    const lat = c.el("g", { fill: "none", stroke: c.fg, "stroke-opacity": 0.15 }), walls = c.el("g"), paths = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), layer = c.el("g");
    for (let i = I0; i <= I1; i++) c.draw(c.el("path", { d: `M${O + i * S} ${f(c.y0 - 10)}V${f(c.y1 + 10)}` }, lat), 900, Math.abs(i - 4) * 70);
    for (let j = J0; j <= J1; j++) c.draw(c.el("path", { d: `M${f(c.x0 - 10)} ${O + j * S}H${f(c.x1 + 10)}` }, lat), 900, Math.abs(j - 4) * 70);
    holes(c, lat, bl.map(([a, b]) => [O + a * S + 3, O + b * S + 3, 10, sp * S - 6, sp * S - 6]));
    for (const k in wall) { const [i, j] = k.split(",").map(Number), col = c.pal[wall[k] - 1], e = c.el("rect", { x: O + i * S + 5, y: O + j * S + 5, width: S - 10, height: S - 10, rx: 7, fill: col, "fill-opacity": 0.16, stroke: col, "stroke-opacity": 0.5, "stroke-width": 1 }, walls); c.fade(e, 500, 300 + Math.hypot(i - 3.5, j - 3.5) * 110); }
    const edge = ([i, j], [a, b]) => { const p = ctr([i, j]), dx = i < a ? 1 : i >= a + sp ? -1 : 0, dy = dx ? 0 : j < b ? 1 : -1; return [p[0] + dx * (S / 2 + 5), p[1] + dy * (S / 2 + 5)]; };
    legs.forEach((L, li) => {
      const pts = L.cells.map(ctr); if (L.q) pts.unshift(edge(L.cells[0], bl[L.q - 1])); pts.push(edge(L.cells[L.cells.length - 1], bl[L.q])); const d = bent(pts, 13);
      c.draw(c.el("path", { d, stroke: c.pal[(L.q + 1) % 3], "stroke-width": 1, opacity: 0.5, transform: "translate(3 3)" }, paths), 1000, 800 + li * 520, "ease-in-out");
      L.el = c.el("path", { d, stroke: c.pal[L.q % 3], "stroke-width": 2.2 }, paths); c.draw(L.el, 1000, 700 + li * 520, "ease-in-out"); L.len = 200; try { L.len = L.el.getTotalLength(); } catch (e) {} });
    // what was tried and given up: short dashed dead ends
    for (let t = 0, made = 0; t < 60 && made < 4 && legs.length; t++) { const p = c.pick(c.pick(legs).cells), [di, dj] = c.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]), br = [p]; let q = [p[0] + di, p[1] + dj];
      while (br.length < 4 && q[0] >= 0 && q[0] < 8 && q[1] >= 0 && q[1] < 8 && ok(q[0], q[1]) && !used[key(q[0], q[1])] && !keep[key(q[0], q[1])]) { br.push(q); used[key(q[0], q[1])] = 1; q = [q[0] + di, q[1] + dj]; }
      if (br.length < 2) continue; made++; const z = ctr(br[br.length - 1]);
      const e = c.el("path", { d: bent(br.map(ctr), 10) + `M${f(z[0] - 3.5)} ${f(z[1] - 3.5)}l7 7m0 -7l-7 7`, stroke: c.fg, "stroke-width": 1.1, "stroke-dasharray": "1.5 5", opacity: 0.5 }, paths); c.fade(e, 700, 1700 + made * 200, 0.5); }
    if (start) { const p = ctr(start), e = c.el("circle", { cx: p[0], cy: p[1], r: 9, fill: "none", stroke: c.fg, "stroke-width": 1.2, "stroke-dasharray": "2 5", "stroke-linecap": "round", opacity: 0.8 }, paths); c.fade(e, 500, 500, 0.8); }
    its.forEach((it, i) => { const p = mid(bl[i]), [a, b] = bl[i], col = c.pal[i % 3];
      c.draw(c.el("rect", { x: O + a * S + 6, y: O + b * S + 6, width: sp * S - 12, height: sp * S - 12, rx: 13, fill: "none", stroke: col, "stroke-width": 1.2, "stroke-opacity": 0.7 }, layer), 900, 300 + i * 240);
      thing(c, layer, it, p[0], p[1], size, 500 + i * 240); });
    settle(c, its.map((it, i) => lab(c, layer, it.w, mid(bl[i])[0], O + (bl[i][1] + sp) * S + 15, { delay: 1100 + i * 240, maxW: 182 })));
    c.daily.forEach((d, i) => { const p = mid(bl[n + i]); arrive(c, layer, d, p[0], p[1], size - 10, i, {}); });
    if (!legs.length) return;
    const agent = c.el("g", { opacity: 0 }, layer); c.el("circle", { r: 9.5, fill: "none", stroke: c.fg, "stroke-opacity": 0.5 }, agent); c.el("circle", { r: 4.6, fill: c.fg }, agent);
    const D = 2300, GAP = 600, cyc = legs.length * (D + GAP) + 900, T0 = 1500 + legs.length * 520;
    c.frame((now) => { let q = 0, k = 0.55; if (c.loop) { const ph = Math.max(0, now - T0) % cyc; q = Math.min(legs.length - 1, Math.floor(ph / (D + GAP))); k = now < T0 ? 0 : Math.min(1, (ph - q * (D + GAP)) / D); }
      const L = legs[q], pt = L.el.getPointAtLength(io(k) * L.len); agent.setAttribute("transform", `translate(${f(pt.x)} ${f(pt.y)})`); agent.setAttribute("opacity", c.loop ? f(Math.max(0, Math.min(1, (now - T0 + 400) / 400))) : 1); }, 30);
  };

  // reach — an arm on a bench: two links and a gripper reach for each of their things in turn; dotted sweeps mark where the hand has been
  TEMPLATES.reach = (c) => {
    const [c1, c2, c3] = c.pal, its = things(c, 6), n = its.length, m = n + c.daily.length, fx = c.rnd(0, 1) < 0.5, X = (x) => (fx ? 400 - x : x), sg = fx ? -1 : 1;
    // their things stand round the arm, beyond the reach of its elbow, so neither link ever lies across one
    const T = { 1: [[200, 120]], 2: [[104, 150], [300, 196]], 3: [[84, 196], [206, 84], [322, 206]], 4: [[66, 236], [128, 104], [272, 92], [334, 228]], 5: [[58, 262], [96, 136], [200, 60], [304, 136], [342, 262]], 6: [[56, 286], [70, 166], [146, 84], [262, 62], [334, 160], [344, 286]] }[m].map(([x, y]) => [X(x), y]);
    const size = [0, 116, 86, 72, 60, 54, 50][m], bx = 200, by = 366, gy = by + 20, L1 = 112, L2 = 150, G = 24;
    const back = c.el("g", { fill: "none", "stroke-linecap": "round" }), arm = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), layer = c.el("g");
    // a pose = the three angles (upper link, forearm, hand) that put the open hand just short of a thing at (tx, ty)
    const pose = (tx, ty, s) => { const dx = tx - bx, dy = ty - by, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx), wd = Math.max(L2 - L1 + 6, Math.min(L1 + L2 - 4, d - s / 2 - 7 - G));
      const q = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + wd * wd - L2 * L2) / (2 * L1 * wd)))), up = Math.sin(a - q) < Math.sin(a + q) - 0.02 ? -1 : Math.sin(a + q) < Math.sin(a - q) - 0.02 ? 1 : -sg;   // the elbow is the higher of the two
      const t1 = a + up * q, ex = bx + L1 * Math.cos(t1), ey = by + L1 * Math.sin(t1); let t2 = Math.atan2(by + Math.sin(a) * wd - ey, bx + Math.cos(a) * wd - ex); while (t2 - t1 > Math.PI) t2 -= TAU; while (t2 - t1 < -Math.PI) t2 += TAU; return [t1, t2, a]; };
    const fk = (p) => { const e = [bx + L1 * Math.cos(p[0]), by + L1 * Math.sin(p[0])], w = [e[0] + L2 * Math.cos(p[1]), e[1] + L2 * Math.sin(p[1])]; return { e, w, tip: [w[0] + G * Math.cos(p[2]), w[1] + G * Math.sin(p[2])] }; };
    const mixP = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    const stops = T.map(([x, y]) => pose(x, y, size)), rest = pose(X(236), 262, 30), seq = stops.length > 1 ? stops : [stops[0], rest], P = 3600, MOVE = 1500;
    // bench, reach of the arm, and the sweeps of the hand from each thing to the next
    c.draw(c.el("path", { d: `M${f(c.x0 - 10)} ${gy}H${f(c.x1 + 10)}`, stroke: c.fg, "stroke-opacity": 0.35 }, back), 1000, 0);
    for (let i = -2; i <= 2; i++) c.el("path", { d: `M${f(bx + i * 13 + 4)} ${gy + 5}l-7 9`, stroke: c.fg, "stroke-opacity": 0.35 }, back);
    [[L1 + L2 + G, 0.3], [L1, 0.22]].forEach(([r, o], i) => c.fade(c.el("circle", { cx: f(bx), cy: by, r, stroke: c.fg, "stroke-dasharray": "1.5 7", opacity: o }, back), 900, 300 + i * 300, o));
    seq.forEach((a, i) => { const b = seq[(i + 1) % seq.length], pts = []; if (seq.length === 2 && i) return; for (let q = 0; q <= 16; q++) pts.push(fk(mixP(a, b, q / 16)).tip);
      c.fade(c.el("path", { d: smooth(pts), stroke: c.pal[(i + 2) % 3], "stroke-width": 1.1, "stroke-dasharray": "1 5.5", opacity: 0.7 }, back), 900, 1500 + i * 200, 0.7); });
    its.forEach((it, i) => thing(c, layer, it, T[i][0], T[i][1], size, 500 + i * 280));
    // the hand comes from below, so each word sits over its thing
    settle(c, its.map((it, i) => lab(c, layer, it.w, T[i][0], T[i][1] - size / 2 - 9, { delay: 1100 + i * 260, maxW: m > 4 ? 160 : 190 })), -1);
    c.daily.forEach((d, i) => arrive(c, layer, d, T[n + i][0], T[n + i][1], size - 8, i, {}));
    // the arm: each link an outline with an offset line, joints, an open hand
    const cap = (a, b, h) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * h, ny = dx / l * h; return `M${f(a[0] + nx)} ${f(a[1] + ny)}L${f(b[0] + nx)} ${f(b[1] + ny)}A${h} ${h} 0 0 0 ${f(b[0] - nx)} ${f(b[1] - ny)}L${f(a[0] - nx)} ${f(a[1] - ny)}A${h} ${h} 0 0 0 ${f(a[0] + nx)} ${f(a[1] + ny)}Z`; };
    c.el("path", { d: `M${f(bx - 24)} ${gy}A24 24 0 0 1 ${f(bx + 24)} ${gy}`, stroke: c.fg, "stroke-width": 1.5 }, arm);
    const e1 = c.el("path", { stroke: c2, "stroke-width": 1, opacity: 0.6, transform: "translate(3 3)" }, arm), e2 = c.el("path", { stroke: c3, "stroke-width": 1, opacity: 0.6, transform: "translate(3 3)" }, arm);
    const l1 = c.el("path", { stroke: c1, "stroke-width": 1.7 }, arm), l2 = c.el("path", { stroke: c2, "stroke-width": 1.7 }, arm), hand = c.el("path", { stroke: c.fg, "stroke-width": 1.8 }, arm);
    const js = [0, 1, 2].map((i) => c.el("circle", { r: i ? 4.2 : 5.5, fill: c.theme.bg, stroke: c.fg, "stroke-width": 1.5 }, arm));
    js[0].setAttribute("cx", f(bx)); js[0].setAttribute("cy", by);
    if (!c.still) c.fade(arm, 700, 200);
    c.frame((now) => { let p = stops[0], open = 6;
      if (c.loop) { if (now < 1900) { const k = ease((now - 300) / 1600); p = mixP(rest, seq[0], k); open = 6 + 5 * Math.sin(Math.PI * k); }
        else { const t = now - 1900, q = Math.floor(t / P), k = io((t % P - (P - MOVE)) / MOVE); p = mixP(seq[q % seq.length], seq[(q + 1) % seq.length], k); open = 6 + 5 * Math.sin(Math.PI * k); } }
      const { e, w } = fk(p), ux = Math.cos(p[2]), uy = Math.sin(p[2]), fin = (s, far, wide) => `${f(w[0] + ux * far - uy * s * wide)} ${f(w[1] + uy * far + ux * s * wide)}`;
      const d1 = cap([bx, by], e, 8.5), d2 = cap(e, w, 6.5); l1.setAttribute("d", d1); e1.setAttribute("d", d1); l2.setAttribute("d", d2); e2.setAttribute("d", d2);
      hand.setAttribute("d", `M${fin(1, G, open - 2)}L${fin(1, 9, open)}L${fin(-1, 9, open)}L${fin(-1, G, open - 2)}`);
      js[1].setAttribute("cx", f(e[0])); js[1].setAttribute("cy", f(e[1])); js[2].setAttribute("cx", f(w[0])); js[2].setAttribute("cy", f(w[1])); }, 40);
  };

  // prism — one beam goes into a prism and comes out as a fan of coloured rays, one to each of their things
  TEMPLATES.prism = (c) => {
    const [c1, c2, c3] = c.pal, its = things(c, 6), n = its.length, m = n + c.daily.length, fx = c.rnd(0, 1) < 0.5, X = (x) => (fx ? 400 - x : x), sg = fx ? -1 : 1;
    const p = Math.min(112, 356 / m), size = m === 1 ? 104 : Math.min(84, p - 17), top = 206 - m * p / 2, PX = m === 1 ? 306 : 320, ys = Array.from({ length: m }, (_, i) => (m === 1 ? 188 : top + i * p + size / 2 + 2));
    const fan = c.el("g", { fill: "none", "stroke-linecap": "round" }), glass = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), layer = c.el("g"), xl = c.x0 - 12, xr = c.x1 + 12;
    const A = [118, 146], Bl = [66, 236], Br = [170, 236], E = [A[0] + (Bl[0] - A[0]) * 0.52, A[1] + (Bl[1] - A[1]) * 0.52], src = [xl, E[1] + (E[0] - xl) * 0.3];
    const ya = Math.min(ys[0], 150) - 16, yb = Math.max(ys[m - 1], 258) + 16, exit = (t) => { const s = 0.34 + 0.32 * t; return [A[0] + (Br[0] - A[0]) * s, A[1] + (Br[1] - A[1]) * s]; };
    const hue = (t) => (t < 0.5 ? mix(c1, c2, t * 2) : mix(c2, c3, t * 2 - 1)), ray = (t, x) => { const q = exit(t), k = ((ya + t * (yb - ya)) - q[1]) / (PX - q[0]); return [q, [x, q[1] + k * (x - q[0])]]; };
    const pt = ([x, y]) => `${f(X(x))} ${f(y)}`, seg = (a, b) => `M${pt(a)}L${pt(b)}`, ts = ys.map((y) => (y - ya) / (yb - ya));
    holes(c, fan, ys.slice(0, n).map((y) => [X(PX), y, size * 0.46 + 2]));
    // the beam, the glass, the light spreading inside it
    c.draw(c.el("path", { d: seg(src, E), stroke: c.fg, "stroke-width": 7, opacity: 0.12 }, glass), 700, 0, "linear");
    c.draw(c.el("path", { d: seg(src, E), stroke: c.fg, "stroke-width": 2.2 }, glass), 700, 0, "linear");
    for (let j = 0; j <= 8; j++) c.draw(c.el("path", { d: seg(E, exit(j / 8)), stroke: hue(j / 8), "stroke-width": 0.9, opacity: 0.6 }, glass), 300, 700, "linear");
    const tri3 = `M${pt(A)}L${pt(Br)}L${pt(Bl)}Z`;
    c.draw(c.el("path", { d: tri3, stroke: c2, "stroke-width": 1, opacity: 0.6, transform: "translate(3 3.5)" }, glass), 1100, 300);
    c.draw(c.el("path", { d: tri3, stroke: c.fg, "stroke-width": 1.7, fill: c.fg, "fill-opacity": 0.05 }, glass), 1100, 200);
    c.draw(c.el("path", { d: seg([A[0] - 9, A[1] + 30], [Bl[0] + 14, Bl[1] - 9]), stroke: c.fg, "stroke-width": 1, opacity: 0.4 }, glass), 500, 900);
    // the fan: thin rays fill it, a stronger one runs to each thing and on to the edge
    for (let j = 0; j <= 18; j++) { const t = j / 18; if (ts.some((q) => Math.abs(q - t) < 0.03)) continue; const [a, b] = ray(t, xr), e = c.el("path", { d: seg(a, b), stroke: hue(t), "stroke-width": 0.9, opacity: 0.4 }, fan); c.draw(e, 800, 1000 + j * 40, "ease-out");
      if (c.loop) e.animate([{ opacity: 0.2 }, { opacity: 0.55 }], { duration: c.rnd(1800, 3600), delay: 2000 + c.rnd(0, 2000), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    ts.forEach((t, i) => { const [a, b] = ray(t, xr), col = i < n ? c.pal[i % 3] : c.accent, e = c.el("path", { d: seg(a, b), stroke: col, "stroke-width": 1.8, opacity: 0.95 }, fan);
      if (i < n) c.draw(e, 900, 1000 + i * 120, "ease-out"); else { e.setAttribute("opacity", 0); c.after(2600 + (i - n) * 900, () => { e.setAttribute("opacity", 0.95); c.draw(e, 900, 0, "ease-out"); }); }
      if (c.loop) { const z = ray(t, PX - size * 0.46 - 5)[1], g = c.el("path", { d: `M${pt(src)}L${pt(E)}L${pt(a)}L${pt(z)}`, stroke: c.fg, "stroke-width": 2.6, pathLength: 1, opacity: 0 }, fan); g.style.strokeDasharray = ".045 1";
        c.fade(g, 300, 2400, 0.9); g.animate([{ strokeDashoffset: 0.045 }, { strokeDashoffset: -1 }], { duration: 2600, delay: 2400 + i * 520, iterations: Infinity, easing: "cubic-bezier(.4,0,.6,1)" }); } });
    its.forEach((it, i) => thing(c, layer, it, X(PX), ys[i], size, 1300 + i * 220));
    settle(c, its.map((it, i) => lab(c, layer, it.w, X(PX), ys[i] + size / 2 + (m === 1 ? 15 : 13), { delay: 1800 + i * 220, maxW: 190 })));
    c.daily.forEach((d, i) => arrive(c, layer, d, X(PX), ys[n + i], Math.min(size, 50), i, { label: false }));
    [[46, 82, 9], [196, 44, 5], [150, 334, 6]].forEach(([x, y, r]) => sparkle(c, layer, X(x), y, r, c.fg));
  };

  // surface — a loss surface drawn as a mesh, with hills and one deep well; points roll down it; their things stand over it on thin stalks
  TEMPLATES.surface = (c) => {
    const [c1, c2, c3] = c.pal, its = things(c, 6), n = its.length, m = n + c.daily.length, N = 14, AX = 97, BY = 34, HS = 44, YC = 306, sw = c.rnd(0, 1) < 0.5;
    const bumps = [[c.rnd(0.12, 0.42), c.rnd(0.12, 0.42), -1.1, 0.4], [c.rnd(-0.75, -0.55), c.rnd(-0.2, 0), 0.95, 0.34], [c.rnd(-0.2, 0), c.rnd(-0.8, -0.6), 0.6, 0.28]].map((b) => (sw ? [b[1], b[0], b[2], b[3]] : b));
    const h = (u, v) => { let z = 0.16 * (u * u + v * v); for (const b of bumps) z += b[2] * Math.exp(-((u - b[0]) * (u - b[0]) + (v - b[1]) * (v - b[1])) / (2 * b[3] * b[3])); return z; };
    const P = (u, v) => [200 + (u - v) * AX, YC + (u + v) * BY - h(u, v) * HS];
    const mesh = c.el("g", { fill: "none", "stroke-linecap": "round" }), runs = c.el("g", { fill: "none", "stroke-linecap": "round" }), stalks = c.el("g", { fill: "none", "stroke-linecap": "round" }), layer = c.el("g");
    for (let i = 0; i <= N; i++) { const a = -1 + 2 * i / N; [0, 1].forEach((fam) => { const pts = []; for (let q = 0; q <= 28; q++) { const b = -1 + q / 14; pts.push(fam ? P(b, a) : P(a, b)); }
      c.draw(c.el("path", { d: smooth(pts), stroke: fam ? mix(c3, c2, i / N) : mix(c1, c2, i / N), "stroke-width": i % N ? 1.05 : 1.6, opacity: f(0.4 + 0.5 * i / N) }, mesh), 1300, 100 + i * 70 + fam * 250, "ease-in-out"); }); }
    // their things in two rows over the surface; the words of each row keep clear of each other
    const order = { 3: [0, 2, 1], 4: [0, 2, 1, 3], 5: [0, 2, 4, 3, 1], 6: [0, 2, 4, 5, 1, 3] }[m], size = [0, 112, 84, 66, 58, 52, 50][m], hi = [0, 0, 0, 64, 58, 54, 52][m], lo = [0, 0, 0, 154, 142, 132, 128][m];
    const at = (i) => { if (m === 1) return [200, 98]; if (m === 2) return [[122, 84], [284, 116]][i]; const col = order.indexOf(i); return [400 / m * (col + 0.5), col % 2 ? lo : hi]; };
    const stalk = (i, word, col, delay) => { const [x, y] = at(i), d = (x - 200) / AX, lim = Math.max(0, 1.94 - Math.abs(d)), s = Math.max(-lim, Math.min(lim, c.rnd(-0.5, 0.5))), q = P((d + s) / 2, (s - d) / 2);
      c.fade(c.el("path", { d: `M${f(x)} ${f(y + size / 2 + (word ? 20 : 6))}V${f(q[1] - 4)}`, stroke: c.fg, "stroke-dasharray": "1.5 5", opacity: 0.5 }, stalks), 700, delay, 0.5);
      c.fade(c.el("circle", { cx: f(q[0]), cy: f(q[1]), r: 3, stroke: col, "stroke-width": 1.4, fill: c.theme.bg }, stalks), 500, delay + 300); };
    its.forEach((it, i) => { stalk(i, it.w, c.pal[i % 3], 900 + i * 240); thing(c, layer, it, at(i)[0], at(i)[1], size, 500 + i * 240); });
    under(c, layer, its, at, size, m <= 3 ? 186 : 150, 1100);
    c.daily.forEach((d, i) => { stalk(n + i, d.word, c.accent, 2900 + i * 900); arrive(c, layer, d, at(n + i)[0], at(n + i)[1], size - 8, i, {}); });
    // descent: a point starts on the far rim and rolls, with some momentum, down into the well
    const descend = () => { let u = -0.86, v = c.rnd(-0.86, 0.3), du = 0, dv = 0; if (c.rnd(0, 1) < 0.5) { u = v; v = -0.86; } const pts = [P(u, v)];
      for (let q = 0; q < 110; q++) { const gu = (h(u + 0.02, v) - h(u - 0.02, v)) / 0.04, gv = (h(u, v + 0.02) - h(u, v - 0.02)) / 0.04; du = 0.86 * du - 0.011 * gu; dv = 0.86 * dv - 0.011 * gv;
        u = Math.max(-0.97, Math.min(0.97, u + du)); v = Math.max(-0.97, Math.min(0.97, v + dv)); if (q % 2) pts.push(P(u, v)); if (q > 30 && Math.hypot(du, dv) < 0.003) break; }
      return smooth(pts); };
    const R = [], spawn = (born, i) => { const col = i ? c1 : c.fg, e = c.el("path", { d: descend(), stroke: col, "stroke-width": i ? 1.4 : 1.9, pathLength: 1, opacity: 0 }, runs), b = c.el("circle", { r: i ? 3.2 : 4.2, fill: col, opacity: 0 }, runs);
      e.style.strokeDasharray = "1 1.1"; let L = 300; try { L = e.getTotalLength(); } catch (err) {} R[i] = { e, b, L, born }; };
    spawn(c.loop ? 1700 : -9000, 0); spawn(c.loop ? 4300 : -9000, 1);
    c.frame((now) => R.forEach((r, i) => { const t = c.loop ? now - r.born : 4000, k = Math.max(0, Math.min(1, t / 3400)), kk = 1 - Math.pow(1 - k, 2.2), pt = r.e.getPointAtLength(kk * r.L), o = t < 0 ? 0 : t > 5600 ? Math.max(0, 1 - (t - 5600) / 600) : 1;
      r.e.style.strokeDashoffset = (1.03 * (1 - kk)).toFixed(3); r.e.setAttribute("opacity", f(o * 0.95)); r.b.setAttribute("opacity", f(o)); r.b.setAttribute("cx", f(pt.x)); r.b.setAttribute("cy", f(pt.y));
      if (c.loop && t > 6300) { r.e.remove(); r.b.remove(); spawn(now + 300, i); } }), 30);
  };

  // traces — a board: their things are the parts, joined by bundles of fine parallel traces that turn at 45°, signals running along them
  TEMPLATES.traces = (c) => {
    const its = things(c, 6), n = its.length, m = n + c.daily.length, fx = c.rnd(0, 1) < 0.5, size = [0, 112, 84, 70, 60, 50, 44][m];
    const pos = m === 1 ? [[200, 184]] : Array.from({ length: m }, (_, i) => [(i % 2 ? !fx : fx) ? 288 : 112, m === 2 ? 122 + i * 150 : 62 + i * (272 / (m - 1))]);
    const g = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-width": 1.15 }), sig = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), layer = c.el("g"), all = [], pad = size / 2 + 7;
    const line = (d, col, delay, ends) => { const e = c.el("path", { d, stroke: col, opacity: 0.85 }, g); c.draw(e, 1000, delay, "ease-in-out"); all.push(d);
      (ends || []).forEach(([x, y], q) => c.fade(c.el("circle", { cx: f(x), cy: f(y), r: 2.1, fill: c.theme.bg, stroke: col, "stroke-width": 1.2 }, g), 300, delay + q * 900)); };
    // a bundle from the inner side of one part, across, round a 45° corner and down into the top of the next (or off the lower edge)
    const bus = (i, to, col, delay) => { const [xi, yi] = pos[i], dir = to[0] > xi ? 1 : -1;
      [-7.5, -2.5, 2.5, 7.5].forEach((o, q) => { const cx = to[0] - dir * o, ch = 12 - 0.586 * o, x0 = xi + dir * pad; line(`M${f(x0)} ${f(yi + o)}H${f(cx - dir * ch)}L${f(cx)} ${f(yi + o + ch)}V${f(to[1])}`, col, delay + q * 70, to[2] ? [[x0, yi + o]] : [[x0, yi + o], [cx, to[1]]]); }); };
    // three traces from the outer side to the page edge, with one jog
    const out = (i, dir, col, delay, offs, jg) => { const [xi, yi] = pos[i], jog = jg || (i % 2 ? -1 : 1), edge = dir < 0 ? c.x0 - 12 : c.x1 + 12;
      (offs || [-5, 0, 5]).forEach((o, q) => { const x0 = xi + dir * pad, a = xi + dir * (pad + 16) - jog * dir * 0.414 * o; line(`M${f(x0)} ${f(yi + o)}H${f(a)}L${f(a + dir * 16)} ${f(yi + o + jog * 16)}H${f(edge)}`, col, delay + q * 70, [[x0, yi + o]]); }); };
    pos.slice(0, n).forEach(([x, y], i) => { const col = c.pal[i % 3], col2 = c.pal[(i + 2) % 3], inner = x < 200 ? 1 : -1;
      if (m === 1) { out(i, -1, c.pal[1], 500, [-10, -5, 0, 5, 10], 1); out(i, 1, c.pal[2], 700, [-10, -5, 0, 5, 10], -1);
        const y0 = y + pad + (its[0].w ? 26 : 0); [-7.5, -2.5, 2.5, 7.5].forEach((o, q) => line(`M${f(x + o)} ${f(y0)}V${f(y0 + 34 + o * 0.414)}L${f(x + o + 40)} ${f(y0 + 74 + o * 0.414)}V${f(c.y1 + 12)}`, c.pal[0], 900 + q * 70, [[x + o, y0]])); }
      else { out(i, -inner, col2, 500 + i * 200); if (i + 1 < n) bus(i, [pos[i + 1][0], pos[i + 1][1] - pad], col, 700 + i * 260); else if (!c.daily.length) bus(i, [400 - x, c.y1 + 12, 1], col, 700 + i * 260); }
      if (!i) [-7.5, -2.5, 2.5, 7.5].forEach((o, q) => line(`M${f(x + o)} ${f(c.y0 - 12)}V${f(y - pad)}`, c.pal[2], 200 + q * 70, [[x + o, y - pad]])); });
    its.forEach((it, i) => thing(c, layer, it, pos[i][0], pos[i][1], size, 600 + i * 240));
    under(c, layer, its, (i) => pos[i], size, 190, 1200);
    c.daily.forEach((d, i) => arrive(c, layer, d, pos[n + i][0], pos[n + i][1], size - 6, i, {}));
    c.after(2400, () => c.every(480, () => { const d = c.pick(all), back = c.rnd(0, 1) < 0.4, e = c.el("path", { d, stroke: c.fg, "stroke-width": 2.2, pathLength: 1 }, sig); e.style.strokeDasharray = ".07 1.2";
      e.animate([{ strokeDashoffset: back ? -1 : 0.07 }, { strokeDashoffset: back ? 0.07 : -1 }], { duration: 1500, easing: "ease-in-out", fill: "forwards" }).onfinish = () => e.remove(); }));
  };

  // align — a field of small needles, each pointing its own way; a front crosses the page and they fall into line; their things stand in clearings
  TEMPLATES.align = (c) => {
    const [c1, c2, c3] = c.pal, its = things(c, 6), n = its.length, m = n + c.daily.length, sl = slots(c, m), rho = sl.size * 0.6 + 6, sp = c.card ? 29 : 27, g = c.el("g", { fill: "none", "stroke-linecap": "round" }), layer = c.el("g"), nd = [];
    for (let y = 200 - Math.ceil((200 - c.y0) / (sp * 0.87)) * sp * 0.87, r = 0; y < c.y1 + sp; y += sp * 0.87, r++) for (let x = 200 - Math.ceil((200 - c.x0) / sp) * sp + (r % 2 ? sp / 2 : 0); x < c.x1 + sp; x += sp) {
      const px = x + c.rnd(-2.5, 2.5), py = y + c.rnd(-2.5, 2.5), t = Math.max(0, Math.min(1, (py - c.y0) / (c.y1 - c.y0))), col = t < 0.5 ? mix(c1, c2, t * 2) : mix(c2, c3, t * 2 - 1), a0 = c.rnd(0, TAU), j = c.rnd(-1, 1);
      let near = 1; sl.pts.forEach(([sx, sy]) => { near = Math.min(near, (Math.hypot(px - sx, py - sy) - rho) / 14); });
      if (near <= 0.05) continue;
      const e = c.el("g", { stroke: col }, g); c.el("path", { d: "M-7 0H7", "stroke-width": 1.2 }, e); c.el("path", { d: "M3.6 0H7", "stroke-width": 2.7 }, e);
      nd.push({ e, x: px, y: py, a0, j, vis: near });
    }
    // the common direction is a slow wave, not a ruler; each new front brings a new one
    const flow = (a, ph) => (x, y) => a + 0.4 * Math.sin((x * Math.cos(a + 1.2) + y * Math.sin(a + 1.2)) / 105 + ph), R = Math.hypot(c.x1 - c.x0, c.y1 - c.y0) / 2, T = 5200, HOLD = 4200;
    let prev = null, next = flow(c.rnd(-0.9, 0.2), c.rnd(0, TAU)), psi = c.rnd(0, TAU), t0 = 500;
    if (!c.still) c.fade(g, 900, 0);
    c.frame((now) => {
      if (c.loop && now - t0 > T + HOLD) { prev = next; next = flow(c.rnd(0, TAU), c.rnd(0, TAU)); psi = c.rnd(0, TAU); t0 = now; }
      const F = c.loop ? -1.4 + 2.8 * Math.min(1, Math.max(0, (now - t0) / T)) : 0.62, cs = Math.cos(psi), sn = Math.sin(psi);
      for (const q of nd) { const e = io((F - ((q.x - 200) * cs + (q.y - 200) * sn) / R) / 0.4), from = prev ? prev(q.x, q.y) : q.a0 + 0.5 * Math.sin(now / 1300 + q.a0 * 5), to = next(q.x, q.y), d = (((to - from) % TAU) + TAU + Math.PI) % TAU - Math.PI;
        const a = Math.round((from + d * e + (prev ? (1 - Math.abs(2 * e - 1)) * q.j * 1.2 : 0)) * 573) / 10, o = f((prev ? 0.9 : 0.42 + 0.48 * e) * q.vis);
        if (a !== q.la) { q.la = a; q.e.setAttribute("transform", `translate(${f(q.x)} ${f(q.y)}) rotate(${a})`); } if (o !== q.lo) { q.lo = o; q.e.setAttribute("opacity", o); } } }, 24);
    its.forEach((it, i) => thing(c, layer, it, sl.pts[i][0], sl.pts[i][1], sl.size, 500 + i * 260));
    under(c, layer, its, (i) => sl.pts[i], sl.size, m <= 2 ? 200 : 176, 1100);
    c.daily.forEach((d, i) => arrive(c, layer, d, sl.pts[n + i][0], sl.pts[n + i][1], sl.size * 0.85, i, {}));
  };

  // cells — living tissue: the page divides into soft-walled cells that keep shifting against each other; their things are the nuclei of the large ones
  TEMPLATES.cells = (c) => {
    const its = things(c, 6), n = its.length, m = n + c.daily.length, sl = slots(c, m), g = c.el("g", { fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round" }), layer = c.el("g");
    const bx0 = c.x0 - 50, by0 = c.y0 - 50, bx1 = c.x1 + 50, by1 = c.y1 + 50, seeds = sl.pts.map(([x, y]) => ({ x, y: y + 7, fix: 1 })), need = sl.size + 32;
    for (let k = 0; k < 1400 && seeds.length < 80; k++) { const x = c.rnd(bx0, bx1), y = c.rnd(by0, by1); if (seeds.every((s) => Math.hypot(s.x - x, s.y - y) > (s.fix ? need : 55))) seeds.push({ x, y, px: c.rnd(0, TAU), py: c.rnd(0, TAU) }); }
    // a cell = the part of the page nearer to its seed than to any other (cut by each neighbour in turn), drawn a little inside its border, corners rounded
    const cell = (i, S) => { let poly = [[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]]; const a = S[i];
      for (let j = 0; j < S.length && poly.length; j++) { if (j === i) continue; const b = S[j], dx = b[0] - a[0], dy = b[1] - a[1]; if (dx * dx + dy * dy > 78400) continue; const k = (dx * (a[0] + b[0]) + dy * (a[1] + b[1])) / 2, out = [];
        for (let q = 0; q < poly.length; q++) { const u = poly[q], v = poly[(q + 1) % poly.length], su = dx * u[0] + dy * u[1] - k, sv = dx * v[0] + dy * v[1] - k; if (su <= 0) out.push(u); if ((su < 0) !== (sv < 0) && su !== sv) { const t = su / (su - sv); out.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]); } }
        poly = out; }
      return poly; };
    const soft = (poly, inset) => { const L = poly.length; if (L < 3) return ""; let gx = 0, gy = 0, r = 0; poly.forEach((p) => { gx += p[0] / L; gy += p[1] / L; }); poly.forEach((p) => { r += Math.hypot(p[0] - gx, p[1] - gy) / L; });
      const k = Math.max(0.5, 1 - inset / (r || 1)), Q = poly.map((p) => [gx + (p[0] - gx) * k, gy + (p[1] - gy) * k]), md = (a, b) => `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`; let d = "M" + md(Q[L - 1], Q[0]);
      for (let i = 0; i < L; i++) d += `Q${f(Q[i][0])} ${f(Q[i][1])} ${md(Q[i], Q[(i + 1) % L])}`; return d + "Z"; };
    seeds.forEach((s, i) => { const col = s.fix ? (i < n ? c.pal[i % 3] : c.accent) : c.pal[i % 3], e = c.el("g", { stroke: col }, g); s.wall = c.el("path", { "stroke-width": s.fix ? 1.6 : 1.2, opacity: s.fix ? 0.95 : 0.75, fill: col, "fill-opacity": s.fix ? 0.07 : 0.035 }, e);
      if (s.fix) s.inner = c.el("path", { "stroke-width": 1, "stroke-dasharray": "1.5 5", opacity: 0.6 }, e);
      else { s.nuc = c.el("ellipse", { rx: f(c.rnd(4.5, 8)), ry: f(c.rnd(3.2, 5.5)), "stroke-width": 1, opacity: 0.6 }, e); s.rot = f(c.rnd(0, 180)); s.dot = c.el("circle", { r: 1.3, fill: col, stroke: "none", opacity: 0.7 }, e); }
      c.fade(e, 700, 150 + Math.hypot(s.x - 200, s.y - 200) * 3.2); });
    c.frame((now) => { const S = seeds.map((s) => (s.fix ? [s.x, s.y] : [s.x + 6 * Math.sin(now / 2600 + s.px), s.y + 6 * Math.cos(now / 3100 + s.py)]));
      seeds.forEach((s, i) => { const poly = cell(i, S); s.wall.setAttribute("d", soft(poly, 4.5)); if (s.inner) s.inner.setAttribute("d", soft(poly, 10));
        if (s.nuc) { s.nuc.setAttribute("transform", `translate(${f(S[i][0])} ${f(S[i][1])}) rotate(${s.rot})`); s.dot.setAttribute("cx", f(S[i][0] + 1.5)); s.dot.setAttribute("cy", f(S[i][1] - 0.5)); } }); }, 14);
    c.every(1300, () => { const s = c.pick(seeds); if (s.fix) return; s.wall.animate([{ strokeWidth: 1.2, opacity: 0.75 }, { strokeWidth: 2.6, opacity: 1 }, { strokeWidth: 1.2, opacity: 0.75 }], { duration: 1500, easing: "ease-in-out" }); });
    its.forEach((it, i) => thing(c, layer, it, sl.pts[i][0], sl.pts[i][1], sl.size, 600 + i * 260));
    under(c, layer, its, (i) => sl.pts[i], sl.size, m <= 2 ? 200 : 176, 1200);
    c.daily.forEach((d, i) => arrive(c, layer, d, sl.pts[n + i][0], sl.pts[n + i][1], sl.size * 0.85, i, {}));
  };

  /* ---------- node: the same person at ~64 px — motif and palette, drawn in once ---------- */
  function nodeScene(c) {
    const [c1, c2, c3] = c.pal, t = c.spec.template, W = 8, id = c.props[0], bgG = c.el("g", { fill: "none", "stroke-linecap": "round" });
    const P = (size, cols, echo) => prop(c, c.svg, id, 200, 200, size, { colors: cols || [c1, c2, c3], echo: echo == null ? 1 : echo, width: W, dur: 1300, delay: 250, spread: 2.4 });
    const d = (e, i) => c.draw(e, 900, (i || 0) * 60);
    if (c.theme.bg !== "#000000") c.el("circle", { cx: 200, cy: 200, r: 198, fill: c.theme.bg }, bgG);
    if (c.theme.bg2) c.el("circle", { cx: 200, cy: 200, r: 150, fill: c.theme.bg2 }, bgG);
    if (t === "script") { P(236, [c.fg, c.spec.bg ? c1 : c2, c2]); }
    else if (t === "bloom") { for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, pts = []; for (let q = 0; q <= 6; q++) { const u = q / 6, r = 128 + u * 62, o = Math.sin(u * 7 + i) * 9 * u; pts.push([200 + r * Math.cos(a) - o * Math.sin(a), 200 + r * Math.sin(a) + o * Math.cos(a)]); } d(c.el("path", { d: smooth(pts), stroke: i % 2 ? c2 : c3, "stroke-width": W * 0.7 }, bgG), i); } P(196); }
    else if (t === "stars") { const a0 = c.rnd(0, TAU), pts = [0, 1, 2, 3].map((i) => { const a = a0 + i * 1.5 + c.rnd(-0.3, 0.3); return [200 + 168 * Math.cos(a), 200 + 168 * Math.sin(a)]; }); d(c.el("path", { d: "M" + pts.map((p) => f(p[0]) + " " + f(p[1])).join("L"), stroke: c.fg, "stroke-opacity": 0.45, "stroke-width": W * 0.4 }, bgG)); pts.forEach((p, i) => c.el("path", { d: starD(p[0], p[1], 22), fill: [c2, c3, c.fg, c2][i] }, bgG)); P(210); }
    else if (t === "form") { for (let i = 0; i < 70; i++) { const y = 1 - 2 * (i + 0.5) / 70, r = Math.sqrt(1 - y * y), a = i * 2.39996, z = r * Math.sin(a); c.el("circle", { cx: f(200 + 182 * r * Math.cos(a)), cy: f(200 + 182 * y), r: f(4 + 3.5 * (z + 1) / 2), fill: i % 3 ? c2 : c3, opacity: f(0.25 + 0.6 * (z + 1) / 2) }, bgG); } P(200); }
    else if (t === "thread") { d(c.el("path", { d: smooth([[-10, 250], [70, 330], [200, 338], [330, 322], [410, 220]]), stroke: c2, "stroke-width": W * 0.7 }, bgG)); d(c.el("path", { d: smooth([[-10, 120], [80, 60], [200, 48], [320, 70], [410, 150]]), stroke: c3, "stroke-width": W * 0.45, opacity: 0.7 }, bgG), 2); P(238); }
    else if (t === "tide") { for (let j = 0; j < 7; j++) { const y0 = 40 + j * 53.3, pts = []; for (let q = 0; q <= 12; q++) { const x = q * 34 - 4, dy = y0 - 200, dx = (x - 200) / 130; pts.push([x, y0 + (dy < 0 ? -1 : 1) * 104 * Math.exp(-Math.abs(dy) / 112) * Math.exp(-dx * dx / 2)]); } d(c.el("path", { d: smooth(pts), stroke: mix(c2, c3, j / 6), "stroke-width": W * 0.62, opacity: 0.9 }, bgG), j); } P(170); }
    else if (t === "planet") { const tl = c.rnd(-30, 30); [[186, 78, c2], [140, 58, c3]].forEach(([rx, ry, col], i) => d(c.el("ellipse", { cx: 200, cy: 200, rx, ry: ry + 30, transform: `rotate(${f(tl + i * 50)} 200 200)`, stroke: col, "stroke-width": W * 0.62, opacity: 0.9 }, bgG), i * 3)); P(196); }
    else if (t === "spiro") { const pq = c.pick([[5, 3], [7, 3], [8, 3], [7, 2]]), n = 220, pts = []; for (let i = 0; i < n; i++) { const tt = i / n * TAU * pq[1]; pts.push([200 + 139 * Math.cos(tt) + 50 * Math.cos((pq[0] - pq[1]) / pq[1] * tt), 200 + 139 * Math.sin(tt) - 50 * Math.sin((pq[0] - pq[1]) / pq[1] * tt)]); } c.draw(c.el("path", { d: smooth(pts, true), stroke: c2, "stroke-width": W * 0.5, opacity: 0.9 }, bgG), 1600, 0); P(150); }
    else if (t === "line") { P(330, null, 2); }
    else if (t === "print") { const fill = contrast(pal3(c.spec)[0], c.theme.bg) < 1.3 ? c1 : pal3(c.spec)[0], ink = [c.fg, c.theme.bg, "#111111", "#ffffff"].sort((a, b) => contrast(b, fill) - contrast(a, fill))[0];
      c.el("path", { d: smooth(Array.from({ length: 7 }, (_, i) => { const a = i / 7 * TAU, r = c.rnd(138, 172); return [200 + r * Math.cos(a), 200 + r * Math.sin(a)]; }), true), fill }, bgG); P(214, [ink, c2, c2], 0); }
    else if (t === "mobile") { d(c.el("path", { d: "M40 96Q200 30 360 96M200 0V62", stroke: c2, "stroke-width": W * 0.7 }, bgG)); P(232); }
    else if (t === "ripple") { [120, 156, 190].forEach((r, i) => d(c.el("circle", { cx: 200, cy: 200, r, stroke: i % 2 ? c3 : c2, "stroke-width": W * 0.5, opacity: 0.9 - i * 0.25 }, bgG), i * 3)); P(170); }
    else if (t === "dots") { for (let y = 30; y < 400; y += 48) for (let x = 30 + ((y / 48 | 0) % 2) * 24; x < 400; x += 48) { const q = Math.hypot(x - 200, y - 200); if (q > 104 && q < 196) c.el("circle", { cx: x, cy: y, r: f(5 + 5 * Math.sin(q / 30 + x)), fill: mix(c2, c3, y / 400) }, bgG); } P(180); }
    else if (t === "bands" || t === "poster") { [70, 330].forEach((y, i) => d(c.el("path", { d: "M-10 " + (y + (t === "bands" ? 16 : 0)) + "L410 " + (y - (t === "bands" ? 16 : 0)), stroke: i ? c3 : c2, "stroke-width": t === "poster" ? W * 1.6 : W * 0.8 }, bgG), i * 3)); P(212); }
    else if (t === "boil") { P(300, null, 2); }
    else if (t === "horizon") { c.el("circle", { cx: 286, cy: 110, r: 54, fill: c2 }, bgG); d(c.el("path", { d: smooth([[-10, 300], [90, 262], [200, 306], [310, 268], [410, 300]]), stroke: c3, "stroke-width": W * 0.7 }, bgG)); P(200); }
    else if (t === "radar") { [110, 182].forEach((r, i) => d(c.el("circle", { cx: 200, cy: 200, r, stroke: c.fg, "stroke-opacity": 0.4, "stroke-width": W * 0.4 }, bgG), i * 3)); d(c.el("path", { d: "M200 200L318 62", stroke: c2, "stroke-width": W * 0.8 }, bgG), 5); P(180); }
    else if (t === "branch") { d(c.el("path", { d: "M200 410C200 350 190 330 120 300M200 380C206 340 250 320 300 306", stroke: c2, "stroke-width": W * 0.7 }, bgG)); P(210); }
    else if (t === "metro") { d(c.el("path", { d: "M-10 96H110L220 206H410", stroke: c2, "stroke-width": W * 1.1, "stroke-linejoin": "round" }, bgG)); d(c.el("path", { d: "M96 410V330L170 256V-10", stroke: c3, "stroke-width": W * 1.1, "stroke-linejoin": "round" }, bgG), 3); P(190); }
    else if (t === "press") { d(c.el("path", { d: "M40 92H360", stroke: c.fg, "stroke-width": W * 1.1 }, bgG)); d(c.el("path", { d: "M70 112H330", stroke: c.fg, "stroke-width": W * 0.4 }, bgG), 2); d(c.el("path", { d: "M70 318H330", stroke: c2, "stroke-width": W * 0.5 }, bgG), 4); P(170); }
    else if (t === "fiesta") { const ex = c.spec.palette || []; c.el("circle", { cx: 200, cy: 168, r: 132, fill: hexOk(ex[3]) ? ex[3] : "#E8442A" }, bgG); c.el("path", { d: "M29 300Q200 262 371 300A198 198 0 0 1 29 300Z", fill: c.theme.low || c1 }, bgG); P(214, [hexOk(ex[4]) ? ex[4] : c.fg, c.theme.bg, c3]); }
    else if (t === "arcs") { d(c.el("path", { d: "M10 300A190 190 0 0 1 390 300", stroke: c2, "stroke-width": W * 0.62 }, bgG)); [[8, 104], [296, 392]].forEach(([a, b], i) => d(c.el("path", { d: `M${a} 300A48 48 0 0 1 ${b} 300`, stroke: c3, "stroke-width": W * 0.5 }, bgG), 3 + i * 2)); d(c.el("path", { d: "M-10 300H410", stroke: c.fg, "stroke-opacity": 0.4, "stroke-width": W * 0.35 }, bgG), 6); P(158); }
    else if (t === "grid") { d(c.el("path", { d: "M66 -10V410M334 -10V410M-10 66H410M-10 334H410", stroke: c.fg, "stroke-opacity": 0.35, "stroke-width": W * 0.35 }, bgG)); [[18, 18, c2], [342, 342, c3]].forEach(([x, y, col]) => c.el("rect", { x, y, width: 40, height: 40, rx: 8, fill: col, stroke: "none" }, bgG)); d(c.el("path", { d: "M36 410V364Q36 334 66 334", stroke: c2, "stroke-width": W * 0.7 }, bgG), 4); P(196); }
    else if (t === "reach") { d(c.el("path", { d: "M62 392L50 196L122 92", stroke: c2, "stroke-width": W * 1.1, "stroke-linejoin": "round" }, bgG)); [[62, 392], [50, 196]].forEach(([x, y]) => c.el("circle", { cx: x, cy: y, r: 13, fill: c3, stroke: "none" }, bgG)); d(c.el("path", { d: "M104 76L134 70L146 100", stroke: c.fg, "stroke-width": W * 0.6, "stroke-linejoin": "round" }, bgG), 5); P(188); }
    else if (t === "prism") { [[410, 78, c1], [410, 200, c2], [410, 326, c3]].forEach(([x, y, col], i) => d(c.el("path", { d: `M92 204L${x} ${y}`, stroke: col, "stroke-width": W * 0.55 }, bgG), 2 + i * 2)); d(c.el("path", { d: "M-10 236L64 210", stroke: c.fg, "stroke-width": W * 0.7 }, bgG)); d(c.el("path", { d: "M74 164L112 236H36Z", stroke: c.fg, "stroke-width": W * 0.5, "stroke-linejoin": "round", fill: c.theme.bg }, bgG), 1); P(170); }
    else if (t === "surface") { d(c.el("path", { d: "M26 336L200 286L374 336L200 388Z", stroke: c2, "stroke-width": W * 0.6, "stroke-linejoin": "round" }, bgG)); d(c.el("path", { d: "M113 311L287 362M287 311L113 362", stroke: c3, "stroke-width": W * 0.45 }, bgG), 3); P(176); }
    else if (t === "traces") { d(c.el("path", { d: "M-10 82H44L70 108V410", stroke: c2, "stroke-width": W * 0.7, "stroke-linejoin": "round" }, bgG)); d(c.el("path", { d: "M-10 56H56L96 96V410", stroke: c3, "stroke-width": W * 0.7, "stroke-linejoin": "round" }, bgG), 2); d(c.el("path", { d: "M410 318H356L330 292V-10", stroke: c2, "stroke-width": W * 0.7, "stroke-linejoin": "round" }, bgG), 4); P(178); }
    else if (t === "align") { for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + 0.26, x = 200 + 166 * Math.cos(a), y = 200 + 166 * Math.sin(a); d(c.el("path", { d: `M${f(x - 19)} ${f(y + 11)}L${f(x + 19)} ${f(y - 11)}`, stroke: i % 2 ? c2 : c3, "stroke-width": W * 0.7 }, bgG), i); } P(184); }
    else if (t === "cells") { d(c.el("path", { d: smooth(Array.from({ length: 7 }, (_, i) => { const a = i / 7 * TAU, r = c.rnd(140, 162); return [200 + r * Math.cos(a), 200 + r * Math.sin(a)]; }), true), stroke: c2, "stroke-width": W * 0.6 }, bgG)); [[30, 56, 46], [372, 96, 40], [352, 356, 50], [44, 346, 38]].forEach(([x, y, r], i) => d(c.el("circle", { cx: x, cy: y, r, stroke: c3, "stroke-width": W * 0.45, opacity: 0.8 }, bgG), 2 + i)); P(170); }
    else { d(c.el("circle", { cx: 200, cy: 200, r: 184, stroke: c2, "stroke-width": W * 0.6, "stroke-dasharray": "34 26", transform: `rotate(${f(c.rnd(0, 360))} 200 200)` }, bgG)); P(238); }
    if (c.daily.length) c.el("path", { d: starD(338, 62, 46), fill: c.fg }, c.svg);
  }

  // life templates: scenes of one kind of life, drawn from members' own words
  // roots — the hometown they grew up in: a grown figure with a suitcase waving back down the road at the town's skyline (pagoda, dome, spire, windmill or lighthouse, chosen from their words), the childhood house and old tree, a child's kite, and the tree's roots running under the ground to their feet; the place name in script in the sky
  TEMPLATES.roots = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : hi, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12, u = Math.min(1.4, H / 400);
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, ease = "cubic-bezier(.2,.8,.2,1)";
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase(), guess = c.pick(["east", "dome", "alps", "gable", "coast"]);
    const region = /beijing|china|chinese|shanghai|shenzhen|guangzhou|chengdu|wuhan|hangzhou|nanjing|xi'?an|taiwan|taipei|hong kong|japan|tokyo|kyoto|osaka|korea|seoul|vietnam|hanoi|北京|中国|上海|日本/.test(said) ? "east"
      : /colombo|sri lanka|island|coast|beach|\bsea\b|harbou?r|\bport\b|\bbay\b|kerala|\bgoa\b|indonesia|jakarta|philippin|manila|singapore|malaysia|thailand|bangkok|brazil|\brio\b|lagos|ghana|caribbean|hawaii|sydney|australia|greece|portugal|lisbon/.test(said) ? "coast"
      : /switz|st\.? ?gallen|z[uü]rich|\bbern\b|geneva|austria|vienna|innsbruck|alps|tyrol|bavaria|munich|nepal|kathmandu|slovenia|mountain/.test(said) ? "alps"
      : /india|delhi|mumbai|hyderabad|bangalore|bengaluru|chennai|kolkata|pune|iran|tehran|isfahan|shiraz|tabriz|pakistan|lahore|karachi|bangladesh|dhaka|turkey|istanbul|egypt|cairo|arab|saudi|dubai|morocco|uzbek/.test(said) ? "dome"
      : /maastricht|netherlands|dutch|holland|amsterdam|rotterdam|utrecht|belgi|brussels|ghent|german|berlin|hamburg|denmark|copenhagen|poland|england|london|france|paris|czech|prague|sweden|europe/.test(said) ? "gable" : guess;
    const night = !light && c.rnd(0, 1) < 0.45, crown = c.int(0, 2), hair = c.int(0, 2);
    const groundC = mix(bg, c1, 0.3), soilC = mix(groundC, light ? c.fg : "#000000", 0.26), trunkC = mix(c1, ink, 0.25);
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const F = (parent, d, fill, a) => c.el("path", Object.assign({ d, fill }, a), parent);
    const R = (parent, x, y, w, h, fill) => c.el("rect", { x: f(x), y: f(y), width: f(w), height: f(h), fill }, parent);
    const pop = (g, x, y, delay) => { if (c.still) return; g.style.transformBox = "view-box"; g.style.transformOrigin = `${f(x)}px ${f(y)}px`;
      g.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 900, delay, fill: "both", easing: ease }); };
  
    // a line that draws on and stays alive: an offset colour copy draws and undraws, a lit segment runs along it
    const L = (parent, d, o) => {
      o = o || {}; const w = o.w || 2, at = o.at || 0, dur = o.dur || 1100;
      if (o.echo) { const p = S(parent, d, { stroke: o.echo, "stroke-width": f(w * 0.85), opacity: 0.9, transform: `translate(${f(w * 1.2)} ${f(w * 1.2)})` });
        if (c.loop) { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2";
          p.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: o.period || 6200, delay: at + 260, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
        else c.draw(p, dur, at + 120); }
      const m = S(parent, d, { stroke: o.col || ink, "stroke-width": f(w) }); c.draw(m, dur, at);
      if (o.run && c.loop) { const r = S(parent, d, { stroke: o.run, "stroke-width": f(w * 1.3), pathLength: 1 }); r.style.strokeDasharray = ".1 .9";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.runDur || 4600, delay: at + dur, iterations: Infinity }); c.fade(r, 500, at + dur); }
      return m;
    };
  
    // a roof in the manner of the place; x = left edge of the wall, top = top of the wall
    const roof = (x, top, w, rh, kind) => kind === "east" ? `M${f(x - w * 0.16)} ${f(top - rh * 0.25)}Q${f(x + w * 0.2)} ${f(top - rh * 0.1)} ${f(x + w * 0.34)} ${f(top - rh)}H${f(x + w * 0.66)}Q${f(x + w * 0.8)} ${f(top - rh * 0.1)} ${f(x + w * 1.16)} ${f(top - rh * 0.25)}L${f(x + w * 1.06)} ${f(top + 1)}H${f(x - w * 0.06)}Z`
      : kind === "dome" ? `M${f(x - 2)} ${f(top + 1)}V${f(top - rh * 0.22)}H${f(x + w * 0.22)}A${f(w * 0.28)} ${f(rh * 0.8)} 0 0 1 ${f(x + w * 0.78)} ${f(top - rh * 0.22)}H${f(x + w + 2)}V${f(top + 1)}Z`
      : kind === "gable" ? `M${f(x)} ${f(top + 1)}V${f(top - rh * 0.4)}H${f(x + w * 0.2)}V${f(top - rh * 0.7)}H${f(x + w * 0.35)}V${f(top - rh)}H${f(x + w * 0.65)}V${f(top - rh * 0.7)}H${f(x + w * 0.8)}V${f(top - rh * 0.4)}H${f(x + w)}V${f(top + 1)}Z`
      : kind === "coast" ? `M${f(x - w * 0.08)} ${f(top + 1)}L${f(x + w * 0.25)} ${f(top - rh)}H${f(x + w * 0.75)}L${f(x + w * 1.08)} ${f(top + 1)}Z`
      : `M${f(x - w * 0.1)} ${f(top + 1)}L${f(x + w / 2)} ${f(top - rh)}L${f(x + w * 1.1)} ${f(top + 1)}Z`;
  
    /* the house they grew up in: flat wall and roof, a lit window, lines drawn over */
    const home = (parent, x, y, k, at, lw) => {
      const wrap = c.el("g", {}, parent), g = c.el("g", { transform: `translate(${f(x)} ${f(y)}) scale(${(dir * k).toFixed(3)} ${k.toFixed(3)})` }, wrap), w = lw / k, rd = roof(-40, -46, 80, 28, region);
      if (region !== "dome") F(g, "M18 -56h9v-25h-9Z", trunkC);
      F(g, "M-40 0V-46H40V0Z", paper); F(g, rd, c1);
      F(g, "M-27 0V-21a8.5 8.5 0 0 1 17 0V0Z", c3);
      const win = c.el("rect", { x: 8, y: -35, width: 21, height: 19, fill: sunC }, g);
      if (c.loop) win.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 1700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      c.draw(S(g, rd, { stroke: c2, "stroke-width": f(w * 0.85), transform: `translate(${f(1.6 * w)} ${f(-1.4 * w)})`, opacity: 0.9 }), 900, at + 500);
      c.draw(S(g, "M-40 0V-46M40 -46V0M-46 0H46", { stroke: ink, "stroke-width": f(w) }), 800, at + 300);
      c.draw(S(g, rd, { stroke: ink, "stroke-width": f(w) }), 900, at + 400);
      c.draw(S(g, "M18.5 -35v19M8 -25.5h21M8 -35h21v19h-21ZM-13.5 -11h.1", { stroke: ink, "stroke-width": f(w * 0.75) }), 700, at + 800);
      pop(wrap, x, y, at);
      return wrap;
    };
  
    /* the old tree beside it */
    const tree = (parent, x, y, k, at, lw) => {
      const wrap = c.el("g", {}, parent), g = c.el("g", { transform: `translate(${f(x)} ${f(y)}) scale(${k.toFixed(3)})` }, wrap), w = lw / k;
      F(g, "M-9 1Q-5 -3 -5 -20C-4 -36 -4 -46 -5 -60H5C4 -46 4 -36 5 -20Q5 -3 9 1Q0 4 -9 1Z", trunkC);
      const cr = c.el("g", {}, g), blobs = crown === 0 ? [[0, -88, 32, 30], [-23, -72, 22, 20], [23, -70, 22, 20]] : crown === 1 ? [[0, -92, 25, 44]] : [[0, -70, 40, 20], [0, -90, 30, 18], [0, -107, 18, 13]];
      blobs.forEach(([bx, by, rx, ry]) => c.el("ellipse", { cx: bx, cy: by, rx, ry, fill: c2 }, cr));
      blobs.forEach(([bx, by, rx, ry], i) => {
        c.draw(S(cr, `M${f(bx + rx * 0.2)} ${f(by - ry - 2.5)}Q${f(bx + rx + 2)} ${f(by - ry - 1)} ${f(bx + rx + 3)} ${f(by + ry * 0.2)}`, { stroke: c3, "stroke-width": f(w * 0.85) }), 800, at + 600 + i * 120);
        c.draw(S(cr, `M${f(bx - rx * 0.72)} ${f(by - ry * 0.15)}Q${f(bx - rx * 0.55)} ${f(by - ry * 0.78)} ${f(bx - rx * 0.05)} ${f(by - ry * 0.8)}`, { stroke: ink, "stroke-width": f(w) }), 800, at + 500 + i * 120); });
      c.draw(S(g, "M-1 -12V-40M2 -22q3 -10 2 -22", { stroke: ink, "stroke-width": f(w * 0.7), opacity: 0.8 }), 700, at + 500);
      cr.style.transformBox = "fill-box"; cr.style.transformOrigin = "50% 100%";
      if (c.loop) cr.animate([{ transform: "rotate(-1.6deg)" }, { transform: "rotate(1.6deg)" }], { duration: 3800, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      pop(wrap, x, y, at);
      return wrap;
    };
  
    /* the roots: down from the trunk, then out under the ground; one of them ends in a small live point (under the figure) */
    const rootsAt = (parent, x, y, yTop, yBot, ends, lw, at, pulse) => {
      ends.forEach((ex2, i) => {
        const yd = yTop + (yBot - yTop) * (i === pulse ? 0.3 : c.rnd(0.2, 0.9)), o = (i - (ends.length - 1) / 2) * lw * 1.3, cl = (v) => Math.min(yBot - 2, Math.max(yTop + 4, v)), sg = ex2 < x ? -1 : 1;
        const p3 = [x + (ex2 - x) * 0.7, cl(yd + c.rnd(-5, 5))], pe = [ex2, cl(yd + (i === pulse ? 0 : c.rnd(-7, 7)))];
        const d = smooth([[x + o, y], [x + o * 1.6, yTop + 3], [x + (ex2 - x) * 0.35, yd], p3, pe]);
        L(parent, d, { w: lw, col: ink, echo: i % 2 ? c2 : c3, at: at + i * 160, dur: 1500, period: 6400 + i * 700, run: i === pulse ? hi : i % 2 ? c3 : c2, runDur: 3600 + i * 600 });
        c.draw(S(parent, `M${f(p3[0])} ${f(p3[1])}q${f(sg * 8 * lw / 1.8)} ${f(6 * lw / 1.8)} ${f(sg * 15 * lw / 1.8)} ${f(4 * lw / 1.8)}`, { stroke: ink, "stroke-width": f(lw * 0.6), opacity: 0.75 }), 600, at + 1300 + i * 160);
        if (i === pulse) { const dot = c.el("circle", { cx: f(pe[0]), cy: f(pe[1]), r: f(lw * 1.7), fill: hi }, parent); c.fade(dot, 500, at + 1700);
          const ring = c.el("circle", { cx: f(pe[0]), cy: f(pe[1]), r: f(lw * 3.4), fill: "none", stroke: hi, "stroke-width": f(lw * 0.6), opacity: 0.7 }, parent);
          if (c.loop) ring.animate([{ r: lw * 1.7, opacity: 0.9 }, { r: lw * 7, opacity: 0 }], { duration: 1900, delay: at + 1900, iterations: Infinity, easing: "ease-out" }); }
      });
    };
  
    /* node: house, tree and roots on the sun */
    if (c.node) { const g = c.el("g");
      c.el("circle", { cx: 206, cy: 168, r: 128, fill: sunC }, g);
      F(g, "M22 262H378Q372 366 200 384Q28 366 22 262Z", soilC);
      S(g, "M22 262H378", { stroke: c3, "stroke-width": 4 });
      rootsAt(g, 124, 262, 268, 332, [64, 110, 190, 262, 318], 3.6, 500, 3);
      home(g, 262, 262, 1.6, 200, 3.6); tree(g, 124, 262, 1.7, 350, 3.6);
      return; }
  
    const gh = H * 0.36, sh = H * 0.11, gy = B - gh, soilY = B - sh, gh2 = gh - sh;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const back = c.el("g"), farG = c.el("g"), townG = c.el("g"), groundG = c.el("g"), rootG = c.el("g"), homeG = c.el("g"), kidG = c.el("g"), figG = c.el("g"), wordsG = c.el("g"), fxG = c.el("g");
    R(back, X0, T - 4, X1 - X0, H + 8, bg);
  
    /* sun or moon behind the town, clouds, a few lights in the air */
    const sx = X(254), sr = Math.min(76, H * 0.14), sy = night ? gy - H * 0.22 : gy - H * (region === "alps" ? 0.13 : 0.05), disc = c.el("g", {}, back);
    if (night) { c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr * 0.5), fill: paper }, disc); c.el("circle", { cx: f(sx + dir * sr * 0.2), cy: f(sy - sr * 0.1), r: f(sr * 0.42), fill: bg }, disc); }
    else { c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr), fill: sunC }, disc);
      const ring = c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr + 9), fill: "none", stroke: c3, "stroke-width": 1.6, "stroke-dasharray": "2 8", "stroke-linecap": "round" }, disc);
      ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
      if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 50000, iterations: Infinity }); }
    pop(disc, sx, sy, 200);
    [[X(322), T + H * 0.37, 54], [X(368), T + H * 0.44, 38]].forEach(([x, y, w], i) => { const e = c.el("rect", { x: f(x - w / 2), y: f(y), width: w, height: f(9 * u), rx: f(4.5 * u), fill: mix(bg, paper, light ? 0.9 : 0.22) }, back);
      c.fade(e, 900, 900 + i * 300);
      if (c.loop) e.animate([{ transform: `translateX(${-14 * dir}px)` }, { transform: `translateX(${16 * dir}px)` }], { duration: 9000 + i * 4000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    for (let i = 0; i < (night ? 5 : 2); i++) sparkle(c, back, X(c.rnd(228, 388)), c.rnd(T + H * 0.3, T + H * 0.42), c.rnd(3, 5.5), [paper, c3, c2][i % 3]);
  
    /* the land behind: peaks, a desert range, soft hills, the sea or a low dike */
    const ridge = (lo, hi2, n, sharp, col, snow) => {
      const pts = []; for (let i = 0; i <= n; i++) pts.push([X0 + (X1 - X0) * i / n, gy - H * (i % 2 ? c.rnd(lo, hi2) : c.rnd(lo * 0.2, lo * 0.6))]);
      F(farG, (sharp ? "M" + pts.map((p) => f(p[0]) + " " + f(p[1])).join("L") : smooth(pts)) + `L${f(X1)} ${f(gy + 2)}L${f(X0)} ${f(gy + 2)}Z`, col);
      if (snow) pts.forEach((p, i) => { if (!(i % 2) || i === n) return; const l = (q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], pa = l(pts[i - 1], 0.28), pb = l(pts[i + 1], 0.28);
        F(farG, `M${f(p[0])} ${f(p[1])}L${f(pa[0])} ${f(pa[1])}L${f(p[0] - 2)} ${f((pa[1] + pb[1]) / 2 - 3)}L${f(pb[0])} ${f(pb[1])}Z`, paper, { opacity: 0.9 }); });
    };
    if (region === "alps") { ridge(0.14, 0.24, 8, true, mix(bg, c2, 0.4), true); ridge(0.05, 0.09, 10, false, mix(bg, c1, 0.35)); }
    else if (region === "dome") ridge(0.06, 0.12, 6, true, mix(bg, c3, 0.3));
    else if (region === "east") { ridge(0.08, 0.15, 6, false, mix(bg, c2, 0.3)); ridge(0.04, 0.08, 8, false, mix(bg, c3, 0.3)); }
    else if (region === "gable") ridge(0.015, 0.03, 10, false, mix(bg, c2, 0.3));
    else { const seaY = gy - H * 0.05; R(farG, X0, seaY, X1 - X0, H * 0.05 + 2, mix(bg, c2, 0.5));
      for (let i = 0; i < 3; i++) { const wv = S(farG, `M${f(X0 - 30)} ${f(seaY + 4 + i * H * 0.014)}H${f(X1 + 30)}`, { stroke: paper, "stroke-width": 1.2, "stroke-dasharray": `${14 + i * 6} ${20 + i * 5}`, opacity: 0.6 });
        if (c.loop) wv.animate([{ transform: "translateX(-14px)" }, { transform: "translateX(14px)" }], { duration: 3600 + i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); } }
    if (!c.still) farG.animate([{ transform: "translateY(30px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 1100, delay: 250, fill: "both", easing: ease });
  
    /* the town on the horizon: a row of its houses, windows lighting up, and its landmark */
    const town = c.el("g", {}, townG), bodyC = [mix(bg, c2, 0.55), mix(bg, c3, 0.5), mix(bg, c1, 0.6)], roofC = [c1, mix(c1, c2, 0.5)], lmC = mix(bg, c3, 0.7), lmD = c1, lmx = X(168), q = u;
    for (let x = X0 - 6, i = 0; x < X1; i++) { const w = c.rnd(24, 42) * (tall ? 1.15 : 1), h = c.rnd(16, 38) * u, rh = c.rnd(9, 16) * u, top = gy - h, nW = w > 32 ? 2 : 1;
      R(town, x, top, w, h + 2, bodyC[i % 3]); F(town, roof(x, top, w, rh, region), roofC[i % 2]);
      for (let j = 0; j < nW; j++) { if (c.rnd(0, 1) > (night ? 0.9 : 0.7)) continue; const e = R(town, x + w * (j + 1) / (nW + 1) - 2.5, top + h * 0.28, 5, Math.min(7, h * 0.4), night ? sunC : paper);
        c.fade(e, 500, 1900 + c.rnd(0, 2200));
        if (c.loop && c.rnd(0, 1) < 0.4) e.animate([{ opacity: 1 }, { opacity: 0.25 }], { duration: c.rnd(1800, 3600), delay: c.rnd(4500, 9000), direction: "alternate", iterations: Infinity }); }
      x += w + (region === "coast" ? c.rnd(4, 26) : c.rnd(-2, 6)); }
    const lm = c.el("g", {}, town);
    if (region === "east") { for (let j = 0; j < 4; j++) { const w = (46 - j * 8) * q, yy = gy - j * 17 * q; R(lm, lmx - w * 0.34, yy - 13 * q, w * 0.68, 13 * q + 2, lmC); F(lm, roof(lmx - w / 2, yy - 12 * q, w, 8 * q, "east"), lmD); }
      S(lm, `M${f(lmx)} ${f(gy - 71 * q)}V${f(gy - 84 * q)}`, { stroke: lmD, "stroke-width": 2 }); }
    else if (region === "dome") { [-38, 32].forEach((dx) => { R(lm, lmx + dx * q, gy - 58 * q, 6 * q, 58 * q + 2, lmC); c.el("circle", { cx: f(lmx + (dx + 3) * q), cy: f(gy - 60 * q), r: f(4.5 * q), fill: lmD }, lm); });
      R(lm, lmx - 26 * q, gy - 28 * q, 52 * q, 28 * q + 2, lmC);
      F(lm, `M${f(lmx - 20 * q)} ${f(gy - 27 * q)}C${f(lmx - 31 * q)} ${f(gy - 50 * q)} ${f(lmx - 8 * q)} ${f(gy - 58 * q)} ${f(lmx)} ${f(gy - 72 * q)}C${f(lmx + 8 * q)} ${f(gy - 58 * q)} ${f(lmx + 31 * q)} ${f(gy - 50 * q)} ${f(lmx + 20 * q)} ${f(gy - 27 * q)}Z`, lmD);
      F(lm, `M${f(lmx - 6 * q)} ${f(gy + 2)}V${f(gy - 12 * q)}a${f(6 * q)} ${f(6 * q)} 0 0 1 ${f(12 * q)} 0V${f(gy + 2)}Z`, mix(bg, c1, 0.5));
      S(lm, `M${f(lmx)} ${f(gy - 72 * q)}V${f(gy - 82 * q)}`, { stroke: lmD, "stroke-width": 1.8 }); }
    else if (region === "alps") { R(lm, lmx - 4 * q, gy - 22 * q, 40 * q, 22 * q + 2, lmC); F(lm, roof(lmx - 4 * q, gy - 22 * q, 40 * q, 12 * q, "alps"), lmD);
      R(lm, lmx - 16 * q, gy - 50 * q, 15 * q, 50 * q + 2, lmC); F(lm, `M${f(lmx - 17.5 * q)} ${f(gy - 50 * q)}L${f(lmx - 8.5 * q)} ${f(gy - 88 * q)}L${f(lmx + 0.5 * q)} ${f(gy - 50 * q)}Z`, lmD);
      c.el("circle", { cx: f(lmx - 8.5 * q), cy: f(gy - 40 * q), r: f(3.6 * q), fill: paper }, lm); }
    else if (region === "gable") { const cy = gy - 50 * q;
      F(lm, `M${f(lmx - 13 * q)} ${f(gy + 2)}L${f(lmx - 8 * q)} ${f(gy - 46 * q)}H${f(lmx + 8 * q)}L${f(lmx + 13 * q)} ${f(gy + 2)}Z`, lmC);
      F(lm, `M${f(lmx - 9 * q)} ${f(gy - 45 * q)}Q${f(lmx)} ${f(gy - 62 * q)} ${f(lmx + 9 * q)} ${f(gy - 45 * q)}Z`, lmD);
      const sails = c.el("g", {}, lm);
      for (let j = 0; j < 4; j++) S(sails, `M${f(lmx)} ${f(cy)}V${f(cy - 36 * q)}M${f(lmx)} ${f(cy - 10 * q)}h${f(7 * q)}V${f(cy - 36 * q)}h${f(-7 * q)}`, { stroke: ink, "stroke-width": 1.5, transform: `rotate(${20 + j * 90} ${f(lmx)} ${f(cy)})` });
      sails.style.transformBox = "view-box"; sails.style.transformOrigin = `${f(lmx)}px ${f(cy)}px`;
      if (c.loop) sails.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 14000, iterations: Infinity }); }
    else { const hw = (h) => (9 - 3 * h / 62) * q, band = (a, b) => `M${f(lmx - hw(a))} ${f(gy - a * q)}L${f(lmx - hw(b))} ${f(gy - b * q)}H${f(lmx + hw(b))}L${f(lmx + hw(a))} ${f(gy - a * q)}Z`;
      const beam = F(lm, `M${f(lmx)} ${f(gy - 67 * q)}L${f(lmx + dir * 170)} ${f(gy - 94 * q)}L${f(lmx + dir * 170)} ${f(gy - 52 * q)}Z`, paper, { opacity: 0.16 });
      beam.style.transformBox = "view-box"; beam.style.transformOrigin = `${f(lmx)}px ${f(gy - 67 * q)}px`;
      if (c.loop) beam.animate([{ transform: "rotate(-7deg)", opacity: 0.05 }, { transform: "rotate(7deg)", opacity: 0.3 }], { duration: 2800, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      F(lm, band(-1, 62), paper); F(lm, band(18, 29), c1); F(lm, band(41, 52), c1);
      R(lm, lmx - 5 * q, gy - 72 * q, 10 * q, 10 * q, sunC); F(lm, `M${f(lmx - 7 * q)} ${f(gy - 72 * q)}L${f(lmx)} ${f(gy - 82 * q)}L${f(lmx + 7 * q)} ${f(gy - 72 * q)}Z`, lmD);
      S(lm, `M${f(lmx - 8 * q)} ${f(gy - 62 * q)}H${f(lmx + 8 * q)}`, { stroke: lmD, "stroke-width": 2 });
      [X(34), X(96), X(338)].forEach((px, i) => { const h = c.rnd(34, 50) * q, ty = gy - h, pg = c.el("g", {}, town);
        S(pg, `M${f(px)} ${f(gy + 2)}Q${f(px + 5)} ${f(gy - h / 2)} ${f(px - 2)} ${f(ty)}`, { stroke: lmD, "stroke-width": 2.6 });
        [[-17, 5], [-12, -7], [1, -11], [13, -6], [17, 6]].forEach(([dx, dy]) => S(pg, `M${f(px - 2)} ${f(ty)}q${f(dx * q / 2)} ${f(-7 * q)} ${f(dx * q)} ${f(dy * q)}`, { stroke: mix(bg, c3, 0.85), "stroke-width": 2.2 }));
        pg.style.transformBox = "fill-box"; pg.style.transformOrigin = "50% 100%";
        if (c.loop) pg.animate([{ transform: "rotate(-2deg)" }, { transform: "rotate(2.5deg)" }], { duration: 3000 + i * 500, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }); }
    if (!c.still) townG.animate([{ transform: "translateY(44px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 1100, delay: 500, fill: "both", easing: ease });
  
    /* the ground, the road home, and the cut of soil under it all */
    const gr = c.el("g", {}, groundG), roadC = mix(groundC, paper, light ? 0.6 : 0.22);
    R(gr, X0, gy, X1 - X0, gh + 8, groundC);
    F(gr, `M${f(X(236))} ${f(soilY)}C${f(X(250))} ${f(soilY - gh2 * 0.5)} ${f(X(196))} ${f(gy + gh2 * 0.3)} ${f(X(212))} ${f(gy)}L${f(X(220))} ${f(gy)}C${f(X(214))} ${f(gy + gh2 * 0.3)} ${f(X(330))} ${f(soilY - gh2 * 0.5)} ${f(X(352))} ${f(soilY)}Z`, roadC);
    const mid = S(gr, `M${f(X(294))} ${f(soilY)}C${f(X(290))} ${f(soilY - gh2 * 0.5)} ${f(X(205))} ${f(gy + gh2 * 0.3)} ${f(X(216))} ${f(gy)}`, { stroke: paper, "stroke-width": 1.6, "stroke-dasharray": "7 9", opacity: 0.6 });
    if (c.loop) mid.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -32 }], { duration: 2600, iterations: Infinity });
    S(gr, `M${f(X0)} ${f(gy)}H${f(X1)}`, { stroke: c3, "stroke-width": 1.6 });
    for (let i = 0; i < 8; i++) { const gx = i < 5 ? X(c.rnd(8, 205)) : X(c.rnd(356, 394)), yy = c.rnd(gy + 8, soilY - 26); S(gr, `M${f(gx)} ${f(yy)}l-3 -6M${f(gx)} ${f(yy)}l.5 -7.5M${f(gx)} ${f(yy)}l4 -5.5`, { stroke: c3, "stroke-width": 1.2, opacity: 0.75 }); }
    R(gr, X0, soilY, X1 - X0, sh + 8, soilC);
    let sd = `M${f(X0 - 8)} ${f(soilY)}q10 -3 20 0`; for (let i = 1, n = Math.ceil((X1 - X0 + 16) / 20); i < n; i++) sd += "t20 0";
    S(gr, sd, { stroke: c3, "stroke-width": 1.4, opacity: 0.9 });
    if (!c.still) gr.animate([{ transform: `translateY(${f(gh + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* home, tree, and the roots that reach the figure's feet */
    const figX = X(288), figY = gy + gh2 * 0.8, tx = X(52), tb = gy + gh2 * 0.42, hx = X(122), hy = gy + gh2 * 0.35, hk = Math.min(1.5, H * 0.2 / 74), tk = Math.min(1.6, H * 0.34 / 120);
    rootsAt(rootG, tx, tb, soilY, B - 5, [X(-16), X(24), X(160), figX, X(416)], 1.8, 1500, 3);
    home(homeG, hx, hy, hk, 900, 1.8); tree(homeG, tx, tb, tk, 1100, 1.8);
    if (region !== "dome") { const cx0 = hx + dir * 22.5 * hk, cy0 = hy - 82 * hk;
      if (c.still) [[0, -8, 3.5], [-dir * 5, -20, 5]].forEach(([dx, dy, r]) => c.el("circle", { cx: f(cx0 + dx), cy: f(cy0 + dy), r, fill: "none", stroke: ink, "stroke-width": 1.2, opacity: 0.7 }, fxG));
      c.after(2600, () => c.every(1500, () => { const e = c.el("circle", { cx: f(cx0), cy: f(cy0 - 3), r: 3, fill: "none", stroke: ink, "stroke-width": 1.2 }, fxG);
        e.animate([{ transform: "translate(0px,0px)", r: 2.5, opacity: 0 }, { opacity: 0.8, offset: 0.2 }, { transform: `translate(${f(-dir * c.rnd(6, 16))}px,${f(-c.rnd(30, 44))}px)`, r: 7, opacity: 0 }], { duration: 3000, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); })); }
  
    /* a child out front with a kite, in line: the memory */
    const kx0 = X(118), ky0 = T + H * (w0 ? 0.345 : 0.2), chx = X(190), chy = gy + gh2 * 0.2, kq = u * 1.05, hand = [chx - dir * 7 * u, chy - 29 * u];
    const pt = (x, y) => `${f(chx + dir * x * u)} ${f(chy + y * u)}`;
    L(kidG, `M${pt(0, -22)}L${pt(0, -10)}L${pt(-4.5, 0)}M${pt(0, -10)}L${pt(4.5, 0)}M${pt(0, -20)}L${pt(-7, -29)}M${pt(0, -19)}L${pt(5, -13)}M${pt(4.2, -27)}A${f(4.2 * u)} ${f(4.2 * u)} 0 1 0 ${pt(-4.2, -27)}A${f(4.2 * u)} ${f(4.2 * u)} 0 1 0 ${pt(4.2, -27)}`, { w: 1.8, echo: c2, at: 2200, dur: 900, period: 5200 });
    const kite = c.el("g", {}, kidG), string = S(kite, "", { stroke: ink, "stroke-width": 1, opacity: 0.8 }), kiteIn = c.el("g", {}, kite);
    const tail = S(kiteIn, "", { stroke: sunC, "stroke-width": 1.6 });
    F(kiteIn, "M0 -15L-10 -1L0 17Z", c2); F(kiteIn, "M0 -15L10 -1L0 17Z", c3); S(kiteIn, "M0 -15V17M-10 -1H10", { stroke: ink, "stroke-width": 1 });
    c.fade(kite, 800, 2700);
  
    /* the figure on the road, back to us: suitcase down, one arm waving at the town, scarf in the wind */
    const k = Math.min(150, H * 0.3) / 105, coatD = mix(c3, light ? c.fg : bg, 0.25), skin = mix(paper, sunC, 0.25);
    const fgW = c.el("g", {}, figG), fg = c.el("g", { transform: `translate(${f(figX)} ${f(figY)}) scale(${(dir * k).toFixed(3)} ${k.toFixed(3)})` }, fgW);
    c.el("ellipse", { cx: -6, cy: 1, rx: 30, ry: 4.5, fill: mix(roadC, light ? c.fg : "#000000", 0.25) }, fg);
    F(fg, "M-34 -2V-25q0 -3 3 -3h14q3 0 3 3V-2Z", c1);
    S(fg, "M-29 -28v-7h10v7", { stroke: ink, "stroke-width": 1.6 }); S(fg, "M-30 -20h12M-30 -12h12", { stroke: mix(c1, bg, 0.45), "stroke-width": 1.4 });
    F(fg, "M-8 0L-7 -44H-0.5L-1.5 0ZM1.5 0L0.5 -44H7L8 0Z", ink);
    F(fg, "M-14 -40C-16 -60 -14 -76 -8 -81Q0 -85 8 -81C14 -76 16 -60 14 -40Z", c3);
    S(fg, "M0 -41V-58", { stroke: coatD, "stroke-width": 1.3 });
    S(fg, "M-11 -77Q-19 -60 -23 -40", { stroke: coatD, "stroke-width": 6 }); c.el("circle", { cx: -23.5, cy: -37, r: 3.2, fill: skin }, fg);
    const arm = c.el("g", {}, fg); S(arm, "M11 -77Q22 -86 21 -103", { stroke: coatD, "stroke-width": 6 }); c.el("circle", { cx: 21, cy: -107, r: 3.5, fill: skin }, arm);
    R(fg, -3, -88, 6, 8, skin);
    if (hair === 2) F(fg, "M-10 -97C-13 -86 -12 -78 -10 -72H10C12 -78 13 -86 10 -97Z", ink);
    c.el("circle", { cx: 0, cy: -95, r: 9.6, fill: ink }, fg);
    if (hair === 1) c.el("circle", { cx: 0, cy: -106.5, r: 4.4, fill: ink }, fg);
    const scarf = F(fg, "", sunC); F(fg, "M-8.5 -84.5Q0 -79 8.5 -84.5L8.5 -79.5Q0 -74 -8.5 -79.5Z", sunC);
    c.draw(S(fg, "M-14 -40C-16 -60 -14 -76 -8 -81M8 -81C14 -76 16 -60 14 -40", { stroke: c2, "stroke-width": f(1.5 / k), transform: "translate(1.6 -1.2)", opacity: 0.9 }), 900, 2400);
    if (!c.still) fgW.animate([{ transform: `translate(${f(dir * 16)}px,${f(46 * u)}px)`, opacity: 0 }, { transform: "translate(0px,0px)", opacity: 1 }], { duration: 1300, delay: 1300, fill: "both", easing: ease });
  
    c.frame((t) => {
      const kx = kx0 + Math.sin(t / 1900) * 10, ky = ky0 + Math.sin(t / 1300 + 1) * 6, a = Math.sin(t / 420), b = Math.cos(t / 510);
      kiteIn.setAttribute("transform", `translate(${f(kx)} ${f(ky)}) rotate(${f(-dir * 20 + Math.sin(t / 1100) * 7)}) scale(${kq.toFixed(3)})`);
      tail.setAttribute("d", smooth([[0, 17], [5 + a * 3, 27], [-3 + b * 4, 37], [4 + a * 4, 48]]));
      string.setAttribute("d", `M${f(hand[0])} ${f(hand[1])}Q${f((hand[0] + kx) / 2 + dir * 12)} ${f((hand[1] + ky) / 2 + 16 * u)} ${f(kx)} ${f(ky)}`);
      arm.setAttribute("transform", `rotate(${f(Math.sin(t / 330) * 9)} 11 -77)`);
      scarf.setAttribute("d", `M-6 -83Q-15 ${f(-86 + a * 2.5)} -25 ${f(-82 + b * 3)}L-24 ${f(-77 + b * 3)}Q-15 ${f(-80 + a * 2.5)} -6 -78Z`);
    }, 30);
  
    /* one small thing of theirs by the roadside */
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure|house|home|tree)$/.test(id)) : null;
    if (extra) { const sz = Math.min(44, H * 0.1); prop(c, fxG, extra, X(374), gy + gh2 * 0.36 - sz * 0.3, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2900, dur: 1200 }); }
  
    /* their words: the place in script in the sky, a line beneath it, a line on the grass by the road */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(54, H * 0.11), wy = T + H * 0.15;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const e = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(e, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.26, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(150), soilY - 9, { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 160 }); if (t) t.setAttribute("stroke", groundC); }
  };

  // flight — a traveller on the quay of their new shore with suitcase and scarf in the sea wind, the home skyline small across the ocean under a sun or moon, a plane flying the dotted route between the two; the new city in script on the sky
  TEMPLATES.flight = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, ink = c.fg, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : hi, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC";
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const wave = (x, y, n, a, b) => { let d = `M${f(x)} ${f(y)}q${f(a / 2)} ${f(-b)} ${f(a)} 0`; for (let j = 1; j < n; j++) d += `t${f(a)} 0`; return d; };
    const ease = "cubic-bezier(.2,.8,.2,1)";
    // the plane from above, nose along +x
    const plane = (parent, col) => { const g = c.el("g", {}, parent);
      c.el("path", { d: "M4 -2L-4 -14H-.5L8 -2ZM4 2L-4 14H-.5L8 2ZM-8 -2L-12.5 -7H-10L-5.5 -2ZM-8 2L-12.5 7H-10L-5.5 2Z", fill: c3, stroke: "none" }, g);
      c.el("path", { d: "M14 0Q14 -2.2 8 -2.6H-9Q-13 -2 -13 0Q-13 2 -9 2.6H8Q14 2.2 14 0Z", fill: col, stroke: "none" }, g); return g; };
    const bez = (A, Cq, E) => (u) => { const v = 1 - u, tx = 2 * v * (Cq[0] - A[0]) + 2 * u * (E[0] - Cq[0]), ty = 2 * v * (Cq[1] - A[1]) + 2 * u * (E[1] - Cq[1]);
      return [v * v * A[0] + 2 * v * u * Cq[0] + u * u * E[0], v * v * A[1] + 2 * v * u * Cq[1] + u * u * E[1], Math.atan2(ty, tx) * 180 / Math.PI]; };
  
    /* node: sun on the sea, the route and the plane */
    if (c.node) { const g = c.el("g", { fill: "none", "stroke-linecap": "round" });
      c.el("circle", { cx: 200, cy: 244, r: 112, fill: sunC }, g);
      c.el("rect", { x: 0, y: 252, width: 400, height: 148, fill: mix(bg, c2, 0.3) }, g);
      c.el("path", { d: "M0 252H400", stroke: c3, "stroke-width": 4 }, g);
      [0, 1, 2].forEach((i) => c.el("path", { d: wave(30 + i * 40, 292 + i * 36, 6 - i, 44 + i * 8, 9), stroke: [c3, ink, c2][i], "stroke-width": 4, opacity: 0.6 }, g));
      const A = [52, 250], Cq = [150, 20], E = [352, 118], Q = bez(A, Cq, E), p = Q(0.86);
      c.el("path", { d: `M${A[0]} ${A[1]}Q${Cq[0]} ${Cq[1]} ${E[0]} ${E[1]}`, stroke: ink, "stroke-width": 5, "stroke-dasharray": "1 15" }, g);
      c.el("circle", { cx: A[0], cy: A[1], r: 9, fill: ink }, g);
      plane(g, ink).setAttribute("transform", `translate(${f(p[0])} ${f(p[1])}) rotate(${f(p[2])}) scale(5)`);
      return; }
  
    const T = c.y0, B = c.y1, H = B - T, X0 = c.x0 - 12, X1 = c.x1 + 12, q = Math.min(H / 400, 1.3);
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const tod = c.int(0, 2), pose = c.int(0, 2), hair = c.int(0, 2), pack = c.rnd(0, 1) < 0.5, bags = c.int(0, 1), guess = c.int(0, 3);
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "", said = (" " + c.words.join(" ") + " ").toLowerCase();
    const sky = /china|xi'?an|shanghai|beijing|tsinghua|fudan|jiao ?tong|nanjing|zhejiang|tokyo|japan|kyoto|taiwan|taipei|korea|seoul|hong kong|中|日本|京|海/.test(said) ? 0
      : /ital|rome|milan|\buk\b|london|england|europe|paris|france|spain|german|dhaka|bangla|india|delhi|istanbul|tehran/.test(said) ? 1 : guess;
    const hy = T + H * 0.56, floorH = H * 0.17, gy = B - floorH, baseY = gy + floorH * 0.28;
    const seaC = mix(bg, c2, 0.3), pierC = mix(bg, c1, 0.3);
    const back = c.el("g"), discG = c.el("g"), seaG = c.el("g"), landW = c.el("g"), routeG = c.el("g", { fill: "none", "stroke-linecap": "round" }), pierG = c.el("g"), figG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
  
    /* the sky: flat bands warming toward the horizon, clouds going by */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
    const glow = tod === 2 ? c2 : sunC;
    c.el("rect", { x: f(X0), y: f(hy - H * 0.2), width: f(X1 - X0), height: f(H * 0.2), fill: mix(bg, glow, 0.09) }, back);
    c.el("rect", { x: f(X0), y: f(hy - H * 0.09), width: f(X1 - X0), height: f(H * 0.09), fill: mix(bg, glow, 0.2) }, back);
    for (let i = 0, n = tod === 2 ? 1 : 3; i < n; i++) { const k = c.rnd(0.9, 1.7) * q, cx = X(c.rnd(40, 360)), cy = c.rnd(T + H * 0.33, hy - H * 0.1);
      const cl = c.el("path", { d: "M-22 0a9 9 0 0 1 9 -9a12 12 0 0 1 22 -3a8 8 0 0 1 13 12Z", fill: mix(bg, c2, 0.22), transform: `translate(${f(cx)} ${f(cy)}) scale(${k.toFixed(2)})` }, c.el("g", {}, back)).parentNode;
      c.fade(cl, 900, 500 + i * 200);
      if (c.loop) cl.animate([{ transform: `translateX(${-22 * dir}px)` }, { transform: `translateX(${26 * dir}px)` }], { duration: 11000 + i * 4200, delay: -i * 2500, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
  
    /* sun low on the water, sun high, or a moon */
    const dcx = X(tod === 0 ? 124 : 60), dcy = tod === 0 ? hy - H * 0.015 : T + H * 0.37, dr = H * (tod === 0 ? 0.15 : tod === 1 ? 0.06 : 0.052), discC = tod === 2 ? (light ? c2 : paper) : sunC;
    c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr), fill: discC }, discG);
    if (tod === 2) c.el("circle", { cx: f(dcx + dir * dr * 0.45), cy: f(dcy - dr * 0.25), r: f(dr * 0.86), fill: bg }, discG);
    else if (tod === 1) { const ring = c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr + 8), fill: "none", stroke: sunC, "stroke-width": 1.8, "stroke-dasharray": "2 7", "stroke-linecap": "round" }, discG);
      ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
      if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 40000, iterations: Infinity }); }
    else c.draw(c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr - 8), fill: "none", stroke: c3, "stroke-width": 1.5, opacity: 0.9 }, discG), 1500, 900);
    discG.style.transformBox = "view-box"; discG.style.transformOrigin = `${f(dcx)}px ${f(dcy)}px`;
    if (!c.still) discG.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
    for (let i = 0, n = tod === 2 ? 5 : 2; i < n; i++) sparkle(c, back, X(c.rnd(20, 380)), c.rnd(T + H * 0.3, hy - H * 0.14), c.rnd(3, 5.5), [ink, c3, c2][i % 3]);
  
    /* the ocean: flat, running wave lines growing toward us, light broken on it under the disc */
    c.el("rect", { x: f(X0), y: f(hy), width: f(X1 - X0), height: f(B - hy + 8), fill: seaC }, seaG);
    c.el("path", { d: `M${f(X0)} ${f(hy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.5, fill: "none" }, seaG);
    for (let i = 0; i < 4; i++) { const bw = dr * (1.5 - i * 0.3) * (tod === 0 ? 1 : 1.6), r = c.el("rect", { x: f(dcx - bw / 2), y: f(hy + 34 + i * 12), width: f(bw), height: 3, rx: 1.5, fill: discC, opacity: 0.8 }, seaG);
      if (c.loop) r.animate([{ opacity: 0.25, transform: "translateX(-4px)" }, { opacity: 0.9, transform: "translateX(4px)" }], { duration: 1500 + i * 380, delay: -i * 500, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    for (let i = 0; i < 6; i++) { const a = 16 + i * 5, wv = c.el("path", { d: wave(X0 - 50, hy + (B - hy) * (0.08 + i * 0.16), Math.ceil((X1 - X0 + 100) / a), a, 2 + i * 0.7), fill: "none", stroke: [c3, ink, c2][i % 3], "stroke-width": 1 + i * 0.12, "stroke-linecap": "round", opacity: 0.4 }, seaG);
      c.draw(wv, 1400, 300 + i * 120);
      if (c.loop) wv.animate([{ transform: "translate(-20px,-1.5px)" }, { transform: "translate(20px,1.5px)" }], { duration: 4600 + i * 600, delay: -i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
  
    /* home, small on the far shore: its skyline follows where they said they came from */
    const landG = c.el("g", { transform: `translate(${f(X(96))} ${f(hy)}) scale(${(dir * q).toFixed(3)} ${q.toFixed(3)})` }, landW), land = c.el("g", {}, landG);
    let bd = "";
    if (sky === 0) { for (let i = 0; i < 4; i++) { const w = 15 - i * 3, y = -12 - i * 11; bd += `M${4 - w + 3} ${y}V${y - 7}H${4 + w - 3}V${y}ZM${4 - w - 5} ${y - 7}L${4 - w + 2} ${y - 11}H${4 + w - 2}L${4 + w + 5} ${y - 7}Z`; }
      bd += "M-42 -8v-8l6 -5l6 5v8ZM30 -7v-9h12v9Z"; c.el("path", { d: "M4 -56V-67", stroke: c1, "stroke-width": 1.6, "stroke-linecap": "round", fill: "none" }, land); }
    else if (sky === 1) bd = "M-16 -9V-24A14 14 0 0 1 12 -24V-9ZM-4 -37h4v-6h-4ZM24 -8V-52l5 -8l5 8V-8ZM-46 -7v-10h14v10ZM44 -6v-12h10v12Z";
    else if (sky === 2) bd = "M-30 -6V-34h10V-6ZM-16 -6V-52h12V-6ZM0 -6V-40h9V-6ZM13 -6V-60l5 -6l5 6V-6ZM28 -6V-30h12V-6Z";
    else bd = "M0 -9L3 -46h8L14 -9ZM1 -50h12v4H1ZM4 -50v-7h6v7ZM-40 -8v-8l7 -6l7 6v8ZM28 -7v-10h14v10Z";
    c.el("path", { d: bd, fill: c1 }, land);
    c.el("path", { d: "M-84 1Q-52 -17 -20 -9Q10 -21 42 -8Q64 -12 84 1Z", fill: mix(bg, c1, 0.6) }, land);
    if (sky === 3) { const lt = c.el("circle", { cx: 7, cy: -54, r: 3.2, fill: sunC }, land); if (c.loop) lt.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 900, direction: "alternate", iterations: Infinity }); }
    if (!c.still) land.animate([{ transform: "translateY(70px)" }, { transform: "translateY(0)" }], { duration: 1100, delay: 300, fill: "both", easing: ease });
    if (tod !== 2) [0, 1].forEach((i) => { const b = c.el("path", { d: "M-5 0q2.5 -4 5 0q2.5 -4 5 0", fill: "none", stroke: ink, "stroke-width": 1.3, "stroke-linecap": "round", transform: `translate(${f(X(168 + i * 26))} ${f(hy - H * (0.1 + i * 0.035))}) scale(${f(q * (1 - i * 0.25))})` }, c.el("g", {}, landW)).parentNode;
      c.fade(b, 600, 1600);
      if (c.loop) b.animate([{ transform: "translate(0px,0px)" }, { transform: `translate(${14 * dir}px,-7px)` }], { duration: 3600 + i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
  
    /* the route: a dotted line from home up over the ocean and past us; the plane flies it with a trail, growing as it nears */
    const A = [X(100), hy - 26 * q], Cq = [X(150 + c.rnd(-16, 30)), T + H * (w0 ? 0.25 : 0.1)], E = [X(432), T + H * (w0 ? 0.3 : 0.2)], Q = bez(A, Cq, E);
    const rd = `M${f(A[0])} ${f(A[1])}Q${f(Cq[0])} ${f(Cq[1])} ${f(E[0])} ${f(E[1])}`;
    const dots = c.el("path", { d: rd, stroke: c3, "stroke-width": 1.8, "stroke-dasharray": "1 8" }, routeG);
    c.fade(dots, 1200, 1300); if (c.loop) dots.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -90 }], { duration: 9000, iterations: Infinity });
    c.fade(c.el("circle", { cx: f(A[0]), cy: f(A[1]), r: 3.4, fill: hi, stroke: "none" }, routeG), 500, 1200);
    const trail = c.el("path", { d: rd, stroke: ink, "stroke-width": 2, pathLength: 1 }, routeG), pl = plane(routeG, ink);
    c.fade(trail, 600, 1800); c.fade(pl, 600, 1800);
    c.after(3000, () => c.every(3400, () => { const r0 = c.el("circle", { cx: f(A[0]), cy: f(A[1]), r: 3, fill: "none", stroke: hi, "stroke-width": 1.5 }, fx); r0.animate([{ r: 3, opacity: 0.9 }, { r: 26 * q, opacity: 0 }], { duration: 1400, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }));
  
    /* the quay we stand on */
    const edge = flip ? X0 : X1, pg = c.el("g", {}, pierG), s = Math.min(H * 0.44, 240) / 192, fx0 = X(392 - 100 * s), lw = 2.2 / s;
    c.el("path", { d: `M${f(X(172))} ${f(gy)}L${f(edge)} ${f(gy)}V${f(B + 8)}H${f(X(150))}Z`, fill: pierC }, pg);
    let pd = ""; for (let i = 1; i < 11; i++) pd += `M${f(X(172 + i * 34))} ${f(gy)}L${f(X(150 + i * 38))} ${f(B + 8)}`;
    c.el("path", { d: pd, fill: "none", stroke: mix(pierC, ink, 0.2), "stroke-width": 1 }, pg);
    c.el("path", { d: `M${f(X(150))} ${f(B + 8)}L${f(X(172))} ${f(gy)}L${f(edge)} ${f(gy)}`, fill: "none", stroke: c3, "stroke-width": 1.6, "stroke-linejoin": "round" }, pg);
    c.el("ellipse", { cx: f(fx0 + dir * 26 * s), cy: f(baseY + 2), rx: f(84 * s), ry: f(floorH * 0.13), fill: mix(pierC, bg, 0.45) }, pg);
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure|plane|globe)$/.test(id)) : null;
    if (!extra) c.el("path", { d: "M-6 0V-12Q-9 -14 -6 -17H6Q9 -14 6 -12V0Z", fill: c1, transform: `translate(${f(X(200))} ${f(gy + 5)}) scale(${f(q)})` }, pg);
    if (!c.still) pg.animate([{ transform: `translateY(${f(floorH + 14)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
    if (extra) { const sz = Math.min(46, H * 0.1); prop(c, fx, extra, X(214), gy - sz * 0.46, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
  
    /* the traveller, looking back across the water: one line with two colour lines beside it, flat prints under coat and cases */
    const G = c.el("g", { transform: `translate(${f(fx0)} ${f(baseY)}) scale(${(-dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G), blobG = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, W);
    const part = () => { const g = c.el("g", {}, W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 1100 + di * 90 + (2 - i) * 90); }); di++; };
    const blob = (d, col) => c.fade(c.el("path", { d, fill: col, stroke: "none", opacity: 0.92 }, blobG), 900, 1600, 0.92);
    const movers = [];
    blob("M-13 -160Q-20 -120 -19 -76H17Q16 -120 9 -160Z", c1); blob("M-66 -68h34v62h-34Z", c2);
    if (bags) blob("M-98 -40h24v34h-24Z", sunC);
    if (pack) blob("M-15 -152Q-34 -150 -36 -128V-108H-17Z", c3);
    const cases = part(); ln(cases, "M-66 -68h34v62h-34Z"); ln(cases, "M-56 -68V-96H-42V-68"); ln(cases, "M-58 -61v48M-49 -61v48M-40 -61v48", true); ln(cases, circ(-60, -3, 3) + circ(-38, -3, 3));
    if (bags) { ln(cases, "M-98 -40h24v34h-24ZM-92 -40v-10h12v10"); ln(cases, "M-98 -28h24", true); }
    const tag = c.el("path", { d: "M-42 -90l5 4v11h-9v-11Z", fill: sunC, stroke: "none" }, W); c.fade(tag, 500, 2400);
    movers.push((t) => tag.setAttribute("transform", `rotate(${f(Math.sin(t / 520) * 14)} -42 -90)`));
    const body = part(), hx = 2, hyy = -176, hr = 13;
    if (pack) { ln(body, "M-15 -152Q-34 -150 -36 -128V-108H-17"); ln(body, "M-6 -158Q2 -140 -4 -112", true); }
    ln(body, circ(hx, hyy, hr));
    ln(body, hair === 2 ? `M${f(hx + hr * 0.4)} ${f(hyy - hr)}Q${f(hx - hr * 1.6)} ${f(hyy - hr * 0.9)} ${f(hx - hr * 1.25)} ${f(hyy + hr * 1.5)}` : `M${f(hx - hr)} ${f(hyy - 1)}Q${f(hx - hr * 0.9)} ${f(hyy - hr * 1.3)} ${f(hx + hr * 0.55)} ${f(hyy - hr * 0.95)}`);
    if (hair === 1) ln(body, circ(hx - hr * 1.05, hyy - hr * 0.8, hr * 0.42));
    ln(body, smooth([[-3, -163], [-13, -150], [-17, -118], [-19, -76]])); ln(body, smooth([[7, -162], [11, -146], [15, -112], [17, -76]]));
    ln(body, "M-19 -76H17"); ln(body, "M-11 -76L-12 -3H2M7 -76L8 -3H22");
    ln(body, smooth([[-9, -150], [-24, -126], [-47, -97]]));
    if (pose === 0) { const arm = part(); ln(arm, smooth([[7, -150], [24, -166], [32, -196]])); ln(arm, circ(33, -200, 3.6));
      movers.push((t) => arm.setAttribute("transform", `rotate(${f(Math.sin(t / 260) * 8)} 7 -150)`)); }
    else if (pose === 1) { ln(body, smooth([[7, -150], [28, -154], [17, -181]])); ln(body, "M11 -183h13"); }
    else { const arm = part(); c.fade(c.el("path", { d: "M31 -153h18v12h-18Z", fill: paper, stroke: "none", transform: "rotate(-12 40 -147)" }, arm), 500, 2600);
      ln(arm, smooth([[7, -150], [20, -126], [36, -137]])); ln(arm, "M36 -152l-2 10", true);
      movers.push((t) => arm.setAttribute("transform", `rotate(${f(Math.sin(t / 900) * 3)} 7 -150)`)); }
    // the scarf, blown back from the sea
    const knot = c.el("path", { d: "M-9 -161Q0 -155 9 -162", stroke: hi, "stroke-width": f(4.6 / s) }, W), scarf = c.el("path", { stroke: hi, "stroke-width": f(4.2 / s) }, W);
    c.fade(knot, 500, 2200); c.fade(scarf, 700, 2300);
    movers.push((t) => { const pts = []; for (let i = 0; i <= 6; i++) pts.push([-6 - i * 7, -159 + i * 1.6 + Math.sin(t / 300 - i * 0.9) * i * 1.3]); scarf.setAttribute("d", smooth(pts)); });
    movers.push((t) => W.setAttribute("transform", `rotate(${f(Math.sin(t / 1700) * 0.7)})`));
  
    c.frame((t) => {
      const u = (0.2 + t / 15000) % 1, p = Q(u), a = Math.max(0, u - 0.24);
      pl.setAttribute("transform", `translate(${f(p[0])} ${f(p[1])}) rotate(${f(p[2])}) scale(${(q * (0.6 + u * 0.9)).toFixed(3)})`);
      pl.setAttribute("opacity", f(Math.max(0, Math.min(1, u * 8, (1 - u) * 6))));
      trail.style.strokeDasharray = `0 ${a.toFixed(4)} ${(u - a).toFixed(4)} 2`;
      trail.setAttribute("opacity", f(Math.max(0, Math.min(0.9, (1 - u) * 5))));
      movers.forEach((m) => m(t));
    }, 30);
  
    /* their words: where they live now in script on the sky (ONE text, written once; its colour lines are <use> echoes of it, so the word exists a single time), where they came from under the far shore, a short line on the quay */
    if (w0) c.after(1500, () => {
      const id = c.uid + "fw", cap = Math.min(50, H * 0.11), wy = T + H * 0.13;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) { const t = label(c, wordsG, w1, X(96), hy + 20, { size: 11, fill: ink, opacity: 0.95, delay: 2600, maxW: 150 }); if (t) t.setAttribute("stroke", seaC); }
    if (w2) { const t = label(c, wordsG, w2, X(290), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 180 }); if (t) t.setAttribute("stroke", pierC); }
  };

  // campus — the long road between schools: two or three campus buildings (clock-tower hall, domed hall, tiered pavilion, glass lab) set far-to-near on rolling ground, each flying its pennant and named on a plaque with their own words; a road winds from door to door with dashes running along it, a paper plane flies the hops overhead, and a student with backpack, book and rolling suitcase walks the last stretch under sun or moon
  TEMPLATES.campus = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : hi, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper, dark = light ? c.fg : bg;
    const T = c.y0, B = c.y1, H = B - T, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, Y = (q) => T + H * q;
    const night = !light && c.rnd(0, 1) < 0.55, low = c.rnd(0, 1) < 0.5, hair = c.int(0, 2);
    const ease = "cubic-bezier(.2,.8,.2,1)", movers = [];
    const gFar = mix(bg, c1, 0.22), gMid = mix(bg, c1, 0.4), gNear = mix(bg, c1, 0.6), road = mix(gMid, paper, 0.75), win = night ? mix(paper, sunC, 0.45) : mix(paper, c3, 0.15);
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    const R = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}Z`;
    const rise = (g, at) => { g.style.transformBox = "fill-box"; g.style.transformOrigin = "50% 100%"; c.anim(g, [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: 800, delay: at, fill: "both", easing: ease }); };
  
    /* one campus building in flat colour with a drawn-in roof line and a pennant; returns the tip of its flagpole */
    const bld = (parent, kind, x, y, sz, A, Bc, at, flagC, big) => {
      const k = sz / 100, g = c.el("g", { transform: `translate(${f(x)} ${f(y)}) scale(${(dir * k).toFixed(3)} ${k.toFixed(3)})` }, parent), r = c.el("g", {}, g);
      const A2 = mix(A, paper, 0.4), dk = mix(A, dark, 0.6), F = (d, fill) => c.el("path", { d, fill }, r);
      const Ls = (d, col, w) => c.el("path", { d, fill: "none", stroke: col, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round" }, r);
      let ol, top;
      if (kind === 0) {
        F(R(-46, -38, 92, 38), A); F("M-50 -38L-43 -50H43L50 -38Z", Bc); F(R(-13, -84, 26, 84), A2); F("M-17 -84L0 -108L17 -84Z", Bc);
        F("M-6 0V-13a6 6 0 0 1 12 0V0Z", dk);
        F([-37, -26, 21, 32].map((wx) => `M${wx} -12v-10a2.5 2.5 0 0 1 5 0v10Z`).join(""), win);
        F(circ(0, -66, 7.5), paper); Ls("M0 -66h3.6", dark, 1.5);
        const hnd = Ls("M0 -66V-71.6", dark, 1.3);
        movers.push((t) => hnd.setAttribute("transform", `rotate(${f((t / 40) % 360)} 0 -66)`));
        ol = "M-50 -38L-43 -50H-13V-84L0 -108L13 -84V-50H43L50 -38"; top = [0, -108];
      } else if (kind === 1) {
        F(R(-48, -6, 96, 6), Bc); F(R(-18, -74, 36, 24), A2); F("M-20 -74A20 20 0 0 1 20 -74Z", Bc); F(R(-3, -99, 6, 6), A2);
        F(R(-11, -70, 4, 7) + R(-2, -70, 4, 7) + R(7, -70, 4, 7), win);
        F(R(-42, -46, 84, 40), A); Ls("M-34 -42V-8M-22 -42V-8M-10 -42V-8M10 -42V-8M22 -42V-8M34 -42V-8", A2, 4.5);
        F("M-47 -46L0 -63L47 -46Z", Bc); F(R(-5, -24, 10, 18), dk);
        ol = "M-47 -46L0 -63L47 -46M-20 -74A20 20 0 0 1 20 -74"; top = [0, -99];
      } else if (kind === 2) {
        F(R(-46, -7, 92, 7), A2); F(R(-32, -40, 64, 33), A2); Ls("M-33 -40V-7M-12 -40V-7M12 -40V-7M33 -40V-7", A, 5);
        F(R(-6, -28, 12, 21), dk); F(R(-27, -30, 9, 10) + R(18, -30, 9, 10), win);
        F("M-60 -43Q-38 -43 -31 -57H31Q38 -43 60 -43Q50 -38 43 -38H-43Q-50 -38 -60 -43Z", Bc);
        F(R(-21, -68, 42, 12), A); F("M-42 -71Q-26 -71 -19 -85H19Q26 -71 42 -71Q34 -66 29 -66H-29Q-34 -66 -42 -71Z", Bc);
        ol = "M-60 -43Q-38 -43 -31 -57H31Q38 -43 60 -43M-42 -71Q-26 -71 -19 -85H19Q26 -71 42 -71"; top = [0, -85];
      } else {
        F(R(-44, -50, 52, 50), A); F(R(4, -80, 42, 80), A2); F(R(-32, -64, 40, 14), Bc);
        F(R(-38, -40, 40, 7) + R(-38, -26, 40, 7) + [-72, -60, -48, -36, -24].map((wy) => R(9, wy, 32, 6)).join(""), win);
        F(R(-24, -13, 10, 13), dk); Ls("M30 -80V-96", ink, 1.4);
        ol = "M-44 -50H-32V-64H4V-80H46V-2"; top = [30, -96];
      }
      rise(r, at);
      const o = c.el("path", { d: ol, fill: "none", stroke: ink, "stroke-width": f(1.5 / k), "stroke-linecap": "round", "stroke-linejoin": "round", transform: "translate(1.8 -1.8)" }, g);
      c.draw(o, 1100, at + 650); if (!c.still) c.fade(o, 200, at + 650);
      const fw = big ? 16 : 12, pole = c.el("path", { d: `M${top[0]} ${top[1]}v-15`, fill: "none", stroke: ink, "stroke-width": f(1.4 / k), "stroke-linecap": "round" }, g);
      const fl = c.el("path", { d: `M${top[0]} ${top[1] - 15}l${fw} 4.5l${-fw} 4.5Z`, fill: flagC }, g);
      c.fade(pole, 400, at + 800); c.fade(fl, 400, at + 950);
      fl.style.transformBox = "fill-box"; fl.style.transformOrigin = "0% 50%";
      if (c.loop) fl.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(.7)" }], { duration: c.rnd(620, 820), direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      return [x + dir * top[0] * k, y + (top[1] - 15) * k];
    };
  
    const order = c.shuffle([0, 1, 2, 3]);
  
    /* node: one hall on its hill, the road winding down from its door */
    if (c.node) { const g = c.el("g");
      c.el("circle", { cx: f(X(292)), cy: 112, r: 56, fill: night ? paper : sunC }, g);
      c.el("ellipse", { cx: 200, cy: 352, rx: 196, ry: 78, fill: gNear }, g);
      const d = `M${f(X(214))} 300C${f(X(206))} 344 ${f(X(118))} 318 ${f(X(92))} 384`;
      c.draw(c.el("path", { d, fill: "none", stroke: road, "stroke-width": 16, "stroke-linecap": "round" }, g), 1000, 500);
      c.el("path", { d, fill: "none", stroke: c3, "stroke-width": 3.4, "stroke-dasharray": "10 13", "stroke-linecap": "round" }, g);
      bld(g, order[0], X(214), 300, 214, c2, c3, 200, hi, true);
      movers.forEach((m) => m(6000));
      return; }
  
    const words = c.words.slice(0, 3).map((w) => String(w).slice(0, 28));
    const n = words.length >= 3 ? 3 : words.length === 2 ? 2 : c.int(2, 3), off = n - words.length;
    const hint = (w) => (/tsinghua|peking|china|ustc|kaist|seoul|korea|japan|tokyo|kyoto|chiba|nupt|huazhong|beijing|shanghai|hong kong|taiwan|大学|大學/i.test(w) ? 2
      : /\bmit\b|cmu|tech|lab|google|meta|institute|\beth\b|epfl|mila|research|deepmind/i.test(w) ? 3 : /princeton|columbia|harvard|yale|oxford|cambridge|ucla|uiuc|mcgill|college|notre dame/i.test(w) ? 0 : -1);
    const used = {}, kinds = [];
    for (let i = 0; i < n; i++) { const w = words[i - off]; let k = w ? hint(w) : -1; if (k < 0 || used[k]) k = order.find((q) => !used[q]); if (k == null) k = order[i % 4]; used[k] = 1; kinds.push(k); }
  
    const skyG = c.el("g"), landG = c.el("g"), roadG = c.el("g"), treeG = c.el("g"), airG = c.el("g"), bldG = c.el("g"), figG = c.el("g"), topG = c.el("g"), wordsG = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, skyG);
  
    /* sky: a high or setting sun, or a moon with stars; two flat clouds going by */
    const sx = X(c.rnd(170, 240)), sy = Y(night ? 0.16 : low ? 0.37 : 0.16), sr = H * (night ? 0.07 : low ? 0.12 : 0.085), sun = c.el("g", {}, skyG);
    if (night) { c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr), fill: paper }, sun); c.el("circle", { cx: f(sx + dir * sr * 0.45), cy: f(sy - sr * 0.2), r: f(sr * 0.9), fill: bg }, sun); }
    else { c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr), fill: sunC }, sun);
      const ring = c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr + 9), fill: "none", stroke: c3, "stroke-width": 1.6, "stroke-dasharray": "2 8", "stroke-linecap": "round" }, skyG);
      ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center"; c.fade(ring, 800, 1200);
      if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 44000, iterations: Infinity }); }
    sun.style.transformBox = "view-box"; sun.style.transformOrigin = `${f(sx)}px ${f(sy)}px`;
    c.anim(sun, [{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1300, delay: 150, fill: "both", easing: ease });
    [[70, 0.11, 1], [322, 0.29, 0.72]].forEach(([x, q, k], i) => { const g = c.el("g", { fill: mix(bg, ink, 0.13) }, skyG), cx = X(x), cy = Y(q), u = Math.min(1.5, H / 400) * k;
      c.el("ellipse", { cx: f(cx), cy: f(cy), rx: f(30 * u), ry: f(7 * u) }, g); c.el("ellipse", { cx: f(cx - 9 * u), cy: f(cy - 6 * u), rx: f(12 * u), ry: f(8 * u) }, g); c.el("ellipse", { cx: f(cx + 8 * u), cy: f(cy - 4 * u), rx: f(10 * u), ry: f(6 * u) }, g);
      c.fade(g, 900, 500 + i * 300);
      if (c.loop) g.animate([{ transform: `translateX(${-14 * dir}px)` }, { transform: `translateX(${20 * dir}px)` }], { duration: 12000 + i * 5000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    for (let i = 0; i < (night ? 6 : 2); i++) sparkle(c, skyG, X(c.rnd(20, 380)), Y(c.rnd(0.04, 0.3)), c.rnd(2.5, 5), [ink, c3, c2][i % 3]);
  
    /* the land: three flat bands, far to near */
    const xa = flip ? X1 : X0, xb = flip ? X0 : X1;
    const band = (qa, mids, qb, fill, at) => { const pts = [[xa, Y(qa)]].concat(mids.map(([x, q]) => [X(x), Y(q)]), [[xb, Y(qb)]]);
      const p = c.el("path", { d: smooth(pts) + `V${f(B + 8)}H${f(xa)}Z`, fill }, landG);
      c.anim(p, [{ transform: `translateY(${f(H * 0.5)}px)` }, { transform: "translateY(0px)" }], { duration: 1000, delay: at, fill: "both", easing: ease }); };
    band(0.4, [[100, 0.36], [200, 0.4], [300, 0.37]], 0.41, gFar, 0);
    band(0.55, [[120, 0.53], [260, 0.57]], 0.54, gMid, 120);
    band(0.76, [[150, 0.78], [300, 0.74]], 0.77, gNear, 240);
  
    /* the stops and the road from door to door: drawn on, then dashes and a lit segment keep running along it */
    const stops = n === 3 ? [[300, 0.42, 0.15], [92, 0.6, 0.2], [286, 0.84, 0.3]] : [[96, 0.5, 0.2], [286, 0.84, 0.31]];
    const legs = n === 3 ? [[[300, 0.42], [334, 0.49], [236, 0.555], [150, 0.565], [92, 0.6]], [[92, 0.6], [52, 0.7], [108, 0.87], [205, 0.935], [262, 0.9], [286, 0.84]]]
      : [[[96, 0.5], [54, 0.63], [108, 0.86], [205, 0.935], [262, 0.9], [286, 0.84]]];
    const ws = Math.min(1.5, H / 400);
    legs.forEach((lg, i) => { const d = smooth(lg.map(([x, q]) => [X(x), Y(q)])), last = i === legs.length - 1, w = (last ? 10 : 5.5) * ws, at = 900 + i * 900;
      c.draw(c.el("path", { d, fill: "none", stroke: road, "stroke-width": f(w), "stroke-linecap": "round" }, roadG), 1300, at, "ease-in-out");
      const dash = c.el("path", { d, fill: "none", stroke: c3, "stroke-width": f(w * 0.16 + 0.5), "stroke-dasharray": last ? "7 9" : "4 6", "stroke-linecap": "round" }, roadG);
      c.fade(dash, 600, at + 1200);
      if (c.loop) { dash.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: last ? -16 : -10 }], { duration: last ? 900 : 1100, iterations: Infinity });
        const run = c.el("path", { d, fill: "none", stroke: hi, "stroke-width": f(w * 0.3 + 1), "stroke-linecap": "round", pathLength: 1 }, roadG);
        run.style.strokeDasharray = ".12 .88";
        run.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 4200, delay: at + 1300 + i * 2100, iterations: Infinity, fill: "backwards" });
        c.fade(run, 500, at + 1300 + i * 2100); } });
  
    /* trees along the way */
    const spots = [[182, 0.455, 0.05], [214, 0.475, 0.06], [366, 0.655, 0.08], [196, 0.69, 0.09], [26, 0.8, 0.13]].concat(n === 2 ? [[332, 0.47, 0.06]] : []);
    spots.forEach(([x, q, s], i) => { const h = Math.min(H, 640) * s, px = X(x), py = Y(q), g = c.el("g", {}, treeG);
      c.el("path", { d: `M${f(px)} ${f(py)}v${f(-h * 0.5)}`, fill: "none", stroke: ink, "stroke-width": f(Math.max(1.2, h * 0.05)), "stroke-linecap": "round" }, g);
      const top = c.el("ellipse", { cx: f(px), cy: f(py - h * 0.66), rx: f(h * 0.27), ry: f(h * 0.36), fill: mix(i % 2 ? c2 : c3, bg, 0.2) }, g);
      rise(g, 700 + i * 130);
      top.style.transformBox = "fill-box"; top.style.transformOrigin = "50% 100%";
      if (c.loop) top.animate([{ transform: "rotate(-3deg)" }, { transform: "rotate(3deg)" }], { duration: c.rnd(2200, 3400), delay: -c.rnd(0, 2000), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
  
    /* the campuses, earliest far away, the present one large and near */
    const tops = stops.map(([x, q, s], i) => { const j = n - 1 - i, dep = j === 0 ? 1 : j === 1 ? 0.82 : 0.62, sz = Math.min(H, 640) * s;
      return bld(bldG, kinds[i], X(x), Y(q), sz, mix(bg, j % 2 ? c3 : c2, dep), mix(bg, j % 2 ? c2 : j ? c1 : c3, dep), 600 + i * 800, j === 0 ? hi : j === 1 ? c2 : c3, j === 0); });
  
    /* the hops between them: dotted arcs, and a paper plane that flies each in turn */
    const hops = [];
    for (let i = 0; i < n - 1; i++) { const a = tops[i], b = tops[i + 1]; hops.push([[a[0], a[1] - 5], [(a[0] + b[0]) / 2, Math.max(Y(0.05), Math.min(a[1], b[1]) - H * 0.16)], [b[0], b[1] - 5]]); }
    hops.forEach((h, i) => { const p = c.el("path", { d: `M${f(h[0][0])} ${f(h[0][1])}Q${f(h[1][0])} ${f(h[1][1])} ${f(h[2][0])} ${f(h[2][1])}`, fill: "none", stroke: ink, "stroke-width": 1.4, "stroke-dasharray": "1 7", "stroke-linecap": "round" }, airG);
      c.fade(p, 800, 2000 + i * 700, 0.7); if (c.still) p.setAttribute("opacity", 0.7);
      if (c.loop) p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -8 }], { duration: 1500, iterations: Infinity }); });
    const plane = c.el("g", {}, topG), pin = c.el("g", { transform: `scale(${f(ws)})` }, plane);
    c.el("path", { d: "M9 0L-8 -6L-4 0L-8 6Z", fill: paper, stroke: dark, "stroke-width": 1, "stroke-linejoin": "round" }, pin);
    c.el("path", { d: "M-4 0H9", fill: "none", stroke: hi, "stroke-width": 1.2, "stroke-linecap": "round" }, pin);
    c.fade(pin, 600, 2600);
    movers.push((t) => { const nh = hops.length; if (!nh) return;
      const v = (Math.max(0, t) / 5200) % nh, i = Math.min(nh - 1, Math.max(0, Math.floor(v))), u = Math.min(1, Math.max(0, v - i)), e = u * u * (3 - 2 * u), h = hops[i], w = 1 - e;
      const px = w * w * h[0][0] + 2 * w * e * h[1][0] + e * e * h[2][0], py = w * w * h[0][1] + 2 * w * e * h[1][1] + e * e * h[2][1];
      const tx = w * (h[1][0] - h[0][0]) + e * (h[2][0] - h[1][0]), ty = w * (h[1][1] - h[0][1]) + e * (h[2][1] - h[1][1]);
      plane.setAttribute("transform", `translate(${f(px)} ${f(py)}) rotate(${f(Math.atan2(ty, tx) * 180 / Math.PI)})`);
      plane.setAttribute("opacity", f(Math.max(0, Math.min(1, u * 8, (1 - u) * 8)))); });
  
    /* the student on the last stretch: backpack, book in hand, suitcase rolling behind, scarf in the wind */
    const fh = Math.min(H * 0.24, 150), fk = fh / 100, coatD = mix(hi, dark, 0.3);
    const fg = c.el("g", { transform: `translate(${f(X(150))} ${f(Y(0.915))}) scale(${(dir * fk).toFixed(3)} ${fk.toFixed(3)})`, "stroke-linecap": "round", "stroke-linejoin": "round" }, figG);
    c.el("ellipse", { cx: -8, cy: 1, rx: 28, ry: 3.4, fill: mix(gNear, dark, 0.3) }, fg);
    const bob = c.el("g", {}, fg), P = (d, a) => c.el("path", Object.assign({ d, fill: "none" }, a), bob);
    P("M-13 -45L-25 -27", { stroke: ink, "stroke-width": 1.6 });
    c.el("rect", { x: -37, y: -27, width: 17, height: 23, rx: 3, fill: c2 }, bob);
    P("M-37 -17h17", { stroke: mix(c2, dark, 0.4), "stroke-width": 1.4 });
    c.el("path", { d: circ(-33, -2.5, 2.5) + circ(-24, -2.5, 2.5), fill: ink }, bob);
    const legA = P("M0 -42V-2h6", { stroke: mix(ink, gNear, 0.3), "stroke-width": 5.5 });
    P("M-2 -69L-13 -45", { stroke: coatD, "stroke-width": 4.5 });
    c.el("rect", { x: -19, y: -73, width: 13, height: 27, rx: 5, fill: c3 }, bob);
    const legB = P("M0 -42V-2h6", { stroke: ink, "stroke-width": 5.5 });
    c.el("path", { d: "M-7 -75Q-10 -58 -8 -40H8Q9 -58 6 -75Q0 -79 -7 -75Z", fill: hi }, bob);
    const scarf = P("M-5 -77Q-14 -80 -23 -75", { stroke: c3, "stroke-width": 3 });
    const arm = c.el("g", {}, bob);
    c.el("path", { d: "M1 -70L7 -48", fill: "none", stroke: coatD, "stroke-width": 4.5 }, arm);
    c.el("rect", { x: 3, y: -51, width: 10, height: 7.5, rx: 1, fill: paper, stroke: dark, "stroke-width": 0.9 }, arm);
    c.el("path", { d: circ(1, -86, 8.5), fill: paper, stroke: dark, "stroke-width": 0.9 }, bob);
    c.el("path", { d: "M-7.5 -86A8.5 8.5 0 0 1 9.5 -86Q4 -91 -7.5 -86Z" + (hair === 1 ? circ(-8, -93, 3.6) : hair === 2 ? "M-7.5 -86Q-11 -78 -8 -71L-3 -77Z" : ""), fill: dark }, bob);
    c.fade(fg, 700, 2300);
    movers.push((t) => { const a = Math.sin(t / 260) * 22;
      legA.setAttribute("transform", `rotate(${f(-a)} 0 -42)`); legB.setAttribute("transform", `rotate(${f(a)} 0 -42)`);
      arm.setAttribute("transform", `rotate(${f(-a * 0.7)} 1 -70)`);
      bob.setAttribute("transform", `translate(0 ${f(-Math.abs(Math.cos(t / 260)) * 1.6)})`);
      scarf.setAttribute("d", `M-5 -77Q-14 ${f(-80 + Math.sin(t / 310) * 3)} -23 ${f(-75 + Math.cos(t / 270) * 4)}`); });
  
    // the first animation frame's timestamp can be earlier than c.t0, so clamp the time at zero
    c.frame((t) => { const tt = Math.max(0, t || 0); movers.forEach((m) => m(tt)); }, 30);
  
    /* "here now": a ring opens from the present campus's flag; one small thing of theirs by the roadside */
    const here = tops[n - 1];
    if (c.still) c.el("circle", { cx: f(here[0]), cy: f(here[1]), r: 9, fill: "none", stroke: hi, "stroke-width": 1.4, opacity: 0.7 }, topG);
    c.after(3400, () => c.every(2600, () => { const r0 = c.el("circle", { cx: f(here[0]), cy: f(here[1]), r: 3, fill: "none", stroke: hi, "stroke-width": 1.6 }, topG);
      r0.animate([{ r: 3, opacity: 0.9 }, { r: 26 * ws, opacity: 0 }], { duration: 1300, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }));
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
    if (extra) { const sz = Math.min(44, H * 0.1); prop(c, topG, extra, X(44), Y(0.93) - sz * 0.3, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2900, dur: 1200 }); }
  
    /* their words: each school or city on a plaque under its own building, earliest far away, the present one outlined in the accent */
    stops.forEach(([x, q], i) => { const str = words[i - off]; if (!str) return;
      const last = i === n - 1, y = Y(q) + (last ? 17 : 14), at = 1500 + i * 800;
      const t = label(c, wordsG, str, X(x), y, { size: last ? 11.5 : 10.5, fill: c.fg, opacity: 1, delay: at, maxW: last ? 180 : 156 }); if (!t) return;
      const hw = t._hw + 9, cx = Math.min(Math.max(X(x), c.x0 + 8 + hw), c.x1 - 8 - hw);
      t.setAttribute("x", f(cx));
      const pl = c.el("rect", { x: f(cx - hw), y: f(y - 12.5), width: f(2 * hw), height: 18, rx: 9, fill: bg, stroke: last ? hi : mix(bg, ink, 0.55), "stroke-width": last ? 1.6 : 1.1 }, wordsG);
      wordsG.insertBefore(pl, t); c.fade(pl, 600, at); });
  };

  // rail — a window seat on a regional train, flat colour with running lines: a passenger (gazing, reading or dozing) beside a big window where city, hills or coast scroll past under dipping catenary wires, a cup steaming on the table, luggage opposite, the route strip and their city in script above
  TEMPLATES.rail = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const sunC = hexOk(ex[3]) ? ex[3] : c.accent, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const F = (parent, d, col, a) => c.el("path", Object.assign({ d, fill: col }, a), parent);
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    const rr = (x, y, w, h, r) => `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}q${f(r)} 0 ${f(r)} ${f(r)}v${f(h - 2 * r)}q0 ${f(r)} ${f(-r)} ${f(r)}h${f(-(w - 2 * r))}q${f(-r)} 0 ${f(-r)} ${f(-r)}v${f(-(h - 2 * r))}q0 ${f(-r)} ${f(r)} ${f(-r)}Z`;
    // one line drawn on, its offset colour copies drawing and undrawing like loaders, a lit segment running along it
    const L = (parent, d, o) => {
      o = o || {};
      const w = o.w || 2, at = o.at || 0, dur = o.dur || 1100, sp = o.sp || w * 1.4;
      (o.cols || [c2, c3]).forEach((col, i) => {
        const p = S(parent, d, { stroke: col, "stroke-width": f(w * 0.85), opacity: 0.9, transform: i ? `translate(${f(sp)} ${f(-sp * 0.7)})` : `translate(${f(-sp * 0.85)} ${f(sp * 0.85)})` });
        if (c.loop) { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2";
          p.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: (o.period || 6400) * (i ? 1.28 : 1), delay: at + 260 + i * 420, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
        else c.draw(p, dur, at + 120 * (i + 1));
      });
      const m = S(parent, d, { stroke: o.col || ink, "stroke-width": f(w) });
      c.draw(m, dur, at);
      if (o.run && c.loop) { const r = S(parent, d, { stroke: sunC, "stroke-width": f(w * 1.25), pathLength: 1 });
        r.style.strokeDasharray = ".1 .9";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.runDur || 5200, delay: at + dur, iterations: Infinity });
        c.fade(r, 500, at + dur); }
      return m;
    };
  
    /* node: the train coming head-on under its wire, a small emblem */
    if (c.node) { const g = c.el("g");
      F(g, circ(200, 190, 172), mix(bg, c2, 0.3));
      F(g, circ(292, 104, 40), sunC);
      S(g, "M20 52Q110 70 200 52T380 52", { stroke: ink, "stroke-width": 5 });
      S(g, "M200 98L172 70L228 54M160 54H240", { stroke: ink, "stroke-width": 6 });
      S(g, "M150 318L92 394M250 318L308 394M122 352H278M104 380H296", { stroke: ink, "stroke-width": 8 });
      F(g, "M116 304V176Q116 98 200 98Q284 98 284 176V304Q200 322 116 304Z", c1);
      F(g, "M140 186Q140 128 200 128Q260 128 260 186V206H140Z", paper);
      S(g, "M116 236H284", { stroke: c3, "stroke-width": 9 });
      F(g, circ(150, 270, 13) + circ(250, 270, 13), sunC);
      c.draw(S(g, "M116 304V176Q116 98 200 98Q284 98 284 176V304Q200 322 116 304Z", { stroke: ink, "stroke-width": 6 }), 1100, 200);
      return; }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12, TW = 400;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const tod = /night|midnight|sleeper|夜/.test(said) ? 3 : c.int(0, 3), pose = c.int(0, 2), hair = c.int(0, 2), bagK = c.int(0, 1), guess = c.pick(["city", "hills", "coast"]);
    const kind = /hong kong|shanghai|beijing|tokyo|london|paris|new york|seoul|singapore|city|metro|subway|transit|tram|urban|香港|上海|北京/.test(said) ? "city"
      : /coast|sea|beach|island|harbou?r|macau|amsterdam|bay|ocean|海|澳门/.test(said) ? "coast" : /mountain|alps|hill|valley|forest|countryside|village|山/.test(said) ? "hills" : guess;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const wallC = mix(bg, c1, light ? 0.14 : 0.24), panelC = mix(bg, c1, light ? 0.26 : 0.4), floorC = mix(bg, c3, 0.16);
    const sky = tod === 0 ? mix(bg, sunC, light ? 0.18 : 0.3) : tod === 1 ? mix(bg, c2, light ? 0.22 : 0.34) : tod === 2 ? mix(bg, c3, light ? 0.25 : 0.36) : mix(bg, light ? c.fg : "#000000", light ? 0.78 : 0.35);
    const gl = tod === 3 && light ? paper : ink;
    const wx0 = 30, wx1 = 370, ww = wx1 - wx0, wy0 = T + H * 0.21, wy1 = T + H * 0.6, wh = wy1 - wy0, hy = wy0 + wh * 0.64, gyW = wy0 + wh * 0.82;
    const floorY = T + H * 0.91, seatY = T + H * 0.78, tY = T + H * 0.67, pY = T + H * 0.655, k = Math.min(H * 0.4 / 100, 2.3), legL = (floorY - seatY) / k, tyL = (tY - seatY) / k;
    const defs = c.el("defs"), back = c.el("g"), winG = c.el("g"), frameG = c.el("g"), topG = c.el("g"), seatG = c.el("g"), tableG = c.el("g"), figG = c.el("g"), wordsG = c.el("g");
  
    /* the carriage: wall, lower panel, floor */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: wallC }, back);
    c.el("rect", { x: f(X0), y: f(pY), width: f(X1 - X0), height: f(floorY - pY), fill: panelC }, back);
    c.el("rect", { x: f(X0), y: f(floorY), width: f(X1 - X0), height: f(B - floorY + 6), fill: floorC }, back);
    S(back, `M${f(X0)} ${f(floorY - 9)}H${f(X1)}`, { stroke: mix(panelC, ink, 0.3), "stroke-width": 3, "stroke-dasharray": "10 6", "stroke-linecap": "butt" });
    L(back, `M${f(X0)} ${f(pY)}H${f(X1)}`, { w: 1.6, cols: [c3], at: 500, dur: 1300, run: true, runDur: 7000, period: 8200 });
    S(back, `M${f(X0)} ${f(floorY)}H${f(X1)}`, { stroke: ink, "stroke-width": 1.4, opacity: 0.7 });
  
    /* the window: sky, sun or moon, and the country going by in layers */
    const cid = c.uid + "rw", wd = rr(wx0, wy0, ww, wh, 22);
    c.el("path", { d: wd }, c.el("clipPath", { id: cid }, defs));
    const glass = c.el("g", { "clip-path": `url(#${cid})` }, winG), scene = c.el("g", {}, glass), over = c.el("g", {}, glass);
    const scroll = (g, ms) => { if (c.loop) g.animate([{ transform: `translateX(${dir > 0 ? 0 : -TW}px)` }, { transform: `translateX(${dir > 0 ? -TW : 0}px)` }], { duration: ms, delay: -c.rnd(0, ms), iterations: Infinity });
      else g.setAttribute("transform", `translate(${f(-TW * c.rnd(0.1, 0.9))} 0)`); };
    const ridge = (base, amp, n1, n2, ph, cap) => { const pts = [];
      for (let x = -20; x <= 820; x += 20) { const a = TAU * x / TW; let y = base - amp * (0.6 * Math.sin(a * n1 + ph) + 0.4 * Math.sin(a * n2 + ph * 2.3)); if (cap != null) y = Math.min(y, cap); pts.push([x, y]); }
      return smooth(pts) + `V${f(cap != null ? cap : wy1 + 4)}H-20Z`; };
    c.el("rect", { x: wx0 - 2, y: f(wy0 - 2), width: ww + 4, height: f(wh + 4), fill: sky }, scene);
    const sx = X(274), sy = wy0 + wh * 0.3, sr = wh * 0.15;
    if (tod !== 3) c.el("ellipse", { cx: f(sx), cy: f(hy), rx: f(ww * 0.6), ry: f(wh * 0.34), fill: mix(sky, sunC, 0.28) }, scene);
    const sun = c.el("g", {}, scene);
    F(sun, circ(sx, tod === 0 || tod === 2 ? hy - sr * 0.9 : sy, sr), tod === 3 ? paper : sunC);
    if (tod === 3) { F(sun, circ(sx + dir * sr * 0.45, sy - sr * 0.25, sr * 0.86), sky);
      for (let i = 0; i < 9; i++) { const st = F(scene, circ(c.rnd(wx0 + 10, wx1 - 10), c.rnd(wy0 + 8, hy - wh * 0.2), c.rnd(0.9, 1.7)), paper);
        if (c.loop) st.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: c.rnd(1400, 3000), delay: -c.rnd(0, 3000), direction: "alternate", iterations: Infinity }); } }
    else c.draw(S(sun, circ(sx, tod === 1 ? sy : hy - sr * 0.9, sr + 6), { stroke: c3, "stroke-width": 1.4, opacity: 0.9 }), 1300, 900);
    const far = c.el("g", {}, scene);
    F(far, ridge(hy - wh * 0.03, wh * 0.13, 1, 3, c.rnd(0, TAU)), mix(sky, c2, tod === 1 ? 0.4 : 0.3));
    scroll(far, 70000);
    const mid = c.el("g", {}, scene);
    if (kind === "coast") {
      c.el("rect", { x: wx0 - 2, y: f(hy), width: ww + 4, height: f(wy1 - hy + 4), fill: mix(sky, c2, 0.5) }, mid);
      S(mid, `M${wx0} ${f(hy)}H${wx1}`, { stroke: gl, "stroke-width": 1, opacity: 0.6 });
      for (let i = 0; i < 3; i++) { const wv = S(mid, `M${wx0 - 30} ${f(hy + wh * (0.045 + i * 0.045))}H${wx1 + 30}`, { stroke: paper, "stroke-width": 1.3, "stroke-dasharray": `${8 + i * 5} ${16 + i * 7}`, opacity: 0.5 });
        if (c.loop) wv.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: dir * (24 + i * 12) }], { duration: 2600 - i * 500, iterations: Infinity }); }
      const sea = c.el("g", {}, mid); let bo = "";
      F(sea, ridge(hy - wh * 0.015, wh * 0.07, 2, 3, c.rnd(0, TAU), hy), mix(sky, c1, 0.5));
      for (let i = 0; i < 2; i++) { const bx = c.rnd(30, 170) + i * 200, by = hy + wh * c.rnd(0.03, 0.09);
        [0, TW].forEach((o) => { bo += `M${f(bx + o)} ${f(by - 2)}v-13l9 13ZM${f(bx + o - 7)} ${f(by)}h16l-3 3.5h-10Z`; }); }
      F(sea, bo, paper);
      scroll(sea, 34000);
    } else if (kind === "city") {
      let x = 0, bd = "", lit = ""; const by = gyW + 2;
      while (x < TW) { const w = Math.min(c.rnd(16, 42), TW - x), h = wh * c.rnd(0.14, 0.5), wins = [];
        if (w > 12) for (let i = c.int(1, 3); i > 0; i--) wins.push([c.rnd(3, w - 6), c.rnd(5, h - 8)]);
        [0, TW].forEach((o) => { bd += `M${f(x + o)} ${f(by)}V${f(by - h)}H${f(x + o + w)}V${f(by)}Z`;
          if (h > wh * 0.42) bd += `M${f(x + o + w / 2 - 0.8)} ${f(by - h)}v-11h1.6v11Z`;
          wins.forEach((q) => { lit += `M${f(x + o + q[0])} ${f(by - h + q[1])}h3v4h-3Z`; }); });
        x += w + (c.rnd(0, 1) < 0.3 ? c.rnd(2, 9) : 0); }
      F(mid, bd, mix(sky, c1, 0.62)); F(mid, lit, tod >= 2 ? sunC : paper, { opacity: 0.85 });
      scroll(mid, 26000);
    } else {
      let cn = "", tk = "";
      F(mid, ridge(gyW - wh * 0.08, wh * 0.1, 2, 5, c.rnd(0, TAU)), mix(sky, c3, 0.42));
      for (let i = 0; i < 8; i++) { const tx = c.rnd(6, TW - 6), s = c.rnd(8, 15);
        [0, TW].forEach((o) => { tk += `M${f(tx + o)} ${f(gyW + 2)}v${f(-s)}`; cn += circ(tx + o, gyW + 2 - s, s * 0.46); }); }
      S(mid, tk, { stroke: gl, "stroke-width": 1.1, opacity: 0.7 }); F(mid, cn, mix(sky, c1, 0.66));
      scroll(mid, 20000);
    }
    /* the near ground rushing: fence, the other track, masts and the wire that dips and rises */
    const groundC = mix(sky, c3, 0.45), ry2 = wy1 - wh * 0.06;
    c.el("rect", { x: wx0 - 2, y: f(gyW), width: ww + 4, height: f(wy1 - gyW + 4), fill: groundC }, scene);
    const dash = (y, w, da, per, ms, col, op) => { const p = S(scene, `M${wx0 - 44} ${f(y)}H${wx1 + 44}`, { stroke: col, "stroke-width": w, "stroke-dasharray": da, "stroke-linecap": "butt", opacity: op });
      if (c.loop) p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: dir * per }], { duration: ms, iterations: Infinity }); };
    dash(gyW + 3, 7, "2 38", 40, 420, gl, 0.6);
    dash(ry2, 6, "4 14", 18, 300, mix(groundC, gl, 0.45), 1);
    S(scene, `M${wx0} ${f(ry2 - 2)}H${wx1}M${wx0} ${f(ry2 + 2)}H${wx1}`, { stroke: gl, "stroke-width": 1.2, opacity: 0.85 });
    const poles = c.el("g", {}, scene), pt = wy0 + wh * 0.2; let pd = "", wr = `M-140 ${f(pt + 8)}`, wr2 = `M-140 ${f(pt + 1)}`;
    for (let i = 0; i < 4; i++) { const x = 60 + i * 200; pd += `M${x} ${f(wy1 + 4)}V${f(pt)}M${x - 12} ${f(pt + 8)}H${x + 12}M${x - 8} ${f(pt + 1)}H${x + 8}`; }
    for (let i = 0; i < 5; i++) { wr += `q100 ${f(wh * 0.1)} 200 0`; wr2 += `q100 ${f(wh * 0.05)} 200 0`; }
    S(poles, wr2, { stroke: c3, "stroke-width": 1.2, opacity: 0.9 }); S(poles, wr, { stroke: gl, "stroke-width": 1.5 }); S(poles, pd, { stroke: gl, "stroke-width": 2.2 });
    scroll(poles, 3000);
    c.fade(scene, 900, 200);
    for (let i = 0; i < 2; i++) sparkle(c, scene, X(c.rnd(120, 220)), c.rnd(wy0 + 14, wy0 + wh * 0.36), c.rnd(3, 5), [paper, c3][i]);
    /* blind, glare on the glass, something flashing past now and then */
    const bl = wh * c.rnd(0, 0.17);
    if (bl > wh * 0.04) { c.el("rect", { x: wx0 - 2, y: f(wy0 - 2), width: ww + 4, height: f(bl + 2), fill: mix(wallC, paper, 0.5) }, over);
      S(over, `M${wx0} ${f(wy0 + bl)}H${wx1}M${f(X(200))} ${f(wy0 + bl)}v8`, { stroke: ink, "stroke-width": 1.4 }); }
    F(over, `M${f(X(250))} ${f(wy0)}h26l${f(-dir * wh * 0.5)} ${f(wh)}h-26ZM${f(X(292))} ${f(wy0)}h9l${f(-dir * wh * 0.5)} ${f(wh)}h-9Z`, paper, { opacity: 0.08 });
    const barC = mix(sky, light ? c.fg : bg, 0.75);
    c.after(4200, () => c.every(5600, () => { const b = F(scene, `M0 ${f(wy0)}h24l-14 ${f(wh)}h-24Z`, barC, { opacity: 0.55 });
      b.animate([{ transform: `translateX(${dir > 0 ? 400 : -30}px)` }, { transform: `translateX(${dir > 0 ? -30 : 400}px)` }], { duration: 520, fill: "forwards" }).onfinish = () => b.remove(); }));
    S(frameG, wd, { stroke: mix(wallC, ink, 0.25), "stroke-width": 7 });
    L(frameG, wd, { w: 2.4, at: 300, dur: 1500, sp: 3, run: true, runDur: 7600, period: 7800 });
    c.el("rect", { x: wx0 - 6, y: f(wy1 + 6), width: ww + 12, height: 5, rx: 2.5, fill: mix(wallC, paper, 0.4) }, frameG);
  
    /* above the window: the route strip with a marker travelling it; with no title, the luggage rack */
    const ry = T + H * 0.165, mk = c.el("g", {}, topG);
    L(topG, `M${f(X(44))} ${f(ry)}H${f(X(356))}`, { w: 1.6, cols: [c2], at: 900, period: 7000 });
    for (let i = 0; i < 5; i++) { if (i === 2 && w1) continue; const end = i === 0 || i === 4;
      c.fade(c.el("circle", { cx: f(X(44 + i * 78)), cy: f(ry), r: end ? 4.5 : 3, fill: end ? (i ? sunC : c3) : wallC, stroke: ink, "stroke-width": 1.4 }, topG), 500, 1300 + i * 120); }
    c.el("rect", { x: f(X(44) - 9), y: f(ry - 4), width: 18, height: 8, rx: 4, fill: sunC, stroke: ink, "stroke-width": 1.2 }, mk);
    if (c.loop) mk.animate([{ transform: "translateX(0px)" }, { transform: `translateX(${dir * 312}px)` }], { duration: 15000, delay: 1800, direction: "alternate", iterations: Infinity, easing: "ease-in-out", fill: "backwards" });
    else mk.setAttribute("transform", `translate(${dir * 226} 0)`);
    if (!w0) { const rk = T + H * 0.125, bag = (xc, w, h, col) => F(topG, `M${f(xc - w / 2)} ${f(rk - 1)}v${f(-h + 5)}q0 -5 5 -5h${f(w - 10)}q5 0 5 5v${f(h - 5)}Z`, col);
      bag(X(96), 62, H * 0.07, c2); S(topG, `M${f(X(96) - 9)} ${f(rk - H * 0.07 - 1)}q9 -8 18 0M${f(X(96) - 31)} ${f(rk - H * 0.035)}h62`, { stroke: ink, "stroke-width": 1.3 });
      bag(X(182), 44, H * 0.05, c3); bag(X(300), 54, H * 0.06, c1); S(topG, `M${f(X(300) - 14)} ${f(rk - 1)}v${f(-H * 0.06)}M${f(X(300) + 14)} ${f(rk - 1)}v${f(-H * 0.06)}`, { stroke: ink, "stroke-width": 1.3 });
      L(topG, `M${f(X(30))} ${f(rk)}H${f(X(370))}`, { w: 2.2, cols: [c3], at: 700, period: 6000 });
      S(topG, `M${f(X(60))} ${f(rk)}v9M${f(X(200))} ${f(rk)}v9M${f(X(340))} ${f(rk)}v9`, { stroke: ink, "stroke-width": 1.6 }); }
  
    /* two facing seats and the table between them */
    const seat = (px, d) => { const g = c.el("g", { transform: `translate(${f(px)} ${f(seatY)}) scale(${(d * k).toFixed(3)} ${k.toFixed(3)})` }, seatG);
      F(g, `M-26 8H40V${f(legL)}H-26Z`, mix(c1, bg, 0.5));
      F(g, "M-34 4L-30 -92Q-28 -100 -20 -100H-14Q-8 -100 -9 -90L-12 0H52Q56 0 56 5V10H-34Z", c1);
      F(g, "M-30.3 -84L-30 -92Q-28 -100 -20 -100H-14Q-8 -100 -9 -90L-9.2 -84Z", paper, { opacity: 0.92 });
      c.draw(S(g, "M-34 4L-30 -92Q-28 -100 -20 -100H-14Q-8 -100 -9 -90L-12 0H52Q56 0 56 5V10H-34ZM-30.3 -84H-9.2", { stroke: ink, "stroke-width": f(1.4 / k) }), 1100, 700);
      return g; };
    const hipX = X(80), opX = X(320); seat(hipX, dir);
    const og = seat(opX, -dir), extra = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
    if (extra) { const sz = Math.min(58, 34 * k); prop(c, seatG, extra, opX - dir * 20 * k, seatY - sz / 2 - 2, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2400, dur: 1200 }); }
    else if (bagK) { F(og, "M4 0C0 -22 4 -40 20 -40C36 -40 40 -22 36 0Z", c3); c.draw(S(og, "M10 0V-14Q20 -19 30 -14V0M15 -40q5 -8 10 0M4 0C0 -22 4 -40 20 -40C36 -40 40 -22 36 0", { stroke: ink, "stroke-width": f(1.3 / k) }), 900, 1500); }
    else { F(og, "M2 0V-34Q2 -38 6 -38H36Q40 -38 40 -34V0Z", c2); c.draw(S(og, "M2 0V-34Q2 -38 6 -38H36Q40 -38 40 -34V0M13 -38v-6h16v6M12 -36V0M30 -36V0", { stroke: ink, "stroke-width": f(1.3 / k) }), 900, 1500); }
    const tx0 = Math.min(X(118), X(262)), cupX = X(232), tg = c.el("g", {}, tableG);
    S(tg, `M${f(X(206))} ${f(tY + 5)}V${f(floorY)}`, { stroke: mix(panelC, ink, 0.6), "stroke-width": 3 });
    c.el("rect", { x: f(tx0), y: f(tY), width: 144, height: 5, rx: 2, fill: mix(panelC, paper, 0.6) }, tg);
    L(tg, `M${f(tx0)} ${f(tY)}h144`, { w: 1.6, cols: [c3], at: 1200, period: 5600 });
    if (pose !== 1) c.el("rect", { x: f(X(184) - 12), y: f(tY - 4.5), width: 24, height: 4.5, rx: 1, fill: c3, stroke: ink, "stroke-width": 1 }, tg);
    const cup = c.el("g", {}, tg);
    F(cup, `M${f(cupX - 7)} ${f(tY - 17)}L${f(cupX - 5.5)} ${f(tY - 0.5)}H${f(cupX + 5.5)}L${f(cupX + 7)} ${f(tY - 17)}Z`, paper, { stroke: ink, "stroke-width": 1.2, "stroke-linejoin": "round" });
    S(cup, `M${f(cupX - 6.4)} ${f(tY - 10)}H${f(cupX + 6.4)}`, { stroke: sunC, "stroke-width": 4, "stroke-linecap": "butt" });
    S(cup, `M${f(cupX - 8)} ${f(tY - 17.5)}H${f(cupX + 8)}`, { stroke: ink, "stroke-width": 2.2 });
    [[-3, 0], [3, 500]].forEach(([dx, dl], i) => { const st = S(tg, `M${f(cupX + dx)} ${f(tY - 22)}q-4 -5 0 -10t0 -10`, { stroke: i ? c3 : ink, "stroke-width": 1.3, opacity: 0.8 });
      if (c.loop) { st.setAttribute("pathLength", 1); st.style.strokeDasharray = ".5 .5"; st.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 2600, delay: dl, iterations: Infinity }); } });
    c.fade(tg, 700, 900);
  
    /* the passenger in the window seat, facing the way the train goes */
    const fig = c.el("g", { transform: `translate(${f(hipX)} ${f(seatY)}) scale(${(dir * k).toFixed(3)} ${k.toFixed(3)})` }, figG), W = c.el("g", {}, fig);
    const skin = mix(paper, sunC, 0.25), trous = mix(ink, c1, 0.25), armC = mix(c2, light ? c.fg : bg, 0.22), lw = f(1.3 / k);
    F(W, `M-11 -14H38Q50 -14 50 -3V${f(legL - 5)}H60Q66 ${f(legL - 5)} 66 ${f(legL)}H37V0H-11Z`, trous);
    F(W, `M37 ${f(legL - 5)}H60Q66 ${f(legL - 5)} 66 ${f(legL)}H37Z`, c3);
    F(W, "M1 -68h9v12h-9Z", skin);
    const tilt = c.el("g", pose === 2 ? { transform: "rotate(-11 4 -62)" } : pose === 1 ? { transform: "rotate(7 4 -62)" } : {}, W), hg = c.el("g", {}, tilt);
    if (hair === 2) F(hg, "M-4.5 -75C-8 -92 12 -96 19.5 -84C12 -86 6 -84 4 -78C3 -66 0 -56 -10 -50C-12 -60 -9 -68 -4.5 -75Z", c3);
    F(hg, circ(8, -77, 12) + "M19 -80l4.5 4l-4.5 2Z", skin);
    if (hair !== 2) F(hg, "M-4.5 -75C-8 -92 12 -96 19.5 -84C12 -86 6 -84 4 -78C2 -73 -3 -70 -4.5 -75Z", c3);
    if (hair === 1) F(hg, circ(-5, -90, 5.5), c3);
    if (pose === 2) S(hg, "M12.5 -78.5q2 1.6 4 0", { stroke: light ? c.fg : bg, "stroke-width": lw });
    else F(hg, circ(14.5, pose === 1 ? -77.5 : -79, 1.3), light ? c.fg : bg);
    S(hg, "M15 -70.5q2.5 1 4 -.6M3 -78q-2 2 0 4", { stroke: light ? c.fg : bg, "stroke-width": f(1 / k), opacity: 0.8 });
    hg.style.transformBox = "fill-box"; hg.style.transformOrigin = "40% 100%";
    if (c.loop) hg.animate([{ transform: "rotate(-2deg)" }, { transform: "rotate(2.5deg)" }], { duration: pose === 2 ? 3400 : 5200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    F(W, "M-13 0C-17 -28 -14 -50 -4 -59Q5 -64 14 -58C21 -44 19 -18 17 0Z", c2);
    c.draw(S(W, "M-13 0C-17 -28 -14 -50 -4 -59Q5 -64 14 -58", { stroke: ink, "stroke-width": lw }), 900, 1600);
    const arm = c.el("g", {}, W), ad = pose === 0 ? `M6 -52L32 ${f(tyL - 5)}L22 -63` : pose === 1 ? "M6 -52L22 -33L40 -44" : "M6 -52L22 -30L3 -25";
    if (pose === 1) { F(arm, "M34 -63L53 -57L49 -37L30 -43Z", paper, { stroke: ink, "stroke-width": lw, "stroke-linejoin": "round" }); S(arm, "M31.5 -46L50.5 -40", { stroke: c3, "stroke-width": f(2.4 / k) }); }
    S(arm, ad, { stroke: armC, "stroke-width": 9 });
    F(arm, pose === 0 ? circ(21.5, -65, 4.6) : pose === 1 ? circ(40, -45, 4.6) : circ(2, -25, 4.6), skin);
    if (c.loop && pose === 1) arm.animate([{ transform: "translateY(0px)" }, { transform: "translateY(-1.2px)" }], { duration: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    c.fade(fig, 800, 1100);
    /* the carriage rocks over the rail joints */
    const rock = (g, a, dl) => { if (c.loop) g.animate([{ transform: "translateY(0px)" }, { transform: `translateY(${a}px)`, offset: 0.1 }, { transform: "translateY(0px)", offset: 0.22 }, { transform: `translateY(${a * 0.6}px)`, offset: 0.32 }, { transform: "translateY(0px)", offset: 0.46 }, { transform: "translateY(0px)" }], { duration: 1500, delay: dl, iterations: Infinity }); };
    rock(W, -0.9 / k * 1.6, 0); rock(cup, -1.4, 90); rock(og, -0.7, 140);
  
    /* their words: the city in script over the route, the stop on the strip, a line along the floor */
    if (w0) c.after(1200, () => {
      const id = c.uid + "w0", cap = Math.min(46, H * 0.1), wy = T + H * 0.088;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) { const t = label(c, wordsG, w1, 200, ry + 4, { size: 11.5, fill: ink, opacity: 0.95, delay: 2400, maxW: 200 }); if (t) { t.setAttribute("stroke", wallC); t.setAttribute("stroke-width", 8); } }
    if (w2) { const t = label(c, wordsG, w2, X(tall ? 300 : 284), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3000, maxW: tall ? 150 : 170 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // skyline — the city they call home, seen from their own balcony: a figure at the rail (leaning with a mug, or waving), a layered flat-colour skyline that changes with the place they named (gabled old town with a church, glass towers with a big wheel, or blocks with a needle tower and mountains), a pin dropped on their own roof, river with a boat or street with a tram, sun or moon, the city's name in script in the sky
  TEMPLATES.skyline = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : hi, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const guess = c.pick(["old", "towers", "north"]), r1 = c.rnd(0, 1), r2 = c.rnd(0, 1), r3 = c.rnd(0, 1);
    const flip = c.rnd(0, 1) < 0.5, hair = c.int(0, 2), pose = c.int(0, 1), swC = c.pick([c2, c3, hi]), sail = c.rnd(0, 1) < 0.6;
    const isOld = /aachen|t[üu]bingen|oxford|cambridge|belgi|leuven|ghent|\bgent\b|brug|brussel|german|deutsch|heidelberg|m[üu]nch|munich|berlin|\buk\b|england|brit|scot|edinburgh|london|ireland|dublin|prag|vienna|wien|z[üu]rich|swiss|switz|amsterdam|nether|holland|paris|franc|ital|\brom[ae]\b|spain|madrid|barcelona|lisbon|portug|europ|copenhagen|stockholm|oslo|helsinki|krak|warsaw|budapest|德国|英国|牛津|剑桥|欧洲/.test(said);
    const isTow = /singapore|abu dhabi|dubai|doha|qatar|hong ?kong|shanghai|shenzhen|guangzhou|beijing|tokyo|seoul|taipei|bangkok|kuala|jakarta|mumbai|sydney|melbourne|manhattan|new york|nyc|chicago|新加坡|香港|上海|深圳|北京|东京|東京|首尔/.test(said);
    const isNor = /canada|toronto|vancouver|montr[ée]al|ottawa|calgary|waterloo|new haven|mountain view|\bct\b|\bca\b|californ|bay area|san francisco|palo alto|seattle|boston|pittsburgh|austin|\busa\b|united states|america|加拿大|美国|湾区/.test(said);
    const kind = isOld ? "old" : isTow ? "towers" : isNor ? "north" : guess;
    const mts = /canada|vancouver|calgary|mountain|californ|seattle|denver|alps|swiss|switz|z[üu]rich|innsbruck|salzburg|加拿大/.test(said) || r1 < 0.25;
    const water = kind === "towers" || /singapore|abu dhabi|dubai|hong ?kong|harbo|\bbay\b|coast|island|lake|\bsea\b|river|\bport\b|oxford|t[üu]bingen|cambridge|amsterdam|venice|sydney|vancouver|新加坡|香港/.test(said) || r2 < (kind === "old" ? 0.6 : 0.4);
    const tod = light ? (r3 < 0.55 ? "low" : "high") : r3 < 0.45 ? "low" : "moon";
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, ease = "cubic-bezier(.2,.8,.2,1)";
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const F = (parent, d, fill, a) => c.el("path", Object.assign({ d, fill }, a), parent);
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    // a line drawn on and kept alive: offset colour copies draw and undraw like loaders, a lit segment may run along it
    const L = (parent, d, o) => { o = o || {}; const w = o.w || 2, at = o.at || 0, dur = o.dur || 1000, sp = o.sp == null ? w * 1.3 : o.sp;
      (o.cols || [c2, c3]).forEach((col, i) => { const p = S(parent, d, { stroke: col, "stroke-width": f(w * 0.85), opacity: 0.9, transform: i ? `translate(${f(sp)} ${f(-sp * 0.7)})` : `translate(${f(-sp * 0.85)} ${f(sp * 0.85)})` });
        if (c.loop) { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2";
          p.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: (o.period || 6400) * (i ? 1.28 : 1), delay: at + 260 + i * 420, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
        else c.draw(p, dur, at + 120 * (i + 1)); });
      const m = S(parent, d, { stroke: o.col || ink, "stroke-width": f(w) }); c.draw(m, dur, at);
      if (o.run && c.loop) { const r = S(parent, d, { stroke: o.run === true ? hi : o.run, "stroke-width": f(w * 1.25), pathLength: 1 }); r.style.strokeDasharray = ".1 .9";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.runDur || 5000, delay: at + dur, iterations: Infinity }); c.fade(r, 500, at + dur); }
      return m; };
    // one building as a closed outline: a body and a roof
    const roofH = (r, w, h) => (r === "gable" ? w * 0.55 : r === "step" ? w * 0.48 : r === "spire" ? w * 1.7 : r === "dome" ? w * 0.66 : r === "setback" ? Math.min(h * 0.16, 14) : r === "antenna" ? Math.min(h * 0.3, 26) : r === "slant" ? w * 0.45 : r === "round" ? w / 2 : r === "chimney" ? 6 : 0);
    const bld = (x, w, h, roof, base) => { const top = base - h; let d = `M${f(x)} ${f(base)}V${f(top)}`;
      if (roof === "gable") d += `l${f(w / 2)} ${f(-w * 0.55)}l${f(w / 2)} ${f(w * 0.55)}`;
      else if (roof === "step") { const st = f(w / 7), q = f(w * 0.16); d += `h${st}v-${q}h${st}v-${q}h${st}v-${q}h${st}v${q}h${st}v${q}h${st}v${q}h${st}`; }
      else if (roof === "spire") d += `l${f(w / 2)} ${f(-w * 1.7)}l${f(w / 2)} ${f(w * 1.7)}`;
      else if (roof === "dome") d += `q${f(w * 0.08)} ${f(-w * 0.62)} ${f(w / 2)} ${f(-w * 0.66)}q${f(w * 0.42)} ${f(w * 0.04)} ${f(w / 2)} ${f(w * 0.66)}`;
      else if (roof === "setback") { const e = Math.min(h * 0.16, 14); d += `h${f(w * 0.2)}v${f(-e)}h${f(w * 0.6)}v${f(e)}h${f(w * 0.2)}`; }
      else if (roof === "antenna") { const a = Math.min(h * 0.3, 26); d += `h${f(w / 2 - 1)}v${f(-a)}h2v${f(a)}h${f(w / 2 - 1)}`; }
      else if (roof === "slant") d += `l${f(w)} ${f(-w * 0.45)}`;
      else if (roof === "round") d += `a${f(w / 2)} ${f(w / 2)} 0 0 1 ${f(w)} 0`;
      else if (roof === "chimney") d += `h${f(w * 0.6)}v-6h5v6h${f(w * 0.4 - 5)}`;
      else d += `h${f(w)}`;
      return d + `V${f(base)}Z`; };
    const RF = { old: [["gable", "gable", "step", "chimney", "gable"], ["gable", "step", "flat", "chimney", "spire", "gable"]], towers: [["flat", "setback", "flat", "round"], ["flat", "antenna", "slant", "round", "setback", "antenna"]], north: [["flat", "setback", "chimney", "flat"], ["flat", "antenna", "setback", "flat", "slant"]] }[kind];
    const pin = (parent, x, y, r) => { const g = c.el("g", {}, parent);
      F(g, `M${f(x)} ${f(y)}C${f(x - r * 1.15)} ${f(y - r * 1.3)} ${f(x - r)} ${f(y - r * 2.9)} ${f(x)} ${f(y - r * 2.9)}C${f(x + r)} ${f(y - r * 2.9)} ${f(x + r * 1.15)} ${f(y - r * 1.3)} ${f(x)} ${f(y)}Z`, hi, { stroke: bg, "stroke-width": f(r * 0.22), "stroke-linejoin": "round" });
      F(g, circ(x, y - r * 1.9, r * 0.38), bg); return g; };
    const growUp = (g, at) => { if (c.still) return; g.style.transformBox = "fill-box"; g.style.transformOrigin = "50% 100%"; g.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: 1100, delay: at, fill: "both", easing: ease }); };
  
    /* node: a sun disc, six buildings of their kind of city, the pin on their roof */
    if (c.node) { const g = c.el("g"), base = 318, ws = [48, 54, 40, 58, 50, 46], roofs = c.shuffle(RF[1]).concat(RF[0]).slice(0, 6), homeI = c.int(1, 4);
      c.fade(F(g, circ(200, 196, 140), sunC), 800, 0);
      const bg2 = c.el("g", {}, g); let x = 52, hp = [200, 200];
      ws.forEach((w, i) => { const r = roofs[i]; let h = c.rnd(kind === "old" ? 70 : 100, kind === "old" ? 120 : 200); h = Math.min(h, 236 - roofH(r, w, h));
        F(bg2, bld(x, w, h, r, base), i % 2 ? c1 : mix(bg, c1, 0.6), { stroke: bg, "stroke-width": 3, "stroke-linejoin": "round" });
        let wd = ""; const cols = Math.floor((w - 10) / 14), rows = Math.floor((h - 14) / 18), x0 = x + (w - (cols * 14 - 7)) / 2;
        for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) wd += `M${f(x0 + a * 14)} ${f(base - h + 10 + b * 18)}h7v9h-7Z`;
        if (wd) F(bg2, wd, i === homeI ? paper : mix(c1, bg, 0.55));
        if (i === homeI) hp = [x + w / 2, base - h - roofH(r, w, h) * (r === "slant" ? 0.5 : 1)];
        x += w; });
      growUp(bg2, 200);
      L(g, `M30 ${base}H370`, { w: 4, at: 400, cols: [c3] });
      c.fade(pin(g, hp[0], hp[1] - 8, 13), 500, 1300);
      return; }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12, WD = X1 - X0, q = tall ? 1.3 : 1;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const hy = T + H * 0.6, floorH = H * 0.12, fy = B - floorH, baseY = fy + floorH * 0.5;
    const skyTop = T + H * (w0 ? (w1 ? 0.33 : 0.29) : 0.17), lim = hy - skyTop - 3;
    const s = Math.min(H * 0.43 / 190, 1.5), ry = baseY - 104 * s, figX = X(104);
    const skyG = c.el("g"), farG = c.el("g"), midG = c.el("g"), lmG = c.el("g"), nearG = c.el("g"), pinG = c.el("g"), bandG = c.el("g"), floorG = c.el("g"), railG = c.el("g"), figG = c.el("g"), objG = c.el("g"), wordsG = c.el("g"), fxG = c.el("g");
    const colF = mix(bg, c1, 0.22), colM = mix(bg, c1, 0.5), colL = mix(bg, c1, 0.66);
  
    /* the sky: two flat bands of glow over the roofs, the sun low behind the town (or a high sun, or a moon), clouds, birds, a plane's trail */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(WD), height: f(H + 8), fill: bg }, skyG);
    const glow = tod === "low" ? sunC : c2;
    [[0.22, 0.1], [0.11, 0.2]].forEach(([hh, k], i) => c.fade(c.el("rect", { x: f(X0), y: f(hy - H * hh), width: f(WD), height: f(H * hh + 2), fill: mix(bg, glow, k) }, skyG), 1200, 200 + i * 300));
    const sx = X(150), mx = X(332), my = skyTop + H * 0.07, cel = c.el("g", {}, skyG);
    if (tod === "low") { const r = H * 0.16, cy = hy - H * 0.05;
      F(cel, circ(sx, cy, r), sunC); c.draw(S(cel, circ(sx, cy, r - 7), { stroke: c3, "stroke-width": 1.5, opacity: 0.9 }), 1500, 1200);
      if (!c.still) cel.animate([{ transform: `translateY(${f(r * 1.3)}px)`, opacity: 0 }, { transform: "translateY(0px)", opacity: 1 }], { duration: 1800, delay: 200, fill: "both", easing: ease }); }
    else { const r = H * (tall ? 0.04 : 0.05);
      if (tod === "high") { F(cel, circ(mx, my, r), sunC);
        const ring = c.el("circle", { cx: f(mx), cy: f(my), r: f(r + 7), fill: "none", stroke: sunC, "stroke-width": 1.8, "stroke-dasharray": "2 7", "stroke-linecap": "round" }, cel);
        ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
        if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 40000, iterations: Infinity }); }
      else F(cel, `M${f(r * 0.3)} ${f(-r * 0.95)}A${f(r)} ${f(r)} 0 1 0 ${f(r * 0.3)} ${f(r * 0.95)}A${f(r * 1.22)} ${f(r * 1.22)} 0 0 1 ${f(r * 0.3)} ${f(-r * 0.95)}Z`, paper, { transform: `translate(${f(mx)} ${f(my)}) rotate(${-24 * dir}) scale(${dir} 1)` });
      c.fade(cel, 1000, 300); }
    if (!light) for (let i = 0; i < 5; i++) sparkle(c, skyG, X(c.rnd(20, 380)), c.rnd(w0 ? skyTop : T + H * 0.05, skyTop + H * 0.1), c.rnd(2.5, 4.5), [paper, c3, c2][i % 3]);
    const cloudC = light ? mix(bg, c2, 0.2) : mix(bg, paper, 0.13);
    for (let i = 0; i < 2; i++) { const l = c.rnd(60, 92), x = X(40 + i * 200) - (flip ? l : 0), y = skyTop + H * c.rnd(0.03, 0.1);
      const e = F(skyG, `M${f(x)} ${f(y)}q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 3)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0Z`, cloudC);
      c.fade(e, 1000, 500 + i * 300);
      if (c.loop) e.animate([{ transform: `translateX(${-22 * dir}px)` }, { transform: `translateX(${26 * dir}px)` }], { duration: 15000 + i * 6000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    const trail = S(skyG, `M${f(X(-30))} ${f(skyTop + H * 0.14)}Q${f(X(200))} ${f(skyTop - H * 0.02)} ${f(X(430))} ${f(skyTop + H * 0.05)}`, { stroke: ink, "stroke-width": 1.4, pathLength: 1, opacity: 0.7 });
    if (c.loop) { trail.style.strokeDasharray = ".16 1.5"; trail.animate([{ strokeDashoffset: 0.17 }, { strokeDashoffset: -1.02 }], { duration: 9000, delay: 2400, iterations: Infinity, fill: "backwards", easing: "cubic-bezier(.4,0,.3,1)" }); }
    else { trail.style.strokeDasharray = ".2 2"; trail.style.strokeDashoffset = -0.5; }
    const birds = c.el("g", {}, skyG), bx = X(70), by = skyTop + H * 0.09;
    [[0, 0], [14, 7], [-6, 12]].forEach(([dx, dy], i) => { const b = S(birds, `M${f(bx + dx - 6)} ${f(by + dy)}q3 -4 6 0q3 -4 6 0`, { stroke: ink, "stroke-width": 1.3 });
      b.style.transformBox = "fill-box"; b.style.transformOrigin = "center";
      if (c.loop) b.animate([{ transform: "scaleY(1)" }, { transform: "scaleY(.25)" }], { duration: 300 + i * 40, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    c.fade(birds, 800, 1600);
    if (c.loop) birds.animate([{ transform: `translate(${-130 * dir}px,0px)` }, { transform: `translate(${f(WD * dir)}px,${f(-H * 0.04)}px)` }], { duration: 30000, delay: -c.rnd(0, 20000), iterations: Infinity });
  
    /* far away: mountains with snow, or the haze of more city */
    const row = (wr, hr, roofs, gap) => { const out = []; let x = X0 - c.rnd(0, 14);
      while (x < X1) { const w = c.rnd(wr[0], wr[1]), roof = c.pick(roofs); let h = c.rnd(hr[0], hr[1]); h = Math.max(H * 0.05, Math.min(h, lim - roofH(roof, w, h)));
        out.push({ x, w, h, roof }); x += w + (c.rnd(0, 1) < gap ? c.rnd(4, 14) : 0); }
      return out; };
    if (mts) { let d = `M${f(X0)} ${f(hy)}`, snow = "", x = X0 - c.rnd(0, 40);
      while (x < X1) { const pw = c.rnd(70, 120), ph = Math.min(lim, H * c.rnd(0.1, 0.2)), low = H * c.rnd(0.02, 0.06), px = x + pw * 0.5, py = hy - ph, b = ph * 0.3, al = b * pw * 0.5 / ph, ar = b * pw * 0.5 / (ph - low);
        d += `L${f(px)} ${f(py)}L${f(x + pw)} ${f(hy - low)}`;
        snow += `M${f(px - al)} ${f(py + b)}L${f(px)} ${f(py)}L${f(px + ar)} ${f(py + b)}L${f(px + ar * 0.4)} ${f(py + b * 0.72)}L${f(px)} ${f(py + b * 1.05)}L${f(px - al * 0.45)} ${f(py + b * 0.72)}Z`; x += pw; }
      F(farG, d + `L${f(X1)} ${f(hy)}Z`, colF); F(farG, snow, mix(colF, paper, light ? 0.8 : 0.5)); }
    else F(farG, row([16, 30], [H * 0.1, H * 0.2], ["flat", "flat", "antenna", "setback"], 0.3).map((b) => bld(b.x, b.w, b.h, b.roof, hy)).join(""), colF);
    growUp(farG, 300);
  
    /* the middle of town, and the one thing everybody knows it by */
    F(midG, row([20, 34], kind === "towers" ? [H * 0.13, H * 0.25] : [H * 0.1, H * 0.19], RF[1], kind === "old" ? 0 : 0.5).map((b) => bld(b.x, b.w, b.h, b.roof, hy)).join(""), colM);
    growUp(midG, 500);
    const lx = X(236), LH = Math.min(lim - H * 0.025, H * 0.36);
    if (kind === "old") { const tw = H * 0.05, th = LH - tw * 1.7, nx = flip ? lx - tw / 2 - tw * 2.6 : lx + tw / 2, dx0 = flip ? lx + tw / 2 : lx - tw / 2 - tw * 1.9, td = bld(lx - tw / 2, tw, th, "spire", hy);
      F(lmG, td + bld(nx, tw * 2.6, LH * 0.3, "gable", hy) + bld(dx0, tw * 1.9, LH * 0.27, "dome", hy), colL);
      c.draw(S(lmG, td, { stroke: c3, "stroke-width": 1.5 }), 1500, 1500);
      c.draw(S(lmG, `M${f(lx)} ${f(hy - LH)}v${f(-H * 0.022)}M${f(lx - 3)} ${f(hy - LH - H * 0.013)}h6` + circ(lx, hy - th + tw * 0.6, tw * 0.24), { stroke: ink, "stroke-width": 1.2 }), 700, 2000);
      let ar = ""; for (let i = 0; i < 3; i++) { const ax = nx + tw * (0.45 + i * 0.75); ar += `M${f(ax)} ${f(hy - LH * 0.06)}v${f(-LH * 0.12)}a${f(tw * 0.16)} ${f(tw * 0.16)} 0 0 1 ${f(tw * 0.32)} 0v${f(LH * 0.12)}`; }
      c.draw(S(lmG, ar, { stroke: paper, "stroke-width": 1.1, opacity: 0.85 }), 800, 2100); }
    else if (kind === "towers") { const tw = H * 0.034, td = `M${f(lx - tw)} ${f(hy)}L${f(lx - tw * 0.6)} ${f(hy - LH * 0.78)}L${f(lx - 1)} ${f(hy - LH)}h2L${f(lx + tw * 0.6)} ${f(hy - LH * 0.78)}L${f(lx + tw)} ${f(hy)}Z`;
      F(lmG, td + bld(lx + tw * 1.3, tw * 1.6, LH * 0.6, "slant", hy) + bld(lx - tw * 2.9, tw * 1.5, LH * 0.5, "round", hy), colL);
      c.draw(S(lmG, td, { stroke: c3, "stroke-width": 1.5 }), 1500, 1500);
      let bands = ""; for (let i = 1; i < 6; i++) { const yy = hy - LH * 0.13 * i, hw = tw * (1 - 0.085 * i); bands += `M${f(lx - hw)} ${f(yy)}h${f(2 * hw)}`; }
      c.draw(S(lmG, bands, { stroke: paper, "stroke-width": 1, opacity: 0.7 }), 900, 2000); }
    else { const tw = H * 0.03, py = hy - LH * 0.66, td = `M${f(lx - tw * 0.32)} ${f(hy)}L${f(lx - tw * 0.16)} ${f(py)}h${f(-tw * 0.75)}l${f(tw * 0.3)} ${f(-tw * 0.55)}h${f(tw * 1.22)}l${f(tw * 0.3)} ${f(tw * 0.55)}h${f(-tw * 0.75)}L${f(lx + tw * 0.32)} ${f(hy)}Z`;
      F(lmG, td + `M${f(lx - tw * 0.12)} ${f(py - tw * 0.55)}L${f(lx)} ${f(hy - LH)}L${f(lx + tw * 0.12)} ${f(py - tw * 0.55)}Z` + bld(lx + tw * 1.2, tw * 1.8, LH * 0.4, "setback", hy) + bld(lx - tw * 3, tw * 1.7, LH * 0.33, "flat", hy), colL);
      c.draw(S(lmG, td, { stroke: c3, "stroke-width": 1.4 }), 1500, 1500);
      const tip = c.el("circle", { cx: f(lx), cy: f(hy - LH), r: 2, fill: hi }, lmG);
      if (c.loop) tip.animate([{ opacity: 1 }, { opacity: 0.15 }], { duration: 900, direction: "alternate", iterations: Infinity }); }
    growUp(lmG, 800);
  
    /* the near street of houses: windows lit and going out; one of them is home */
    const near = row(kind === "old" ? [22, 34] : [28, 46], [H * 0.07, H * (kind === "old" ? 0.13 : 0.19)], RF[0], 0.25);
    let home = near[0]; near.forEach((b) => { if (Math.abs(b.x + b.w / 2 - X(322)) < Math.abs(home.x + home.w / 2 - X(322))) home = b; });
    home.h = Math.min(home.h, H * 0.12); if (!/gable|flat|step|chimney/.test(home.roof)) home.roof = kind === "old" ? "gable" : "flat";
    F(nearG, near.map((b) => bld(b.x, b.w, b.h, b.roof, hy)).join(""), c1);
    let dark = ""; const lit = [];
    near.forEach((b) => { const cols = Math.floor((b.w - 5 * q) / (7 * q)), rows = Math.min(9, Math.floor((b.h - 7 * q) / (9 * q))); if (cols < 1 || rows < 1) return;
      const x0 = b.x + (b.w - (cols * 7 - 3.4) * q) / 2;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const ax = x0 + i * 7 * q, ay = hy - b.h + 5 * q + j * 9 * q;
        if (b === home) lit.unshift([ax, ay, 1]); else if (c.rnd(0, 1) < 0.3) lit.push([ax, ay, 0]); else dark += `M${f(ax)} ${f(ay)}h${f(3.6 * q)}v${f(4.6 * q)}h${f(-3.6 * q)}Z`; } });
    if (dark) F(nearG, dark, mix(c1, bg, 0.5));
    const litEls = [];
    lit.slice(0, 120).forEach(([ax, ay, hm]) => { const e = c.el("rect", { x: f(ax), y: f(ay), width: f(3.6 * q), height: f(4.6 * q), fill: paper }, nearG); if (!hm) { e._on = true; litEls.push(e); } });
    growUp(nearG, 700);
    if (litEls.length) c.after(2600, () => c.every(700, () => { const e = c.pick(litEls); e._on = !e._on; e.animate([{ opacity: e._on ? 0.12 : 1 }, { opacity: e._on ? 1 : 0.12 }], { duration: 500, fill: "forwards" }); }));
    const treeG = c.el("g", {}, pinG), treeC = mix(bg, c2, 0.6);
    for (let x = X0 + c.rnd(0, 30); x < X1; x += c.rnd(kind === "towers" ? 50 : 26, kind === "towers" ? 110 : 64)) { const r = c.rnd(4, 7) * q; c.el("circle", { cx: f(x), cy: f(hy - r * 0.8), r: f(r), fill: treeC }, treeG); }
    c.fade(treeG, 700, 1500);
    if (kind === "towers") { const wr = H * 0.07, cx = X(186), cy = hy - wr - 4, wg = c.el("g", { fill: "none", stroke: ink, "stroke-width": 1.3, "stroke-linecap": "round" }, pinG), rot = c.el("g", {}, wg);
      c.draw(S(wg, `M${f(cx)} ${f(cy)}L${f(cx - wr * 0.5)} ${f(hy)}M${f(cx)} ${f(cy)}L${f(cx + wr * 0.5)} ${f(hy)}`, {}), 700, 1700);
      c.draw(S(rot, circ(cx, cy, wr), { stroke: c3, "stroke-width": 1.8 }), 1200, 1800); c.draw(S(rot, circ(cx, cy, wr * 0.8), { "stroke-width": 0.9 }), 1200, 1900);
      let sp = ""; for (let i = 0; i < 8; i++) { const a = i * TAU / 8; sp += `M${f(cx)} ${f(cy)}L${f(cx + Math.cos(a) * wr)} ${f(cy + Math.sin(a) * wr)}`; c.el("circle", { cx: f(cx + Math.cos(a) * wr), cy: f(cy + Math.sin(a) * wr), r: f(2.2 * q), fill: i % 2 ? hi : paper, stroke: "none" }, rot); }
      c.draw(S(rot, sp, { "stroke-width": 0.9 }), 1000, 2000);
      rot.style.transformBox = "fill-box"; rot.style.transformOrigin = "center";
      if (c.loop) rot.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 60000, iterations: Infinity });
      c.fade(wg, 600, 1700); }
    const hx = home.x + home.w / 2, hTop = hy - home.h - roofH(home.roof, home.w, home.h), pr = tall ? 9 : 7.5, pg = pin(pinG, hx, hTop - 5, pr);
    if (!c.still) pg.animate([{ transform: "translateY(-70px)", opacity: 0 }, { transform: "translateY(0px)", opacity: 1 }], { duration: 700, delay: 2600, fill: "both", easing: "cubic-bezier(.3,1.4,.5,1)" });
    if (c.loop) c.after(3400, () => { pg.animate([{ transform: "translateY(0px)" }, { transform: "translateY(-4px)" }], { duration: 1100, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      c.every(2600, () => { const e = c.el("circle", { cx: f(hx), cy: f(hTop - 3), r: 3, fill: "none", stroke: hi, "stroke-width": 1.5 }, pinG); e.animate([{ r: 3, opacity: 0.9 }, { r: 26, opacity: 0 }], { duration: 1300, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); }); });
  
    /* between the town and the balcony: the river with a boat on it, or the street with its tram */
    const bandC = water ? mix(bg, c2, 0.3) : mix(bg, c1, 0.14), band = c.el("g", {}, bandG);
    c.el("rect", { x: f(X0), y: f(hy), width: f(WD), height: f(B - hy + 8), fill: bandC }, band);
    c.el("path", { d: `M${f(X0)} ${f(hy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, band);
    if (water) {
      for (let i = 0; i < 4; i++) { let d = `M${f(X0 - 40)} ${f(hy + (fy - hy) * (0.14 + i * 0.22))}q10 ${i % 2 ? 3 : -3} 20 0`; const n = Math.ceil((WD + 80) / 20); for (let j = 1; j < n; j++) d += "t20 0";
        const wv = S(band, d, { stroke: [c1, ink, c3, c2][i], "stroke-width": 1, opacity: 0.4 }); c.draw(wv, 1400, 500 + i * 120);
        if (c.loop) wv.animate([{ transform: "translate(-18px,-1px)" }, { transform: "translate(18px,1px)" }], { duration: 5200 + i * 800, delay: -i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      const rx0 = tod === "low" ? sx : mx;
      for (let i = 0; i < 5; i++) { const hw = (15 - i * 2.4) * q, e = S(band, `M${f(rx0 - hw)} ${f(hy + 5 + i * 6 * q)}h${f(2 * hw)}`, { stroke: tod === "low" || tod === "high" ? sunC : paper, "stroke-width": 1.8, opacity: 0.85 });
        e.style.transformBox = "fill-box"; e.style.transformOrigin = "center"; c.fade(e, 600, 1500 + i * 120, 0.85);
        if (c.loop) e.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(.45)" }], { duration: 900 + i * 260, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      const bx0 = X(250), by0 = hy + (ry - hy) * 0.62, boat = c.el("g", {}, band), bob = c.el("g", {}, boat);
      if (kind === "old" && sail) { F(bob, `M${f(bx0 - 24 * q)} ${f(by0)}h${f(48 * q)}l${f(-5 * q)} ${f(4 * q)}h${f(-38 * q)}Z`, c3);
        S(bob, `M${f(bx0 - 16 * q)} ${f(by0)}v${f(-12 * q)}M${f(bx0 - 12 * q)} ${f(by0 - 12 * q)}L${f(bx0 - 25 * q)} ${f(by0 + 7 * q)}M${f(bx0 + 6 * q)} ${f(by0)}v${f(-5 * q)}`, { stroke: ink, "stroke-width": 1.5 });
        F(bob, circ(bx0 - 16 * q, by0 - 14.5 * q, 2.5 * q) + circ(bx0 + 6 * q, by0 - 7.5 * q, 2.4 * q), ink); }
      else { F(bob, `M${f(bx0 - 14 * q)} ${f(by0)}h${f(28 * q)}l${f(-5 * q)} ${f(5 * q)}h${f(-18 * q)}Z`, ink);
        F(bob, `M${f(bx0)} ${f(by0 - 2 * q)}V${f(by0 - 22 * q)}L${f(bx0 + 12 * q)} ${f(by0 - 2 * q)}Z`, paper); F(bob, `M${f(bx0 - 2 * q)} ${f(by0 - 2 * q)}V${f(by0 - 17 * q)}L${f(bx0 - 10 * q)} ${f(by0 - 2 * q)}Z`, c3); }
      S(bob, `M${f(bx0 - 30 * q)} ${f(by0 + 7 * q)}h${f(60 * q)}`, { stroke: paper, "stroke-width": 1, opacity: 0.6 });
      c.fade(boat, 800, 1800);
      if (c.loop) { bob.animate([{ transform: "translateY(-1.2px)" }, { transform: "translateY(1.2px)" }], { duration: 1500, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
        const a = X0 - 60 - bx0, b = X1 + 60 - bx0; boat.animate([{ transform: `translateX(${f(dir > 0 ? a : b)}px)` }, { transform: `translateX(${f(dir > 0 ? b : a)}px)` }], { duration: 42000, delay: -c.rnd(12000, 24000), iterations: Infinity }); }
    } else {
      const roadY = hy + (ry - hy) * 0.72, th = Math.min(22, (ry - hy) * 0.42), tl = th * 3.6, wireY = roadY - th - Math.min(9, th * 0.5), tx0 = X(250);
      S(band, `M${f(X0)} ${f(roadY + 3)}H${f(X1)}`, { stroke: ink, "stroke-width": 1.2, opacity: 0.55 });
      S(band, `M${f(X0)} ${f(roadY + (fy - roadY) * 0.5)}H${f(X1)}`, { stroke: ink, "stroke-width": 1.2, opacity: 0.35, "stroke-dasharray": "10 12" });
      S(band, `M${f(X0)} ${f(wireY)}H${f(X1)}`, { stroke: ink, "stroke-width": 0.8, opacity: 0.5 });
      for (let x = X0 + 40; x < X1; x += 118) { S(band, `M${f(x)} ${f(roadY + 3)}V${f(wireY - 3)}`, { stroke: ink, "stroke-width": 1.2, opacity: 0.7 }); const lamp = c.el("circle", { cx: f(x), cy: f(wireY - 4), r: 2.2, fill: paper }, band);
        if (c.loop) lamp.animate([{ opacity: 1 }, { opacity: 0.5 }], { duration: c.rnd(1400, 2600), direction: "alternate", iterations: Infinity }); }
      const tram = c.el("g", {}, band);
      S(tram, `M${f(tx0 - 5)} ${f(roadY - th)}L${f(tx0)} ${f(wireY)}L${f(tx0 + 5)} ${f(roadY - th)}`, { stroke: ink, "stroke-width": 1 });
      c.el("rect", { x: f(tx0 - tl / 2), y: f(roadY - th), width: f(tl), height: f(th - 2), rx: 4, fill: c2 }, tram);
      c.el("rect", { x: f(tx0 - tl / 2), y: f(roadY - th * 0.38), width: f(tl), height: f(th * 0.2), fill: c3 }, tram);
      for (let i = 0; i < 5; i++) c.el("rect", { x: f(tx0 - tl / 2 + tl * (0.06 + i * 0.185)), y: f(roadY - th * 0.84), width: f(tl * 0.13), height: f(th * 0.34), rx: 1, fill: paper }, tram);
      F(tram, circ(tx0 - tl * 0.3, roadY + 0.5, 2.4) + circ(tx0 + tl * 0.3, roadY + 0.5, 2.4), ink);
      c.fade(tram, 600, 1600);
      if (c.loop) { const a = X0 - tl - tx0, b = X1 + tl - tx0; tram.animate([{ transform: `translateX(${f(dir > 0 ? a : b)}px)`, easing: "cubic-bezier(.2,.6,.3,1)" }, { transform: "translateX(0px)", offset: 0.4 }, { transform: "translateX(0px)", offset: 0.58, easing: "cubic-bezier(.6,0,.8,.4)" }, { transform: `translateX(${f(dir > 0 ? b : a)}px)` }], { duration: 16000, delay: 1600, iterations: Infinity, fill: "backwards" }); }
    }
  
    /* the balcony: boards, balusters, and a rail whose colour lines keep running */
    const floorC = mix(bg, c1, 0.3), fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(fy), width: f(WD), height: f(floorH + 8), fill: floorC }, fl);
    let bd = ""; for (let i = -8; i <= 8; i++) { const x = 200 + i * 44; bd += `M${f(x)} ${f(fy)}L${f(200 + (x - 200) * 1.5)} ${f(B + 6)}`; }
    c.el("path", { d: bd, fill: "none", stroke: mix(floorC, ink, 0.2), "stroke-width": 1 }, fl);
    c.el("path", { d: `M${f(X0)} ${f(fy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0px)" }], { duration: 900, delay: 100, fill: "both", easing: ease });
    let bal = ""; for (let x = X0 + 6; x < X1; x += 15 * q) bal += `M${f(x)} ${f(ry)}V${f(fy)}`;
    c.draw(S(railG, bal, { stroke: ink, "stroke-width": 1.2, opacity: 0.8 }), 1100, 1000);
    L(railG, `M${f(flip ? X1 : X0)} ${f(ry)}H${f(flip ? X0 : X1)}`, { w: 3, at: 800, dur: 1100, sp: 2.6, run: true, runDur: 7000, period: 7600 });
  
    /* the person at the rail, seen from behind, looking out over their town */
    const G = c.el("g", { transform: `translate(${f(figX)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G), lw = 2.2 / s;
    const legs = "M-16 -90C-17 -60 -14 -30 -13 -3H-2L0 -76L2 -3H13C14 -30 17 -60 16 -90", tor = "M-17 -88C-20 -110 -26 -130 -24 -146Q-12 -156 0 -155Q12 -156 24 -146C26 -130 20 -110 17 -88Z";
    const armL = "M-23 -144C-36 -134 -42 -120 -40 -106L-24 -103", armR = pose ? "M23 -144C36 -150 44 -166 46 -184" : "M23 -144C36 -134 42 -120 40 -106L24 -103";
    const hairD = hair === 2 ? "M-13 -173C-15 -190 15 -190 13 -173C15 -160 15 -150 13 -142H-13C-15 -150 -15 -160 -13 -173Z" : "M-13 -169C-15 -188 15 -188 13 -169Q0 -163 -13 -169Z" + (hair === 1 ? circ(0, -189, 6) : "");
    const part = (par) => { const g = c.el("g", { fill: "none" }, par || W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((Lg, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, Lg); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 800, 1500 + di * 110 + (2 - i) * 90); }); di++; };
    const cut = c.el("g", { stroke: bg, "stroke-width": f(3 / s) }, W);
    F(cut, legs + "Z", mix(bg, ink, 0.18)); F(cut, tor, bg); c.fade(cut, 600, 1200);
    c.fade(F(W, tor, swC, { transform: `translate(${f(3 / s)} ${f(2 / s)})`, opacity: 0.94 }), 900, 1500, 0.94);
    const body = part(); ln(body, legs); ln(body, tor); ln(body, "M-8 -153Q0 -149 8 -153", true); ln(body, "M-16 -95H16", true);
    c.fade(S(W, armL, { stroke: swC, "stroke-width": 8 }), 700, 1700); ln(body, armL);
    const armG = c.el("g", {}, W); c.fade(S(armG, armR, { stroke: swC, "stroke-width": 8 }), 700, 1800);
    const ap = part(armG); ln(ap, armR);
    if (pose) { c.fade(F(armG, circ(47, -189, 4.5), bg), 500, 2000); ln(ap, circ(47, -189, 4.5));
      armG.style.transformBox = "fill-box"; armG.style.transformOrigin = "0% 100%";
      if (c.loop) armG.animate([{ transform: "rotate(-7deg)" }, { transform: "rotate(9deg)" }], { duration: 620, delay: 3200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    const hG = c.el("g", {}, W); c.fade(F(hG, circ(0, -171, 13), bg), 500, 1300); c.fade(F(hG, hairD, light ? c.fg : c3), 700, 1900);
    ln(part(hG), circ(0, -171, 13));
    hG.style.transformBox = "fill-box"; hG.style.transformOrigin = "50% 100%";
    if (c.loop) hG.animate([{ transform: "rotate(-3deg)" }, { transform: "rotate(3.5deg)" }], { duration: 3400, delay: 3000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
  
    /* on the rail: a mug that steams, a plant, and one small thing of their own */
    const mgx = figX + dir * 54 * s, mg = c.el("g", {}, objG), mt = ry - 1.5 - 10 * s;
    F(mg, `M${f(mgx - 4.5 * s)} ${f(mt)}h${f(9 * s)}v${f(8 * s)}q0 ${f(2 * s)} ${f(-2 * s)} ${f(2 * s)}h${f(-5 * s)}q${f(-2 * s)} 0 ${f(-2 * s)} ${f(-2 * s)}Z`, paper);
    S(mg, `M${f(mgx + dir * 4.5 * s)} ${f(mt + 2 * s)}q${f(dir * 5 * s)} ${f(2.5 * s)} 0 ${f(5 * s)}`, { stroke: paper, "stroke-width": 1.6 });
    c.fade(mg, 500, 2300);
    [-2, 2].forEach((dx, i) => { const st = S(objG, `M${f(mgx + dx * s)} ${f(mt - 3)}q${f(4 * s)} ${f(-5 * s)} 0 ${f(-10 * s)}t0 ${f(-10 * s)}`, { stroke: ink, "stroke-width": 1.2, opacity: 0.8 });
      if (c.loop) { st.setAttribute("pathLength", 1); st.style.strokeDasharray = ".5 1"; st.animate([{ strokeDashoffset: 0.5 }, { strokeDashoffset: -1 }], { duration: 2600, delay: 2600 + i * 900, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); } });
    const px = X(356), pb = ry - 1.5, plant = c.el("g", {}, objG), leaves = c.el("g", {}, plant);
    [-58, -30, 0, 30, 58].forEach((a, i) => { const r = a * Math.PI / 180, ll = (i % 2 ? 26 : 21) * q, tx = px + Math.sin(r) * ll, ty = pb - 12 * q - Math.cos(r) * ll, mxp = (px + tx) / 2, myp = (pb - 12 * q + ty) / 2, nx = Math.cos(r) * 5 * q, ny = Math.sin(r) * 5 * q;
      F(leaves, `M${f(px)} ${f(pb - 11 * q)}Q${f(mxp + nx)} ${f(myp + ny)} ${f(tx)} ${f(ty)}Q${f(mxp - nx)} ${f(myp - ny)} ${f(px)} ${f(pb - 11 * q)}Z`, i % 2 ? c2 : mix(c2, bg, 0.35)); });
    leaves.style.transformBox = "fill-box"; leaves.style.transformOrigin = "50% 100%";
    if (c.loop) leaves.animate([{ transform: "rotate(-2.5deg)" }, { transform: "rotate(3deg)" }], { duration: 2800, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    F(plant, `M${f(px - 8 * q)} ${f(pb)}l${f(-2 * q)} ${f(-12 * q)}h${f(20 * q)}l${f(-2 * q)} ${f(12 * q)}Z`, c3);
    c.fade(plant, 600, 2400);
    const own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
    if (own) { const sz = Math.min(40, H * 0.09); prop(c, objG, own, X(292), ry - sz / 2 - 3, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
  
    /* their words: the city in script across the sky (written once, its colour lines echo that one line of text), a line under it, a line on the boards */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(54, H * 0.11), wy = T + H * 0.13;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.13 + Math.min(54, H * 0.11) * 0.6 + 16, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(284), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 190 }); if (t) { t.setAttribute("stroke", floorC); t.setAttribute("x", f(Math.min(Math.max(X(284), 8 + t._hw), 392 - t._hw))); } }
  };

  // postcard — a traveller with a backpack at a lookout rail, photographing or pointing at the place they went (bridge and clock tower, coast hill with cable car, peaks with a waterfall, old campus tower or city skyline, chosen from their words), sun or moon behind it, a plane crossing, water or a path running to it; the place written in script across the sky
  TEMPLATES.postcard = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (c.words.join(" ") + " " + (c.spec.props || []).join(" ")).toLowerCase(), guess = c.pick(["bridge", "coast", "peaks", "campus", "city"]);
    const kind = /bridge|westminster|london|thames|river|canal|venice|paris|prague|桥/.test(said) ? "bridge"
      : /\brio\b|beach|coast|island|\bsea\b|ocean|\bbay\b|harbou?r|hawaii|sydney|lisbon|海|岛/.test(said) ? "coast"
      : /mountain|hik(e|ing)|trail|water|falls|lake|park|alps|canyon|forest|adventur|山|水|湖/.test(said) ? "peaks"
      : /universit|college|campus|princeton|carnegie|cambridge|oxford|visiting|museum|cathedral|castle|temple|old town|大学|寺/.test(said) ? "campus"
      : /singapore|\bla\b|los angeles|new york|nyc|tokyo|hong kong|shanghai|seoul|city|downtown|skyline|conference|iclr|neurips|siggraph|cvpr|icml|城/.test(said) ? "city" : guess;
    const coin = c.rnd(0, 1), pose = /photo|camera|摄影|拍/.test(said) ? 0 : coin < 0.6 ? 0 : 1, tod = c.int(0, 2), hair = c.int(0, 2), hat = c.rnd(0, 1) < 0.45;
    const wet = kind === "bridge" || kind === "coast" || kind === "peaks";
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    const floorH = H * (tall ? 0.22 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.35, hy = T + H * (tall ? 0.6 : 0.62), bh = gy - hy;
    const s = Math.min(H * (c.node ? 0.5 : 0.44) / 190, 1.25), ox = X(c.node ? 110 : 86), lw = (c.node ? 3.6 : 2.2) / s;
    const topY = T + H * (w0 ? 0.36 : c.node ? 0.14 : 0.2) + (pose === 1 ? 26 : 0);
    const Lh = Math.min(hy - topY, 149), q = Lh / 142, lx = X(c.node ? 266 : 268), ltop = hy - Lh, llw = (c.node ? 3 : 1.8) / q;
    const back = c.el("g"), skyG = c.el("g"), landG = c.el("g"), bandG = c.el("g"), floorG = c.el("g"), figG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const ease = "cubic-bezier(.2,.8,.2,1)", movers = [];
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the sky: sun high, sun setting into the horizon, or a moon; stars, clouds */
    const sx = lx - dir * q * 64, sun = c.el("g", {}, skyG);
    let sy, sr;
    if (tod === 2) { sr = Lh * 0.17; sy = hy - Lh * 0.8;
      c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr), fill: paper }, sun);
      c.el("circle", { cx: f(sx + dir * sr * 0.45), cy: f(sy - sr * 0.2), r: f(sr * 0.9), fill: bg }, sun);
    } else { sr = tod === 0 ? Lh * 0.3 : Lh * 0.46; sy = tod === 0 ? hy - Lh * 0.68 : hy - sr * 0.15;
      c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr), fill: sunC }, sun);
      c.draw(c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr - 7), fill: "none", stroke: c3, "stroke-width": c.node ? 3 : 1.5, opacity: 0.9 }, sun), 1500, 900);
      if (tod === 0) { const ring = c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr + 6), fill: "none", stroke: sunC, "stroke-width": c.node ? 3 : 1.8, "stroke-dasharray": "2 7", "stroke-linecap": "round" }, sun);
        ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
        if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 40000, iterations: Infinity }); }
    }
    sun.style.transformBox = "view-box"; sun.style.transformOrigin = `${f(sx)}px ${f(sy)}px`;
    if (!c.still) sun.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
    let plane = null, trail = null;
    if (!c.node) {
      const skyTop = w0 ? T + H * 0.34 : T + H * 0.07;
      for (let i = 0; i < (tod === 2 ? 5 : 2); i++) sparkle(c, skyG, X(c.rnd(150, 392)), c.rnd(skyTop, ltop + Lh * 0.35), c.rnd(3, 5.5), [c3, ink, c2][i % 3]);
      const cloudC = light ? mix(bg, c.fg, 0.1) : mix(bg, paper, 0.22);
      const cloud = (x, y, l) => `M${f(x)} ${f(y)}q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 3)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0Z`;
      [[176, 0.3, 70], [372, 0.52, 54]].forEach(([x, v, l], i) => { const e = c.el("path", { d: cloud(X(x) - l / 2, ltop + Lh * v, l), fill: cloudC }, skyG);
        c.fade(e, 900, 600 + i * 300);
        if (c.loop) e.animate([{ transform: `translateX(${-18 * dir}px)` }, { transform: `translateX(${22 * dir}px)` }], { duration: 11000 + i * 4000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
      trail = c.el("path", { d: "", fill: "none", stroke: ink, "stroke-width": 1.3, "stroke-dasharray": "2 5", "stroke-linecap": "round", opacity: 0.8 }, skyG);
      plane = c.el("path", { d: "M8 0L-2 -1.6L-6 -7H-8L-6 -1.6L-9 -1.2L-10.5 -4H-11.5L-11 0L-11.5 4H-10.5L-9 1.2L-6 1.6L-8 7H-6L-2 1.6Z", fill: ink }, skyG);
    }
  
    /* the place itself: flat shapes rising over the horizon, lines drawn on top */
    const far = mix(bg, c2, 0.5), mid = mix(c1, bg, 0.35);
    const LW = c.el("g", {}, landG), LG = c.el("g", { transform: `translate(${f(lx)} ${f(hy)}) scale(${(dir * q).toFixed(3)} ${q.toFixed(3)})`, "stroke-linecap": "round", "stroke-linejoin": "round" }, LW);
    if (!c.still) LW.animate([{ transform: `translateY(${f(Lh + 24)}px)` }, { transform: "translateY(0px)" }], { duration: 1200, delay: 300, fill: "both", easing: ease });
    let li = 0;
    const fl = (d, col) => c.el("path", { d, fill: col, stroke: "none" }, LG);
    const st = (d, echo, thin) => {
      if (echo) c.draw(c.el("path", { d, fill: "none", stroke: c3, "stroke-width": f(llw * 0.85), transform: `translate(${f(2 / q)} ${f(-1.5 / q)})`, opacity: 0.9 }, LG), 1000, 1500 + li * 90);
      const p = c.el("path", { d, fill: "none", stroke: ink, "stroke-width": f(llw * (thin ? 0.6 : 1)), opacity: thin ? 0.8 : 1 }, LG); c.draw(p, 1000, 1400 + li * 90); li++; return p; };
    if (kind === "bridge") {
      fl("M-125 -36H60V0H48Q25 -32 2 0H-8Q-31 -32 -54 0H-64Q-87 -32 -110 0H-125Z", far); fl("M84 -56H125V0H84Z", far);
      fl("M56 0V-112L70 -142L84 -112V0Z", c1); fl(circ(70, -92, 9.5), paper);
      st("M-125 -36H56M-125 -29H56", true); st("M-92 -36v-13M-36 -36v-13M20 -36v-13");
      const lamps = fl(circ(-92, -51, 2.6) + circ(-36, -51, 2.6) + circ(20, -51, 2.6), c3);
      if (c.loop) lamps.animate([{ opacity: 1 }, { opacity: 0.35 }], { duration: 1700, direction: "alternate", iterations: Infinity });
      st("M56 0V-112L70 -142L84 -112V0", true); st("M56 -112H84M56 -74H84M63 -68V-8M70 -68V-8M77 -68V-8", false, true);
      st("M84 -56H125M92 -56v-9M104 -56v-9M116 -56v-9");
      c.el("path", { d: "M70 -92L75 -89.5", stroke: c.fg === paper ? bg : c.fg, "stroke-width": f(llw * 0.8), fill: "none" }, LG);
      const hand = c.el("path", { d: "M70 -92V-99.5", stroke: light ? c.fg : bg, "stroke-width": f(llw * 0.8), fill: "none" }, LG);
      hand.style.transformBox = "fill-box"; hand.style.transformOrigin = "50% 100%";
      if (c.loop) hand.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 24000, iterations: Infinity });
    } else if (kind === "coast") {
      fl("M70 0Q98 -44 125 -34V0Z", far); fl("M-125 0C-112 -44 -94 -74 -68 -74C-42 -74 -30 -30 -16 0Z", far);
      fl("M-44 0C-32 -62 -12 -140 22 -140C54 -140 64 -62 82 0Z", c1);
      st("M-44 0C-32 -62 -12 -140 22 -140C54 -140 64 -62 82 0", true); st("M-125 0C-112 -44 -94 -74 -68 -74C-42 -74 -30 -30 -16 0");
      st("M6 -118Q16 -96 12 -64M34 -122Q46 -92 50 -56", false, true); st("M-68 -74Q-24 -92 14 -138", false, true);
      const car = c.el("path", { d: "M-5 1.5h10v7h-10ZM0 1.5V0", fill: c3, stroke: ink, "stroke-width": f(llw * 0.5) }, LG);
      movers.push((t) => { const u = 0.5 + 0.5 * Math.sin(t / 5200), v = 1 - u; car.setAttribute("transform", `translate(${f(v * v * -68 + 2 * v * u * -24 + u * u * 14)} ${f(v * v * -74 + 2 * v * u * -92 + u * u * -138)})`); });
    } else if (kind === "peaks") {
      fl("M-125 0L-84 -62L-58 -34L-30 -88L-6 -50L10 0Z", far);
      fl("M-70 0L-26 -70L-4 -44L30 -140L78 -52L98 -74L125 -26V0Z", c1);
      fl("M30 -140L16 -100L24 -107L31 -97L38 -107L45 -98L52 -100Z", paper);
      st("M-70 0L-26 -70L-4 -44L30 -140L78 -52L98 -74L125 -26", true); st("M-125 0L-84 -62L-58 -34");
      const wf = "M-4 -44C-8 -28 -2 -14 -6 0";
      c.fade(c.el("path", { d: wf, fill: "none", stroke: paper, "stroke-width": 7 }, LG), 800, 1500);
      const run = c.el("path", { d: wf, fill: "none", stroke: c2, "stroke-width": 1.5, "stroke-dasharray": "3 6" }, LG);
      if (c.loop) run.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -18 }], { duration: 700, iterations: Infinity });
      fl("M96 0l8 -22l8 22ZM78 0l7 -18l7 18ZM-112 0l8 -22l8 22ZM-94 0l6 -16l6 16Z", c2);
    } else if (kind === "campus") {
      fl("M-112 0V-46L-68 -64L-24 -46V0Z", far); fl("M24 0V-52H112V0Z", far);
      fl("M-24 0V-112H24V0Z", c1); fl("M-24 -112L-18 -140L-12 -112ZM12 -112L18 -140L24 -112Z", c1);
      const win = fl("M-8 -62V-84Q0 -96 8 -84V-62Z", c3);
      if (c.loop) win.animate([{ opacity: 1 }, { opacity: 0.55 }], { duration: 2400, direction: "alternate", iterations: Infinity });
      st("M-24 0V-112L-18 -140L-12 -112H12L18 -140L24 -112V0", true); st("M-9 0V-22Q0 -36 9 -22V0"); st("M-8 -62V-84Q0 -96 8 -84V-62Z");
      st("M-112 0V-46L-68 -64L-24 -46M24 -52H112V0"); st("M-90 -12v-18M-68 -12v-26M-46 -12v-18M40 -14v-22M58 -14v-22M76 -14v-22M94 -14v-22", false, true);
      st("M0 -112V-142");
      const flag = fl("M0 -142q6 -4 12 0t12 0v9q-6 4 -12 0t-12 0Z", c3);
      flag.style.transformBox = "fill-box"; flag.style.transformOrigin = "0% 50%";
      if (c.loop) flag.animate([{ transform: "skewY(-7deg) scaleX(1)" }, { transform: "skewY(7deg) scaleX(.9)" }], { duration: 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      fl(circ(-120, -22, 15) + circ(120, -18, 13), c2); st("M-120 -8V0M120 -6V0", false, true);
    } else {
      let x = -124;
      for (let i = 0; i < 7 && x < 100; i++) { const w = c.rnd(26, 40), h = i === 3 ? 124 : c.rnd(48, 112), col = [far, c1, mid][i % 3];
        fl(`M${f(x)} 0V${f(-h)}H${f(x + w)}V0Z`, col);
        let wd = ""; for (let cx = x + 7; cx < x + w - 4; cx += 8) wd += `M${f(cx)} ${f(-h + 9)}V-6`;
        const wn = c.el("path", { d: wd, fill: "none", stroke: i % 2 ? c3 : paper, "stroke-width": 2.4, "stroke-dasharray": "3 6", "stroke-linecap": "butt", opacity: 0.9 }, LG);
        if (c.loop) wn.animate([{ opacity: 0.9 }, { opacity: 0.35 }], { duration: c.rnd(1600, 3400), delay: -c.rnd(0, 2000), direction: "alternate", iterations: Infinity });
        if (i % 3 === 1 || i === 3) st(`M${f(x)} 0V${f(-h)}H${f(x + w)}V0`, i === 3);
        if (i === 3) st(`M${f(x + w / 2)} -124V-142M${f(x + w / 2 - 5)} -124h10`);
        x += w - 2; }
    }
  
    /* between there and here: water with moving waves and a small boat, or land with the path running to the place */
    const bandC = wet ? mix(bg, c2, 0.3) : mix(bg, c3, 0.18);
    c.el("rect", { x: f(X0), y: f(hy), width: f(X1 - X0), height: f(B - hy + 8), fill: bandC }, bandG);
    c.el("path", { d: `M${f(X0)} ${f(hy)}H${f(X1)}`, stroke: ink, "stroke-width": c.node ? 2 : 1, opacity: 0.55, fill: "none" }, bandG);
    if (wet) {
      for (let i = 0; i < 4; i++) { let d = `M${f(X0 - 40)} ${f(hy + bh * (0.2 + i * 0.22))}q10 ${i % 2 ? 3 : -3} 20 0`; const n = Math.ceil((X1 - X0 + 80) / 20);
        for (let j = 1; j < n; j++) d += "t20 0";
        const wv = c.el("path", { d, fill: "none", stroke: [paper, c3, ink, c2][i], "stroke-width": c.node ? 2 : 1.1, opacity: 0.45, "stroke-linecap": "round" }, bandG); c.draw(wv, 1400, 700 + i * 120);
        if (c.loop) wv.animate([{ transform: "translate(-18px,-1px)" }, { transform: "translate(18px,1px)" }], { duration: 5200 + i * 700, delay: -i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      const bq = c.node ? 1.7 : tall ? 1.5 : 1.1, bw = c.el("g", { transform: `translate(${f(X(196))} ${f(hy + bh * 0.42)}) scale(${(dir * bq).toFixed(2)} ${bq})` }, bandG), boat = c.el("g", {}, bw);
      c.el("path", { d: "M-13 0h26l-5 7h-16Z", fill: c1 }, boat); c.el("path", { d: "M1 -2V-24L13 -4Z", fill: paper }, boat); c.el("path", { d: "M-2 -4V-19L-10 -4Z", fill: c3 }, boat);
      c.fade(bw, 800, 1600);
      if (c.loop) boat.animate([{ transform: "translateX(-14px) rotate(-4deg)" }, { transform: "translateX(0px) rotate(3deg)" }, { transform: "translateX(14px) rotate(-4deg)" }], { duration: 7600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    } else {
      const pd = smooth([[X(130), gy + 4], [X(214), hy + bh * 0.58], [X(186), hy + bh * 0.26], [lx - dir * q * 6, hy]]);
      c.draw(c.el("path", { d: pd, fill: "none", stroke: mix(bandC, paper, 0.3), "stroke-width": c.node ? 12 : 9, "stroke-linecap": "round" }, bandG), 1400, 700);
      const dash = c.el("path", { d: pd, fill: "none", stroke: ink, "stroke-width": c.node ? 3 : 1.8, "stroke-dasharray": "2 9", "stroke-linecap": "round", opacity: 0.9 }, bandG);
      c.fade(dash, 700, 1700, 0.9);
      if (c.loop) dash.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -22 }], { duration: 1500, iterations: Infinity });
    }
  
    /* the lookout: terrace and rail */
    const floorC = mix(bg, c1, 0.3), fg = c.el("g", {}, floorG), ry = gy - 46 * s;
    let posts = ""; for (let x = X0 + 8; x < X1; x += 48) posts += `M${f(x)} ${f(gy)}V${f(ry)}`;
    c.el("path", { d: posts + `M${f(X0)} ${f(ry + (gy - ry) * 0.5)}H${f(X1)}`, fill: "none", stroke: ink, "stroke-width": c.node ? 2.6 : 1.5, opacity: 0.8 }, fg);
    c.el("path", { d: `M${f(X0)} ${f(ry)}H${f(X1)}`, fill: "none", stroke: ink, "stroke-width": c.node ? 4.5 : 2.8, "stroke-linecap": "round" }, fg);
    c.el("path", { d: `M${f(X0)} ${f(ry + 3.5)}H${f(X1)}`, fill: "none", stroke: c3, "stroke-width": c.node ? 2.4 : 1.4 }, fg);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fg);
    let bd = ""; for (let i = -7; i <= 7; i++) { const x = 200 + i * 46; bd += `M${f(x)} ${f(gy)}L${f(200 + (x - 200) * 1.9)} ${f(B + 6)}`; }
    c.el("path", { d: bd, fill: "none", stroke: mix(floorC, ink, 0.2), "stroke-width": 1 }, fg);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fg);
    c.el("ellipse", { cx: f(ox + dir * 6 * s), cy: f(baseY + 2), rx: f(50 * s), ry: f(floorH * 0.1), fill: mix(floorC, ink, 0.18) }, fg);
    if (!c.still) fg.animate([{ transform: `translateY(${f(floorH + 70)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* the traveller: one line with two colour lines beside it, flat prints under backpack, hat, camera or suitcase */
    const G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G), blobG = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, W);
    const part = () => { const g = c.el("g", {}, W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 900 + di * 110 + (2 - i) * 90); }); di++; };
    const blob = (d, col) => c.fade(c.el("path", { d, fill: col, stroke: "none", opacity: 0.92 }, blobG), 900, 1500, 0.92);
    const body = part(), pack = smooth([[-15, -151], [-33, -147], [-40, -122], [-36, -98], [-15, -96], [-15, -151]]);
    blob(pack, c1);
    if (hat) blob("M-11 -187Q-10 -202 2 -202Q13 -202 14 -187Z", c3);
    ln(body, circ(0, -177, 14));
    ln(body, hair === 2 ? "M5.6 -191Q-22.4 -189.6 -17.5 -156" : "M-14 -178Q-12.6 -195.2 7.7 -190.3");
    if (hair === 1 && !hat) ln(body, circ(-14.7, -188.2, 5.9));
    if (hat) { ln(body, "M-20 -187H23"); ln(body, "M-11 -187Q-10 -202 2 -202Q13 -202 14 -187"); }
    ln(body, smooth([[-4, -163], [-14, -148], [-15, -118], [-11, -90], [-16, -46], [-14, -3], [2, 0]]));
    ln(body, smooth([[4, -162], [10, -142], [8, -112], [1, -90], [10, -48], [8, -3], [24, 0]]));
    ln(body, pack); ln(body, "M-37 -116H-17M-8 -152Q3 -130 -12 -104", true);
    if (pose === 0) {
      blob("M18 -187H40V-171H18Z", c3);
      const rig = part(); ln(rig, "M18 -187H40V-171H18Z"); ln(rig, "M40 -184h6v10h-6"); ln(rig, "M24 -187v-4h7v4M20 -172Q9 -160 3 -163", true);
      ln(rig, smooth([[6, -150], [20, -134], [32, -150], [30, -170]])); ln(rig, smooth([[-10, -148], [6, -128], [22, -142], [24, -170]]));
    } else {
      blob("M30 -54H62V-6H30Z", c3);
      const cs = part(); ln(cs, "M30 -54H62V-6H30Z"); ln(cs, "M38 -54V-90H54V-54"); ln(cs, "M40 -46V-14M52 -46V-14", true); ln(cs, circ(36, -3, 3) + circ(56, -3, 3));
      ln(body, smooth([[8, -148], [16, -124], [28, -104], [40, -91]]));
      const pt = part(); ln(pt, smooth([[-8, -150], [14, -148], [36, -160], [56, -170]]));
      movers.push((t) => pt.setAttribute("transform", `rotate(${f(Math.sin(t / 700) * 4)} -8 -150)`));
    }
    movers.push((t) => W.setAttribute("transform", `rotate(${f(Math.sin(t / 1700) * 0.8)})`));
  
    /* a plane crossing with its dashed trail, birds by the place */
    const pyA = w0 ? T + H * 0.285 + 30 : T + H * 0.13, PL = [[X(-40), pyA + 10], [X(200), pyA - 22], [X(440), pyA + 2]];
    const pp = (u) => { const v = 1 - u; return [v * v * PL[0][0] + 2 * v * u * PL[1][0] + u * u * PL[2][0], v * v * PL[0][1] + 2 * v * u * PL[1][1] + u * u * PL[2][1]]; };
    const birds = [];
    if (!c.node) for (let i = 0; i < 3; i++) birds.push({ p: c.el("path", { d: "", fill: "none", stroke: ink, "stroke-width": 1.3, "stroke-linecap": "round", "stroke-linejoin": "round" }, fx), x: lx - dir * (34 + i * 24), y: ltop + Lh * (0.2 + (i % 2) * 0.1 + i * 0.03), ph: c.rnd(0, TAU) });
    if (birds.length) c.fade(fx, 800, 2000);
    c.frame((t) => {
      movers.forEach((m) => m(t));
      if (plane) { const u = (t / 16000 + 0.1) % 1, p = pp(u), p2 = pp(Math.min(1, u + 0.01)), a = Math.atan2(p2[1] - p[1], p2[0] - p[0]) * 180 / Math.PI, o = f(Math.max(0, Math.min(1, u * 8, (1 - u) * 8)));
        plane.setAttribute("transform", `translate(${f(p[0])} ${f(p[1])}) rotate(${f(a)})`); plane.setAttribute("opacity", o);
        let d = ""; for (let i = 0; i <= 8; i++) { const q2 = pp(Math.max(0, u - 0.03 - 0.2 * (i / 8))); d += (i ? "L" : "M") + f(q2[0]) + " " + f(q2[1]); }
        trail.setAttribute("d", d); trail.setAttribute("opacity", f(o * 0.8)); }
      birds.forEach((b, i) => { const a = 2 + Math.sin(t / 170 + b.ph) * 2.6, x = b.x + Math.sin(t / 4200 + b.ph) * 16, y = b.y + Math.cos(t / 3100 + i) * 5;
        b.p.setAttribute("d", `M${f(x - 5.5)} ${f(y - a)}Q${f(x - 2.4)} ${f(y - a - 2)} ${f(x)} ${f(y)}Q${f(x + 2.4)} ${f(y - a - 2)} ${f(x + 5.5)} ${f(y - a)}`); });
    }, 30);
  
    if (c.node) return;
  
    /* the moment: viewfinder corners on the place and prints leaving the camera, or a pin dropped on it */
    if (pose === 0) {
      const Cx = ox + dir * s * 46, Cy = baseY - s * 179, bx0 = lx - 104 * q, bx1 = lx + 104 * q, by0 = ltop - 8, by1 = hy + 8, k = 14;
      const br = c.el("path", { d: `M${f(bx0)} ${f(by0 + k)}V${f(by0)}h${k}M${f(bx1 - k)} ${f(by0)}h${k}v${k}M${f(bx1)} ${f(by1 - k)}V${f(by1)}h${-k}M${f(bx0 + k)} ${f(by1)}h${-k}v${-k}`, fill: "none", stroke: ink, "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }, fx);
      c.draw(br, 900, 2600);
      const photo = (x, y, rot) => { const w = c.el("g", { transform: `translate(${f(x)} ${f(y)}) rotate(${rot})` }, fx), g = c.el("g", {}, w);
        c.el("rect", { x: -9, y: -11, width: 18, height: 22, rx: 1, fill: paper, stroke: light ? c.fg : bg, "stroke-width": 0.8 }, g);
        c.el("rect", { x: -7, y: -9, width: 14, height: 13, fill: c1 }, g); c.el("circle", { cx: 2.5, cy: -4.5, r: 2.4, fill: sunC }, g);
        c.el("path", { d: "M-7 4L-2 -2L2 2L4 0L7 4Z", fill: c3 }, g); g._w = w; return g; };
      if (c.still) photo(Cx - dir * 12, Cy - 40, -10 * dir);
      else c.after(3400, () => c.every(4200, () => {
        br.animate([{ opacity: 1 }, { opacity: 0.15, offset: 0.12 }, { opacity: 1 }], { duration: 700 });
        const fl0 = c.el("circle", { cx: f(Cx + dir * 4), cy: f(Cy), r: 3, fill: paper }, fx);
        fl0.animate([{ r: 2, opacity: 1 }, { r: 20 * s, opacity: 0 }], { duration: 500, fill: "forwards", easing: "ease-out" }).onfinish = () => fl0.remove();
        const g = photo(Cx - dir * 2, Cy - 14, 0);
        g.animate([{ transform: "translate(0px,0px) rotate(0deg) scale(.3)", opacity: 0 }, { transform: `translate(${-dir * 6}px,-20px) rotate(${-dir * 8}deg) scale(1)`, opacity: 1, offset: 0.3 }, { transform: `translate(${-dir * 9}px,-28px) rotate(${-dir * 10}deg) scale(1)`, opacity: 1, offset: 0.75 }, { transform: `translate(${-dir * 12}px,-36px) rotate(${-dir * 12}deg) scale(1)`, opacity: 0 }], { duration: 3000, fill: "forwards", easing: "ease-out" }).onfinish = () => g._w.remove();
      }));
    } else {
      const px = lx, py = ltop - 7, pw = c.el("g", { transform: `translate(${f(px)} ${f(py)})` }, fx), pin = c.el("g", {}, pw);
      c.el("path", { d: "M0 0C-9 -11 -8 -22 0 -22C8 -22 9 -11 0 0Z", fill: c.accent, stroke: ink, "stroke-width": 1.2, "stroke-linejoin": "round" }, pin);
      c.el("circle", { cx: 0, cy: -14, r: 2.8, fill: paper }, pin);
      if (!c.still) pin.animate([{ transform: "translateY(-60px)", opacity: 0 }, { transform: "translateY(0px)", opacity: 1 }], { duration: 700, delay: 2600, fill: "both", easing: "cubic-bezier(.3,1.5,.5,1)" });
      if (c.loop) c.after(3400, () => { pin.animate([{ transform: "translateY(0px)" }, { transform: "translateY(-6px)" }], { duration: 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
        c.every(2600, () => { const r0 = c.el("ellipse", { cx: f(px), cy: f(py + 1), rx: 2, ry: 1, fill: "none", stroke: c.accent, "stroke-width": 1.4 }, fx);
          r0.animate([{ rx: 2, ry: 1, opacity: 0.9 }, { rx: 18, ry: 6, opacity: 0 }], { duration: 1300, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }); });
    }
  
    /* one small thing of theirs on the terrace */
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(figure|knot)$/.test(id)) : null;
    if (extra) { const sz = Math.min(50, H * 0.1); prop(c, fx, extra, X(346), baseY - sz * 0.5, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
  
    /* their words: the place in script across the sky (written once, colour lines echo it), a line beneath, a line on the terrace */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(54, H * 0.11), wy = T + H * 0.175;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.285, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(288), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 200 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // photo — a photographer out shooting (handheld or at a tripod) in front of peaks, a city skyline or the sea: a big viewfinder frame over the view with a focus square that hunts, locks and fires, and each shot flying up as a print onto a pegged line of photos; their place in script on the ground
  TEMPLATES.photo = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const flip = c.rnd(0, 1) < 0.5, guess = c.pick(["peaks", "city", "sea"]), coin = c.rnd(0, 1) < 0.3, pose = c.int(0, 1), hair = c.int(0, 2);
    const kind = /city|street|urban|town|tokyo|york|london|paris|shanghai|hong kong|beijing|chicago|boston|seattle|skyline|neon|subway|城|街/.test(said) ? "city"
      : /sea|ocean|beach|coast|island|harbo|bay|lake|surf|sail|海|湖/.test(said) ? "sea" : /mountain|hik|trail|peak|alps|sierra|yosemite|landscape|canyon|forest|wild|山/.test(said) ? "peaks" : guess;
    const night = /night|star|astro|milky|moon|aurora|夜|星|月/.test(said) || (!/sun|dawn|golden|日/.test(said) && coin);
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const far = mix(bg, c2, 0.32), mid = mix(bg, c1, 0.52), floorC = mix(bg, c1, 0.28), flashC = light ? c3 : paper;
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const ease = "cubic-bezier(.2,.8,.2,1)";
  
    /* node: a camera, the view caught in its lens */
    if (c.node) { const g = c.el("g"), cid = c.uid + "pl", bd = "M52 132H128L146 100H254L272 132H348Q364 132 364 148V302Q364 318 348 318H52Q36 318 36 302V148Q36 132 52 132Z";
      c.el("circle", { cx: 200, cy: 224, r: 78 }, c.el("clipPath", { id: cid }, c.el("defs", {}, g)));
      c.el("path", { d: bd, fill: mid }, g);
      const lens = c.el("g", { "clip-path": `url(#${cid})` }, g);
      c.el("rect", { x: 120, y: 144, width: 160, height: 160, fill: bg }, lens);
      c.el("circle", { cx: 230, cy: 204, r: 26, fill: night ? paper : sunC }, lens);
      c.el("path", { d: "M120 268L166 214L194 242L222 210L282 270V304H120Z", fill: far }, lens);
      c.el("path", { d: "M120 276Q200 254 282 280V304H120Z", fill: c1 }, lens);
      c.draw(S(g, circ(200, 224, 78), { stroke: c3, "stroke-width": 5, transform: "translate(5 -4)" }), 900, 500);
      c.draw(S(g, bd, { stroke: ink, "stroke-width": 6 }), 1200, 100);
      c.draw(S(g, circ(200, 224, 78), { stroke: ink, "stroke-width": 6 }), 900, 400);
      c.el("circle", { cx: 322, cy: 162, r: 9, fill: hi }, g);
      c.el("path", { d: starD(84, 110, 26), fill: flashC }, g);
      return; }
  
    const T = c.y0, B = c.y1, H = B - T, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const floorH = H * 0.2, gy = B - floorH, baseY = gy + floorH * 0.3;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const back = c.el("g"), landG = c.el("g"), floorG = c.el("g"), viewG = c.el("g"), figG = c.el("g"), lineG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the light: a flat sun, or a moon and stars */
    const dx = X(292), dy = T + H * 0.48, dr = Math.min(H * 0.1, 56), disc = c.el("g", {}, back);
    if (night) { c.el("path", { d: `M${f(dr * 0.3)} ${f(-dr * 0.95)}A${f(dr)} ${f(dr)} 0 1 0 ${f(dr * 0.3)} ${f(dr * 0.95)}A${f(dr * 1.22)} ${f(dr * 1.22)} 0 0 1 ${f(dr * 0.3)} ${f(-dr * 0.95)}Z`, fill: paper, transform: `translate(${f(dx)} ${f(dy)}) rotate(${-24 * dir}) scale(${dir} 1)` }, disc);
      for (let i = 0; i < 9; i++) sparkle(c, back, c.rnd(16, 384), c.rnd(T + H * 0.27, T + H * 0.52), c.rnd(2, 4.5), [ink, c3, c2][i % 3]); }
    else { c.el("circle", { cx: f(dx), cy: f(dy), r: f(dr), fill: sunC }, disc);
      c.draw(S(disc, circ(dx, dy, dr + 7), { stroke: c3, "stroke-width": 1.4, opacity: 0.9 }), 1400, 900); }
    disc.style.transformBox = "view-box"; disc.style.transformOrigin = `${f(dx)}px ${f(dy)}px`;
    if (!c.still) disc.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
  
    /* the view: peaks, a skyline or the sea, each with one thing worth focusing on */
    const fxp = X(218); let fyp = T + H * 0.55;
    if (kind === "peaks") {
      const ridge = (y0, amp, n) => { let d = `M${f(X0)} ${f(gy + 4)}L${f(X0)} ${f(y0)}`; for (let i = 0; i <= n; i++) d += `L${f(X0 + (X1 - X0) * i / n)} ${f(y0 - (i % 2 ? amp * c.rnd(0.5, 1) : amp * c.rnd(0, 0.25)))}`; return d + `L${f(X1)} ${f(gy + 4)}Z`; };
      const py = T + H * 0.5; fyp = py + H * 0.05;
      c.el("path", { d: ridge(T + H * 0.67, H * 0.1, 9), fill: far }, landG);
      c.el("path", { d: `M${f(fxp - H * 0.26)} ${f(gy + 4)}L${f(fxp)} ${f(py)}L${f(fxp + H * 0.22)} ${f(gy + 4)}Z`, fill: mid }, landG);
      c.draw(S(landG, `M${f(fxp - H * 0.045)} ${f(py + H * 0.052)}L${f(fxp)} ${f(py)}L${f(fxp + H * 0.04)} ${f(py + H * 0.055)}l${f(-H * 0.018)} ${f(-H * 0.016)}l${f(-H * 0.02)} ${f(H * 0.022)}l${f(-H * 0.02)} ${f(-H * 0.02)}Z`, { stroke: ink, "stroke-width": 1.4 }), 900, 1200);
      c.el("path", { d: ridge(T + H * 0.76, H * 0.05, 7), fill: mix(bg, c1, 0.4) }, landG);
      const cloud = (x, y, l) => `M${f(x)} ${f(y)}q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 3)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0h${f(-l)}`;
      [[236, 0.42, 48, c2], [120, 0.36, 36, c3]].forEach(([x, q, l, col], i) => { const e = S(landG, cloud(X(x) - l / 2, T + H * q, l), { stroke: col, "stroke-width": 1.5 }); c.draw(e, 900, 1100 + i * 250);
        if (c.loop) e.animate([{ transform: "translateX(-16px)" }, { transform: "translateX(18px)" }], { duration: 9000 + i * 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    } else if (kind === "city") {
      const blocks = (h0, h1, wa, wb, fill, win) => { let x = X0; while (x < X1) { const w = c.rnd(wa, wb), h = H * c.rnd(h0, h1);
        c.el("rect", { x: f(x), y: f(gy - h), width: f(w + 1), height: f(h + 4), fill }, landG);
        if (win) for (let j = 0; j < 3; j++) { const e = c.el("rect", { x: f(x + c.rnd(3, w - 7)), y: f(gy - h + c.rnd(4, Math.max(5, h - 9))), width: 3, height: 4, fill: j ? paper : c3, opacity: 0.85 }, landG);
          if (c.loop && !j) e.animate([{ opacity: 0.15 }, { opacity: 0.95 }], { duration: c.rnd(1400, 3200), delay: -c.rnd(0, 3000), direction: "alternate", iterations: Infinity }); }
        x += w; } };
      blocks(0.1, 0.2, 26, 44, far, false);
      const ty = T + H * 0.52; fyp = ty + H * 0.03;
      c.el("rect", { x: f(fxp - 13), y: f(ty), width: 26, height: f(gy - ty + 4), fill: mid }, landG);
      c.el("rect", { x: f(fxp - 7), y: f(ty - H * 0.03), width: 14, height: f(H * 0.03 + 1), fill: mid }, landG);
      c.draw(S(landG, `M${f(fxp)} ${f(ty - H * 0.03)}V${f(ty - H * 0.085)}`, { stroke: ink, "stroke-width": 1.4 }), 600, 1200);
      S(landG, `M${f(fxp - 5)} ${f(ty + 8)}V${f(gy - H * 0.12)}M${f(fxp + 5)} ${f(ty + 8)}V${f(gy - H * 0.12)}`, { stroke: paper, "stroke-width": 2.4, "stroke-dasharray": "3 6", "stroke-linecap": "butt", opacity: 0.8 });
      const bl = c.el("circle", { cx: f(fxp), cy: f(ty - H * 0.085), r: 2.6, fill: hi }, landG);
      if (c.loop) bl.animate([{ opacity: 1 }, { opacity: 0.1 }], { duration: 900, direction: "alternate", iterations: Infinity });
      blocks(0.04, 0.11, 22, 38, mix(bg, c1, 0.4), true);
    } else {
      const hy = T + H * 0.63; fyp = hy - H * 0.035;
      c.el("path", { d: `M${f(X(326))} ${f(hy)}Q${f(X(366))} ${f(hy - H * 0.075)} ${f(X(424))} ${f(hy - H * 0.05)}V${f(hy)}Z`, fill: mid }, landG);
      c.el("rect", { x: f(X0), y: f(hy), width: f(X1 - X0), height: f(gy - hy + 4), fill: far }, landG);
      c.draw(S(landG, `M${f(X0)} ${f(hy)}H${f(X1)}`, { stroke: c3, "stroke-width": 1.3 }), 1200, 600);
      for (let i = 0; i < 4; i++) { const hw = dr * (1 - i * 0.2), e = S(landG, `M${f(dx - hw)} ${f(hy + 8 + i * H * 0.022)}h${f(2 * hw)}`, { stroke: night ? paper : sunC, "stroke-width": 2.4, opacity: 0.85 });
        if (c.loop) e.animate([{ opacity: 0.3 }, { opacity: 0.9 }], { duration: 1300 + i * 300, delay: -i * 400, direction: "alternate", iterations: Infinity }); }
      for (let i = 0; i < 4; i++) { let d = `M${f(X0 - 40)} ${f(hy + H * (0.035 + i * 0.038))}q10 ${i % 2 ? 3 : -3} 20 0`; const n = Math.ceil((X1 - X0 + 80) / 20);
        for (let j = 1; j < n; j++) d += "t20 0";
        const wv = S(landG, d, { stroke: [ink, c3, c1][i % 3], "stroke-width": 1, opacity: 0.4 }); c.draw(wv, 1400, 700 + i * 120);
        if (c.loop) wv.animate([{ transform: "translate(-18px,-1px)" }, { transform: "translate(18px,1px)" }], { duration: 4800 + i * 700, delay: -i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      const q = H / 400, boat = c.el("g", {}, c.el("g", { transform: `translate(${f(fxp)} ${f(hy + 3)}) scale(${(dir * q).toFixed(3)} ${q.toFixed(3)})` }, landG));
      c.el("path", { d: "M-17 -2h34l-6 9h-22Z", fill: c1 }, boat); c.el("path", { d: "M1 -5V-36L17 -5Z", fill: paper }, boat); c.el("path", { d: "M-2 -5V-27L-13 -5Z", fill: c3 }, boat);
      if (c.loop) boat.animate([{ transform: "translate(0px,0px) rotate(-2deg)" }, { transform: "translate(0px,1.6px) rotate(2.5deg)" }], { duration: 1900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    }
  
    /* the ground they stand on */
    const fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fl);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* the photographer's place and the tip of the lens */
    const s = Math.min(H * 0.5 / 200, 1.2), ox = X(pose ? 52 : 84), lw = 2.2 / s, lens = pose ? [96, -131] : [58, -178];
    const Lx = ox + dir * s * lens[0], Ly = baseY + s * lens[1];
    c.el("ellipse", { cx: f(ox + dir * s * (pose ? 30 : 0)), cy: f(baseY + 2), rx: f(s * (pose ? 74 : 62)), ry: f(floorH * 0.13), fill: mix(floorC, bg, 0.45) }, fl);
  
    /* the viewfinder: corner brackets with colour copies, thirds, a meter, a battery, a light running round the frame */
    const xa = Math.min(X(170), X(388)), xb = Math.max(X(170), X(388)), vy0 = T + H * 0.31, vy1 = T + H * 0.71, vw = xb - xa, vh = vy1 - vy0, vcx = (xa + xb) / 2, bl = 26;
    c.fade(c.el("rect", { x: f(xa), y: f(vy0), width: f(vw), height: f(vh), fill: paper, opacity: 0.07 }, viewG), 900, 1200, 0.07);
    c.fade(S(viewG, `M${f(xa + vw / 3)} ${f(vy0)}V${f(vy1)}M${f(xa + 2 * vw / 3)} ${f(vy0)}V${f(vy1)}M${f(xa)} ${f(vy0 + vh / 3)}H${f(xb)}M${f(xa)} ${f(vy0 + 2 * vh / 3)}H${f(xb)}`, { stroke: ink, "stroke-width": 0.8, "stroke-dasharray": "2 6", opacity: 0.3 }), 900, 1500, 0.3);
    const brd = `M${f(xa)} ${f(vy0 + bl)}V${f(vy0)}H${f(xa + bl)}M${f(xb - bl)} ${f(vy0)}H${f(xb)}V${f(vy0 + bl)}M${f(xb)} ${f(vy1 - bl)}V${f(vy1)}H${f(xb - bl)}M${f(xa + bl)} ${f(vy1)}H${f(xa)}V${f(vy1 - bl)}`;
    [[c2, 2.4, -1.8], [c3, -2, 2]].forEach(([col, ax, ay], i) => c.draw(S(viewG, brd, { stroke: col, "stroke-width": 1.9, opacity: 0.9, transform: `translate(${ax} ${ay})` }), 1100, 1300 + i * 140));
    c.draw(S(viewG, brd, { stroke: ink, "stroke-width": 2.4 }), 1100, 1100);
    if (c.loop) { const run = S(viewG, `M${f(xa)} ${f(vy0)}H${f(xb)}V${f(vy1)}H${f(xa)}Z`, { stroke: hi, "stroke-width": 2, pathLength: 1 });
      run.style.strokeDasharray = ".07 .93"; run.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 7000, iterations: Infinity }); c.fade(run, 600, 2200); }
    let md = ""; for (let i = -5; i <= 5; i++) md += `M${f(vcx + i * 7)} ${f(vy0 + 8)}v${i % 5 ? 4 : 7}`;
    c.fade(S(viewG, md, { stroke: ink, "stroke-width": 1, opacity: 0.85 }), 600, 1900, 0.85);
    const ptr = c.el("path", { d: `M${f(vcx)} ${f(vy0 + 18)}l-3.5 6h7Z`, fill: hi }, viewG); c.fade(ptr, 600, 2000);
    if (c.loop) ptr.animate([{ transform: "translateX(-22px)" }, { transform: "translateX(24px)" }], { duration: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    c.fade(S(viewG, `M${f(xb - 36)} ${f(vy0 + 9)}h18v9h-18ZM${f(xb - 15.5)} ${f(vy0 + 12)}v3`, { stroke: ink, "stroke-width": 1.1 }), 600, 2000);
    c.fade(c.el("rect", { x: f(xb - 34), y: f(vy0 + 11), width: 10, height: 5, fill: c3 }, viewG), 600, 2100);
    const rec = c.el("circle", { cx: f(xa + 14), cy: f(vy0 + 14), r: 3.2, fill: hi }, viewG);
    if (c.loop) rec.animate([{ opacity: 1 }, { opacity: 0.15 }], { duration: 800, direction: "alternate", iterations: Infinity });
    const nx = flip ? xb : xa;
    [vy0, vy1].forEach((y) => { const p = S(viewG, `M${f(Lx)} ${f(Ly)}L${f(nx)} ${f(y)}`, { stroke: c3, "stroke-width": 1.1, "stroke-dasharray": "1 7", opacity: 0.6 }); c.fade(p, 700, 2300, 0.6);
      if (c.loop) p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -64 }], { duration: 5000, iterations: Infinity }); });
    const tg = [[dx, dy], [fxp, fyp], [X(338), T + H * 0.61]];
    const foc = c.el("g", { transform: `translate(${f(dx)} ${f(dy)})` }, viewG);
    S(foc, "M-13 -6V-13H-6M6 -13H13V-6M13 6V13H6M-6 13H-13V6", { stroke: ink, "stroke-width": 1.8 }); c.el("circle", { r: 1.8, fill: hi }, foc); c.fade(foc, 500, 2400);
    const flash = c.el("rect", { x: f(xa), y: f(vy0), width: f(vw), height: f(vh), fill: paper, opacity: 0 }, viewG);
  
    /* the photographer: one line with two colour lines beside it, flat prints of colour under camera and bag */
    const G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G), blobG = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, W);
    const part = () => { const g = c.el("g", {}, W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, ax, ay, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(ax / s)} ${f(ay / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 900 + di * 110 + (2 - i) * 90); }); di++; };
    const blob = (d, col) => c.fade(c.el("path", { d, fill: col, stroke: "none", opacity: 0.92 }, blobG), 900, 1500, 0.92);
    const body = part(), cam = part();
    const head = (x, y, r) => { ln(body, circ(x, y, r));
      ln(body, hair === 2 ? `M${f(x + r * 0.4)} ${f(y - r)}Q${f(x - r * 1.6)} ${f(y - r * 0.9)} ${f(x - r * 1.25)} ${f(y + r * 1.5)}` : `M${f(x - r)} ${f(y - 1)}Q${f(x - r * 0.9)} ${f(y - r * 1.3)} ${f(x + r * 0.55)} ${f(y - r * 0.95)}`);
      if (hair === 1) ln(body, circ(x - r * 1.05, y - r * 0.8, r * 0.42)); };
    if (!pose) {
      const bagD = "M-52 0V-22Q-52 -26 -48 -26H-28Q-24 -26 -24 -22V0Z", st = c.rnd(-3, 5);
      blob("M16 -188H42V-185H56V-171H42V-168H16Z", c1); blob(bagD, c2);
      head(2, -177, 14);
      ln(body, smooth([[-2, -163], [-13, -148], [-15, -118], [-11, -90], [-16 - st, -46], [-14 - st, -3], [2 - st, 0]]));
      ln(body, smooth([[6, -162], [10, -142], [8, -112], [1, -90], [10 + st, -48], [8 + st, -3], [24 + st, 0]]));
      ln(cam, "M16 -188H42V-168H16ZM22 -188V-192H32V-188"); ln(cam, "M42 -185H56V-171H42"); ln(cam, "M46 -185V-171M51 -185V-171", true);
      ln(body, smooth([[18, -168], [7, -158], [-3, -162]]), true);
      ln(body, smooth([[-8, -150], [6, -138], [22, -150], [28, -168]])); ln(body, smooth([[8, -152], [26, -146], [44, -158], [49, -171]]));
      const bag = part(); ln(bag, bagD); ln(bag, "M-46 -26Q-38 -44 -30 -26M-52 -14H-24", true);
    } else {
      blob("M46 -142H78V-138H94V-124H78V-120H46Z", c1);
      head(31, -153, 13);
      ln(body, smooth([[22, -142], [2, -134], [-16, -108], [-16, -76], [-20, -40], [-18, -3], [-2, 0]]));
      ln(body, smooth([[32, -139], [20, -122], [4, -100], [0, -76], [8, -40], [6, -3], [22, 0]]));
      ln(cam, "M46 -142H78V-120H46ZM54 -142V-147H66V-142"); ln(cam, "M78 -138H94V-124H78"); ln(cam, "M83 -138V-124M88 -138V-124", true);
      ln(cam, "M62 -120V-112M62 -112L38 0M62 -112L64 0M62 -112L90 0"); ln(cam, "M50 -56H77", true);
      ln(body, smooth([[14, -128], [30, -108], [48, -110], [56, -120]]));
    }
    c.frame((t) => W.setAttribute("transform", `rotate(${f(Math.sin(t / 1700) * (pose ? 0.4 : 0.8))})`), 20);
  
    /* the line of prints: the photos they got along the way, pegged up; every new shot flies out of the frame and takes a place */
    const y0s = T + H * 0.035, sag = H * 0.014, strY = (x) => { const t = (x - X0) / (X1 - X0); return y0s + 4 * sag * t * (1 - t); };
    const pH = Math.min(H * 0.15, 88), pW = pH * 0.8, px = [X(98), 200, X(302)], strD = `M${f(X0)} ${f(y0s)}Q200 ${f(y0s + 2 * sag)} ${f(X1)} ${f(y0s)}`;
    c.draw(S(lineG, strD, { stroke: c2, "stroke-width": 1, opacity: 0.9, transform: "translate(0 2.4)" }), 1200, 600);
    c.draw(S(lineG, strD, { stroke: ink, "stroke-width": 1.3 }), 1200, 450);
    const mkPrint = (k, fly) => {
      const x = px[k], y = strY(x) + 3, rot = c.rnd(-5, 5), o = c.el("g", { transform: `translate(${f(x)} ${f(y)}) rotate(${f(rot)})` }, lineG), g = c.el("g", {}, o);
      const col = c.pick([c1, c2, c3, sunC]), v = c.int(0, 3), iw = pW - 8, ih = pH * 0.72, l = -iw / 2, r = iw / 2, t = 4, b = 4 + ih, dk = mix(col, bg, 0.62);
      c.el("rect", { x: f(-pW / 2), y: 0, width: f(pW), height: f(pH), rx: 2, fill: paper, stroke: c.fg, "stroke-opacity": light ? 0.3 : 0, "stroke-width": 0.8 }, g);
      c.el("rect", { x: f(l), y: t, width: f(iw), height: f(ih), fill: col }, g);
      const dp = [[iw * 0.16, t + ih * 0.38, ih * 0.17], [-iw * 0.25, t + ih * 0.24, ih * 0.1], [iw * 0.22, t + ih * 0.24, ih * 0.12], [0, b - ih * 0.42, ih * 0.2]][v];
      c.el("circle", { cx: f(dp[0]), cy: f(dp[1]), r: f(dp[2]), fill: paper }, g);
      const d = v === 0 ? `M${f(l)} ${f(b)}V${f(b - ih * 0.3)}Q0 ${f(b - ih * 0.58)} ${f(r)} ${f(b - ih * 0.2)}V${f(b)}Z`
        : v === 1 ? `M${f(l)} ${f(b)}L${f(l + iw * 0.3)} ${f(t + ih * 0.38)}L${f(l + iw * 0.5)} ${f(b - ih * 0.25)}L${f(l + iw * 0.72)} ${f(t + ih * 0.22)}L${f(r)} ${f(b - ih * 0.12)}V${f(b)}Z`
        : v === 2 ? `M${f(l)} ${f(b)}V${f(b - ih * 0.4)}h${f(iw * 0.2)}v${f(ih * 0.15)}h${f(iw * 0.15)}V${f(t + ih * 0.28)}h${f(iw * 0.2)}V${f(b - ih * 0.3)}h${f(iw * 0.25)}V${f(b - ih * 0.5)}h${f(iw * 0.2)}V${f(b)}Z`
        : `M${f(l)} ${f(b - ih * 0.42)}H${f(r)}V${f(b)}H${f(l)}Z`;
      c.el("path", { d, fill: dk }, g);
      c.el("path", { d: `M${f(-iw * 0.3)} ${f(pH - pH * 0.1)}h${f(iw * 0.6)}`, stroke: c1, "stroke-width": 1.2, "stroke-linecap": "round", opacity: 0.7, fill: "none" }, g);
      c.el("rect", { x: -3, y: -6, width: 6, height: 12, rx: 1, fill: c3 }, g);
      g.style.transformBox = "fill-box"; g.style.transformOrigin = "50% 0%";
      if (c.loop) g.animate([{ transform: "rotate(-2.2deg)" }, { transform: "rotate(2.2deg)" }], { duration: c.rnd(2200, 3400), delay: -c.rnd(0, 2000), direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      if (fly && c.loop) o.animate([{ transform: `translate(${f(vcx)}px,${f((vy0 + vy1) / 2 - pH * 1.2)}px) rotate(0deg) scale(2.4)`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: `translate(${f(x)}px,${f(y)}px) rotate(${f(rot)}deg) scale(1)`, opacity: 1 }], { duration: 1100, easing: ease });
      return o;
    };
    const slots = [0, 1, 2].map((k) => { const o = mkPrint(k); c.fade(o, 600, 1700 + k * 260); return o; });
  
    /* focus hunts to the next thing, blinks, locks; the shutter fires: the frame flashes, light bursts at the lens, a print is made */
    let ti = 0, si = 0;
    const click = () => {
      const b = tg[ti % 3], k = si++ % 3, old = slots[k];
      flash.animate([{ opacity: 0 }, { opacity: 0.75, offset: 0.15 }, { opacity: 0 }], { duration: 420 });
      const ring = c.el("circle", { cx: f(b[0]), cy: f(b[1]), r: 8, fill: "none", stroke: hi, "stroke-width": 1.6 }, fx);
      ring.animate([{ r: 8, opacity: 0.9 }, { r: 34, opacity: 0 }], { duration: 800, fill: "forwards", easing: "ease-out" }).onfinish = () => ring.remove();
      const st = c.el("path", { d: starD(Lx, Ly, 18), fill: flashC }, fx); st.style.transformBox = "fill-box"; st.style.transformOrigin = "center";
      st.animate([{ transform: "scale(.2) rotate(0deg)", opacity: 1 }, { transform: "scale(1.2) rotate(45deg)", opacity: 0 }], { duration: 560, fill: "forwards", easing: "ease-out" }).onfinish = () => st.remove();
      old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: "forwards" }).onfinish = () => old.remove();
      slots[k] = mkPrint(k, true);
    };
    const shoot = () => { const a = tg[ti % 3], b = tg[++ti % 3];
      foc.animate([{ transform: `translate(${f(a[0])}px,${f(a[1])}px)` }, { transform: `translate(${f(b[0])}px,${f(b[1])}px)` }], { duration: 900, fill: "forwards", easing: "cubic-bezier(.5,0,.2,1)" });
      foc.animate([{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], { duration: 560, delay: 900 }).onfinish = () => { if (!c.dead) click(); }; };
    if (c.loop) c.after(4200, () => { shoot(); c.every(5600, shoot); });
    else sparkle(c, fx, Lx, Ly, 10, flashC, false);
  
    /* one small thing of theirs on the ground, when no place is written there */
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(camera|figure|knot)$/.test(id)) : null;
    if (extra && !w0) { const sz = Math.min(52, floorH * 0.6); prop(c, fx, extra, X(330), gy + floorH * 0.46, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
  
    /* their words: the place in script on the ground, a caption under the prints, a caption inside the frame */
    const place = (t, x, y) => { if (t) { t.setAttribute("x", f(Math.min(Math.max(x, 8 + t._hw), 392 - t._hw))); t.setAttribute("y", f(y)); } };
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(40, floorH * 0.42), wx = X(282), wy = gy + floorH * (c.card ? 0.5 : 0.58);
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: f(wx), y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 190 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 2.5, 2.5]] : [[c2, -2.2, 2.6], [c3, 2.6, -1.8]]).forEach(([col, ax, ay], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.4, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${ax} ${ay})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) place(label(c, wordsG, w1, 200, 0, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 260 }), 200, y0s + sag + 3 + pH + 17);
    if (w2) place(label(c, wordsG, w2, vcx, 0, { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: vw - 34 }), vcx, vy1 - 10);
  };

  // canvas — a painter at the easel in a studio: the picture (coast, mountains, still life, portrait, city, abstract, sci-fi recursion or a rail map, chosen from their words; oil, watercolour or drawing) paints itself on the canvas while the brush arm keeps working, with a window of light, a jar of brushes, pinned sketches and the title in script
  TEMPLATES.canvas = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper, pen = light ? c.fg : bg;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const gs = c.pick(["coast", "mount", "still", "portrait", "abstract", "city"]), gm = c.pick(["oil", "water", "draw"]);
    const tod = c.int(0, 2), hair = c.int(0, 2), coin = c.rnd(0, 1) < 0.5, stance = c.rnd(-3, 5), ph = c.rnd(0, TAU);
    const subject = /\bmaps?\b|cartograph|\brail|atlas|metro|transit|地图/.test(said) ? "map" : /sci-?fi|space|recurs|robot|planet|\b3d\b|render|futur|cyber|科幻/.test(said) ? "scifi"
      : /coast|amalfi|\bseas?\b|ocean|beach|island|harbou?r|sail|海/.test(said) ? "coast" : /mountain|alps|landscape|\bhills?\b|forest|plein|山/.test(said) ? "mount"
      : /portrait|\bfaces?\b|人像/.test(said) ? "portrait" : /still life|flower|fruit|botan|花/.test(said) ? "still" : /\bcity|street|urban|architect|skyline/.test(said) ? "city" : /abstract|modern art/.test(said) ? "abstract" : gs;
    const medium = subject === "map" ? "draw" : /watercolou?r|gouache|aquarel|水彩/.test(said) ? "water" : /\boils?\b|acrylic|油画/.test(said) ? "oil" : /draw|sketch|pencil|charcoal|\bink\b|illustrat|素描/.test(said) ? "draw" : subject === "scifi" ? "oil" : gm;
    const lineArt = medium === "draw", water = medium === "water";
    const land = subject === "portrait" ? false : /coast|mount|city|map/.test(subject) ? true : coin;
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    const el2 = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
    const rc = (x, y, w, h) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
    const ease = "cubic-bezier(.2,.8,.2,1)", defs = c.el("defs");
  
    /* the picture, in a 100-wide box hh tall: flat shapes first, then lines */
    const compose = (hh) => {
      const it = [], A = (d, o) => it.push(Object.assign({ d }, o)), y = (v) => f(hh * v);
      if (subject === "coast") { const hz = hh * 0.52, z = (v) => f(hz * v);
        A(rc(0, 0, 100, hz), { fill: mix(paper, c2, 0.3) }); A(circ(70, hz * 0.42, 8), { fill: sunC }); A(rc(0, hz, 100, hh - hz), { fill: c2 });
        A(`M0 ${z(0.38)}L14 ${z(0.3)}L30 ${z(0.62)}L40 ${z(0.6)}L52 ${z(1.02)}L60 ${z(1.18)}L0 ${y(0.86)}Z`, { fill: c1 });
        [[5, 0.52], [14, 0.5], [9, 0.74], [21, 0.72], [30, 0.84], [18, 0.94], [37, 1]].forEach(([x, v], i) => A(rc(x, hz * v, 6.5, 5.5), { fill: [paper, c3, sunC][i % 3] }));
        A(`M0 ${y(0.87)}Q32 ${y(0.82)} 61 ${z(1.2)}`, { stroke: paper, sw: 1.2 });
        [[50, 0.72], [66, 0.84], [30, 0.94], [78, 0.66]].forEach(([x, v]) => A(`M${x} ${y(v)}q3 -2 6 0t6 0`, { stroke: paper, sw: 0.9 }));
        const by = hz + (hh - hz) * 0.36; A(`M74 ${f(by)}h13l-2.5 3.4h-8Z`, { fill: pen }); A(`M80.5 ${f(by - 1)}v-11l6.5 10Z`, { fill: paper });
      } else if (subject === "mount") {
        A(rc(0, 0, 100, hh), { fill: mix(paper, c2, 0.3) }); A(circ(24, hh * 0.22, 7), { fill: sunC });
        A(`M0 ${y(0.62)}L18 ${y(0.36)}L32 ${y(0.52)}L50 ${y(0.26)}L70 ${y(0.5)}L84 ${y(0.38)}L100 ${y(0.58)}V${y(1)}H0Z`, { fill: c2 });
        A(`M43 ${y(0.361)}L50 ${y(0.26)}L57 ${y(0.344)}L53 ${y(0.33)}L49.5 ${y(0.38)}L46 ${y(0.33)}Z`, { fill: paper });
        A(`M0 ${y(0.78)}Q24 ${y(0.56)} 50 ${y(0.74)}T100 ${y(0.66)}V${y(1)}H0Z`, { fill: c1 });
        A(`M0 ${y(0.9)}Q40 ${y(0.8)} 100 ${y(0.88)}V${y(1)}H0Z`, { fill: c3 });
        [12, 22, 68, 79, 89].forEach((x, i) => A(`M${x - 3} ${y(0.86)}L${x} ${y(0.72 + (i % 2) * 0.03)}L${x + 3} ${y(0.86)}Z`, { fill: pen }));
        A(`M60 ${y(0.16)}q3 -3 6 0q3 -3 6 0`, { stroke: pen, sw: 0.9 });
      } else if (subject === "still") {
        A(rc(0, 0, 100, hh), { fill: mix(paper, c1, 0.22) }); A(rc(0, hh * 0.7, 100, hh * 0.3), { fill: c2 });
        A(`M50 ${y(0.56)}Q46 ${y(0.4)} 38 ${y(0.26)}M50 ${y(0.56)}Q50 ${y(0.36)} 52 ${y(0.18)}M50 ${y(0.56)}Q56 ${y(0.42)} 64 ${y(0.3)}`, { stroke: pen, sw: 1.2 });
        A(circ(38, hh * 0.24, 7), { fill: c3 }); A(circ(52, hh * 0.16, 8), { fill: sunC }); A(circ(65, hh * 0.28, 6.5), { fill: c1 });
        A(circ(38, hh * 0.24, 2) + circ(52, hh * 0.16, 2.4) + circ(65, hh * 0.28, 1.9), { fill: paper });
        A(`M42 ${y(0.52)}H58Q65 ${y(0.68)} 57 ${y(0.82)}H43Q35 ${y(0.68)} 42 ${y(0.52)}Z`, { fill: c1 });
        A(`M45 ${y(0.6)}Q42 ${y(0.68)} 45 ${y(0.76)}`, { stroke: paper, sw: 1.1 });
        A(circ(77, hh * 0.78, 6), { fill: sunC }); A(circ(23, hh * 0.8, 5), { fill: c3 }); A(`M77 ${f(hh * 0.78 - 6)}q1 -3 3 -4`, { stroke: pen, sw: 0.9 });
      } else if (subject === "portrait") { const cy = hh * 0.4, skin = mix(paper, sunC, 0.28);
        A(rc(0, 0, 100, hh), { fill: mix(paper, c2, 0.45) });
        A(`M12 ${y(1)}Q14 ${f(cy + 26)} 50 ${f(cy + 24)}Q86 ${f(cy + 26)} 88 ${y(1)}Z`, { fill: c1 });
        A(rc(44, cy + 12, 12, 16), { fill: skin }); A(el2(50, cy, 15, 18), { fill: skin });
        A(`M33 ${f(cy + 5)}C29 ${f(cy - 27)} 71 ${f(cy - 27)} 67 ${f(cy + 5)}C63 ${f(cy - 10)} 41 ${f(cy - 12)} 33 ${f(cy + 5)}Z`, { fill: c3 });
        A(`M42 ${f(cy + 1)}h4M54 ${f(cy + 1)}h4M50 ${f(cy + 2)}v6l-2 1M45 ${f(cy + 12)}q5 3 10 0`, { stroke: pen, sw: 1 });
        A(`M38 ${f(cy + 27)}L50 ${f(cy + 36)}L62 ${f(cy + 27)}`, { stroke: paper, sw: 1.2 });
      } else if (subject === "city") {
        A(rc(0, 0, 100, hh), { fill: mix(paper, sunC, 0.25) }); A(circ(74, hh * 0.28, 9), { fill: sunC });
        [[0, 14, 0.5], [14, 10, 0.32], [24, 16, 0.58], [40, 12, 0.4], [52, 14, 0.24], [66, 14, 0.5], [80, 20, 0.36]].forEach(([x, w, h], i) => {
          A(rc(x, hh * h, w, hh * (1 - h)), { fill: [c1, c2, c3][i % 3] });
          let d = ""; for (let v = h + 0.07; v < 0.84; v += 0.09) d += `M${x + 2.6} ${y(v)}h${w - 5}`;
          A(d, { stroke: paper, sw: 1.3, dash: "1.6 2.2", op: 0.9 }); });
        A(rc(0, hh * 0.9, 100, hh * 0.1), { fill: pen }); A(`M4 ${y(0.95)}H96`, { stroke: paper, sw: 0.7, dash: "4 4", op: 0.8 });
      } else if (subject === "scifi") { const my = hh * 0.6;
        A(rc(0, 0, 100, hh), { fill: "#15132E", keep: 1 });
        let st = ""; for (let i = 0; i < 16; i++) st += circ(c.rnd(3, 97), c.rnd(3, hh - 3), c.rnd(0.4, 0.9));
        A(st, { fill: paper, keep: 1 });
        A(circ(24, hh * 0.24, 10), { fill: sunC, keep: 1 }); A(el2(24, hh * 0.24, 17, 3.6), { stroke: c3, sw: 1.2, keep: 1 });
        for (let i = 0; i < 5; i++) { const w = 58 * Math.pow(0.64, i), h = w * Math.min(1, hh / 100) * 0.9; A(rc(58 - w / 2, my - h / 2, w, h), { stroke: [paper, c3, c2, sunC, paper][i], sw: 1.5 - i * 0.2, keep: 1, spin: i + 1 }); }
        A(circ(58, my, 1.6), { fill: sunC, keep: 1 });
      } else if (subject === "map") {
        A(rc(0, 0, 100, hh), { fill: mix(paper, c2, 0.2), keep: 1 });
        A(`M0 ${y(0.2)}Q20 ${y(0.08)} 36 ${y(0.2)}T60 ${y(0.26)}Q82 ${y(0.16)} 100 ${y(0.3)}V${y(0.8)}Q70 ${y(0.96)} 52 ${y(0.8)}T18 ${y(0.86)}Q6 ${y(0.8)} 0 ${y(0.9)}Z`, { fill: paper, keep: 1, edge: 1 });
        A(`M0 ${y(0.333)}H100M0 ${y(0.667)}H100M25 0V${y(1)}M50 0V${y(1)}M75 0V${y(1)}`, { stroke: pen, sw: 0.4, op: 0.35 });
        const S = [[8, 0.32], [24, 0.4], [42, 0.3], [60, 0.44], [82, 0.38], [30, 0.68], [50, 0.62], [72, 0.68], [92, 0.56]], pl = (ids) => ids.map((i, j) => (j ? "L" : "M") + S[i][0] + " " + y(S[i][1])).join("");
        A(pl([0, 1, 2, 3, 4]), { stroke: c1, sw: 1.7, run: 1 }); A(pl([5, 6, 3, 8]), { stroke: c3, sw: 1.7, run: 1 }); A(pl([2, 6, 7, 8]), { stroke: sunC, sw: 1.7, run: 1 });
        A(pl([1, 5]) + pl([7, 4]), { stroke: pen, sw: 0.9, dash: "2 2", op: 0.8 });
        A(S.map((p) => circ(p[0], hh * p[1], 2)).join(""), { fill: paper, keep: 1, edge: 1 });
        A(`M86 ${y(0.12)}v${y(0.12)}M82 ${y(0.16)}l4 -${y(0.05)}l4 ${y(0.05)}`, { stroke: pen, sw: 0.8 });
      } else {
        A(circ(36, hh * 0.4, 20), { fill: c1 }); A(`M56 ${y(0.1)}L92 ${y(0.3)}L70 ${y(0.5)}Z`, { fill: c2 }); A(circ(60, hh * 0.56, 13), { fill: sunC }); A(rc(12, hh * 0.7, 40, hh * 0.13), { fill: c3 });
        A(`M8 ${y(0.2)}Q50 ${y(0.02)} 94 ${y(0.7)}`, { stroke: pen, sw: 1.4 }); A(`M20 ${y(0.93)}L88 ${y(0.86)}M70 ${y(0.62)}L92 ${y(0.95)}`, { stroke: pen, sw: 1 }); A(circ(81, hh * 0.72, 6), { stroke: pen, sw: 1.2 });
        A(`M14 ${y(0.14)}h14M14 ${y(0.19)}h9`, { stroke: c3, sw: 1.6 });
      }
      return it;
    };
    const paint = (parent, x0, y0, k, hh, at0) => {
      const items = compose(hh), cid = c.uid + "cv";
      c.el("rect", { x: 0, y: 0, width: 100, height: f(hh) }, c.el("clipPath", { id: cid }, defs));
      const g = c.el("g", { transform: `translate(${f(x0)} ${f(y0)}) scale(${k.toFixed(4)})`, "clip-path": `url(#${cid})`, "stroke-linecap": "round", "stroke-linejoin": "round" }, parent), step = Math.min(240, 3600 / items.length);
      items.forEach((it, i) => { const at = at0 + i * step, flat = lineArt && !it.keep; let e;
        if (it.fill) { e = c.el("path", { d: it.d, fill: it.fill, "fill-opacity": flat ? 0.22 : water && !it.keep ? 0.84 : 1 }, g);
          if (flat || it.edge) { e.setAttribute("stroke", pen); e.setAttribute("stroke-width", 0.8); }
          c.fade(e, 700, at); }
        else { e = c.el("path", { d: it.d, fill: "none", stroke: flat && it.stroke === paper ? pen : it.stroke, "stroke-width": it.sw || 1, opacity: it.op || 1 }, g);
          if (it.dash) { e.setAttribute("stroke-dasharray", it.dash); c.fade(e, 700, at, it.op || 1); } else c.draw(e, 800, at); }
        if (it.spin && c.loop) { e.style.transformBox = "fill-box"; e.style.transformOrigin = "center";
          e.animate([{ transform: "rotate(-5deg) scale(1)" }, { transform: "rotate(5deg) scale(1.07)" }], { duration: 2800 + it.spin * 700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
        if (it.run && c.loop) { const r = c.el("path", { d: it.d, fill: "none", stroke: pen, "stroke-width": (it.sw || 1) * 1.5, pathLength: 1 }, g); r.style.strokeDasharray = ".07 .93";
          r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0.07 }], { duration: 5200 + i * 600, delay: at + 900, iterations: Infinity, direction: "alternate", easing: "ease-in-out" }); c.fade(r, 400, at + 900); }
      });
      return g;
    };
    /* the easel and its canvas; returns the paint layer */
    const easel = (parent, ccx, cy0, cw, ch, yb, lwE, at) => {
      const cy1 = cy0 + ch, top = cy0 - 14, g = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, parent), by = cy1 + (yb - cy1) * 0.55, tq = (by - top) / (yb - top), bx = 5 + (cw * 0.4 - 5) * tq;
      const legs = `M${f(ccx - 5)} ${f(top)}L${f(ccx - cw * 0.4)} ${f(yb)}M${f(ccx + 5)} ${f(top)}L${f(ccx + cw * 0.4)} ${f(yb)}M${f(ccx)} ${f(top)}L${f(ccx + dir * cw * 0.1)} ${f(yb - (yb - cy1) * 0.3)}M${f(ccx - 9)} ${f(top)}h18M${f(ccx - bx)} ${f(by)}H${f(ccx + bx)}`;
      [[c2, 2, -1.4, 0.85], [ink, 0, 0, 1]].forEach(([col, dx, dy, q], i) => c.draw(c.el("path", { d: legs, stroke: col, "stroke-width": f(lwE * q), transform: `translate(${dx} ${dy})` }, g), 1100, at - 700 + i * 120));
      c.fade(c.el("rect", { x: f(ccx - cw / 2 + lwE * 2.2), y: f(cy0 + lwE * 1.8), width: f(cw), height: f(ch), fill: c1, opacity: 0.92 }, g), 700, at - 300, 0.92);
      c.fade(c.el("rect", { x: f(ccx - cw / 2), y: f(cy0), width: f(cw), height: f(ch), fill: paper }, g), 700, at - 400);
      const pg = paint(g, ccx - cw / 2, cy0, cw / 100, ch / (cw / 100), at);
      c.draw(c.el("rect", { x: f(ccx - cw / 2), y: f(cy0), width: f(cw), height: f(ch), stroke: ink, "stroke-width": f(lwE) }, g), 1300, at - 400);
      if (water) [[0.22, 0.2, c2], [0.58, 0.32, c3], [0.8, 0.14, c1]].forEach(([u, l, col], i) => c.draw(c.el("path", { d: `M${f(ccx - cw / 2 + cw * u)} ${f(cy1 - 3)}v${f((yb - cy1) * l + 6)}`, stroke: col, "stroke-width": f(lwE * 1.2), opacity: 0.85 }, g), 1600, at + 2600 + i * 500));
      const ledge = `M${f(ccx - cw / 2 - 7)} ${f(cy1 + lwE)}H${f(ccx + cw / 2 + 7)}`;
      c.draw(c.el("path", { d: ledge, stroke: c3, "stroke-width": f(lwE * 1.2), transform: "translate(-2 2.4)" }, g), 700, at - 200);
      c.draw(c.el("path", { d: ledge, stroke: ink, "stroke-width": f(lwE * 1.5) }, g), 700, at - 300);
      return pg;
    };
  
    /* node: the easel alone with the picture on it, and a loaded brush */
    if (c.node) { const cw = land ? 240 : 190, ch = land ? 172 : 230, g = c.el("g", { fill: "none", "stroke-linecap": "round" });
      easel(g, 200, 304 - ch, cw, ch, 376, 4, 500);
      c.draw(c.el("path", { d: "M340 376L297 297", stroke: ink, "stroke-width": 8 }, g), 600, 1500);
      c.draw(c.el("path", { d: "M297 297L289 282", stroke: c3, "stroke-width": 10 }, g), 300, 1900);
      c.draw(c.el("path", { d: "M289 282L280 265", stroke: lineArt ? pen : sunC, "stroke-width": 9 }, g), 300, 2100);
      return; }
  
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const floorH = H * (tall ? 0.24 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.3, s = Math.min(H * 0.5 / 200, 1.3), q = Math.min(1.1, Math.max(0.85, s));
    const wallTop = T + H * (w0 ? 0.21 : 0.07), cw = (land ? 176 : 138) * q, cy1 = baseY - 58 * s, ch = Math.max(60, Math.min(cw * (land ? 0.72 : tall ? 1.4 : 1.2), cy1 - wallTop - 22));
    const ccx = X(270), cx0 = ccx - cw / 2, cy0 = cy1 - ch, near = ccx - dir * cw / 2, ox = near - dir * 30 * s, k = cw / 100, hh = ch / k;
    const back = c.el("g"), winG = c.el("g"), sheetG = c.el("g"), floorG = c.el("g"), tblG = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), easelG = c.el("g"), figG = c.el("g"), armG = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), wordsG = c.el("g"), fx = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the studio window: sky by time of day, sun or moon, clouds drifting, a hill */
    const wl = Math.min(X(16), X(104)), ww = 88, wy0 = T + H * (w0 ? 0.27 : 0.15), wy1 = gy - H * 0.2, wh = wy1 - wy0, hasWin = wh > 50;
    if (hasWin) { const wid = c.uid + "cw", sky = tod === 0 ? mix(bg, c2, 0.4) : tod === 1 ? mix(bg, sunC, 0.45) : mix(bg, c1, 0.22);
      c.el("rect", { x: f(wl), y: f(wy0), width: ww, height: f(wh) }, c.el("clipPath", { id: wid }, defs));
      const gl = c.el("g", { "clip-path": `url(#${wid})` }, winG), sx = wl + ww * (flip ? 0.34 : 0.66), sy = wy0 + wh * (tod === 1 ? 0.6 : 0.28), sr = ww * 0.17;
      c.el("rect", { x: f(wl), y: f(wy0), width: ww, height: f(wh), fill: sky }, gl);
      c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr), fill: tod === 2 ? paper : sunC }, gl);
      if (tod === 2) { c.el("circle", { cx: f(sx + sr * 0.45), cy: f(sy - sr * 0.25), r: f(sr * 0.85), fill: sky }, gl);
        for (let i = 0; i < 6; i++) { const st = c.el("circle", { cx: f(wl + c.rnd(6, ww - 6)), cy: f(wy0 + c.rnd(8, wh * 0.6)), r: 1.1, fill: paper }, gl);
          if (c.loop) st.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: c.rnd(1400, 2800), delay: -c.rnd(0, 2000), direction: "alternate", iterations: Infinity }); } }
      else [[0.2, 0.5, 15], [0.62, 0.72, 11]].forEach(([u, v, r], i) => { const cl = c.el("path", { d: el2(wl + ww * u, wy0 + wh * v * 0.7, r, r * 0.34) + el2(wl + ww * u + r * 0.5, wy0 + wh * v * 0.7 - r * 0.26, r * 0.6, r * 0.3), fill: paper, opacity: 0.85 }, gl);
        if (c.loop) cl.animate([{ transform: "translateX(-14px)" }, { transform: "translateX(16px)" }], { duration: 9000 + i * 4000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
      c.el("path", { d: `M${f(wl)} ${f(wy1 - wh * 0.16)}Q${f(wl + ww * 0.3)} ${f(wy1 - wh * 0.3)} ${f(wl + ww * 0.6)} ${f(wy1 - wh * 0.14)}T${f(wl + ww)} ${f(wy1 - wh * 0.2)}V${f(wy1)}H${f(wl)}Z`, fill: mix(sky, c1, 0.55) }, gl);
      c.fade(gl, 900, 300);
      c.draw(c.el("path", { d: rc(wl, wy0, ww, wh) + `M${f(wl + ww / 2)} ${f(wy0)}V${f(wy1)}M${f(wl)} ${f(wy0 + wh * 0.42)}H${f(wl + ww)}`, fill: "none", stroke: ink, "stroke-width": 2, "stroke-linejoin": "round" }, winG), 1400, 300);
      c.draw(c.el("path", { d: `M${f(wl - 7)} ${f(wy1 + 3)}H${f(wl + ww + 7)}`, fill: "none", stroke: c3, "stroke-width": 4, "stroke-linecap": "round" }, winG), 700, 900);
      const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(figure|knot)$/.test(id)) : null;
      if (extra) { const sz = Math.min(34, wh * 0.3); prop(c, winG, extra, X(84), wy1 - sz / 2 - 1, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2800, dur: 1200 }); }
      sparkle(c, fx, X(114), wy0 - 9, 5, c3);
    }
  
    /* studies pinned to the wall above the easel, when there is room */
    const free = cy0 - 20 - wallTop;
    if (free > 44) { const shh = Math.min(free - 12, tall ? 84 : 60), sy = wallTop + free / 2, sq = shh / 100;
      for (let i = 0; i < 3; i++) { const o = c.el("g", { transform: `translate(${f(X(215 + i * 70))} ${f(sy + (i % 2 ? 3 : -2))}) rotate(${f(c.rnd(-5, 5))}) scale(${sq.toFixed(3)})` }, sheetG), g = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, o);
        c.el("rect", { x: -39, y: -50, width: 78, height: 100, fill: paper, stroke: ink, "stroke-width": 1.5 }, g);
        if (i === 0) { c.el("circle", { cx: 16, cy: -22, r: 9, fill: sunC }, g); c.el("path", { d: "M-32 26L-12 -6L2 14L14 0L32 26Z", fill: c2, stroke: pen, "stroke-width": 2 }, g); }
        else if (i === 1) { c.el("ellipse", { cx: 0, cy: -8, rx: 15, ry: 19, stroke: pen, "stroke-width": 2.4 }, g); c.el("path", { d: "M-22 40Q0 12 22 40M-6 -10h3M4 -10h3M-4 2q4 3 8 0", stroke: pen, "stroke-width": 2.2 }, g); c.el("path", { d: "M-15 -12Q-12 -32 6 -27", stroke: c1, "stroke-width": 5 }, g); }
        else { c.el("rect", { x: -24, y: -30, width: 22, height: 26, fill: c1 }, g); c.el("circle", { cx: 12, cy: 10, r: 15, fill: c3 }, g); c.el("path", { d: "M-28 30L28 -34", stroke: pen, "stroke-width": 2.2 }, g); }
        c.el("rect", { x: -9, y: -56, width: 18, height: 10, fill: c3, opacity: 0.9, transform: `rotate(${i * 7 - 6} 0 -51)` }, g);
        c.fade(g, 700, 1300 + i * 250);
        g.style.transformBox = "fill-box"; g.style.transformOrigin = "50% 0%";
        if (c.loop) g.animate([{ transform: "rotate(-1.4deg)" }, { transform: "rotate(1.6deg)" }], { duration: 3200 + i * 900, delay: -i * 700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    }
  
    /* the floor: boards, the window's light lying across them, drops of paint under the easel */
    const floorC = mix(bg, c1, 0.3), fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fl);
    let bd = ""; [0.36, 0.7].forEach((v, i) => { bd += `M${f(X0)} ${f(gy + floorH * v)}H${f(X1)}`; for (let x = X0 + 30 + i * 50; x < X1; x += 110) bd += `M${f(x)} ${f(gy + floorH * (i ? 0.36 : 0))}v${f(floorH * (i ? 0.34 : 0.36))}`; });
    c.el("path", { d: bd, fill: "none", stroke: mix(floorC, ink, 0.2), "stroke-width": 1 }, fl);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    if (hasWin && tod !== 2) { const lp = c.el("path", { d: `M${f(X(26))} ${f(gy + floorH * 0.16)}L${f(X(112))} ${f(gy + floorH * 0.16)}L${f(X(150))} ${f(gy + floorH * 0.78)}L${f(X(44))} ${f(gy + floorH * 0.78)}Z`, fill: mix(floorC, tod === 1 ? sunC : paper, light ? 0.5 : 0.24) }, fl);
      if (c.loop) lp.animate([{ opacity: 1 }, { opacity: 0.6 }], { duration: 4200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    if (!lineArt) for (let i = 0; i < 6; i++) c.el("ellipse", { cx: f(ccx + c.rnd(-cw * 0.45, cw * 0.45)), cy: f(baseY + c.rnd(5, floorH * 0.3)), rx: f(c.rnd(1.6, 4)), ry: f(c.rnd(0.8, 1.6)), fill: [c2, c3, sunC][i % 3] }, fl);
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* a stool with the jar of brushes (water in it for watercolour, pencils for drawing) */
    const tx = X(36), ty = baseY - 46 * s;
    c.fade(c.el("ellipse", { cx: f(tx), cy: f(ty), rx: f(20 * s), ry: f(5 * s), fill: c3 }, tblG), 600, 1200);
    c.draw(c.el("path", { d: `M${f(tx - 14 * s)} ${f(ty + 4 * s)}L${f(tx - 18 * s)} ${f(baseY + 2)}M${f(tx + 14 * s)} ${f(ty + 4 * s)}L${f(tx + 18 * s)} ${f(baseY + 2)}M${f(tx - 16 * s)} ${f(ty + 28 * s)}H${f(tx + 16 * s)}`, stroke: ink, "stroke-width": 2 }, tblG), 900, 1200);
    [[-5, -9, c1], [0, 1, sunC], [5, 10, c3]].forEach(([a, b2, col], i) => { const x1 = tx + a * s, y1 = ty - 18 * s, x2 = tx + b2 * s, y2 = ty - (42 - Math.abs(b2) * 0.5) * s;
      c.draw(c.el("path", { d: `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`, stroke: ink, "stroke-width": 1.7 }, tblG), 500, 1900 + i * 150);
      c.draw(c.el("path", { d: `M${f(x2)} ${f(y2)}l${f((x2 - x1) * 0.22)} ${f((y2 - y1) * 0.22)}`, stroke: lineArt ? pen : col, "stroke-width": lineArt ? 2 : 4 }, tblG), 300, 2300 + i * 150); });
    c.fade(c.el("path", { d: rc(tx - 8 * s, ty - 23 * s, 16 * s, 22 * s), fill: water ? mix(bg, c2, 0.55) : mix(bg, paper, 0.3), stroke: ink, "stroke-width": 1.6, opacity: 0.94 }, tblG), 600, 1600, 0.94);
    if (water) { const rp = c.el("path", { d: `M${f(tx - 6 * s)} ${f(ty - 17 * s)}q${f(3 * s)} ${f(-2 * s)} ${f(6 * s)} 0t${f(6 * s)} 0`, stroke: paper, "stroke-width": 1.2 }, tblG); c.fade(rp, 500, 2000);
      if (c.loop) rp.animate([{ transform: "translateY(0px)" }, { transform: "translateY(1.6px)" }], { duration: 1300, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
  
    /* the easel, and the picture painting itself */
    const pg = easel(easelG, ccx, cy0, cw, ch, baseY, 2.2, 1500), dabG = c.el("g", { fill: "none" }, pg);
    sparkle(c, fx, ccx + dir * (cw / 2 + 11), cy0 - 7, 5.5, ink);
  
    /* the painter: one line with two colour lines beside it, a flat apron, the palette in the back hand */
    const lw = 2.2, G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), blobG = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, G);
    const part = (parent, kk) => { const g = c.el("g", {}, parent); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, m]) => c.el("g", { stroke: col, "stroke-width": f(lw * m / kk), transform: `translate(${f(dx / kk)} ${f(dy / kk)})`, opacity: m < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d) => { const out = []; pt._L.forEach((L, i) => { const p = c.el("path", { d }, L); c.draw(p, 900, 1000 + di * 110 + (2 - i) * 90); out.push(p); }); di++; return out; };
    c.fade(c.el("path", { d: "M-13 -140Q-2 -133 9 -139L7 -70Q-4 -64 -15 -72Z", fill: c1, opacity: 0.92 }, blobG), 900, 1500, 0.92);
    const body = part(G, s), hx0 = 3, r = 14;
    ln(body, circ(hx0, -177, r));
    ln(body, hair === 2 ? `M${f(hx0 + r * 0.4)} ${-177 - r}Q${f(hx0 - r * 1.6)} ${f(-177 - r * 0.9)} ${f(hx0 - r * 1.25)} ${f(-177 + r * 1.5)}` : `M${f(hx0 - r)} -178Q${f(hx0 - r * 0.9)} ${f(-177 - r * 1.3)} ${f(hx0 + r * 0.55)} ${f(-177 - r * 0.95)}`);
    if (hair === 1) ln(body, circ(hx0 - r * 1.05, -177 - r * 0.8, r * 0.42));
    ln(body, smooth([[hx0 - 4, -163], [-14, -148], [-15, -118], [-11, -90], [-16 - stance, -46], [-14 - stance, -3], [2 - stance, 0]]));
    ln(body, smooth([[hx0 + 4, -162], [10, -142], [8, -112], [1, -90], [10 + stance, -48], [8 + stance, -3], [24 + stance, 0]]));
    if (lineArt) ln(body, smooth([[-12, -148], [-30, -126], [-13, -104]]));
    else { ln(body, smooth([[-12, -148], [-28, -128], [-38, -110]]));
      const pal = c.el("g", { transform: "rotate(-16 -50 -110)" }, G);
      c.el("ellipse", { cx: -50, cy: -110, rx: 22, ry: 14, fill: paper, stroke: ink, "stroke-width": f(1.6 / s) }, pal);
      c.el("circle", { cx: -36, cy: -106, r: 3.2, fill: bg, stroke: pen, "stroke-width": f(1 / s) }, pal);
      [[-63, -113, c1], [-55, -119, sunC], [-45, -118, c3], [-57, -104, c2]].forEach(([x, y, col]) => c.el("circle", { cx: x, cy: y, r: 3.7, fill: col }, pal));
      c.fade(pal, 700, 1800); }
  
    /* the working arm reaches the canvas; brush (or pencil) follows, leaving a fresh mark now and then */
    const sh = [ox - dir * 2 * s, baseY - 150 * s], bv = [dir * 22 * s, -9 * s], reach = Math.min(cw * 0.5, 62 * s), U = 44 * s;
    const arm = part(armG, 1), aP = ln(arm, "M0 0h1");
    const handle = c.el("path", { stroke: ink, "stroke-width": lineArt ? 1.8 : 2.4 }, armG), tipEl = c.el("path", { stroke: lineArt ? pen : sunC, "stroke-width": lineArt ? 2 : 4.6 }, armG);
    c.fade(handle, 500, 2200); c.fade(tipEl, 500, 2300);
    let tip = [near, cy0 + ch / 2];
    c.frame((t) => {
      const a = 0.5 + 0.5 * Math.sin(t / 2300 + ph), b = 0.5 + 0.5 * Math.sin(t / 3100 + ph * 2);
      let hx = near + dir * (8 + a * reach) - bv[0], hy = cy0 + ch * (0.28 + 0.44 * b) - bv[1];
      const dx = hx - sh[0], dy = hy - sh[1], d = Math.hypot(dx, dy) || 1, m = Math.min(1, 84 * s / d);
      hx = sh[0] + dx * m; hy = sh[1] + dy * m;
      const dd = d * m, drop = Math.sqrt(Math.max(0, U * U - dd * dd / 4)) * 1.5, elx = (sh[0] + hx) / 2 - dir * drop * 0.3, ely = (sh[1] + hy) / 2 + drop;
      const ad = `M${f(sh[0])} ${f(sh[1])}Q${f(elx)} ${f(ely)} ${f(hx)} ${f(hy)}`;
      aP.forEach((p) => p.setAttribute("d", ad));
      tip = [hx + bv[0], hy + bv[1]];
      handle.setAttribute("d", `M${f(hx - bv[0] * 0.4)} ${f(hy - bv[1] * 0.4)}L${f(hx + bv[0] * 0.78)} ${f(hy + bv[1] * 0.78)}`);
      tipEl.setAttribute("d", `M${f(hx + bv[0] * 0.78)} ${f(hy + bv[1] * 0.78)}L${f(tip[0])} ${f(tip[1])}`);
    }, 30);
    const dabs = [], dabCols = [c1, c2, c3, sunC, paper];
    const dab = () => { const lx = (tip[0] - cx0) / k, ly = (tip[1] - cy0) / k; if (lx < 2 || lx > 98 || ly < 2 || ly > hh - 2) return;
      const col = lineArt ? pen : c.pick(dabCols), op = water ? 0.7 : 0.95;
      const e = c.el("path", { d: `M${f(lx)} ${f(ly)}q${f(c.rnd(2, 5))} ${f(c.rnd(-4, 1))} ${f(c.rnd(6, 10))} ${f(c.rnd(-3, 2))}`, stroke: col, "stroke-width": f(lineArt ? 0.8 : c.rnd(2, 3.4)), "stroke-linecap": "round", opacity: op }, dabG);
      c.draw(e, 500); if (!lineArt) tipEl.setAttribute("stroke", col);
      dabs.push(e);
      if (dabs.length > 12 && c.loop) { const o = dabs.shift(); o.animate([{ opacity: op }, { opacity: 0 }], { duration: 900, fill: "forwards" }).onfinish = () => o.remove(); } };
    if (c.still) dab();
    c.after(4800, () => c.every(1500, dab));
  
    /* their words: the title in script on the wall, a line on the boards each side */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(50, H * 0.105), wy = T + H * 0.12;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    const fy = B - (c.card ? 26 : 12);
    [[w1, X(100), 2900], [w2, X(300), 3200]].forEach(([w, x, at]) => { if (!w) return; const t = label(c, wordsG, w, x, fy, { size: 10.5, fill: ink, opacity: 0.95, delay: at, maxW: 176 }); if (t) t.setAttribute("stroke", floorC); });
  };

  // running — a runner mid-stride through a scrolling route (city road, mountain trail, stadium track or triathlon shore, chosen from their words) at dawn, midday or night: flat hills, skyline or sea sliding by in parallax, speed lines, dust at each foot-strike, and their GPS loop tracing itself in the sky; the race or distance in script above
  TEMPLATES.running = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : "#F2A03D", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, M = Math.max(200 - c.x0, c.x1 - 200) + 12, X0 = 200 - M, X1 = 200 + M, W = X1 - X0;
    const said = (c.words.join(" ") + " " + (c.spec.props || []).join(" ")).toLowerCase();
    const flip = c.rnd(0, 1) < 0.5, guess = c.pick(["road", "trail", "track", "road", "trail"]), tod = light ? c.int(0, 1) : c.int(0, 2), hair = c.int(0, 2), p0 = c.pick([1.25, 1.7, 4.4, 4.85]);
    const kind = /triath|ironman|swim|duathlon|铁人|铁三/.test(said) ? "tri" : /trail|ultra|mountain|hill|fell|hik|forest|越野|山/.test(said) ? "trail" : /track|sprint|interval|\b(400|800|1500)\b|mile|田径/.test(said) ? "track"
      : /marathon|half|10k|5k|city|road|street|strava|马拉松/.test(said) ? "road" : guess;
    const floorH = H * (tall ? 0.22 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.32, cyc = 860, ease = "cubic-bezier(.2,.8,.2,1)";
    const farC = mix(bg, c2, light ? 0.3 : 0.38), midC = mix(bg, kind === "tri" ? c3 : c1, light ? 0.34 : 0.46), groundC = mix(bg, c1, kind === "track" ? 0.5 : 0.26);
    const P = (p) => f(p[0]) + " " + f(p[1]), J = (o, a, l) => [o[0] + Math.sin(a) * l, o[1] + Math.cos(a) * l];
    const S = (g, d, col, w, o) => c.el("path", { d, fill: "none", stroke: col, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round", opacity: o == null ? 1 : o }, g);
  
    /* the runner: flat limbs, redrawn every frame from one stride phase; returns the pose setter */
    const runner = (parent, x, y, s) => {
      const g = c.el("g", { transform: `translate(${f(x)} ${f(y)}) scale(${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, parent);
      const dim = mix(ink, bg, 0.4), shd = c.el("ellipse", { cx: 0, cy: 3, rx: 30, ry: 4.5, fill: mix(groundC, "#000000", 0.25) }, g);
      const mk = (col, w) => c.el("path", { stroke: col, "stroke-width": w }, g);
      const armB = mk(dim, 6.5), legB = mk(dim, 8.5), shortB = mk(mix(c2, bg, 0.35), 13), shoeB = mk(mix(c3, bg, 0.3), 6.5), torsoO = mk(ink, 20), torso = mk(hi, 16), neck = mk(ink, 6);
      const headG = c.el("g", {}, g), legF = mk(ink, 8.5), shortF = mk(c2, 13), shoeF = mk(c3, 6.5), armF = mk(ink, 6.5);
      const tail = hair ? c.el("path", { stroke: hair === 1 ? ink : c3, "stroke-width": hair === 1 ? 5 : 2.4 }, headG) : null;
      c.el("circle", { cx: 0, cy: 0, r: 11, fill: ink }, headG);
      if (hair === 0) c.el("path", { d: "M-11.5 -2A11.5 11.5 0 0 1 11 -3.5L20 -1.5Z", fill: c3 }, headG);
      else c.el("path", { d: "M-10.5 -4.5L10.5 -6", stroke: c3, "stroke-width": 3.2 }, headG);
      const leg = (h, p) => { const th = 0.12 + 0.78 * Math.sin(p), sa = th - 0.22 - 0.68 * (1 + Math.cos(p)), k = J(h, th, 38), a = J(k, sa, 38); return [k, a, J(a, sa + 1.45, 13)]; };
      const setLeg = (h, L, lg, sh, so) => { lg.setAttribute("d", `M${P(h)}L${P(L[0])}L${P(L[1])}`); sh.setAttribute("d", `M${P(h)}L${f(h[0] + (L[0][0] - h[0]) * 0.46)} ${f(h[1] + (L[0][1] - h[1]) * 0.46)}`); so.setAttribute("d", `M${P(L[1])}L${P(L[2])}`); };
      return (p) => {
        const o = [0, 0], a0 = leg(o, p), b0 = leg(o, p + Math.PI), low = Math.max(a0[1][1], a0[2][1], b0[1][1], b0[2][1]), lift = 7 * Math.sin(p) * Math.sin(p);
        const h = [0, -low - 4 - lift], lean = 0.17 + 0.03 * Math.sin(2 * p), sh = [h[0] + 46 * Math.sin(lean), h[1] - 46 * Math.cos(lean)], hd = [sh[0] + 19 * Math.sin(lean + 0.1), sh[1] - 19 * Math.cos(lean + 0.1)];
        const arm = (q) => { const ua = 0.1 - 0.8 * Math.sin(q), s0 = [sh[0] - 1, sh[1] + 5], e = J(s0, ua, 25); return `M${P(s0)}L${P(e)}L${P(J(e, ua + 1.5, 22))}`; };
        setLeg(h, leg(h, p), legF, shortF, shoeF); setLeg(h, leg(h, p + Math.PI), legB, shortB, shoeB);
        armF.setAttribute("d", arm(p)); armB.setAttribute("d", arm(p + Math.PI));
        const td = `M${f(h[0])} ${f(h[1] - 5)}L${f(sh[0])} ${f(sh[1] + 7)}`; torso.setAttribute("d", td); torsoO.setAttribute("d", td);
        neck.setAttribute("d", `M${P(sh)}L${P(hd)}`);
        headG.setAttribute("transform", `translate(${P(hd)}) rotate(${f(lean * 40)})`);
        const sw = 4 * Math.sin(2 * p + 1);
        if (tail) tail.setAttribute("d", hair === 1 ? `M-8 -5Q-20 ${f(-7 + sw)} -25 ${f(5 + sw * 2)}` : `M-10 -5q-7 ${f(sw)} -13 ${f(3 + sw)}M-10 -4q-6 ${f(3 + sw)} -9 ${f(8 + sw)}`);
        shd.setAttribute("rx", f(30 - lift * 1.6)); shd.setAttribute("opacity", f(0.9 - lift * 0.05));
      };
    };
  
    /* node: the runner alone against the sun, a ground line and three streaks */
    if (c.node) { const g = c.el("g");
      c.el("circle", { cx: 200, cy: 186, r: 150, fill: sunC }, g);
      c.draw(c.el("circle", { cx: 200, cy: 186, r: 138, fill: "none", stroke: c3, "stroke-width": 3 }, g), 1400, 300);
      c.draw(S(g, "M30 326H370", c3, 4, 0.9), 900, 300); c.draw(S(g, "M36 321H364", ink, 5), 900, 200);
      [[-170, c2], [-128, ink], [-84, c3]].forEach(([dy, col], i) => c.draw(S(g, `M${150 - i * 8} ${318 + dy}H${58 + i * 22}`, col, 4.5), 600, 700 + i * 160));
      runner(g, 214, 318, 1.5)(p0); return; }
  
    const s = H * 0.4 / 155, rx = 150;
    const sc = c.el("g", flip ? { transform: "translate(400 0) scale(-1 1)" } : {}), sky = c.el("g", {}, sc), farW = c.el("g", {}, sc), midW = c.el("g", {}, sc), nearW = c.el("g", {}, sc), streakG = c.el("g", {}, sc), figG = c.el("g", {}, sc), fx = c.el("g", {}, sc), wordsG = c.el("g");
    const layers = [];
    const tile = (parent, v, build) => { const mv = c.el("g", {}, parent), id = c.uid + "t" + layers.length, g = c.el("g", { id }, mv); build(g); c.el("use", { href: "#" + id, x: f(W) }, mv); layers.push({ mv, v }); };
    const rise = (g, dy, delay) => { if (!c.still) g.animate([{ transform: `translateY(${f(dy)}px)`, opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 1000, delay, fill: "both", easing: ease }); };
    const ridge = (n, lo, up) => { const e = gy - (lo + up) / 2, pts = []; for (let i = 0; i <= n; i++) pts.push([X0 + W * i / n, i % n ? gy - c.rnd(lo, up) : e]); return pts; };
    const land = (g, d, fill) => c.el("path", { d: d + `h1V${f(gy + 3)}H${f(X0)}Z`, fill }, g);
    const wave = (y, step, a) => { const n = Math.round(W / step), st = W / n; let d = `M${f(X0)} ${f(y)}q${f(st / 4)} ${f(-a)} ${f(st / 2)} 0`; for (let i = 1; i < 2 * n; i++) d += `t${f(st / 2)} 0`; return d; };
  
    /* sky: flat ground colour, a band of light on the horizon, sun or moon behind the runner, clouds or stars */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(W), height: f(H + 8), fill: bg }, sky);
    c.fade(c.el("rect", { x: f(X0), y: f(gy - H * 0.3), width: f(W), height: f(H * 0.3 + 2), fill: mix(bg, tod === 2 ? c2 : sunC, 0.12) }, sky), 1200, 200);
    const big = tod === 0, dcx = big ? 128 : 108, dcy = T + H * (big ? 0.52 : 0.37), dr = H * (big ? 0.18 : tod === 1 ? 0.085 : 0.075), disc = c.el("g", {}, sky);
    if (tod < 2) { c.el("circle", { cx: dcx, cy: f(dcy), r: f(dr), fill: sunC }, disc);
      if (big) c.draw(c.el("circle", { cx: dcx, cy: f(dcy), r: f(dr - 8), fill: "none", stroke: c3, "stroke-width": 1.5, opacity: 0.9 }, disc), 1500, 900);
      else { const ring = c.el("circle", { cx: dcx, cy: f(dcy), r: f(dr + 8), fill: "none", stroke: sunC, "stroke-width": 2, "stroke-dasharray": "2 8", "stroke-linecap": "round" }, disc);
        ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
        if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 40000, iterations: Infinity }); }
      [[250, 0.31, 46], [40, 0.44, 34], [352, 0.47, 28]].forEach(([x, q, l], i) => { const y = T + H * q, cl = c.el("g", {}, sky), col = mix(bg, paper, light ? 0.7 : 0.16);
        S(cl, `M${x} ${f(y)}h${l}`, col, 11); S(cl, `M${x + l * 0.3} ${f(y - 7)}h${f(l * 0.4)}`, col, 10);
        c.fade(cl, 900, 600 + i * 200);
        if (c.loop) cl.animate([{ transform: "translateX(-14px)" }, { transform: "translateX(16px)" }], { duration: 11000 + i * 3000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    } else { c.el("circle", { cx: dcx, cy: f(dcy), r: f(dr), fill: paper }, disc); c.el("circle", { cx: f(dcx + dr * 0.45), cy: f(dcy - dr * 0.2), r: f(dr * 0.85), fill: bg }, disc);
      for (let i = 0; i < 6; i++) sparkle(c, sky, c.rnd(16, 384), c.rnd(T + H * 0.28, T + H * 0.48), c.rnd(2.5, 5), [ink, c3, c2][i % 3]); }
    disc.style.transformBox = "view-box"; disc.style.transformOrigin = `${dcx}px ${f(dcy)}px`;
    if (!c.still) disc.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
  
    /* the route they logged: a GPS loop tracing itself in the sky, colour copies running round it, a dot doing the lap */
    const rcx = 298, rcy = T + H * 0.37, rr = Math.min(50, H * 0.1), rn = 7, rp = [], ra = c.rnd(0, TAU), routeG = c.el("g", {}, sky);
    for (let i = 0; i < rn; i++) { const a = ra + i / rn * TAU, r = rr * c.rnd(0.5, 1.1); rp.push([rcx + Math.cos(a) * r * 1.25, rcy + Math.sin(a) * r * 0.8]); }
    const mid2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], st0 = mid2(rp[rn - 1], rp[0]);
    let rd = "M" + P(st0); rp.forEach((q, i) => { rd += `Q${P(q)} ${P(mid2(q, rp[(i + 1) % rn]))}`; }); rd += "Z";
    c.fade(S(routeG, rd, hi, 7, 0.22), 1200, 2200, 0.22);
    [[c2, -2, 2], [c3, 2.4, -1.6]].forEach(([col, dx, dy], i) => { const e = S(routeG, rd, col, 1.5, 0.9); e.setAttribute("transform", `translate(${dx} ${dy})`);
      if (c.loop) { e.setAttribute("pathLength", 1); e.style.strokeDasharray = "1 1.2";
        e.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: 6400 * (i ? 1.28 : 1), delay: 1900 + i * 420, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
      else c.draw(e, 1400, 1700 + i * 150); });
    c.draw(S(routeG, rd, ink, 1.8), 1600, 1500, "ease-in-out");
    c.fade(c.el("circle", { cx: f(st0[0]), cy: f(st0[1]), r: 4, fill: bg, stroke: ink, "stroke-width": 1.6 }, routeG), 500, 1500);
    const dot = S(routeG, rd, hi, 7.5); dot.setAttribute("pathLength", 1); dot.style.strokeDasharray = "0.001 0.999"; dot.style.strokeDashoffset = -0.37;
    c.fade(dot, 500, 3000);
    if (c.loop) dot.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 9000, delay: 3000, iterations: Infinity });
  
    /* far layer: what the run goes past */
    tile(farW, 0.018, (g) => {
      if (kind === "trail") { const d = "M" + ridge(9, H * 0.13, H * 0.3).map(P).join("L"); land(g, d, farC); c.draw(S(g, d, c3, 1.4, 0.9), 1600, 700);
        land(g, "M" + ridge(7, H * 0.07, H * 0.17).map(P).join("L"), mix(farC, bg, 0.35)); }
      else if (kind === "road") { let x = X0, wd = "";
        while (x < X0 + W - 1) { let bw = c.rnd(22, 46); if (X0 + W - x - bw < 22) bw = X0 + W - x; const bh = c.rnd(0.09, 0.27) * H;
          c.el("rect", { x: f(x), y: f(gy - bh), width: f(bw + 0.5), height: f(bh + 3), fill: farC }, g);
          if (c.rnd(0, 1) < 0.3) S(g, `M${f(x + bw / 2)} ${f(gy - bh)}v${f(-H * 0.035)}`, farC, 1.6);
          for (let wy = gy - bh + 7; wy < gy - 8; wy += 11) for (let wx = x + 5; wx < x + bw - 6; wx += 9) if (c.rnd(0, 1) < 0.5) wd += `M${f(wx)} ${f(wy)}h3.4v4.6h-3.4Z`;
          x += bw; }
        const win = c.el("path", { d: wd, fill: tod === 2 ? sunC : mix(farC, paper, 0.5), opacity: 0.85 }, g); c.fade(win, 900, 1300, 0.85); }
      else if (kind === "track") { const sh = H * 0.15, y1 = gy - sh, ry = y1 - H * 0.035;
        c.el("rect", { x: f(X0), y: f(y1), width: f(W + 1), height: f(sh + 3), fill: farC }, g);
        let rows = "", posts = ""; for (let i = 1; i < 4; i++) rows += `M${f(X0)} ${f(y1 + i * sh / 4)}H${f(X0 + W)}`; for (let i = 0; i < 6; i++) posts += `M${f(X0 + (i + 0.5) * W / 6)} ${f(ry)}V${f(y1)}`;
        S(g, rows, mix(farC, ink, 0.22), 1); S(g, posts, c3, 1.4);
        for (let i = 0; i < 46; i++) c.el("circle", { cx: f(c.rnd(X0 + 3, X0 + W - 3)), cy: f(y1 + (c.int(0, 3) + 0.55) * sh / 4), r: 1.9, fill: [c2, c3, hi, paper][i % 4], opacity: 0.85 }, g);
        c.draw(S(g, `M${f(X0)} ${f(ry)}H${f(X0 + W)}`, c3, 3), 1400, 700);
        [0.25, 0.75].forEach((q) => { const x = X0 + W * q, top = gy - H * 0.34; S(g, `M${f(x)} ${f(y1)}V${f(top)}`, ink, 1.6, 0.8); c.el("rect", { x: f(x - 10), y: f(top - 9), width: 20, height: 9, rx: 1.5, fill: tod === 2 ? sunC : paper }, g); }); }
      else { const sy = gy - H * 0.14;
        land(g, smooth(ridge(5, H * 0.16, H * 0.23)), farC);
        c.el("rect", { x: f(X0), y: f(sy), width: f(W + 1), height: f(gy - sy + 3), fill: mix(bg, c2, 0.45) }, g);
        c.draw(S(g, `M${f(X0)} ${f(sy)}H${f(X0 + W)}`, c3, 1.4), 1400, 700);
        for (let i = 0; i < 10; i++) S(g, `M${f(c.rnd(X0 + 8, X0 + W - 26))} ${f(c.rnd(sy + 8, gy - 6))}q4 -3 8 0t8 0`, paper, 1.2, 0.5);
        for (let i = 0; i < 3; i++) c.el("circle", { cx: f(X0 + W * (0.16 + 0.3 * i)), cy: f(sy + H * 0.05), r: 3.2, fill: hi }, g);
        [0.3, 0.52].forEach((q) => { const x = X0 + W * q, y = sy + H * 0.09; S(g, `M${f(x)} ${f(y)}q4 -8 9 -1`, ink, 1.6); c.el("circle", { cx: f(x + 12), cy: f(y - 1), r: 2.4, fill: ink }, g); });
        const bx = X0 + W * 0.7; c.el("path", { d: `M${f(bx)} ${f(sy - 3)}v-22l13 20Z`, fill: paper }, g); S(g, `M${f(bx - 7)} ${f(sy - 1)}h22`, ink, 2.2); }
    });
    rise(farW, H * 0.3, 150);
  
    /* middle layer: pines, street trees and lamps, the rail and bunting, or the bikes waiting in transition */
    const own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null, vm = 0.06;
    tile(midW, vm, (g) => {
      if (kind === "trail") { const col = mix(midC, ink, 0.22), yb = gy - H * 0.02;
        for (let i = 0; i < 7; i++) { const x = X0 + W * (i + c.rnd(0.2, 0.8)) / 7, h = c.rnd(0.09, 0.16) * H;
          c.el("path", { d: `M${f(x - 0.28 * h)} ${f(yb - 0.3 * h)}L${f(x)} ${f(yb - h)}L${f(x + 0.28 * h)} ${f(yb - 0.3 * h)}ZM${f(x - 0.34 * h)} ${f(yb - 0.06 * h)}L${f(x)} ${f(yb - 0.62 * h)}L${f(x + 0.34 * h)} ${f(yb - 0.06 * h)}Z`, fill: col }, g); S(g, `M${f(x)} ${f(yb - 0.1 * h)}V${f(gy)}`, col, 2.4); }
        land(g, smooth(ridge(6, H * 0.025, H * 0.075)), midC); }
      else if (kind === "road") {
        for (let i = 0; i < 5; i++) { const x = X0 + W * (i + c.rnd(0.2, 0.8)) / 5, h = c.rnd(0.08, 0.13) * H; S(g, `M${f(x)} ${f(gy)}V${f(gy - h)}`, mix(midC, ink, 0.4), 2.2); c.el("circle", { cx: f(x), cy: f(gy - h), r: f(h * 0.4), fill: mix(midC, c3, 0.25) }, g); }
        [0.18, 0.68].forEach((q) => { const x = X0 + W * q, y = gy - H * 0.17; S(g, `M${f(x)} ${f(gy)}V${f(y)}q0 -6 8 -6`, ink, 1.6, 0.85); c.el("circle", { cx: f(x + 9.5), cy: f(y - 5), r: 2.8, fill: sunC }, g); });
        land(g, smooth(ridge(8, H * 0.012, H * 0.034)), midC); }
      else if (kind === "track") { const ry = gy - H * 0.04, n = Math.round(W / 40), st = W / n, sy = gy - H * 0.105; let posts = "";
        for (let i = 0; i < n; i++) { posts += `M${f(X0 + i * st)} ${f(ry)}V${f(gy)}`; c.el("path", { d: `M${f(X0 + (i + 0.25) * st - 5)} ${f(sy + 2.5)}l5 9l5 -9Z`, fill: [c2, c3, hi][i % 3] }, g); }
        S(g, wave(sy, 40, -5), ink, 1, 0.8); S(g, posts, ink, 1.4, 0.8); S(g, `M${f(X0)} ${f(ry)}H${f(X0 + W)}`, ink, 1.8); }
      else { land(g, smooth(ridge(6, H * 0.015, H * 0.05)), midC);
        const k = H / 400, by = gy - 9 * k - 1, bike = (x, col) => { c.el("circle", { cx: f(x - 13 * k), cy: f(by), r: f(9 * k), fill: "none", stroke: ink, "stroke-width": 1.5 }, g); c.el("circle", { cx: f(x + 13 * k), cy: f(by), r: f(9 * k), fill: "none", stroke: ink, "stroke-width": 1.5 }, g);
          S(g, `M${f(x - 13 * k)} ${f(by)}L${f(x - 4 * k)} ${f(by - 14 * k)}H${f(x + 8 * k)}L${f(x + 13 * k)} ${f(by)}M${f(x - 4 * k)} ${f(by - 14 * k)}L${f(x + 1 * k)} ${f(by)}L${f(x + 8 * k)} ${f(by - 14 * k)}M${f(x - 7 * k)} ${f(by - 18 * k)}h${f(6 * k)}M${f(x + 8 * k)} ${f(by - 14 * k)}l${f(-2 * k)} ${f(-6 * k)}h${f(6 * k)}`, col, 1.8); };
        const bx = X0 + W * 0.3; S(g, `M${f(bx - 26 * k)} ${f(gy)}V${f(by - 22 * k)}H${f(bx + 62 * k)}V${f(gy)}`, c3, 1.6, 0.9); bike(bx, hi); bike(bx + 36 * k, c2);
        const fxp = X0 + W * 0.78; S(g, `M${f(fxp)} ${f(gy)}V${f(gy - H * 0.13)}`, ink, 1.6); c.el("path", { d: `M${f(fxp)} ${f(gy - H * 0.13)}q9 -4 18 0t16 0v11q-8 4 -16 0t-18 0Z`, fill: hi }, g); }
      if (own) { const sz = Math.min(40, H * 0.09); let px = 346 + ((6000 * vm) % W); if (px > X0 + W) px -= W;
        prop(c, c.el("g", flip ? { transform: `translate(${f(2 * px)} 0) scale(-1 1)` } : {}, g), own, px, gy - sz / 2 - 3, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2600, dur: 1200 }); }
    });
    rise(midW, H * 0.2, 350);
  
    /* the ground under their feet, sliding back at running pace */
    c.el("rect", { x: f(X0), y: f(gy), width: f(W), height: f(floorH + 8), fill: groundC }, nearW);
    if (kind === "track") [0.14, 0.52, 0.9].forEach((q) => S(nearW, `M${f(X0)} ${f(gy + floorH * q)}H${f(X1)}`, paper, 1.5, 0.75));
    tile(nearW, 0.14, (g) => {
      const mark = mix(groundC, ink, 0.4), fxm = X0 + W * 0.72, fh = 30 * s;
      S(g, `M${f(fxm)} ${f(gy + 3)}V${f(gy - fh)}`, ink, 1.8); c.el("path", { d: `M${f(fxm)} ${f(gy - fh)}l${f(14 * s)} ${f(5 * s)}l${f(-14 * s)} ${f(5 * s)}Z`, fill: hi }, g);
      if (kind === "trail") { let d = "";
        for (let i = 0; i < 9; i++) { const x = X0 + W * (i + c.rnd(0.1, 0.9)) / 9; d += `M${f(x)} ${f(gy + 1)}l-3 -7M${f(x)} ${f(gy + 1)}v-9M${f(x)} ${f(gy + 1)}l4 -6`; }
        S(g, d, mix(groundC, c3, 0.5), 1.4);
        S(g, wave(baseY - floorH * 0.14, 46, 2.5), mark, 1.2, 0.7); S(g, wave(baseY + floorH * 0.3, 58, -3), mark, 1.2, 0.7);
        for (let i = 0; i < 8; i++) c.el("ellipse", { cx: f(c.rnd(X0 + 8, X0 + W - 8)), cy: f(c.rnd(baseY + floorH * 0.36, B - 4)), rx: f(c.rnd(3, 7)), ry: f(c.rnd(1.6, 3)), fill: mark, opacity: 0.6 }, g); }
      else if (kind === "road") { const n = Math.round(W / 56), st = W / n, y = baseY + floorH * 0.36; let d = "", kd = "";
        for (let i = 0; i < n; i++) { d += `M${f(X0 + i * st + 6)} ${f(y)}h${f(st * 0.5)}`; kd += `M${f(X0 + (i + 0.5) * st)} ${f(gy)}v5`; }
        S(g, d, paper, 3, 0.85); S(g, kd, mark, 1.2); }
      else if (kind === "track") { const n = Math.round(W / 150), st = W / n; let d = "";
        for (let i = 0; i < n; i++) { const x = X0 + (i + 0.3) * st; d += `M${f(x)} ${f(gy + floorH * 0.14)}L${f(x - 9)} ${f(gy + floorH * 0.52)}M${f(x + st * 0.4 - 9)} ${f(gy + floorH * 0.52)}L${f(x + st * 0.4 - 20)} ${f(gy + floorH * 0.9)}`; }
        S(g, d, paper, 1.5, 0.75); }
      else { const n = Math.round(W / 34), st = W / n; let d = "";
        for (let i = 0; i < n; i++) d += `M${f(X0 + i * st)} ${f(gy)}L${f(X0 + i * st - 12)} ${f(B + 6)}`;
        S(g, d, mark, 1, 0.7); }
    });
    c.draw(S(nearW, `M${f(X0)} ${f(gy)}H${f(X1)}`, c3, 1.6), 1200, 500);
    rise(nearW, floorH + 12, 100);
  
    /* streaks of air behind the runner: short lit segments running back along three lines */
    [[-120, c2], [-96, ink], [-66, c3]].forEach(([dy, col], i) => { const y = baseY + dy * s, p = S(streakG, `M${f(rx - (30 + i * 5) * s)} ${f(y)}H${f(rx - (150 + i * 26) * s)}`, col, 2, 0.9); p.setAttribute("pathLength", 1);
      if (c.loop) { p.style.strokeDasharray = ".3 1.3"; p.animate([{ strokeDashoffset: 0.31 }, { strokeDashoffset: -1.02 }], { duration: 900 + i * 260, delay: 1500 + i * 300, iterations: Infinity, fill: "backwards", easing: "cubic-bezier(.3,0,.6,1)" }); }
      else { p.style.strokeDasharray = ".5 2"; p.style.strokeDashoffset = -(0.12 + i * 0.14); } });
  
    /* the runner, and the world moving past them */
    const setPose = runner(figG, rx, baseY, s);
    if (!c.still) figG.animate([{ transform: "translateX(-150px)", opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], { duration: 1200, delay: 500, fill: "both", easing: ease });
    const puff = () => { const e = c.el("circle", { cx: f(rx + 10 * s), cy: f(baseY + 1), r: 2, fill: mix(groundC, paper, 0.45) }, fx);
      e.animate([{ transform: "translate(0px,0px)", r: 2, opacity: 0.9 }, { transform: `translate(${f(-34 * s)}px,${f(-7 * s)}px)`, r: f(8 * s), opacity: 0 }], { duration: 620, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); };
    if (c.still) { c.el("circle", { cx: f(rx - 16 * s), cy: f(baseY - 2), r: f(4.5 * s), fill: mix(groundC, paper, 0.45), opacity: 0.6 }, fx); c.el("circle", { cx: f(rx - 30 * s), cy: f(baseY - 5), r: f(3 * s), fill: mix(groundC, paper, 0.45), opacity: 0.4 }, fx); }
    let lastK = null;
    c.frame((t) => { const p = p0 + (c.loop ? t / cyc * TAU : 0); setPose(p);
      layers.forEach((L) => L.mv.setAttribute("transform", `translate(${f(-((t * L.v) % W))} 0)`));
      if (c.loop && t > 1700) { const k = Math.floor((p - 2.1) / Math.PI); if (lastK != null && k !== lastK) puff(); lastK = k; }
    }, 40);
  
    /* their words: the race or distance in script across the sky — ONE text element that writes itself, its colour lines are <use> echoes of it (no second copy of the word); a line under it, a line on the ground ahead */
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "", cap = Math.min(tall ? 52 : 44, H * 0.11), wy = Math.max(T + H * 0.12, T + cap * 0.8 + 4);
    if (w0) c.after(1400, () => {
      const id = c.uid + "w0", echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 250 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, wy + cap * 0.62 + 16, { size: 11.5, fill: ink, opacity: 0.95, delay: 2600, maxW: 260 });
    if (w2) { const t = label(c, wordsG, w2, flip ? 110 : 290, B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3000, maxW: 190 }); if (t) t.setAttribute("stroke", groundC); }
  };

  // summit — a mountain day in solid running lines only (nothing filled): one big peak whose ridge is drawn three times in misregistered colour, a sun ring behind the shoulder, a switchback trail (or a rope, or ski tracks) with a small line figure moving on it, flag, cairn and pines; their phrase writes and unwrites in the sky in outlined script, names in outlined script on the summit and at the trailhead
  TEMPLATES.summit = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, ink = c.fg;
    const sunC = hexOk(ex[3]) ? ex[3] : c.accent || "#E8442A";
    // every shape this scene makes is a stroked line: fill none is set on the element itself
    const el = (tag, attrs, parent) => c.el(tag, Object.assign({ fill: "none" }, attrs), parent);
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 1 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 1 ${f(-2 * r)} 0`;
    // an outlined four-point star (the helper's star, turned into a line)
    const star = (parent, x, y, r, col) => { const s = sparkle(c, parent, x, y, r, "none"); s.setAttribute("fill", "none"); s.setAttribute("stroke", col || ink); s.setAttribute("stroke-width", 1.3); s.setAttribute("stroke-linejoin", "round"); return s; };
  
    // one line, three times: the main stroke draws on and stays; one colour copy runs along it in broken segments, the other keeps drawing and undrawing; a lit runner may travel the main line
    const line = (d, parent, o) => {
      o = o || {};
      const col = o.col || c1, w = o.w || 2, delay = o.delay || 0, dur = o.dur || 1600, sp = o.spread == null ? 1 : o.spread, g = el("g", {}, parent);
      if (o.echo !== 0) {
        const a = el("path", { d, stroke: o.e2 || c3, "stroke-width": f(w * 0.8), opacity: 0.9, transform: `translate(${f(3 * sp)} ${f(-5 * sp)})`, pathLength: 1 }, g);
        a.style.strokeDasharray = ".17 .21 .09 .25 .12 .16"; a.style.strokeDashoffset = 0.1;
        if (c.loop) a.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.run || 21000, iterations: Infinity });
        c.fade(a, 900, delay + dur * 0.5, 0.9);
        const b = el("path", { d, stroke: o.e1 || c2, "stroke-width": f(w * 0.8), opacity: 0.9, transform: `translate(${f(-2.5 * sp)} ${f(-2.5 * sp)})`, pathLength: 1 }, g);
        if (c.loop) { b.style.strokeDasharray = "1 1.1"; b.animate([{ strokeDashoffset: 1.05 }, { strokeDashoffset: 0, offset: 0.4 }, { strokeDashoffset: 0, offset: 0.66 }, { strokeDashoffset: -1.05 }], { duration: o.breath || 9000, delay: delay + 200, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
        else c.draw(b, dur, delay + 140);
      }
      c.draw(el("path", { d, stroke: col, "stroke-width": f(w) }, g), dur, delay, o.ease);
      if (c.loop && o.runner) { const r = el("path", { d, stroke: o.runner, "stroke-width": f(w + 0.7), pathLength: 1 }, g); r.style.strokeDasharray = ".09 .91";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.runDur || 7000, delay: delay + dur, iterations: Infinity, easing: "linear" }); c.fade(r, 500, delay + dur); }
      return g;
    };
  
    /* node: a small line emblem — the ridge three times, the sun ring, the way up, the flag */
    if (c.node) {
      const g = el("g", { "stroke-linecap": "round", "stroke-linejoin": "round" }), rd = "M30 332L112 214L138 236L204 86L258 192L296 150L372 332";
      c.draw(el("path", { d: "M318 190A64 64 0 1 0 236 142", stroke: sunC, "stroke-width": 6 }, g), 900, 100);
      [[c3, 5, { transform: "translate(8 -16)" }], [c2, 5, { transform: "translate(-6 -8)" }], [c1, 8, {}]].forEach(([col, w, a], i) => c.draw(el("path", Object.assign({ d: rd, stroke: col, "stroke-width": w }, a), g), 1100, 200 + i * 140));
      c.draw(el("path", { d: "M176 150L192 130L204 146L218 126L232 142", stroke: ink, "stroke-width": 4 }, g), 500, 900);
      c.draw(el("path", { d: smooth([[96, 328], [176, 298], [122, 264], [212, 238], [172, 206], [214, 180], [204, 156]]), stroke: ink, "stroke-width": 6 }, g), 1200, 700);
      c.draw(el("path", { d: "M204 86V40L242 51L204 64", stroke: sunC, "stroke-width": 5 }, g), 600, 1300);
      return;
    }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12, flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x);
    const uL = flip ? 400 - X1 : X0, uR = flip ? 400 - X0 : X1;
    const W = c.words.map((w) => String(w).trim()).filter(Boolean), all = W.join(" ").toLowerCase();
    const guess = c.pick(["hike", "hike", "hike", "climb", "ski"]), mode = /climb|boulder|crag|攀/.test(all) ? "climb" : /ski|snowboard|滑雪/.test(all) ? "ski" : /hik|trek|walk|trail|徒步/.test(all) ? "hike" : guess;
    const by = W[0] ? T + (tall ? 118 : 78) : T + (tall ? 60 : 34), peakY = by + (W[1] ? 44 : 22), gy = B - H * 0.16, D = gy - peakY, sxu = c.rnd(150, 200), px = X(sxu);
    const LA = { "stroke-linecap": "round", "stroke-linejoin": "round" };
    const defs = c.el("defs"), skyG = el("g", LA), backG = el("g", LA), mtG = el("g", LA), trailG = el("g", LA), fgG = el("g", LA), figG = el("g"), wordG = el("g");
    const poly = (pts) => pts.map((p, i) => (i ? "L" : "M") + f(X(p[0])) + " " + f(p[1])).join("");
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const rise = (g, dy, dur, delay) => { if (!c.still) g.animate([{ transform: `translateY(${f(dy)}px)`, opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: dur, delay, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" }); };
  
    /* the ridge first (everything behind it is clipped to the sky above it, so the sun sits behind the shoulder; a clip uses bare geometry, so it too carries fill none) */
    const right = uR + 8, R = [[uL - 8, gy - 10]];
    for (let k = 1; k < 5; k++) R.push([uL - 8 + (sxu - uL + 8) * k / 5 + c.rnd(-6, 6), gy - 10 + (peakY - gy + 10) * k / 5 + (k % 2 ? 7 : -5) + c.rnd(-4, 4)]);
    const si = R.length, shx = sxu + c.rnd(124, 148); R.push([sxu, peakY]);
    R.push([sxu + 30 + c.rnd(-4, 4), peakY + D * 0.2], [sxu + 60, peakY + D * 0.37 + c.rnd(-5, 5)], [sxu + 88, peakY + D * 0.5], [shx, peakY + D * c.rnd(0.3, 0.38)], [shx + (right - shx) * 0.4, peakY + D * 0.6], [shx + (right - shx) * 0.72, peakY + D * 0.74 + c.rnd(-6, 6)], [right, gy - 18]);
    const rd = poly(R), S = R[si], sa = lerp(S, R[si - 1], 0.8), sb = lerp(S, R[si + 1], 0.85);
    const ridgeY = (x) => { for (let i = 0; i < R.length - 1; i++) if (x >= R[i][0] && x <= R[i + 1][0]) return R[i][1] + (R[i + 1][1] - R[i][1]) * (x - R[i][0]) / ((R[i + 1][0] - R[i][0]) || 1); return gy; };
    const cid = c.uid + "sk"; el("path", { d: rd + `L${f(X(right))} ${f(T - 30)}L${f(X(uL - 8))} ${f(T - 30)}Z` }, c.el("clipPath", { id: cid }, defs));
    backG.setAttribute("clip-path", `url(#${cid})`);
  
    /* the sky: a few stars (round-capped points of line), outlined sparkles, birds, two comets arcing round the summit */
    if (!light) for (let i = 0; i < (c.card ? 12 : 22); i++) { const d = el("path", { d: `M${f(c.rnd(X0, X1))} ${f(c.rnd(T + 6, peakY + D * 0.3))}h.01`, stroke: ink, "stroke-width": f(c.rnd(1.2, 2.6)), opacity: f(c.rnd(0.25, 0.75)) }, skyG); if (c.loop && i % 3 === 0) d.animate([{ opacity: 0.1 }, { opacity: 0.9 }], { duration: c.rnd(1500, 3200), direction: "alternate", iterations: Infinity, delay: -c.rnd(0, 3000) }); }
    [[-150, 70, -20, -100, 176, 46, c2, 5600, 0], [190, 96, 40, -120, -168, 20, c3, 7400, 2100]].forEach(([ax, ay, qx, qy, bx, by2, col, dur, dl]) => {
      const p = el("path", { d: `M${f(X(sxu + ax))} ${f(peakY + ay)}Q${f(X(sxu + qx))} ${f(peakY + qy)} ${f(X(sxu + bx))} ${f(peakY + by2)}`, stroke: col, "stroke-width": 2.2, pathLength: 1 }, skyG);
      p.style.strokeDasharray = ".24 1.4"; p.style.strokeDashoffset = -0.38;
      if (c.loop) p.animate([{ strokeDashoffset: 0.24 }, { strokeDashoffset: -1.02 }], { duration: dur, delay: 1800 + dl, iterations: Infinity, fill: "backwards", easing: "cubic-bezier(.4,0,.3,1)" }); });
    [[-120, -4, 9], [96, -26, 6], [-46, 34, 5]].forEach(([dx, dy, r]) => star(skyG, Math.min(c.x1 - 14, Math.max(c.x0 + 14, X(sxu + dx))), Math.max(T + 14, peakY + dy), r, ink));
    for (let i = 0; i < 3; i++) { const bx = X(c.rnd(Math.max(uL + 20, 20), sxu - 70)), b0 = peakY + 8 + c.rnd(0, D * 0.22), w = c.rnd(5, 8), b = el("path", { d: `M${f(bx - w)} ${f(b0)}q${f(w / 2)} ${f(-w * 0.8)} ${f(w)} 0q${f(w / 2)} ${f(-w * 0.8)} ${f(w)} 0`, stroke: ink, "stroke-width": 1.4 }, skyG);
      c.fade(b, 600, 2200 + i * 200, 0.9); if (c.loop) b.animate([{ transform: "translate(0,0)" }, { transform: `translate(${f(c.rnd(6, 14))}px,${f(c.rnd(-7, -3))}px)` }], { duration: c.rnd(2600, 4200), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
  
    /* behind the peak: the sun as rings of line, far ranges as breathing lines, bands of cloud as drifting open strokes */
    const sr = tall ? 66 : c.rnd(40, 50), sunX = X(sxu + c.rnd(96, 130)), sunY = peakY + D * c.rnd(0.2, 0.36), sun = el("g", {}, backG);
    line(circ(sunX, sunY, sr), sun, { col: sunC, w: 2.4, e1: c3, e2: c2, spread: 0.8, dur: 1800, delay: 300, runner: ink, runDur: 9000, breath: 11000 });
    c.draw(el("path", { d: circ(sunX, sunY, sr - 9), stroke: sunC, "stroke-width": 1.2, opacity: 0.8 }, sun), 1400, 900);
    const halo = el("path", { d: circ(sunX, sunY, sr + 12), stroke: c3, "stroke-width": 2, "stroke-dasharray": "2 9" }, sun);
    halo.style.transformBox = "view-box"; halo.style.transformOrigin = `${f(sunX)}px ${f(sunY)}px`; c.fade(halo, 900, 1500);
    if (c.loop) halo.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 90000, iterations: Infinity });
    rise(sun, sr * 1.2, 2000, 200);
    for (let j = 0; j < 2; j++) { const pts = [], st = c.rnd(38, 52); let k = 0;
      for (let x = uL - 12; x < uR + st; x += st, k++) pts.push([x, peakY + D * (0.4 + j * 0.2) + (k % 2 ? 1 : -1) * c.rnd(8, 24)]);
      const g = el("g", {}, backG), fd = poly(pts);
      [[j ? c2 : c1, 1.4, 0, 0.7], [c3, 1, 5, 0.45]].forEach(([col, w, dy, op], q) => { const p = el("path", { d: fd, stroke: mix(bg, col, 0.6), "stroke-width": w, opacity: op, transform: `translate(0 ${dy})` }, g); c.draw(p, 1800, 300 + j * 250 + q * 200); });
      if (c.loop) g.animate([{ transform: "translateY(-2px)" }, { transform: "translateY(4px)" }], { duration: 4200 + j * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out", delay: -j * 1300 }); }
    const bh = tall ? 9 : 7, span = X1 - X0 + 380, tones = [mix(ink, bg, 0.3), mix(mix(c1, ink, 0.5), bg, 0.35), mix(ink, bg, 0.5)];
    // each cloud band is a stack of open streaks with a hooked end — lines, not closed pills
    const band = (x, y, parts) => parts.map(([dx, row, w]) => `M${f(x + dx)} ${f(y + row * (bh + 2.5))}h${f(w - bh)}a${f(bh / 2)} ${f(bh / 2)} 0 0 1 0 ${f(bh)}h${f(-(w - bh) * 0.55)}`).join("");
    [[c.rnd(0.12, 0.3), 0.2, [[26, 0, 80], [0, 1, 150], [44, 2, 96]]], [c.rnd(0.6, 0.82), 0.36, [[0, 0, 120], [36, 1, 140], [14, 2, 70]]], [c.rnd(0.36, 0.52), 0.56, [[18, 0, 64], [0, 1, 128]]]].forEach(([q, v, parts], i) => { const g = el("g", {}, backG), e = el("path", { d: band(X0 - 190 + span * q, peakY + D * v, parts), stroke: tones[i], "stroke-width": 1.3 }, g), dur = 80000 + i * 16000;
      c.fade(e, 1600, 500 + i * 250);
      if (c.loop) g.animate([{ transform: `translateX(${f(-span * q)}px)` }, { transform: `translateX(${f(span * (1 - q))}px)` }], { duration: dur, delay: -dur * q, iterations: Infinity, easing: "linear" }); });
  
    /* the mountain: the ridge in three running lines, a zigzag snow line, creases, hatching on the shadowed face, fine ground lines breathing at its foot */
    line(rd, mtG, { col: c1, w: 2.6, spread: 1.3, dur: 2200, delay: 500, runner: ink, runDur: 11000, breath: 12000, run: 26000 });
    c.draw(el("path", { d: poly([sa].concat([1, 2, 3, 4, 5].map((q) => { const p = lerp(sa, sb, q / 6); return [p[0], p[1] + (q % 2 ? 9 : -5)]; }), [sb])), stroke: ink, "stroke-width": 1.5 }, mtG), 900, 1900);
    c.draw(el("path", { d: R.slice(1, -1).map((p, i) => { if (i + 1 === si) return ""; const sg = p[0] < sxu ? 1 : -1; return poly([p, [p[0] + sg * c.rnd(6, 14), p[1] + c.rnd(18, 30)], [p[0] + sg * c.rnd(0, 8), p[1] + c.rnd(40, 62)]]); }).join(""), stroke: ink, "stroke-width": 1.2, opacity: 0.5 }, mtG), 1400, 1500);
    let hd = ""; for (let k = 0; k < 9; k++) { const x = sxu + 22 + k * 14, y = ridgeY(x) + 12 + (k % 2) * 6, l = D * (0.2 + 0.035 * k); hd += `M${f(X(x))} ${f(y)}L${f(X(x - l * 0.22))} ${f(y + l)}`; }
    [[c3, 0.5, ".3 .2 .25 .25", 5200], [c2, 0.8, ".5 .5", 3600]].forEach(([col, op, da, dur], i) => { const h = el("path", { d: hd, stroke: col, "stroke-width": 1.1, opacity: op, pathLength: 9, transform: i ? "" : "translate(3 2)" }, mtG); h.style.strokeDasharray = da;
      if (c.loop) h.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, iterations: Infinity, easing: "linear" }); c.fade(h, 900, 1700 + i * 200, op); });
    for (let j = 0; j < 4; j++) { const pts = [], y = gy + 6 + (B - gy - 10) * j / 4; let k = 0; for (let x = X0; x <= X1 + 40; x += 40, k++) pts.push([x, y + (k % 2 ? 1 : -1) * c.rnd(2, 5)]);
      const p = el("path", { d: smooth(pts), stroke: j % 2 ? c2 : c1, "stroke-width": 1, opacity: 0.4 }, mtG); c.draw(p, 1600, 900 + j * 150);
      if (c.loop) p.animate([{ transform: "translateY(-2.5px)" }, { transform: "translateY(2.5px)" }], { duration: 3000, direction: "alternate", iterations: Infinity, easing: "ease-in-out", delay: -j * 600 }); }
  
    /* the way up: marching dashes for a walker, a rope with anchor rings for a climber, twin tracks for a skier — a lit segment keeps running it */
    const startY = B - (c.card ? 58 : tall ? 60 : 46), sx0 = sxu - (mode === "climb" ? c.rnd(10, 30) : c.rnd(40, 80)), n = mode === "climb" ? 5 : c.int(5, 7), amp0 = mode === "climb" ? 13 : c.rnd(44, 60), endY = peakY + 3, tp = [];
    for (let i = 0; i <= n; i++) { const t = i / n, a = i && i < n ? (i % 2 ? 1 : -1) * amp0 * (1 - t) : 0; tp.push([Math.min(376, Math.max(24, sx0 + (sxu - sx0) * t + a)), startY + (endY - startY) * t]); }
    const td = smooth(tp.map((p) => [X(p[0]), p[1]])), probe = el("path", { d: td, stroke: "none" }, defs);
    let TL = 0; try { TL = probe.getTotalLength(); } catch (e) {}
    const at = (t) => { if (TL) { try { const p = probe.getPointAtLength(TL * t); return [p.x, p.y]; } catch (e) {} } const q = t * n, i = Math.min(n - 1, Math.floor(q)), u = q - i; return [X(tp[i][0] + (tp[i + 1][0] - tp[i][0]) * u), tp[i][1] + (tp[i + 1][1] - tp[i][1]) * u]; };
    c.draw(el("path", { d: td, stroke: c3, "stroke-width": 1.2, opacity: 0.8, transform: "translate(2 3)" }, trailG), 2200, 1700, "ease-in-out");
    if (mode === "hike") { const d = el("path", { d: td, stroke: ink, "stroke-width": 2, "stroke-dasharray": "5 6" }, trailG); c.fade(d, 1100, 2300); if (c.loop) d.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -11 }], { duration: 1400, iterations: Infinity, easing: "linear" }); }
    else if (mode === "ski") [-2.2, 2.2].forEach((dx, i) => c.draw(el("path", { d: td, stroke: ink, "stroke-width": 1.4, transform: `translate(${dx} 0)` }, trailG), 2200, 1800 + i * 120, "ease-in-out"));
    else { c.draw(el("path", { d: td, stroke: ink, "stroke-width": 1.6 }, trailG), 2200, 1800, "ease-in-out"); tp.slice(1, -1).forEach((p, i) => c.fade(el("path", { d: circ(X(p[0]), p[1], 3), stroke: sunC, "stroke-width": 1.4 }, trailG), 300, 2400 + i * 200)); }
    if (c.loop) { const r = el("path", { d: td, stroke: sunC, "stroke-width": 2.6, pathLength: 1 }, trailG); r.style.strokeDasharray = ".07 .93";
      r.animate(mode === "ski" ? [{ strokeDashoffset: 0 }, { strokeDashoffset: 1 }] : [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 6400, delay: 3600, iterations: Infinity, easing: "linear" }); c.fade(r, 500, 3600); }
  
    /* at the foot: a cairn of stacked rings where the way starts, pines each drawn as one zigzag line, one or two of their things */
    const cu = tp[0][0] - 22, cy0 = startY + 8, cairn = el("g", {}, fgG), hasP = (c.spec.props || []).length > 0;
    const oval = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}a${rx} ${ry} 0 1 1 ${f(2 * rx)} 0a${rx} ${ry} 0 1 1 ${f(-2 * rx)} 0`;
    [[0, 0, 10, 5], [1, -8, 7.5, 4], [-0.5, -14.5, 5, 3.2], [0.5, -20, 3, 2.4]].forEach(([dx, dy, rx, ry], i) => { el("path", { d: oval(X(cu) + dx + 1.6, cy0 + dy + 1.2, rx, ry), stroke: c3, "stroke-width": 1, opacity: 0.8 }, cairn); c.draw(el("path", { d: oval(X(cu) + dx, cy0 + dy, rx, ry), stroke: ink, "stroke-width": 1.5 }, cairn), 500, 1900 + i * 160); });
    c.fade(cairn, 600, 1900);
    const nT = c.int(5, 8);
    for (let i = 0; i < nT; i++) { const xu = uL + (uR - uL) * (i + c.rnd(0.15, 0.85)) / nT, h = c.rnd(26, 44) * (tall ? 1.3 : 1), yb = B - c.rnd(c.card ? 26 : 8, c.card ? 40 : 30);
      if ((xu > cu - (W[2] ? 95 : 26) && xu < tp[0][0] + 30) || (hasP && xu > 262 && xu < 376)) continue;
      const x = X(xu), tb = yb - h * 0.2, lv = [0, 1, 2].map((k) => [h * (0.3 - k * 0.07), yb - h * (0.2 + k * 0.24)]), top = yb - h, L = [[x, yb], [x, tb]], Rr = [];
      lv.forEach(([w, y], k) => { if (k) { L.push([x - w * 0.45, y]); Rr.unshift([x + w * 0.45, y]); } L.push([x - w, y]); Rr.unshift([x + w, y]); });
      const d = L.concat([[x, top]], Rr, [[x, tb]]).map((p, q) => (q ? "L" : "M") + f(p[0]) + " " + f(p[1])).join("");
      const g = line(d, fgG, { col: i % 2 ? c1 : ink, w: 1.5, spread: 0.6, dur: 1100, delay: 1300 + i * 110, breath: c.rnd(6000, 9000), run: 14000 });
      if (c.loop) { const s2 = el("g", {}, fgG); s2.appendChild(g); s2.style.transformBox = "fill-box"; s2.style.transformOrigin = "50% 100%"; s2.animate([{ transform: "skewX(-1.6deg)" }, { transform: "skewX(2deg)" }], { duration: c.rnd(1900, 3000), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); } }
    if (hasP) c.props.slice(0, 2).forEach((id, i) => prop(c, fgG, id, X(i ? 292 : 340), B - (c.card ? 50 : 36) + (i ? 6 : 0), i ? 28 : 44, { colors: [ink, c3, c2], echo: 2, shimmer: true, width: 1.9, delay: 2600 + i * 300, dur: 1200 }));
  
    /* the summit flag: pole and pennant as one open line, and spindrift streaking off the top */
    const flag = el("g", {}, fgG), pen = el("path", { d: `M${f(px)} ${f(peakY - 22)}l14 4.5l-14 5.5`, stroke: sunC, "stroke-width": 1.6 }, flag);
    c.draw(el("path", { d: `M${f(px)} ${f(peakY + 2)}V${f(peakY - 22)}`, stroke: ink, "stroke-width": 1.8 }, flag), 500, 2400);
    c.fade(pen, 400, 2800); pen.style.transformBox = "fill-box"; pen.style.transformOrigin = "0% 50%";
    if (c.loop) pen.animate([{ transform: "skewY(-7deg) scaleX(1)" }, { transform: "skewY(8deg) scaleX(.84)" }], { duration: 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    c.after(3200, () => c.every(2600, () => { const y = peakY + c.rnd(0, 8), dir = flip ? -1 : 1, p = el("path", { d: `M${f(px + 4 * dir)} ${f(y)}q${f(dir * c.rnd(24, 36))} ${f(c.rnd(-14, -6))} ${f(dir * c.rnd(64, 90))} ${f(c.rnd(-8, 4))}`, stroke: c.pick([ink, c2, c3]), "stroke-width": 1.6, pathLength: 1, opacity: 0.85 }, fgG);
      p.style.strokeDasharray = ".3 1.5"; p.animate([{ strokeDashoffset: 0.3 }, { strokeDashoffset: -1.02 }], { duration: 1500, fill: "both", easing: "cubic-bezier(.3,0,.2,1)" }).onfinish = () => p.remove(); }));
  
    /* the figure, all line: walking with a pack and pole, climbing on the rope, or skiing down — it keeps moving along the way */
    const s = tall ? 50 : 38, fig = el("g", LA, figG), P = (x, y) => f(x * s) + " " + f(y * s);
    const pose = (ph) => { const sw = Math.sin(ph), cw = Math.cos(ph);
      if (mode === "climb") { const b = sw * 0.03; return `M${P(0.02, -0.44)}L${P(0.1, -0.78 + b)}M${P(0.1, -0.72 + b)}L${P(0.24, -0.86 + b)}L${P(0.2, -1.08)}M${P(0.1, -0.72 + b)}L${P(0.26, -0.64 + b)}L${P(0.32, -0.8 + b * 2)}M${P(0.02, -0.44)}L${P(0.24, -0.34 + b)}L${P(0.2, -0.14)}M${P(0.02, -0.44)}L${P(0.08, -0.2)}L${P(-0.04, 0)}`; }
      if (mode === "ski") { const b = sw * 0.015; return `M${P(-0.06, -0.4 + b)}L${P(0.1, -0.72 + b)}M${P(0.1, -0.66 + b)}L${P(0.24, -0.52 + b)}L${P(0.16, -0.42 + b)}L${P(-0.3, -0.06)}M${P(-0.06, -0.4 + b)}L${P(0.16, -0.24)}L${P(0.02, -0.02)}M${P(-0.42, 0)}L${P(0.4, 0)}Q${P(0.48, 0)} ${P(0.5, -0.07)}`; }
      const leg = (q) => { const lx = 0.17 * q * sw, ly = -Math.max(0, q * cw) * 0.06; return `M${P(0, -0.42)}L${P(lx / 2 + 0.07, -0.21 + ly / 2)}L${P(lx, ly)}`; };
      return `M${P(0, -0.42)}L${P(0.07, -0.77)}M${P(0.06, -0.7)}L${P(0.15, -0.56)}L${P(0.25 + 0.04 * sw, -0.52)}L${P(0.31 + 0.07 * sw, 0)}` + leg(1) + leg(-1); };
    const echo2 = el("path", { stroke: c2, "stroke-width": 1.4, opacity: 0.8, transform: "translate(-1.8 -1.4)" }, fig), echo = el("path", { stroke: c3, "stroke-width": 1.6, opacity: 0.9, transform: "translate(1.8 1.6)" }, fig);
    if (mode === "hike") el("path", { d: `M${P(-0.03, -0.75)}Q${P(-0.27, -0.78)} ${P(-0.25, -0.57)}Q${P(-0.23, -0.42)} ${P(-0.05, -0.45)}`, stroke: sunC, "stroke-width": 1.6 }, fig);
    else if (mode === "climb") el("path", { d: circ(-0.07 * s, -0.4 * s, 0.065 * s), stroke: sunC, "stroke-width": 1.4 }, fig);
    else el("path", { d: `M${P(0.08, -0.75)}Q${P(-0.08, -0.82)} ${P(-0.22, -0.7)}`, stroke: sunC, "stroke-width": 2.4 }, fig);
    const body = el("path", { stroke: ink, "stroke-width": 2.2 }, fig);
    el("path", { d: circ(0.12 * s, -0.89 * s, 0.1 * s), stroke: ink, "stroke-width": 2 }, fig);
    c.fade(figG, 700, 2700);
    const p0 = c.rnd(0.15, 0.85), lo = 0.1, hi = 0.84;
    c.frame((ms) => { let t, up = 1, op = 1;
      if (mode === "ski") { const u = (p0 + ms / 26000) % 1; t = hi - (hi - lo) * u; if (c.loop) op = Math.max(0, Math.min(1, u * 12, (1 - u) * 12)); }
      else { const u = (p0 + ms / (mode === "climb" ? 150000 : 110000)) % 2; up = u < 1 ? 1 : -1; t = lo + (hi - lo) * (u < 1 ? u : 2 - u); }
      const a = at(t), b = at(t + (mode === "ski" ? -0.01 : 0.01 * up)), face = b[0] - a[0] >= 0 ? 1 : -1, d = pose(ms / (mode === "climb" ? 700 : mode === "ski" ? 400 : 260));
      fig.setAttribute("transform", `translate(${f(a[0])} ${f(a[1])}) scale(${face} 1)`); fig.setAttribute("opacity", f(op));
      body.setAttribute("d", d); echo.setAttribute("d", d); echo2.setAttribute("d", d); }, 30);
  
    /* something new from their day arrives in the open sky on the long side of the ridge */
    c.daily.forEach((d, i) => arrive(c, wordG, d, Math.min(c.x1 - 34, Math.max(c.x0 + 34, X(46))), peakY + D * 0.1 + i * 78, 40, i, {}));
  
    /* their words, all outlined script (stroke only): the phrase is ONE text element — it writes itself letter by letter across the sky and unwrites, on a loop; its offset colour lines come from a filter, so the word never exists twice. A name on the summit, a name at the trailhead, each written once */
    if (W[0]) { const word = W[0], period = 8200, cap = tall ? 58 : 42, wy = T + (tall ? 62 : 42), nc = word.length;
      const fid = c.uid + "wf", fl = c.el("filter", { id: fid, x: "-10%", y: "-30%", width: "120%", height: "160%" }, defs), outs = [];
      (light ? [[c2, 3, 3, "a"]] : [[c3, -2.5, 3, "a"], [c2, 3, -2, "b"]]).forEach(([col, dx, dy, k]) => { c.el("feFlood", { "flood-color": col, result: "f" + k }, fl); c.el("feComposite", { in: "f" + k, in2: "SourceAlpha", operator: "in", result: "c" + k }, fl); c.el("feOffset", { in: "c" + k, dx, dy, result: "o" + k }, fl); outs.push("o" + k); });
      const mg = c.el("feMerge", {}, fl); outs.concat(["SourceGraphic"]).forEach((i) => c.el("feMergeNode", { in: i }, mg));
      const pr = text(c, wordG, word, { "font-family": SCRIPT, "font-size": 100, opacity: 0, fill: "none" }), xs = [];
      let len = 0; try { len = pr.getComputedTextLength(); } catch (e) {}
      if (!len) len = nc * 44;
      for (let i = 0; i < nc; i++) { let x = i * 44; try { x = pr.getStartPositionOfChar(i).x; } catch (e) {} xs.push(x); }
      pr.remove();
      const size = Math.min(cap, 100 * 300 / len), k = size / 100, left = 200 - len * k / 2, dash = Math.round(size * 9), step = Math.min(120, 1500 / nc);
      const t = text(c, wordG, null, { "font-family": SCRIPT, "font-size": f(size), "dominant-baseline": "middle", fill: "none", stroke: ink, "stroke-width": light ? 1.8 : 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", filter: `url(#${fid})` });
      for (let i = 0; i < nc; i++) { if (word[i] === " ") continue;
        const sp = c.el("tspan", { x: f(left + xs[i] * k), y: f(wy) }, t); sp.textContent = word[i];
        if (c.still) continue;
        sp.style.strokeDasharray = dash;
        sp.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0, offset: 0.15 }, { strokeDashoffset: 0, offset: 0.78 }, { strokeDashoffset: dash, offset: 0.92 }, { strokeDashoffset: dash }], { duration: period, delay: 400 + i * step, iterations: c.loop ? Infinity : 1, fill: "backwards", easing: "ease-in-out" }); } }
    const name = (str, x, y, delay) => {
      const t = text(c, wordG, str, { "font-family": SCRIPT, "font-size": 21, "text-anchor": "middle", fill: "none", stroke: ink, "stroke-width": 1, "stroke-linecap": "round", "stroke-linejoin": "round" });
      let w = 0; try { w = t.getComputedTextLength(); } catch (e) {}
      w = w || str.length * 10;
      if (w > 170) { const q = Math.max(0.6, 170 / w); t.setAttribute("font-size", f(21 * q)); w *= q; }
      t.setAttribute("x", f(Math.min(Math.max(x, c.x0 + 8 + w / 2), c.x1 - 8 - w / 2))); t.setAttribute("y", f(y));
      if (!c.still) { t.style.strokeDasharray = 200; t.animate([{ strokeDashoffset: 200 }, { strokeDashoffset: 0 }], { duration: 1500, delay, fill: "both", easing: "ease-in-out" }); }
      return t;
    };
    if (W[1]) name(W[1], px, peakY - 30, 3000);
    if (W[2]) name(W[2], X(cu), startY + 32, 3300);
  };

  // water — a cross-section of sea or pool, flat water bands under running wave lines: a scuba diver finning over the seabed, a freestyle swimmer, a rower in a shell or someone fishing from a dinghy (chosen from their words), with bubbles, fish, weed, sun or moon, and their word in script
  TEMPLATES.water = (c) => {
    const [c1, c2, c3] = c.pal, bg = c.theme.bg, ink = c.fg, hi = c.accent, light = c.theme.light;
    const T = c.y0, B = c.y1, H = B - T, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const guess = c.pick(["dive", "swim", "row", "fish", "swim", "dive"]);
    const flip = c.rnd(0, 1) < 0.5, night = c.rnd(0, 1) < 0.3, poolR = c.rnd(0, 1) < 0.55, hair = c.int(0, 2), tilt0 = c.rnd(-10, -2);
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const kind = /scuba|div(e|es|ing|er|ers)\b|snorkel|reef|潜/.test(said) ? "dive" : /fish|angl|钓/.test(said) ? "fish"
      : /\brow(s|ed|ing|er)?\b|kayak|canoe|paddl|scull|sail|划|帆/.test(said) ? "row" : /sw[iau]m|pool|\blaps?\b|泳/.test(said) ? "swim" : guess;
    const dive = kind === "dive", pool = kind === "swim" && poolR;
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    const sy = T + H * (dive ? 0.16 : kind === "swim" ? 0.43 : 0.5), oy = dive ? T + H * 0.62 : sy, tilt = dive ? tilt0 : 0;
    const s = dive ? Math.min(1.5, H * 0.19 / 52) : kind === "swim" ? Math.min(1.5, H * 0.17 / 50) : kind === "row" ? Math.min(1.5, H * 0.245 / 76) : Math.min(1.4, H * 0.245 / 94);
    const ox = X(dive ? 215 : kind === "swim" ? 205 : kind === "row" ? 192 : 150), lw = (c.node ? 3.6 : 2.2) / s;
    const sbH = dive ? H * 0.13 : (B - sy) * 0.2, by = B - sbH * 0.6;
    const wa = mix(bg, c1, 0.24), wb = mix(bg, c1, 0.36), wc = mix(bg, c1, 0.52), ease = "cubic-bezier(.2,.8,.2,1)";
    const skyG = c.el("g"), backG = c.el("g"), lifeG = c.el("g"), figG = c.el("g"), frontG = c.el("g"), fx = c.el("g"), wordsG = c.el("g");
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const rad = tilt * Math.PI / 180, loc = (x, y) => [ox + dir * s * (x * Math.cos(rad) - y * Math.sin(rad)), oy + s * (x * Math.sin(rad) + y * Math.cos(rad))];
    // a wave line (or a wave-topped slab of water) that slides along itself for ever
    const wave = (parent, y, amp, P, depth, attrs, dur, sign) => {
      let d = `M${f(X0 - P)} ${f(y)}q${f(P / 4)} ${f(-amp)} ${f(P / 2)} 0`; const n = Math.ceil((X1 - X0 + 3 * P) / (P / 2));
      for (let i = 1; i < n; i++) d += `t${f(P / 2)} 0`;
      if (depth) d += `v${f(depth)}H${f(X0 - P)}Z`;
      const p = c.el("path", Object.assign({ d }, attrs), parent);
      if (c.loop && dur) p.animate([{ transform: "translateX(0px)" }, { transform: `translateX(${f(sign * P)}px)` }], { duration: dur, iterations: Infinity });
      return p;
    };
  
    /* the sky: sun low on the water or a moon with stars, a far shore */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, skyG);
    const sr = Math.min(44, H * 0.1), sunX = X(318);
    if (!dive) {
      if (night) { const mr = sr * 0.5;
        c.fade(c.el("path", { d: `M${f(mr * 0.3)} ${f(-mr * 0.95)}A${f(mr)} ${f(mr)} 0 1 0 ${f(mr * 0.3)} ${f(mr * 0.95)}A${f(mr * 1.22)} ${f(mr * 1.22)} 0 0 1 ${f(mr * 0.3)} ${f(-mr * 0.95)}Z`, fill: ink, transform: `translate(${f(X(352))} ${f(sy - sr * 1.25)}) rotate(${-24 * dir}) scale(${dir} 1)` }, skyG), 900, 500);
        if (!c.node) for (let i = 0; i < 4; i++) sparkle(c, skyG, X(c.rnd(20, 300)), c.rnd(T + H * 0.28, sy - 30), c.rnd(3, 5), [ink, c3, c2, ink][i]);
      } else { const sun = c.el("g", {}, skyG), scy = sy - sr * 0.2;
        c.el("circle", { cx: f(sunX), cy: f(scy), r: f(sr), fill: hi }, sun);
        const ring = c.el("circle", { cx: f(sunX), cy: f(scy), r: f(sr + 9), fill: "none", stroke: c3, "stroke-width": 1.8, "stroke-dasharray": "2 8", "stroke-linecap": "round" }, sun);
        ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
        if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 42000, iterations: Infinity });
        sun.style.transformBox = "view-box"; sun.style.transformOrigin = `${f(sunX)}px ${f(scy)}px`;
        if (!c.still) sun.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1300, delay: 200, fill: "both", easing: ease }); }
      if (!pool && !c.node) c.fade(c.el("path", { d: `M${f(X(-30))} ${f(sy + 2)}Q${f(X(50))} ${f(sy - H * 0.085)} ${f(X(140))} ${f(sy - H * 0.022)}T${f(X(262))} ${f(sy + 2)}Z`, fill: mix(bg, c2, 0.34) }, skyG), 900, 300);
    }
  
    /* the water: flat bands, shafts of light, a deeper layer drifting, sand or pool floor */
    c.el("rect", { x: f(X0), y: f(sy), width: f(X1 - X0), height: f(B - sy + 8), fill: wa }, backG);
    wave(backG, sy + 1, 4, 56, 12, { fill: wa }, 6400, -dir);
    if (dive && !c.node) { const hx = X(322), hull = c.el("g", {}, backG);
      c.el("path", { d: `M${f(hx - 48)} ${f(sy - 8)}H${f(hx + 48)}Q${f(hx + 42)} ${f(sy + 9)} ${f(hx + 28)} ${f(sy + 9)}H${f(hx - 30)}Q${f(hx - 43)} ${f(sy + 9)} ${f(hx - 48)} ${f(sy - 8)}Z`, fill: c2 }, hull);
      c.draw(c.el("path", { d: `M${f(hx - dir * 34)} ${f(sy + 8)}v20m${f(dir * 8)} -20v20m${f(-dir * 8)} -13h${f(dir * 8)}m${f(-dir * 8)} 8h${f(dir * 8)}`, fill: "none", stroke: ink, "stroke-width": 1.5, "stroke-linecap": "round" }, hull), 800, 1200);
      if (c.loop) hull.animate([{ transform: "translateY(-1.5px)" }, { transform: "translateY(2px)" }], { duration: 2100, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    for (let i = 0; i < 3; i++) { const x = X(60 + i * 118 + c.rnd(-16, 16)), w = 20 + i * 7, sl = dir * H * 0.16;
      const r = c.el("path", { d: `M${f(x)} ${f(sy)}h${f(w)}L${f(x + w * 2 - sl)} ${f(B + 4)}h${f(-w * 3)}Z`, fill: light ? "#ffffff" : c3, opacity: 0.1 }, backG);
      c.fade(r, 1200, 600 + i * 200, 0.1);
      if (c.loop) c.after(2200, () => r.animate([{ opacity: 0.1 }, { opacity: 0.03 }], { duration: 3200 + i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" })); }
    wave(backG, sy + (B - sy) * 0.5, 6, 84, B - sy, { fill: wb }, 15000, dir);
    const e0 = flip ? X1 : X0, e1 = flip ? X0 : X1;
    if (pool) { const py = B - sbH; let td = "";
      c.el("rect", { x: f(X0), y: f(py), width: f(X1 - X0), height: f(sbH + 8), fill: wc }, backG);
      for (let x = X0 + 6; x < X1; x += 24) td += `M${f(x)} ${f(py)}v${f(sbH + 8)}`;
      c.el("path", { d: td + `M${f(X0)} ${f(py + sbH * 0.5)}H${f(X1)}`, fill: "none", stroke: mix(wc, ink, 0.22), "stroke-width": 1 }, backG);
      c.draw(c.el("path", { d: `M${f(e0)} ${f(py + 2)}H${f(X(352))}m0 -7v14`, fill: "none", stroke: mix(wc, ink, 0.6), "stroke-width": 5, "stroke-linecap": "round" }, backG), 1400, 500);
      const rope = c.el("g", {}, backG); let k = 0;
      for (let x = X0; x < X1; x += 13) c.el("circle", { cx: f(x), cy: f(sy + 1.5), r: 3.2, fill: k++ % 4 < 2 ? c3 : c2 }, rope);
      if (c.loop) rope.animate([{ transform: "translateY(-1.2px)" }, { transform: "translateY(1.6px)" }], { duration: 1500, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    } else {
      c.el("path", { d: `M${f(e0)} ${f(by)}Q${f(X(90))} ${f(by - sbH * 0.5)} ${f(X(200))} ${f(by - sbH * 0.12)}T${f(e1)} ${f(by - sbH * 0.3)}V${f(B + 8)}H${f(e0)}Z`, fill: wc }, backG);
      c.draw(c.el("path", { d: `M${f(X(214))} ${f(by + sbH * 0.2)}q16 -6 32 0M${f(X(300))} ${f(by + sbH * 0.1)}q12 -5 24 0`, fill: "none", stroke: mix(wc, ink, 0.3), "stroke-width": 1.2, "stroke-linecap": "round" }, backG), 800, 900);
    }
    if (!c.still) backG.animate([{ transform: `translateY(${f(H * 0.18)}px)`, opacity: 0 }, { transform: "translateY(0px)", opacity: 1 }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* life below: current streaks, weed and coral swaying, fish going by in schools */
    [[0.42, c2], [0.6, c3], [0.8, hi]].forEach(([q, col], i) => { const y = sy + (B - sy) * q;
      const p = c.el("path", { d: `M${f(X(436))} ${f(y)}Q${f(X(200))} ${f(y + (i % 2 ? 14 : -14))} ${f(X(-36))} ${f(y + 6)}`, fill: "none", stroke: col, "stroke-width": 1.8, "stroke-linecap": "round", pathLength: 1, opacity: 0.8 }, lifeG);
      if (c.loop) { p.style.strokeDasharray = ".14 1.5"; p.animate([{ strokeDashoffset: 0.15 }, { strokeDashoffset: -1.02 }], { duration: 3600 + i * 1100, delay: 1500 + i * 1300, iterations: Infinity, fill: "backwards", easing: "cubic-bezier(.4,0,.3,1)" }); }
      else { p.style.strokeDasharray = ".14 2"; p.style.strokeDashoffset = -(0.2 + 0.25 * i); } });
    if (!pool && !c.node) {
      [20, 44, 66, 384].forEach((x, i) => { const h = c.rnd(0.9, 1.7) * sbH, wy0 = by + sbH * 0.1;
        const p = c.el("path", { d: `M${f(X(x))} ${f(wy0)}q${i % 2 ? 9 : -9} ${f(-h / 4)} 0 ${f(-h / 2)}t0 ${f(-h / 2)}`, fill: "none", stroke: [c2, c3, hi, c2][i], "stroke-width": 3.2, "stroke-linecap": "round" }, lifeG);
        p.style.transformBox = "fill-box"; p.style.transformOrigin = "50% 100%"; c.draw(p, 1100, 900 + i * 160);
        if (c.loop) p.animate([{ transform: "skewX(-7deg)" }, { transform: "skewX(8deg)" }], { duration: 2600 + i * 500, delay: -i * 700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
      if (dive) [150, 172].forEach((x, i) => { const y = by - sbH * 0.05, q = i ? 0.75 : 1;
        c.draw(c.el("path", { d: `M${f(X(x))} ${f(y)}v${f(-26 * q)}M${f(X(x))} ${f(y - 9 * q)}q${f(-11 * q)} ${f(-4 * q)} ${f(-12 * q)} ${f(-17 * q)}M${f(X(x))} ${f(y - 14 * q)}q${f(10 * q)} ${f(-3 * q)} ${f(11 * q)} ${f(-15 * q)}`, fill: "none", stroke: i ? c3 : hi, "stroke-width": 3.6, "stroke-linecap": "round" }, lifeG), 1000, 1300 + i * 200); });
      const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
      if (extra) { const sz = Math.min(46, H * 0.1); prop(c, lifeG, extra, X(112), by - sbH * 0.1 - sz * 0.5, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2600, dur: 1200 }); }
    }
    const fishD = (dx, dy, q) => `M${f(dx - 10 * q)} ${f(dy)}Q${f(dx)} ${f(dy - 7 * q)} ${f(dx + 10 * q)} ${f(dy)}Q${f(dx)} ${f(dy + 7 * q)} ${f(dx - 10 * q)} ${f(dy)}ZM${f(dx - 9 * q)} ${f(dy)}l${f(-7 * q)} ${f(-5 * q)}v${f(10 * q)}Z`;
    if (!pool) { const fy0 = dive && (w0 || w1) ? T + H * 0.47 : sy + H * 0.09, fy1 = by - sbH * 0.5 - 12, nS = c.node ? 1 : 3;
      for (let i = 0; i < nS; i++) { const d = i % 2 ? -dir : dir, y = fy0 + (fy1 - fy0) * (i + c.rnd(0.2, 0.8)) / nS, col = [c3, c2, hi][i], n = c.int(3, 5);
        const outer = c.el("g", {}, lifeG), inner = c.el("g", { transform: `translate(${f(c.loop ? 0 : c.rnd(70, 330))} ${f(y)}) scale(${d} 1)`, opacity: 0.92 }, outer);
        let fd = ""; for (let j = 0; j < n; j++) fd += fishD(-j * 17 + (j % 2) * 5, (j % 3 - 1) * 9, c.rnd(0.7, 1.05));
        c.el("path", { d: fd, fill: col }, inner);
        if (c.loop) { const a = d > 0 ? X0 - 90 : X1 + 90, b = d > 0 ? X1 + 90 : X0 - 90, dur = c.rnd(15000, 26000);
          outer.animate([{ transform: `translateX(${f(a)}px)` }, { transform: `translateX(${f(b)}px)` }], { duration: dur, delay: -c.rnd(0.15, 0.7) * dur, iterations: Infinity });
          inner.animate([{ transform: "translateY(-5px)" }, { transform: "translateY(6px)" }], { duration: 2300 + i * 600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
        else c.fade(outer, 800, 1600); } }
  
    /* the figure: one ink line with two colour lines riding beside it, flat prints of colour under kit and boat */
    const G = c.el("g", { transform: `translate(${f(ox)} ${f(oy)}) rotate(${f(dir * tilt)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G);
    const part = () => { const g = c.el("g", {}, W); g._B = c.el("g", { transform: `translate(${f(3 / s)} ${f(2.5 / s)})` }, g);
      g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 900 + di * 100 + (2 - i) * 90); }); di++; };
    const blob = (pt, d, col) => c.fade(c.el("path", { d, fill: col, stroke: "none", opacity: 0.92 }, pt._B), 900, 1500, 0.92);
    const movers = [], rot = (pt, a, x, y) => pt.setAttribute("transform", `rotate(${f(a)} ${x} ${y})`);
    let mouth = null, splash = null, drops = true, beat = 2400;
    if (dive) {
      const TK = "M-18 -33H22Q30 -33 30 -26Q30 -19 22 -19H-18Q-26 -19 -26 -26Q-26 -33 -18 -33Z", FA = "M-78 -9L-113 -22L-111 -1Z", FB = "M-76 20L-108 36L-111 15Z", MK = "M57 -13h8q4 0 4 4v6q0 4 -4 4h-8Z";
      const tank = part(), legA = part(), legB = part(), body = part(), armF = part();
      blob(tank, TK, c2); ln(tank, TK); ln(tank, "M30 -26h7M37 -30v8"); ln(tank, "M61 8Q46 17 35 1Q29 -10 31 -22");
      blob(legA, FA, c3); ln(legA, smooth([[-28, -6], [-54, -13], [-78, -9]])); ln(legA, FA);
      blob(legB, FB, c3); ln(legB, smooth([[-28, 6], [-52, 14], [-76, 20]])); ln(legB, FB);
      ln(body, smooth([[40, -14], [8, -17], [-30, -10]])); ln(body, smooth([[42, 8], [8, 12], [-30, 8]]));
      blob(body, MK, hi); ln(body, circ(53, -5, 13)); ln(body, MK); ln(body, "M57 -9L41 -12", true); ln(body, circ(64, 7, 3.2));
      ln(body, smooth([[26, 6], [8, 22], [-10, 17]]));
      ln(armF, smooth([[34, 4], [50, 22], [74, 20]])); ln(armF, circ(77, 20, 3));
      movers.push((t) => { const a = Math.sin(t / 300) * 8; rot(legA, a, -28, 0); rot(legB, -a, -28, 0); rot(armF, Math.sin(t / 900) * 5, 34, 4); W.setAttribute("transform", `translate(0 ${f(Math.sin(t / 1300) * 4)}) rotate(${f(Math.sin(t / 2100) * 1.5)})`); });
      mouth = loc(67, 4);
    } else if (kind === "swim") {
      const farArm = part(), legA = part(), legB = part(), body = part(), arm = part(), CAP = "M47.5 -3A12 12 0 0 1 70.6 -4Z";
      ln(farArm, smooth([[36, 3], [58, -3], [80, 3]]), true);
      ln(legA, smooth([[-32, 2], [-62, 5], [-94, -2]])); ln(legB, smooth([[-32, 8], [-60, 14], [-92, 20]]));
      ln(body, smooth([[46, -7], [8, -5], [-32, 0]])); ln(body, smooth([[44, 10], [8, 14], [-32, 10]]));
      blob(body, CAP, c3); blob(body, circ(66, 0, 2.8), hi); ln(body, circ(59, 0, 12)); ln(body, "M47.5 -3Q59 -8 70.6 -4");
      ln(arm, smooth([[36, 3], [58, -4], [82, 3]])); ln(arm, circ(85, 3, 3));
      movers.push((t) => { const a = t * 0.15 + 310, k = Math.sin(t / 140) * 7; rot(arm, a % 360, 36, 3); rot(farArm, (a + 180) % 360, 36, 3); rot(legA, k, -32, 5); rot(legB, -k, -32, 5);
        W.setAttribute("transform", `translate(0 ${f(Math.sin(t / 900) * 1.5)}) rotate(${f(Math.sin(t / 1200) * 1.6)})`); });
      mouth = loc(60, 15); splash = [loc(88, 0)[0], sy];
    } else if (kind === "row") {
      const legs = part(), up = part(), hull = part(), oar = part(), HD = "M-126 -9H126Q72 7 0 7Q-72 7 -126 -9Z", BL = "M40 13L60 27L56 33L36 19Z";
      ln(legs, smooth([[10, -12], [-14, -28], [-40, -12]])); ln(legs, "M2 -11h16", true);
      ln(up, circ(-2, -64, 11));
      ln(up, hair === 2 ? "M-6.4 -75Q15.6 -74 11.8 -47.5" : "M9 -65Q8 -78.3 -8 -74.5"); if (hair === 1) ln(up, circ(9.5, -72.8, 4.6));
      ln(up, smooth([[-6, -51], [-3, -32], [3, -13]])); ln(up, smooth([[3, -52], [10, -32], [14, -13]])); ln(up, smooth([[0, -46], [-14, -33], [-32, -32]]));
      blob(hull, HD, c2); ln(hull, HD); ln(hull, "M-14 -9v-6h22", true);
      blob(oar, BL, c3); ln(oar, "M-36 -35L44 20"); ln(oar, BL);
      movers.push((t) => { const a = Math.sin(t * TAU / 3600) * 9; rot(up, a, 10, -12); rot(oar, a * 1.2, -6, -14.4);
        W.setAttribute("transform", `translate(${f(Math.cos(t * TAU / 3600) * 3)} ${f(Math.sin(t / 900) * 1.4)}) rotate(${f(Math.sin(t / 1300) * 0.8)})`); });
      splash = [ox + dir * s * 50, sy]; beat = 3600;
    } else {
      const body = part(), hull = part(), rod = part(), float = part(), HD = "M-72 -16H72Q64 6 50 8H-50Q-64 6 -72 -16Z", HAT = "M-23 -77Q-12 -93 -1 -77Z";
      blob(body, HAT, c3); ln(body, circ(-12, -70, 11)); ln(body, "M-28 -77H6M-23 -77Q-12 -93 -1 -77");
      ln(body, smooth([[-16, -58], [-21, -38], [-18, -17]])); ln(body, smooth([[-7, -58], [-4, -40], [-6, -25], [14, -27], [18, -15]])); ln(body, smooth([[-12, -52], [2, -40], [16, -43]]));
      blob(hull, HD, c2); ln(hull, HD); ln(hull, "M-64 -6H64", true);
      ln(rod, "M10 -40Q60 -56 106 -74"); ln(rod, circ(20, -43, 3)); ln(rod, "M106 -74Q113 -40 108 -5", true);
      blob(float, circ(108, -2, 4), hi); ln(float, circ(108, -2, 4)); ln(float, "M108 2V86q0 7 -5 5", true);
      movers.push((t) => { float.setAttribute("transform", `translate(0 ${f(Math.sin(t / 500) * 1.6)})`); W.setAttribute("transform", `translate(0 ${f(Math.sin(t / 1000) * 1.6)}) rotate(${f(Math.sin(t / 1400) * 1.4)})`); });
      splash = [ox + dir * s * 108, sy]; drops = false; beat = 2800;
      const hk = [ox + dir * s * 105, sy + s * 90], nib = c.el("g", {}, lifeG);
      c.el("path", { d: fishD(0, 0, 1), fill: hi, transform: `translate(${f(hk[0] + dir * 30)} ${f(hk[1] + 3)}) scale(${(-dir * 1.7).toFixed(2)} 1.7)` }, nib);
      c.fade(nib, 800, 2200);
      if (c.loop) c.after(3000, () => nib.animate([{ transform: `translateX(${10 * dir}px)` }, { transform: `translateX(${-9 * dir}px)`, offset: 0.8 }, { transform: `translateX(${10 * dir}px)` }], { duration: 3400, iterations: Infinity, easing: "ease-in-out" }));
    }
    c.frame((t) => movers.forEach((m) => m(t)), 30);
    if (!c.still) figG.animate([{ transform: `translateX(${-150 * dir}px)`, opacity: 0 }, { transform: "translateX(0px)", opacity: 1 }], { duration: 1500, delay: 500, fill: "both", easing: ease });
  
    /* the surface: water lapping over the figure, an ink wave line with a colour line under it and a lit stretch running along */
    if (!dive) { c.fade(wave(frontG, sy + 2, 3.5, 48, 22 * s, { fill: wa, opacity: 0.6 }, 5200, -dir), 900, 1300, 0.6);
      if (!night) { const gl = c.el("path", { d: `M${f(sunX - 20)} ${f(sy + 11)}h40M${f(sunX - 12)} ${f(sy + 19)}h24M${f(sunX - 6)} ${f(sy + 27)}h12`, fill: "none", stroke: hi, "stroke-width": 2, "stroke-linecap": "round", opacity: 0.8 }, frontG);
        c.fade(gl, 800, 1500, 0.8); if (c.loop) c.after(2400, () => gl.animate([{ opacity: 0.8 }, { opacity: 0.3 }], { duration: 1700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" })); } }
    const LA = { fill: "none", "stroke-linecap": "round" }, sw = c.node ? 3 : 1.6;
    c.draw(wave(frontG, sy + 5, 3.5, 48, 0, Object.assign({ stroke: c3, "stroke-width": sw * 0.85, opacity: 0.9 }, LA), 7600, -dir), 1600, 500);
    c.draw(wave(frontG, sy + 2, 3.5, 48, 0, Object.assign({ stroke: ink, "stroke-width": sw }, LA), 5200, -dir), 1500, 300);
    if (c.loop) { const run = wave(frontG, sy + 2, 3.5, 48, 0, Object.assign({ stroke: hi, "stroke-width": sw * 1.5, pathLength: 1 }, LA), 5200, -dir);
      run.style.strokeDasharray = ".07 .93"; run.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 6800, delay: 1800, iterations: Infinity }); c.fade(run, 500, 1800); }
  
    /* breath and spray: bubbles climbing from the mouth, rings and drops where hand, blade or float meets the water */
    if (mouth) { const rise = Math.max(8, mouth[1] - sy - 5);
      const bub = (x, y, r) => { const e = c.el("circle", { cx: f(x), cy: f(y), r: f(r), fill: "none", stroke: ink, "stroke-width": c.node ? 2.4 : 1.2, opacity: 0.9 }, fx); e.style.transformBox = "fill-box"; e.style.transformOrigin = "center"; return e; };
      if (!c.loop) for (let i = 0; i < 5; i++) c.fade(bub(mouth[0] - dir * (i * 6 + (i % 2) * 5), mouth[1] - 6 - (rise - 8) * (i + 1) / 5.4, 2 + i * 0.8), 500, 2200 + i * 150, 0.9);
      else c.after(2400, () => c.every(dive ? 520 : 1000, () => { const e = bub(mouth[0] + c.rnd(-3, 3), mouth[1], c.rnd(1.6, 3.4));
        e.animate([{ transform: "translate(0px,0px) scale(.6)", opacity: 0 }, { opacity: 0.9, offset: 0.15 }, { transform: `translate(${f(-dir * c.rnd(8, 34))}px,${f(-rise)}px) scale(1.5)`, opacity: 0.15 }], { duration: 900 + rise * 14, fill: "forwards", easing: "ease-in" }).onfinish = () => e.remove(); })); }
    if (splash) { const [px, py] = splash;
      const ring = (q) => { const e = c.el("ellipse", { cx: f(px), cy: f(py + 3), rx: f(16 * q), ry: f(4 * q), fill: "none", stroke: ink, "stroke-width": 1.3, opacity: 0.8 }, fx); e.style.transformBox = "fill-box"; e.style.transformOrigin = "center"; return e; };
      if (!c.loop) { c.fade(ring(1), 500, 2400, 0.8); c.fade(ring(1.7), 500, 2500, 0.45); if (drops) [[-9, -12], [3, -19], [12, -9]].forEach(([dx, dy], i) => c.fade(c.el("circle", { cx: f(px + dx), cy: f(py + dy), r: 1.8, fill: [c3, ink, hi][i] }, fx), 400, 2500)); }
      else c.after(2800, () => c.every(beat, () => {
        const e = ring(1); e.animate([{ transform: "scale(.3)", opacity: 0.9 }, { transform: `translateX(${-14 * dir}px) scale(2)`, opacity: 0 }], { duration: 1500, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove();
        if (drops) for (let i = 0; i < 4; i++) { const dx = c.rnd(-16, 16), h = c.rnd(12, 26), d = c.el("circle", { cx: f(px), cy: f(py), r: f(c.rnd(1.3, 2.2)), fill: c.pick([c3, ink, hi]) }, fx);
          d.animate([{ transform: "translate(0px,0px)", opacity: 1, easing: "ease-out" }, { transform: `translate(${f(dx * 0.6)}px,${f(-h)}px)`, opacity: 1, easing: "ease-in" }, { transform: `translate(${f(dx)}px,4px)`, opacity: 0 }], { duration: 760, delay: i * 40, fill: "forwards" }).onfinish = () => d.remove(); } })); }
  
    if (c.node) return;
    /* their words: one in script (in the sky, or in open water above the diver), a line beneath it, a line on the bottom */
    const wy = T + H * (dive ? 0.3 : 0.12);
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(50, H * 0.11);
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 290 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) { const t = label(c, wordsG, w1, 200, T + H * (dive ? 0.41 : 0.235), { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 }); if (t && dive) t.setAttribute("stroke", wa); }
    if (w2) { const t = label(c, wordsG, w2, X(280), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 200 }); if (t) t.setAttribute("stroke", wc); }
  };

  // racket — a rally mid-point on court, read from their words (tennis under a sun or moon, badminton over a high net, table tennis across a table, squash against the front wall): a line-drawn player swinging, the ball or shuttle looping through its arcs with a trail, flat court, net and light; their club or city in script above
  TEMPLATES.racket = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : c2, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const said = (c.words.join(" ") + " " + (c.spec.props || []).join(" ")).toLowerCase(), guess = c.pick(["tennis", "tt", "badminton", "squash", "tennis"]);
    const kind = /table.?tennis|ping.?pong|乒乓|桌球|\bpaddle\b/.test(said) ? "tt" : /badminton|shuttle|羽毛球|羽球/.test(said) ? "badminton" : /squash|racquetball|壁球/.test(said) ? "squash" : /tennis|padel|pickleball|网球|網球|wimbledon/.test(said) ? "tennis" : guess;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, hair = c.int(0, 2), tod = c.int(0, 2), outdoor = kind === "tennis";
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    const floorH = H * (tall ? 0.22 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.35, y1 = gy + floorH * 0.1, y2 = gy + floorH * 0.62;
    const s = c.node ? (kind === "badminton" ? 1 : 1.3) : Math.min(H * (kind === "badminton" ? 0.33 : 0.37) / 180, 1.05);
    const px = c.node ? X(170) : X(kind === "squash" ? 128 : kind === "tt" ? 70 : 78), yMin = T + H * (w0 ? (w1 ? 0.33 : 0.29) : 0.1);
    const br = (kind === "tt" ? 3 : kind === "squash" ? 3.2 : 4.4) * (c.node ? 2 : 1) * Math.max(0.9, Math.min(s, 1.1));
    const POSE = { tennis: { e: [30, -122], h: [48, -118], c: [80, -134], a: 17, b: 12, sw: 38 }, squash: { e: [28, -116], h: [46, -104], c: [77, -109], a: 13, b: 9.5, sw: 34 },
      badminton: { e: [27, -160], h: [35, -186], c: [58, -222], a: 11, b: 9, sw: -42 }, tt: { e: [26, -112], h: [44, -108], c: [57, -117], a: 9.5, b: 8.5, sw: 22 } }[kind];
    const back = c.el("g"), floorG = c.el("g"), setG = c.el("g"), trajG = c.el("g"), figG = c.el("g"), ballG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const P = (p) => f(p[0]) + " " + f(p[1]), ease = "cubic-bezier(.2,.8,.2,1)";
    const line = (parent, d, col, w, at, op) => { const p = c.el("path", { d, fill: "none", stroke: col, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round", opacity: op == null ? 1 : op }, parent); c.draw(p, 900, at || 0); return p; };
    // a lit segment that keeps running along a line
    const run = (parent, d, col, w, dur, at) => { if (!c.loop) return; const r = c.el("path", { d, fill: "none", stroke: col, "stroke-width": w, "stroke-linecap": "round", pathLength: 1 }, parent);
      r.style.strokeDasharray = ".1 .9"; r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, delay: at, iterations: Infinity }); c.fade(r, 500, at); };
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the light: a sun, a low sun or a moon over the tennis court; indoors a flat disc behind the player and two hall lamps */
    const dr = c.node ? 120 : outdoor ? Math.min(H * 0.15, 84) * (tod === 2 ? 0.6 : 1) : 82 * s;
    const dcx = c.node ? 200 : outdoor ? X(c.rnd(210, 330)) : px + dir * 22 * s, dcy = c.node ? 190 : outdoor ? (tod === 1 ? gy - H * 0.13 - dr * 0.1 : T + H * 0.47) : baseY - 108 * s;
    const disc = c.el("g", {}, back);
    c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr), fill: outdoor && tod === 2 && !c.node ? paper : sunC }, disc);
    if (outdoor && tod === 2 && !c.node) c.el("circle", { cx: f(dcx + dir * dr * 0.42), cy: f(dcy - dr * 0.2), r: f(dr * 0.86), fill: bg }, disc);
    else c.draw(c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr - 7), fill: "none", stroke: c3, "stroke-width": c.node ? 3 : 1.5, opacity: 0.9 }, disc), 1500, 900);
    disc.style.transformBox = "view-box"; disc.style.transformOrigin = `${f(dcx)}px ${f(dcy)}px`;
    if (!c.still) disc.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
    if (!c.node && outdoor) {
      const cloud = (x, y, l) => `M${f(x)} ${f(y)}q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 3)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0h${f(-l)}`;
      [[40, 0.4, 62, c2], [236, 0.45, 46, c3]].forEach(([x, q, l, col], i) => { const e = line(back, cloud(X(x) - (flip ? l : 0), T + H * q, l), col, 1.5, 1100 + i * 250);
        if (c.loop) e.animate([{ transform: "translateX(-16px)" }, { transform: "translateX(20px)" }], { duration: 9000 + i * 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    }
    if (!c.node && !outdoor) [112, 300].forEach((q, i) => { const lx = X(q), ly = T + H * 0.045, g = c.el("g", {}, back);
      c.el("path", { d: `M${f(lx - 9)} ${f(ly + 8)}L${f(lx + 9)} ${f(ly + 8)}L${f(lx + 74)} ${f(gy)}L${f(lx - 74)} ${f(gy)}Z`, fill: light ? c3 : paper, opacity: light ? 0.12 : 0.07 }, g);
      c.el("path", { d: `M${f(lx)} ${f(T - 4)}V${f(ly)}`, stroke: ink, "stroke-width": 1.2, fill: "none" }, g);
      c.el("path", { d: `M${f(lx - 9)} ${f(ly + 8)}L${f(lx - 4)} ${f(ly)}H${f(lx + 4)}L${f(lx + 9)} ${f(ly + 8)}Z`, fill: c1, stroke: ink, "stroke-width": 1 }, g);
      c.fade(g, 900, 500 + i * 200);
      g.style.transformBox = "view-box"; g.style.transformOrigin = `${f(lx)}px ${f(T)}px`;
      if (c.loop) g.animate([{ transform: "rotate(-1.4deg)" }, { transform: "rotate(1.4deg)" }], { duration: 3600 + i * 700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
  
    /* the back of the place: a fence outdoors, a low wall band in the hall; a small thing of theirs on its rail */
    const railY = gy - H * 0.13;
    if (!c.node && kind !== "squash") {
      c.el("rect", { x: f(X0), y: f(railY), width: f(X1 - X0), height: f(gy - railY + 1), fill: mix(bg, outdoor ? c2 : c1, 0.16) }, back);
      if (outdoor) { let pd = ""; for (let x = X0 + 10; x < X1; x += 22) pd += `M${f(x)} ${f(railY)}V${f(gy)}`; c.el("path", { d: pd, stroke: mix(bg, ink, 0.22), "stroke-width": 0.8, fill: "none" }, back); }
      line(back, `M${f(X0)} ${f(railY)}H${f(X1)}`, c3, 1.4, 400, 0.9);
      const own = (c.spec.props || []).length ? c.props.find((id) => !/^(figure|knot)$/.test(id)) : null;
      if (own) { const sz = Math.min(40, H * 0.085); prop(c, back, own, X(262), railY - sz * 0.5 - 2, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2600, dur: 1200 }); }
    }
  
    /* the court floor and its lines, seen from the side */
    const floorC = mix(bg, c1, 0.3), lineC = light ? "#ffffff" : paper, edge = flip ? X0 : X1;
    const cross = (q) => [[X(200 + (q - 200) * 0.9 - 9), y1], [X(q + 9), y2]];
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, floorG);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, floorG);
    if (!c.node && kind !== "tt") { const a = cross(4), b = cross(396); let d = `M${P(a[0])}L${P(b[0])}`;
      if (kind !== "squash") d += `M${P(a[1])}L${P(b[1])}`;
      (kind === "tennis" ? [4, 108, 200, 292, 396] : kind === "badminton" ? [4, 158, 200, 242, 396] : [150]).forEach((q) => { const k = cross(q); d += `M${P(k[0])}L${P(k[1])}`; });
      line(floorG, d, lineC, 1.5, 500, 0.8);
      if (kind !== "squash") run(floorG, `M${P(a[1])}L${P(b[1])}`, hi, 2, 5200, 1600); }
  
    /* what they play across: the net, the table, or the front wall */
    let wallX = 0, tY = 0;
    if (!c.node && (kind === "tennis" || kind === "badminton")) {
      const k = cross(200), F = k[0], N = k[1], nh = (kind === "tennis" ? 80 : 150) * s, mb = kind === "tennis" ? 0.04 : 0.64;
      c.fade(c.el("path", { d: `M${f(F[0])} ${f(F[1] - nh)}L${f(N[0])} ${f(N[1] - nh)}L${f(N[0])} ${f(N[1] - nh * mb)}L${f(F[0])} ${f(F[1] - nh * mb)}Z`, fill: paper, opacity: 0.14 }, setG), 800, 900, 0.14);
      let md = ""; for (let i = 1; i < 5; i++) { const q = nh * (mb + (1 - mb) * i / 5); md += `M${f(F[0])} ${f(F[1] - q)}L${f(N[0])} ${f(N[1] - q)}`; }
      for (let i = 1; i < 4; i++) { const x = F[0] + (N[0] - F[0]) * i / 4, y = F[1] + (N[1] - F[1]) * i / 4; md += `M${f(x)} ${f(y - nh)}V${f(y - nh * mb)}`; }
      line(setG, md, ink, 0.7, 1100, 0.55);
      line(setG, `M${P(F)}V${f(F[1] - nh)}M${P(N)}V${f(N[1] - nh)}`, ink, 2.2, 700);
      const tape = `M${f(F[0])} ${f(F[1] - nh)}L${f(N[0])} ${f(N[1] - nh)}`;
      line(setG, tape, c3, 2.2, 1000).setAttribute("transform", "translate(-2 2)"); line(setG, tape, ink, 2.8, 900); run(setG, tape, hi, 3, 2600, 1900);
    } else if (!c.node && kind === "tt") {
      tY = baseY - 76 * s;
      c.el("ellipse", { cx: f(X(215)), cy: f(baseY + 5), rx: 88, ry: f(floorH * 0.13), fill: mix(floorC, light ? c.fg : bg, 0.3) }, setG);
      const legs0 = `M${f(X(160))} ${f(tY + 4)}V${f(baseY - 7)}M${f(X(270))} ${f(tY + 4)}V${f(baseY - 7)}`, legs1 = `M${f(X(150))} ${f(tY + 5)}V${f(baseY + 5)}M${f(X(280))} ${f(tY + 5)}V${f(baseY + 5)}`;
      line(setG, legs0, ink, 1.4, 800, 0.6); line(setG, legs1, c3, 2, 950).setAttribute("transform", "translate(-2 1.5)"); line(setG, legs1, ink, 2.2, 850);
      const top = `M${f(X(146))} ${f(tY - 5)}L${f(X(284))} ${f(tY - 5)}L${f(X(294))} ${f(tY + 5)}L${f(X(136))} ${f(tY + 5)}Z`;
      c.fade(c.el("path", { d: top, fill: mix(c2, bg, 0.3) }, setG), 800, 600);
      line(setG, top, ink, 1.8, 700); line(setG, `M${f(X(141))} ${f(tY)}H${f(X(289))}`, lineC, 1, 1200, 0.7);
      run(setG, `M${f(X(136))} ${f(tY + 5)}L${f(X(294))} ${f(tY + 5)}`, hi, 2.6, 2400, 1900);
      const nh = 15 * s, nd = `M${f(X(212))} ${f(tY - 5)}V${f(tY - 5 - nh)}L${f(X(218))} ${f(tY + 5 - nh)}V${f(tY + 5)}`;
      c.fade(c.el("path", { d: nd + "Z", fill: paper, opacity: 0.3 }, setG), 600, 1200, 0.3); line(setG, nd, ink, 1.6, 1100);
    } else if (!c.node) {
      const wf = cross(352), outY = Math.max(y1 - 400 * s, yMin + H * 0.03), bk = X(16), bkY = y1 - 213 * s; wallX = wf[0][0];
      line(back, `M${f(wallX)} ${f(outY)}L${f(bk)} ${f(bkY)}V${f(y1)}`, hi, 1.8, 700, 0.85);
      line(back, `M${f(bk)} ${f(bkY)}H${f(flip ? X1 : X0)}`, hi, 1.4, 1000, 0.6);
      c.fade(c.el("path", { d: `M${f(wallX)} ${f(T - 4)}H${f(edge)}V${f(y2)}H${f(wf[1][0])}L${P(wf[0])}Z`, fill: mix(bg, c1, 0.24) }, setG), 800, 300);
      line(setG, `M${f(wallX)} ${f(T - 4)}V${f(y1)}L${P(wf[1])}`, ink, 2, 600);
      line(setG, `M${f(wallX)} ${f(outY)}H${f(edge)}M${f(wallX)} ${f(y1 - 178 * s)}H${f(edge)}`, hi, 1.8, 1000, 0.9);
      line(setG, `M${f(wallX)} ${f(y1 - 46 * s)}H${f(edge)}`, hi, 4, 1200);
      run(setG, `M${f(wallX)} ${f(y1)}V${f(outY)}`, hi, 3, 3000, 1900);
    }
  
    /* a player: one ink line with colour lines riding beside it, a flat print of colour under the shirt; the racket arm is its own part */
    const player = (ox, d, sc, main, at) => {
      const lw = (c.node ? 3.4 : main ? 2.2 : 1.9) / sc, K = POSE, hr = main ? hair : (hair + 1) % 3;
      const G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(d * sc).toFixed(3)} ${sc.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G);
      const lay = main ? [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]] : [[c3, -1.4, 1.4, 0.85], [ink, 0, 0, 1]];
      c.fade(c.el("path", { d: smooth([[0, -145], [-11, -125], [-12, -98], [-8, -82], [9, -82], [11, -96], [14, -120], [10, -144]]) + "Z", fill: main ? c1 : c2, stroke: "none", opacity: 0.92, transform: `translate(${f(4 / sc)} ${f(3 / sc)})` }, W), 800, at + 600, 0.92);
      let di = 0;
      const part = () => { const g = c.el("g", {}, W); g._L = lay.map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / sc)} ${f(dy / sc)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
      const ln = (pt, dd, thin) => { const n = pt._L.length; pt._L.forEach((L, i) => { if (thin && i < n - 1) return; const p = c.el("path", { d: dd }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.5)); c.draw(p, 800, at + di * 100 + (n - 1 - i) * 90); }); di++; };
      const body = part();
      ln(body, circ(6, -159, 13));
      ln(body, "M-7 -160Q-6 -177 13 -171");
      if (hr === 1) ln(body, "M-6 -166Q-22 -164 -25 -145"); else if (hr === 2) ln(body, "M-6 -163L19 -165", true);
      ln(body, smooth([[0, -145], [-11, -125], [-12, -98], [-8, -80], [-26, -44], [-40, -4], [-24, 0]]));
      ln(body, smooth([[10, -144], [14, -120], [10, -96], [9, -80], [30, -46], [26, -4], [44, 0]]));
      ln(body, "M-15 -64L0 -73L19 -62", true);
      ln(body, smooth([[-2, -138], [-22, -122], [-34, -104]]));
      const arm = part(), a = Math.atan2(K.c[1] - K.h[1], K.c[0] - K.h[0]), ux = Math.cos(a), uy = Math.sin(a), deg = f(a * 180 / Math.PI);
      const p1 = [K.c[0] - ux * K.a, K.c[1] - uy * K.a], p2 = [K.c[0] + ux * K.a, K.c[1] + uy * K.a];
      const hd = `M${P(p1)}A${K.a} ${K.b} ${deg} 1 0 ${P(p2)}A${K.a} ${K.b} ${deg} 1 0 ${P(p1)}Z`;
      if (kind === "tt") { const pf = c.el("path", { d: hd, fill: main ? hi : c3, stroke: "none" }, arm); arm.insertBefore(pf, arm.firstChild); c.fade(pf, 500, at + 1100); }
      ln(arm, smooth([[8, -138], K.e, K.h])); ln(arm, `M${P(K.h)}L${P(p1)}`); ln(arm, hd);
      if (kind !== "tt") { let sd = `M${P(p1)}L${P(p2)}`; [-0.45, 0, 0.45].forEach((q) => { const m = [K.c[0] + ux * K.a * q, K.c[1] + uy * K.a * q], hb = K.b * (q ? 0.86 : 1); sd += `M${f(m[0] + uy * hb)} ${f(m[1] - ux * hb)}L${f(m[0] - uy * hb)} ${f(m[1] + ux * hb)}`; }); ln(arm, sd, true); }
      return { W, arm, sw: K.sw, hit: [ox + d * sc * K.c[0], baseY + sc * K.c[1]] };
    };
    const main = player(px, dir, s, true, 900);
    const opp = c.node || kind === "squash" ? null : player(X(kind === "tt" ? 348 : 340), -dir, s * (kind === "tt" ? 0.92 : 0.84), false, 1300);
  
    /* the rally: the ball's whole loop as legs (from, to, arc height, time) */
    const A = main.hit, Bp = opp ? opp.hit : A, lerp = (p, q, u) => p + (q - p) * u;
    let legs;
    if (c.node) legs = [{ p: A, q: A, h: 70 * s, ms: 1100 }];
    else if (kind === "tennis") { const g1 = [lerp(A[0], Bp[0], 0.8), baseY - br], g2 = [lerp(Bp[0], A[0], 0.8), baseY - br];
      legs = [{ p: A, q: g1, h: 52 * s, ms: 900 }, { p: g1, q: Bp, h: 14 * s, ms: 420 }, { p: Bp, q: g2, h: 46 * s, ms: 900 }, { p: g2, q: A, h: 14 * s, ms: 420 }]; }
    else if (kind === "badminton") { const hb = Math.max(20, Math.min(H * 0.12, A[1] - yMin - 12)); legs = [{ p: A, q: Bp, h: hb, ms: 1300 }, { p: Bp, q: A, h: hb * 0.45, ms: 1000 }]; }
    else if (kind === "tt") { const t1 = [X(262), tY - br], t2 = [X(168), tY - br];
      legs = [{ p: A, q: t1, h: 12 * s, ms: 340 }, { p: t1, q: Bp, h: 9 * s, ms: 250 }, { p: Bp, q: t2, h: 12 * s, ms: 340 }, { p: t2, q: A, h: 9 * s, ms: 250 }]; }
    else { const wp = [wallX - dir * br, baseY - c.rnd(105, 150) * s], g = [lerp(A[0], wp[0], 0.42), baseY - br];
      legs = [{ p: A, q: wp, h: 8 * s, ms: 480 }, { p: wp, q: g, h: 26 * s, ms: 620 }, { p: g, q: A, h: 16 * s, ms: 420 }]; }
    const total = legs.reduce((a, l) => a + l.ms, 0), hitB = opp ? legs.slice(0, legs.length / 2).reduce((a, l) => a + l.ms, 0) : -1;
    const where = (tm) => { let tl = ((tm % total) + total) % total, i = 0; while (i < legs.length - 1 && tl >= legs[i].ms) { tl -= legs[i].ms; i++; }
      const L = legs[i], u = Math.min(1, tl / L.ms); return [lerp(L.p[0], L.q[0], u), lerp(L.p[1], L.q[1], u) - L.h * 4 * u * (1 - u), i]; };
    if (!c.node) { let d = ""; for (let i = 0; i <= 96; i++) { const q = where(total * i / 96 - 0.01); d += (i ? "L" : "M") + P(q); }
      const loopP = c.el("path", { d, fill: "none", stroke: c2, "stroke-width": 1.2, "stroke-dasharray": "2 7", "stroke-linecap": "round", opacity: 0.6 }, trajG);
      c.fade(loopP, 900, 2300, 0.6); if (c.loop) loopP.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -90 }], { duration: 3000, iterations: Infinity }); }
    const shadow = kind === "tt" || c.node ? null : c.el("ellipse", { cx: 0, cy: f(baseY + 2), rx: br, ry: f(br * 0.4), fill: mix(floorC, light ? c.fg : bg, 0.4) }, trajG);
    const trail2 = c.el("path", { fill: "none", stroke: c3, "stroke-width": f(br * 0.5), "stroke-linecap": "round", "stroke-linejoin": "round", opacity: 0.7 }, ballG);
    const trail = c.el("path", { fill: "none", stroke: hi, "stroke-width": f(br * 0.9), "stroke-linecap": "round", "stroke-linejoin": "round", opacity: 0.85 }, ballG);
    const ball = c.el("g", {}, ballG);
    if (kind === "badminton") { const sg = c.el("g", { transform: `scale(${f(br / 4.4)})` }, ball);
      c.el("path", { d: "M-1 -1.4L-10 -5M-1 0L-11 0M-1 1.4L-10 5M-10 -5Q-12.5 0 -10 5", fill: "none", stroke: ink, "stroke-width": 1, "stroke-linecap": "round" }, sg);
      c.el("circle", { cx: 0, cy: 0, r: 2.6, fill: hi, stroke: ink, "stroke-width": 0.8 }, sg); }
    else c.el("circle", { cx: 0, cy: 0, r: f(br), fill: kind === "tennis" ? hi : kind === "squash" ? ink : paper, stroke: kind === "squash" ? c3 : ink, "stroke-width": 0.9 }, ball);
    c.fade(ballG, 600, 2200); if (shadow) c.fade(shadow, 600, 2200);
    const tw = Math.min(400, total * 0.3), step = total / 90;
    const swing = (pl, tm, h0) => { const s0 = (((tm - h0) % total) + total * 1.5) % total - total / 2, g = s0 < 0 ? -Math.sin(Math.PI * Math.min(1, -s0 / tw)) : Math.sin(Math.PI * Math.min(1, s0 / (tw * 1.3)));
      pl.arm.setAttribute("transform", `rotate(${f(-pl.sw * g * (c.node ? 0.4 : 1))} 8 -138)`); pl.W.setAttribute("transform", `rotate(${f(g * 2.5)})`); };
    let last = -1;
    c.frame((t) => {
      const tm = c.loop ? t : total * 0.12, p = where(tm), p0 = where(tm - 30);
      ball.setAttribute("transform", `translate(${P(p)}) rotate(${f(Math.atan2(p[1] - p0[1], p[0] - p0[0]) * 180 / Math.PI)})`);
      let d = "", d2 = ""; for (let k = 0; k <= 14; k++) { const q = where(tm - k * step), sg = (k ? "L" : "M") + P(q); d2 += sg; if (k <= 7) d += sg; }
      trail.setAttribute("d", d); trail2.setAttribute("d", d2);
      if (shadow) { shadow.setAttribute("cx", f(p[0])); shadow.setAttribute("rx", f(br * (1.7 - Math.min(1, (baseY - p[1]) / (H * 0.4)) * 0.9))); }
      swing(main, tm, 0); if (opp) swing(opp, tm, hitB);
      if (c.loop && p[2] !== last) { last = p[2]; if (t > 2200) { const o = legs[p[2]].p, r0 = c.el("circle", { cx: f(o[0]), cy: f(o[1]), r: 3, fill: "none", stroke: p[2] % 2 ? c3 : hi, "stroke-width": 1.6 }, fx);
        r0.animate([{ r: 3, opacity: 0.9 }, { r: 22 * s, opacity: 0 }], { duration: 700, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); } }
    }, 40);
  
    if (c.node) return;
    for (let i = 0; i < 3; i++) sparkle(c, fx, X(c.rnd(150, 384)), c.rnd(yMin + 8, Math.max(yMin + 20, gy - H * 0.3)), c.rnd(3.5, 6), [c3, ink, c2][i]);
  
    /* their words: the club, city or sport in script at the top (written once, colour lines echo it), a line beneath, a line on the floor */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(54, H * 0.11), wy = T + H * 0.175;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.285, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(290), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 200 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // teamball — match day at the ground, flat colour with drawn-in lines: a player mid-kick, shot, swing or slap (or a fan holding a scarf aloft) on a striped pitch, the ball flying its arc to the goal, hoop, uprights or into the stand, a crowd doing the wave under floodlights, their club written in script across the sky
  TEMPLATES.teamball = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper, dark = light ? c.fg : bg;
    // which game, and whether they play it or follow it: their own words decide; otherwise the seed does
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const guess = c.pick(["soccer", "basket", "cricket", "hockey", "gridiron", "soccer"]), coin = c.rnd(0, 1) < 0.3;
    let kind = guess, first = 1e9;
    [["basket", /basket|hoop|nba|gsw|warriors|lakers|celtics|dunk|篮球/], ["cricket", /cricket|wicket|ipl|test match|板球/], ["hockey", /hockey|nhl|puck|冰球|曲棍/], ["gridiron", /bucks|buckeye|nfl|touchdown|quarterback|super bowl|ohio state|橄榄球/],
      ["soccer", /soccer|football|f[uú]tbol|\bfc\b|barcelona|bar[cç]a|dortmund|man city|united|arsenal|liverpool|madrid|premier|england|goal|足球/]].forEach(([k, re]) => { const m = said.search(re); if (m >= 0 && m < first) { first = m; kind = k; } });
    const fan = /play|captain|striker|keeper|pickup|打/.test(said) ? false : /\bfan\b|supporter|follow|loyal|\bgo\b|watch|cheer|season ticket|\bfc\b|gsw|city|united|dortmund|barcelona|bucks|球迷/.test(said) ? true : coin;
    const flip = c.rnd(0, 1) < 0.5, night = c.rnd(0, 1) < 0.5, hair = c.int(0, 2), kit = c.int(0, 2);
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, clamp = (v) => Math.max(0, Math.min(1, v));
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const ease = "cubic-bezier(.2,.8,.2,1)";
  
    /* the ball of their game, unit size */
    const ball = (parent) => { const g = c.el("g", { "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-width": 0.13, fill: "none" }, parent);
      if (kind === "gridiron") { c.el("ellipse", { rx: 1.3, ry: 0.8, fill: c3, stroke: dark }, g); c.el("path", { d: "M-.5 -.08H.5M-.3 -.28V.12M0 -.28V.12M.3 -.28V.12", stroke: paper }, g); }
      else { c.el("circle", { r: 1, fill: kind === "basket" ? sunC : kind === "cricket" ? hi : paper, stroke: dark }, g);
        if (kind === "soccer") { let pd = "", sp = "";
          for (let i = 0; i < 5; i++) { const a = -TAU / 4 + i * TAU / 5, x = Math.cos(a), y = Math.sin(a); pd += (i ? "L" : "M") + (x * 0.42).toFixed(2) + " " + (y * 0.42).toFixed(2); sp += `M${(x * 0.42).toFixed(2)} ${(y * 0.42).toFixed(2)}L${(x * 0.96).toFixed(2)} ${(y * 0.96).toFixed(2)}`; }
          c.el("path", { d: pd + "Z", fill: dark, stroke: dark }, g); c.el("path", { d: sp, stroke: dark }, g); }
        else if (kind === "basket") c.el("path", { d: "M-1 0H1M0 -1V1M-.72 -.7Q-.1 0 -.72 .7M.72 -.7Q.1 0 .72 .7", stroke: dark }, g);
        else if (kind === "cricket") c.el("path", { d: "M-.25 -.96Q.3 0 -.25 .96", stroke: paper }, g); }
      return g; };
  
    /* node: the ball in flight over the touchline, a small emblem */
    if (c.node) { const g = c.el("g", { fill: "none", "stroke-linecap": "round" });
      c.el("circle", { cx: 200, cy: 196, r: 150, fill: sunC }, g);
      [c2, c3, ink].forEach((col, i) => c.draw(c.el("path", { d: `M${24 + i * 14} ${352 - i * 6}Q${90 + i * 10} ${120 + i * 26} 226 ${178 + i * 4}`, stroke: col, "stroke-width": 7 }, g), 900, 200 + i * 150));
      c.draw(c.el("path", { d: "M20 356H380", stroke: ink, "stroke-width": 7 }, g), 700, 0);
      const b = ball(g); b.setAttribute("transform", "translate(236 176) rotate(-14) scale(92)"); c.fade(b, 600, 500);
      return; }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const ph0 = H * 0.3, gy = B - ph0, base = B - H * 0.15, standH = H * 0.17, sy0 = gy - standH;
    const s = Math.min(H * 0.42 / 200, 1.25), ox = X(118), tgx = X(318), lw = 2.2 / s;
    const back = c.el("g"), standG = c.el("g"), pitchG = c.el("g"), lightG = c.el("g"), tgtG = c.el("g"), trailG = c.el("g", { fill: "none", "stroke-linecap": "round" }), figG = c.el("g"), ballG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the sky: a low sun sinking behind the stand, or a moon; a little light caught in the air */
    if (night) { const mx = X(c.rnd(120, 200)), my = T + H * 0.4, mr = H * 0.035, m = c.el("g", {}, back);
      c.el("circle", { cx: f(mx), cy: f(my), r: f(mr), fill: paper }, m); c.el("circle", { cx: f(mx + dir * mr * 0.5), cy: f(my - mr * 0.3), r: f(mr * 0.95), fill: bg }, m); c.fade(m, 900, 500); }
    else { const dcx = X(c.rnd(130, 290)), dcy = sy0 + H * 0.03, dr = H * 0.15, disc = c.el("g", {}, back);
      c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr), fill: sunC }, disc);
      c.draw(c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr - 7), fill: "none", stroke: c3, "stroke-width": 1.5, opacity: 0.9 }, disc), 1500, 900);
      disc.style.transformBox = "view-box"; disc.style.transformOrigin = `${f(dcx)}px ${f(dcy)}px`;
      if (!c.still) disc.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease }); }
    for (let i = 0; i < (night ? 4 : 2); i++) sparkle(c, back, X(c.rnd(20, 380)), c.rnd(T + H * 0.33, sy0 - H * 0.04), c.rnd(3, 5.5), [ink, c3, c2, ink][i]);
  
    /* the floodlights: two towers over the stand, their cones falling on the pitch */
    const ly = T + H * 0.33;
    [X(c.rnd(36, 78)), X(c.rnd(214, 268))].forEach((lx, i) => { const g = c.el("g", {}, back);
      c.draw(c.el("path", { d: `M${f(lx)} ${f(sy0 + 4)}V${f(ly + 6)}M${f(lx - 5)} ${f(sy0 + 4)}L${f(lx)} ${f(ly + 30)}L${f(lx + 5)} ${f(sy0 + 4)}`, fill: "none", stroke: ink, "stroke-width": 1.6, "stroke-linejoin": "round" }, g), 900, 500 + i * 200);
      const hd = c.el("g", {}, g); c.el("rect", { x: f(lx - 15), y: f(ly - 7), width: 30, height: 14, rx: 2, fill: c1 }, hd);
      for (let j = 0; j < 8; j++) c.el("circle", { cx: f(lx - 10.5 + (j % 4) * 7), cy: f(ly - 3.2 + (j > 3 ? 6.4 : 0)), r: 1.9, fill: night ? paper : mix(c1, paper, 0.6) }, hd);
      c.fade(hd, 600, 1200 + i * 200);
      const cone = c.el("path", { d: `M${f(lx - 9)} ${f(ly)}L${f(lx + 9)} ${f(ly)}L${f(lx + 130)} ${f(base + 4)}L${f(lx - 130)} ${f(base + 4)}Z`, fill: light ? c3 : paper, opacity: night ? 0.1 : 0.05 }, lightG);
      c.fade(cone, 1200, 1500 + i * 300, night ? 0.1 : 0.05);
      if (c.loop) c.after(3000, () => cone.animate([{ opacity: night ? 0.1 : 0.05 }, { opacity: night ? 0.05 : 0.02 }], { duration: 3200 + i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" })); });
  
    /* the stand: rows of heads (dotted lines that ripple — a wave goes round, and they jump when it goes in), boards along the touchline */
    const standC = mix(bg, c1, 0.3), sg = c.el("g", {}, standG);
    c.el("rect", { x: f(X0), y: f(sy0), width: f(X1 - X0), height: f(standH + 2), fill: standC }, sg);
    c.el("path", { d: `M${f(X0)} ${f(sy0)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, sg);
    const rows = [ink, c3, c2, ink].map((col, i) => c.el("path", { fill: "none", stroke: col, "stroke-width": tall ? 5 : 4.2, "stroke-linecap": "round", "stroke-dasharray": `0 ${8 + (i % 2)}`, opacity: 0.9 }, sg));
    const rowD = (i, t, ce) => { const y0 = sy0 + standH * (0.2 + i * 0.185), wv = X0 - 90 + ((t / 6500 + i * 0.04) % 1) * (X1 - X0 + 180); let d = "";
      for (let x = X0; x <= X1 + 1; x += 24) { const q = (x - wv) / 44, y = y0 - 6 * Math.exp(-q * q) - ce * 3 * Math.abs(Math.sin(t / 110 + x * 0.07 + i)); d += (d ? "L" : "M") + f(x) + " " + f(y); }
      return d; };
    const bwid = (X1 - X0) / 9; for (let i = 0; i < 9; i++) c.el("rect", { x: f(X0 + i * bwid), y: f(gy - 9), width: f(bwid + 0.5), height: 9, fill: [c1, c3, c2][i % 3] }, sg);
    if (!c.still) sg.animate([{ transform: `translateY(${f(standH + 10)}px)` }, { transform: "translateY(0)" }], { duration: 1100, delay: 250, fill: "both", easing: ease });
  
    /* the pitch: mown stripes (boards for a court, bare ice for hockey), the touchline, a painted circle with a light running round it */
    const pitchC = kind === "hockey" ? mix(bg, paper, light ? 0.6 : 0.2) : kind === "basket" ? mix(bg, c3, 0.3) : mix(bg, c2, 0.28), stripeC = mix(pitchC, bg, 0.3), pg = c.el("g", {}, pitchG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(ph0 + 8), fill: pitchC }, pg);
    let sd = ""; const pe = (x) => f(200 + (x - 200) * 1.9);
    for (let i = -8; i <= 8; i++) { const xa = 200 + i * 44, xb = xa + 44;
      if (kind === "basket") sd += `M${f(xa)} ${f(gy)}L${pe(xa)} ${f(B + 6)}`;
      else if (kind !== "hockey" && (i & 1)) sd += `M${f(xa)} ${f(gy)}L${f(xb)} ${f(gy)}L${pe(xb)} ${f(B + 6)}L${pe(xa)} ${f(B + 6)}Z`; }
    if (sd) c.el("path", kind === "basket" ? { d: sd, fill: "none", stroke: stripeC, "stroke-width": 1 } : { d: sd, fill: stripeC }, pg);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: ink, "stroke-width": 1.6, fill: "none" }, pg);
    const ringD = `M${f(X(214) - 150)} ${f(base + ph0 * 0.08)}a150 ${f(ph0 * 0.3)} 0 1 0 300 0a150 ${f(ph0 * 0.3)} 0 1 0 -300 0`;
    c.draw(c.el("path", { d: ringD, fill: "none", stroke: ink, "stroke-width": 1.4, opacity: 0.55 }, pg), 1600, 900);
    if (c.loop) { const r = c.el("path", { d: ringD, fill: "none", stroke: hi, "stroke-width": 2, "stroke-linecap": "round", pathLength: 1 }, pg); r.style.strokeDasharray = ".1 .9";
      r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 7000, delay: 2500, iterations: Infinity }); c.fade(r, 500, 2500); }
    c.el("ellipse", { cx: f(ox), cy: f(base + 2), rx: f(36 * s), ry: f(5 * s), fill: mix(pitchC, "#000000", 0.25) }, pg);
    if (!c.still) pg.animate([{ transform: `translateY(${f(ph0 + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* line work: one ink line with two colour lines riding beside it */
    let di = 0;
    const part = (parent) => { const g = c.el("g", {}, parent); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.5)); c.draw(p, 900, 1100 + di * 100 + (2 - i) * 90); }); di++; };
    const net = (hw, h, st) => { let d = ""; for (let x = -hw + st; x < hw; x += st) d += `M${x} ${-h}V0`; for (let y = -h + st; y < 0; y += st) d += `M${-hw} ${y}H${hw}`; return d; };
  
    /* where the ball is going: goal, hoop, uprights, a small cage, or the far wicket (the six lands in the stand) */
    const TG = c.el("g", { transform: `translate(${f(tgx)} ${f(base)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, tgtG), netG = c.el("g", {}, TG), tp = part(TG);
    const netP = (d) => c.fade(c.el("path", { d, stroke: ink, "stroke-width": f(lw * 0.45), opacity: 0.55 }, netG), 900, 1800, 0.55);
    let El = [0, 0], lift = 0, shrink = 0.2, br = 7.5;
    if (kind === "soccer") { netP(net(36, 88, 9)); ln(tp, "M-36 0V-88H36V0"); El = [c.rnd(-18, 18), -c.rnd(30, 66)]; lift = H * 0.2; }
    else if (kind === "hockey") { netP(net(24, 46, 8)); ln(tp, "M-24 0V-46H24V0"); El = [c.rnd(-10, 10), -9]; br = 3.8; }
    else if (kind === "gridiron") { ln(tp, "M0 0V-78M-36 -78H36"); ln(tp, "M-36 -78V-178M36 -78V-178"); El = [c.rnd(-14, 14), -c.rnd(118, 140)]; lift = H * 0.16; shrink = 0.3; br = 7; }
    else if (kind === "basket") { netP("M-28 -224L-22 -198H-2L4 -224M-18 -224L-14 -198M-6 -224L-10 -198"); ln(tp, "M22 0V-200Q22 -214 8 -214"); ln(tp, "M6 -262V-204");
      c.draw(c.el("ellipse", { cx: -12, cy: -224, rx: 16, ry: 4, stroke: hi, "stroke-width": f(lw * 1.2) }, TG), 700, 1900); El = [-12, -224]; lift = H * 0.13; shrink = 0; br = 9.5; }
    else { ln(tp, "M-7 0V-40M0 0V-40M7 0V-40M-8 -41H8"); lift = H * 0.06; shrink = 0.35; br = 3.8; }
  
    /* the figure: a player in their kit caught mid-move, or a fan with a scarf stretched overhead */
    const G = c.el("g", { transform: `translate(${f(ox)} ${f(base)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G);
    const kitG = c.el("g", {}, W), body = part(W), jd = "M-15 -155Q-1 -150 13 -155L16 -100H-16Z";
    c.el("path", { d: jd, fill: c1 }, kitG);
    if (kit) c.el("path", { d: kit === 1 ? "M-6 -152V-101M5 -152V-101" : "M-12 -151L14 -103", stroke: c3, "stroke-width": kit === 1 ? 4.5 : 6, "stroke-linecap": "butt" }, kitG);
    c.fade(kitG, 800, 1300);
    ln(body, circ(0, -171, 13));
    ln(body, hair === 2 ? "M5 -184Q-21 -183 -16 -151" : "M-13 -172Q-12 -188 7 -183");
    if (hair === 1) ln(body, circ(-13.5, -181.5, 5.5));
    ln(body, jd); ln(body, "M-16 -100L-18 -76H-2L0 -90L3 -76H19L16 -100");
    ln(body, smooth([[-9, -76], [-11, -40], [-13, -3], [3, 0]]));
    const legD = smooth([[10, -76], [13, -40], [11, -3], [27, 0]]);
    let mv = null, piv = [0, 0], wind = 0, follow = 0, Sl = [32, -7.5], jyPeak = 0, lean = 0;
    if (fan) { ln(body, legD); ln(body, smooth([[-13, -150], [-36, -178], [-50, -208]])); ln(body, smooth([[13, -150], [36, -178], [50, -208]]));
      const sc = c.el("g", {}, W), yy = (x) => -216 + 6 * (1 - (x / 58) * (x / 58)); let top = "", bot = "";
      for (let i = 0; i < 8; i++) { const xa = -58 + i * 14.5, xb = xa + 14.5;
        c.el("path", { d: `M${f(xa)} ${f(yy(xa))}L${f(xb)} ${f(yy(xb))}L${f(xb)} ${f(yy(xb) + 15)}L${f(xa)} ${f(yy(xa) + 15)}Z`, fill: i % 2 ? c3 : c1 }, sc);
        top += (i ? "L" : "M") + f(xa) + " " + f(yy(xa)); bot += (i ? "L" : "M") + f(xa) + " " + f(yy(xa) + 15); }
      c.fade(sc, 700, 1900); const so = part(W);
      ln(so, top + "L58 -216V-201M-58 -216V-201" + bot + "L58 -201"); ln(so, "M-61 -214h-6M-61 -209h-6M-61 -204h-6M61 -214h6M61 -209h6M61 -204h6", true); }
    else if (kind === "soccer" || kind === "gridiron") { mv = part(W); ln(mv, legD); ln(body, smooth([[-13, -150], [-30, -128], [-40, -108]])); ln(body, smooth([[12, -150], [30, -134], [42, -146]])); piv = [9, -78]; wind = 30; follow = 52; lean = -5; }
    else if (kind === "basket") { ln(body, legD); ln(body, smooth([[12, -150], [27, -176], [19, -205]])); ln(body, smooth([[-12, -150], [5, -180], [11, -205]])); Sl = [15, -217]; jyPeak = -22; }
    else if (kind === "cricket") { ln(body, legD); mv = part(W); mv.insertBefore(c.el("path", { d: "M31 -102L41 -106L64 -56L54 -52Z", fill: paper }), mv.firstChild);
      ln(mv, smooth([[-12, -150], [6, -128], [26, -118]])); ln(mv, smooth([[12, -150], [21, -132], [29, -120]])); ln(mv, "M28 -119L36 -104M31 -102L41 -106L64 -56L54 -52Z");
      const st = part(G); ln(st, "M-52 0V-56M-45 0V-56M-38 0V-56M-53 -57H-37"); piv = [0, -148]; wind = 24; follow = 95; Sl = [58, -68]; lean = 3; }
    else { ln(body, legD); mv = part(W); ln(mv, smooth([[-12, -150], [2, -126], [17, -112]])); ln(mv, smooth([[12, -150], [21, -124], [24, -101]])); ln(mv, "M13 -120L48 -16Q50 -11 56 -11H64"); piv = [0, -148]; wind = 20; follow = 30; Sl = [70, -5]; lean = 7; }
  
    /* the ball's flight: start, arc and end; a trail that draws behind it and runs out after it lands */
    const yMin = T + H * (w0 ? (w1 ? 0.31 : 0.27) : 0.12);
    const S = fan ? [X(-26), base - 14 * s] : [ox + dir * s * Sl[0], base + s * (Sl[1] + jyPeak)], R0 = [X(430), base - 60 * s];
    const E = kind === "cricket" ? [X(c.rnd(296, 372)), sy0 + standH * 0.5] : [tgx + dir * s * El[0], base + s * El[1]];
    const C = [(S[0] + E[0]) / 2, Math.max(yMin, Math.min(S[1], E[1]) - lift)];
    const trD = `M${f(S[0])} ${f(S[1])}Q${f(C[0])} ${f(C[1])} ${f(E[0])} ${f(E[1])}`;
    const trails = [[c2, 1.6, "translate(2 2)"], [hi, 2, ""]].map(([col, w, tf]) => c.el("path", { d: trD, stroke: col, "stroke-width": w, pathLength: 100, "stroke-dasharray": "0 300", transform: tf }, trailG));
    const bl = ball(ballG);
    const flash = () => { for (let i = 0; i < 2; i++) { const r0 = c.el("circle", { cx: f(E[0]), cy: f(E[1]), r: 3, fill: "none", stroke: i ? c3 : hi, "stroke-width": 1.8 }, fx);
      r0.animate([{ r: 3, opacity: 0.95 }, { r: (26 + i * 16) * s, opacity: 0 }], { duration: 900 + i * 300, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); } };
    const PER = 4400; let hit = false;
    c.frame((t) => {
      const tt = t - 3000, ph = !c.loop ? 0.5 : tt < 0 ? 0 : (tt % PER) / PER;
      const u = clamp((ph - 0.24) / 0.38), ce = ph > 0.62 && ph < 0.9 ? Math.sin((ph - 0.62) / 0.28 * Math.PI) : 0;
      const sw = ph < 0.18 ? -Math.sin(ph / 0.18 * Math.PI / 2) : ph < 0.26 ? -1 + 2 * (ph - 0.18) / 0.08 : ph < 0.7 ? 1 : 1 - (ph - 0.7) / 0.3;
      const jy = jyPeak * Math.sin(Math.PI * clamp((ph - 0.06) / 0.36)) - (fan ? ce * 12 * Math.abs(Math.sin(t / 130)) : 0);
      W.setAttribute("transform", `translate(0 ${f(jy)}) rotate(${f(lean + Math.sin(t / 1500) * (fan ? 2.5 : 0.8))})`);
      if (mv) mv.setAttribute("transform", `rotate(${f(sw < 0 ? -sw * wind : -sw * follow)} ${piv[0]} ${piv[1]})`);
      rows.forEach((p, i) => p.setAttribute("d", rowD(i, t, ce)));
      netG.setAttribute("transform", `skewX(${f(ce * Math.sin(t / 70) * 5)})`);
      let bx = S[0], by = S[1], op = 1, sc = 1;
      if (ph < 0.24) { const q = ph / 0.24;
        if (fan) op = 0;
        else if (kind === "cricket") { bx = R0[0] + (S[0] - R0[0]) * q; by = R0[1] + (S[1] - R0[1]) * q; }
        else { by = S[1] + s * (jy - jyPeak); op = clamp(ph / 0.05); } }
      else { const v = 1 - u; bx = v * v * S[0] + 2 * v * u * C[0] + u * u * E[0]; by = v * v * S[1] + 2 * v * u * C[1] + u * u * E[1];
        if (kind === "basket") by += clamp((ph - 0.62) / 0.2) * 70 * s;
        op = 1 - clamp((ph - (kind === "basket" ? 0.68 : 0.82)) / 0.12); sc = 1 - u * shrink; }
      bl.setAttribute("transform", `translate(${f(bx)} ${f(by)}) rotate(${f((t * 0.4 * dir) % 360)}) scale(${(br * s * sc).toFixed(3)})`);
      bl.setAttribute("opacity", op.toFixed(2));
      const head = u * 100, tail = clamp((ph - 0.62) / 0.2) * 100;
      trails.forEach((p) => { p.setAttribute("stroke-dasharray", `${f(Math.max(0, head - tail))} 300`); p.setAttribute("stroke-dashoffset", f(-tail)); });
      if (c.loop) { if (ph >= 0.62 && !hit) { hit = true; flash(); } else if (ph < 0.2) hit = false; }
    }, 30);
  
    /* camera flashes in the crowd */
    if (c.still) [[70, 0.3], [250, 0.62]].forEach(([x, q]) => c.el("path", { d: starD(X(x), sy0 + standH * q, 5.5), fill: paper }, fx));
    c.after(3200, () => c.every(1100, () => { const e = c.el("path", { d: starD(c.rnd(10, 390), c.rnd(sy0 + 8, gy - 16), c.rnd(4, 7)), fill: paper }, fx);
      e.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], { duration: 700, fill: "forwards" }).onfinish = () => e.remove(); }));
  
    /* one small thing of theirs by the touchline */
    const own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure|ball|football|soccer|basketball)$/.test(id)) : null;
    if (own) { const sz = Math.min(44, H * 0.1); prop(c, fx, own, X(34), B - sz * 0.62, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
  
    /* their words: the club in script across the sky (no words: a string of bunting instead), a line under it, a line on the grass */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(50, H * 0.1), wy = T + H * 0.13;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    else { const bn = c.el("g", {}, wordsG), y0 = T + H * 0.04, sag = H * 0.035, cols = [c1, c3, c2, sunC];
      c.draw(c.el("path", { d: `M${f(X0)} ${f(y0)}Q200 ${f(y0 + sag * 2)} ${f(X1)} ${f(y0)}`, fill: "none", stroke: ink, "stroke-width": 1.2 }, bn), 1200, 600);
      for (let i = 1; i < 12; i++) { const u = i / 12, v = 1 - u, x = v * v * X0 + 2 * v * u * 200 + u * u * X1, y = y0 + 4 * sag * u * v;
        c.fade(c.el("path", { d: `M${f(x - 8)} ${f(y)}L${f(x + 8)} ${f(y)}L${f(x)} ${f(y + 17)}Z`, fill: cols[i % 4] }, bn), 500, 900 + i * 90); }
      if (c.loop) bn.animate([{ transform: "translateY(0px) skewX(0deg)" }, { transform: `translateY(2.5px) skewX(${1.2 * dir}deg)` }], { duration: 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    if (w1) label(c, wordsG, w1, 200, T + H * 0.24, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(262), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 200 }); if (t) t.setAttribute("stroke", pitchC); }
  };

  // gym — a training hall mid-rep, flat colour with running lines: a lifter pulling or pressing a loaded bar in the rack, a kendoka cutting with a shinai, a fighter working a heavy bag, or two grapplers tied up on the mat (chosen from their words), under a window with sun or moon, a beam and a hanging lamp; their lift or art written in script above
  TEMPLATES.gym = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const guess = c.pick(["lift", "lift", "lift", "bag", "kendo", "grapple"]), coin = c.rnd(0, 1) < 0.5, day = c.rnd(0, 1) < 0.5, hair = c.int(0, 2), pr = c.int(1, 3);
    const kind = /kendo|iaido|fenc|sword|shinai|kenjutsu|剑道|剣道/.test(said) ? "kendo" : /wrestl|grappl|bjj|jiu|judo|sumo|sambo|摔跤|柔/.test(said) ? "grapple"
      : /box|muay|karate|taekwondo|kick|mma|kung|martial|spar|fight|拳|武|空手/.test(said) ? "bag" : /lift|dead|squat|bench|barbell|bodybuild|gym|strength|weights?|press|fitness|work\s?out|健身|举/.test(said) ? "lift" : guess;
    const press = /press|bodybuild|olympic|snatch|clean|jerk|overhead/.test(said) ? true : /dead|powerlift|pull/.test(said) ? false : coin;
    const num = +(said.match(/\d{2,4}/) || [0])[0], plates = num ? Math.max(1, Math.min(4, Math.round(num / (/kg/.test(said) ? 50 : 110)))) : pr;
    const belt = /judo|bjj|jiu|karate|taekwondo|柔|空手/.test(said);
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    const floorH = H * (tall ? 0.24 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.32;
    const tallest = kind === "lift" && press ? 246 : kind === "kendo" ? 252 : 202;
    const s = Math.min(H * (c.node ? 0.7 : w0 ? 0.54 : 0.6) / tallest, 1.5), lw = (c.node ? 3.6 : 2.2) / s;
    const ox = X(kind === "lift" ? 200 : 200 - (kind === "kendo" ? 50 : kind === "bag" ? 26 : 59) * s);
    const back = c.el("g"), floorG = c.el("g"), gearG = c.el("g", { fill: "none", "stroke-linecap": "round" }), figG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    const P = (p) => f(p[0]) + " " + f(p[1]), poly = (a) => "M" + a.map(P).join("L"), sm = (x) => x * x * (3 - 2 * x), lp = (a, b, p) => a + (b - a) * p;
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const joint = (a, b, L, px, py) => { const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, L * L - d * d / 4)); let nx = -dy / d, ny = dx / d; if (nx * px + ny * py < 0) { nx = -nx; ny = -ny; } return [(a[0] + b[0]) / 2 + nx * h, (a[1] + b[1]) / 2 + ny * h]; };
    const limb = (a, b, L, px, py) => poly([a, joint(a, b, L, px, py), b]);
    const gp = (x, y) => [ox + dir * s * x, baseY + s * y], ease = "cubic-bezier(.2,.8,.2,1)";
    const hit = (x, y, col, r) => { if (!c.loop) return; const e = c.el("circle", { cx: f(x), cy: f(y), r: 3, fill: "none", stroke: col, "stroke-width": 1.6 }, fx); e.animate([{ r: 3, opacity: 0.9 }, { r: r || 26, opacity: 0 }], { duration: 700, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); };
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the hall: a window with the sun or the moon in it, light falling across the floor, a beam and a hanging lamp */
    const beamY = T + H * (w0 ? 0.265 : 0.07), wallC = mix(bg, c1, 0.5);
    if (!c.node) {
      const wx = X(318), wt = beamY + H * 0.07, wb = gy - H * 0.12, ww = Math.min(124, H * 0.29), hw = ww / 2, wcy = (wt + wb) / 2, round = kind === "kendo", wr = Math.min(hw, (wb - wt) / 2);
      const wd = round ? circ(wx, wcy, wr) + "Z" : `M${f(wx - hw)} ${f(wt)}h${f(ww)}V${f(wb)}h${f(-ww)}Z`, cid = c.uid + "gw", sky = day ? mix(bg, c3, 0.28) : mix(bg, c1, 0.34);
      c.el("path", { d: wd }, c.el("clipPath", { id: cid }, c.el("defs", {}, back)));
      const shaft = c.el("path", { d: `M${f(wx - hw * 0.9)} ${f(round ? wcy + wr * 0.7 : wb)}L${f(wx + hw * 0.9)} ${f(round ? wcy + wr * 0.7 : wb)}L${f(200 + 80 * s)} ${f(baseY + floorH * 0.25)}L${f(200 - 110 * s)} ${f(baseY + floorH * 0.25)}Z`, fill: light ? c3 : paper, opacity: 0.1 }, back);
      c.fade(shaft, 1200, 900, light ? 0.16 : day ? 0.1 : 0.06);
      if (c.loop) c.after(2400, () => shaft.animate([{ opacity: light ? 0.16 : day ? 0.1 : 0.06 }, { opacity: 0.03 }], { duration: 4200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
      const win = c.el("g", {}, back), glass = c.el("g", { "clip-path": `url(#${cid})` }, win);
      c.el("path", { d: wd, fill: sky }, glass);
      const bx = wx - dir * hw * 0.25, by = round ? wcy - wr * 0.15 : wt + (wb - wt) * 0.34, br = (round ? wr : hw) * 0.36, og = c.el("g", {}, glass);
      c.el("circle", { cx: f(bx), cy: f(by), r: f(br), fill: day ? sunC : paper }, og);
      if (!day) { c.el("circle", { cx: f(bx + dir * br * 0.45), cy: f(by - br * 0.25), r: f(br * 0.9), fill: sky }, og);
        for (let i = 0; i < 5; i++) { const st = c.el("circle", { cx: f(wx + c.rnd(-0.8, 0.8) * hw), cy: f(c.rnd(wt + 8, wb - 20)), r: f(c.rnd(0.9, 1.7)), fill: paper }, glass);
          if (c.loop) st.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: c.rnd(1400, 2800), delay: -c.rnd(0, 2000), direction: "alternate", iterations: Infinity }); } }
      else { const cl = c.el("path", { d: `M${f(wx - hw * 0.5)} ${f(by + br * 1.7)}q${f(hw * 0.15)} ${f(-hw * 0.24)} ${f(hw * 0.3)} 0q${f(hw * 0.16)} ${f(-hw * 0.3)} ${f(hw * 0.32)} 0q${f(hw * 0.14)} ${f(-hw * 0.2)} ${f(hw * 0.28)} 0Z`, fill: paper, opacity: 0.85 }, glass);
        if (c.loop) cl.animate([{ transform: `translateX(${-14 * dir}px)` }, { transform: `translateX(${16 * dir}px)` }], { duration: 11000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      if (c.loop) og.animate([{ transform: "translateY(5px)" }, { transform: "translateY(-5px)" }], { duration: 9000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      if (round) c.draw(c.el("path", { d: smooth([[wx - dir * wr, wcy + wr * 0.5], [wx - dir * wr * 0.3, wcy + wr * 0.2], [wx + dir * wr * 0.3, wcy + wr * 0.35], [wx + dir * wr, wcy - wr * 0.1]]), fill: "none", stroke: c1, "stroke-width": 2.4, "stroke-linecap": "round" }, glass), 1200, 1200);
      c.draw(c.el("path", { d: round ? `M${f(wx)} ${f(wcy - wr)}V${f(wcy + wr)}M${f(wx - wr)} ${f(wcy)}H${f(wx + wr)}` : `M${f(wx - hw / 3)} ${f(wt)}V${f(wb)}M${f(wx + hw / 3)} ${f(wt)}V${f(wb)}M${f(wx - hw)} ${f(wcy)}H${f(wx + hw)}`, fill: "none", stroke: ink, "stroke-width": 1.2, opacity: 0.8 }, win), 1000, 900);
      c.draw(c.el("path", { d: wd, fill: "none", stroke: ink, "stroke-width": 2.2, "stroke-linejoin": "round" }, win), 1300, 500);
      c.draw(c.el("path", { d: wd, fill: "none", stroke: c3, "stroke-width": 1.4, transform: "translate(3 -2.4)", opacity: 0.9 }, win), 1300, 700);
      c.fade(glass, 900, 300);
      const lx = X(58), ly = beamY + 7 + H * 0.09, lamp = c.el("g", {}, back);
      if (!day) c.el("path", { d: `M${f(lx - 12)} ${f(ly + 11)}h24L${f(lx + 74)} ${f(gy + floorH * 0.5)}h-148Z`, fill: paper, opacity: 0.08 }, lamp);
      c.el("path", { d: `M${f(lx)} ${f(beamY + 4)}V${f(ly)}`, stroke: ink, "stroke-width": 1.2, fill: "none" }, lamp);
      c.el("circle", { cx: f(lx), cy: f(ly + 11), r: 4.2, fill: day ? paper : sunC }, lamp);
      c.el("path", { d: `M${f(lx - 14)} ${f(ly + 11)}L${f(lx - 6)} ${f(ly)}h12L${f(lx + 14)} ${f(ly + 11)}Z`, fill: c1 }, lamp);
      lamp.style.transformBox = "view-box"; lamp.style.transformOrigin = `${f(lx)}px ${f(beamY + 4)}px`;
      c.fade(lamp, 800, 500);
      if (c.loop) lamp.animate([{ transform: "rotate(-1.6deg)" }, { transform: "rotate(1.6deg)" }], { duration: 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      const bm = c.el("g", {}, back);
      c.el("rect", { x: f(X0), y: f(beamY), width: f(X1 - X0), height: 7, fill: wallC }, bm);
      c.el("path", { d: `M${f(X0)} ${f(beamY + 9.5)}H${f(X1)}`, stroke: c3, "stroke-width": 1.2, fill: "none" }, bm);
      if (!c.still) bm.animate([{ transform: `translateX(${-420 * dir}px)` }, { transform: "translateX(0)" }], { duration: 1100, delay: 100, fill: "both", easing: ease });
    }
  
    /* the floor: boards for the dojo, a platform under the bar, a mat with its ring for the fighters */
    const floorC = mix(bg, c1, 0.3), fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fl);
    if (kind === "kendo") { let bd = ""; for (let i = -7; i <= 7; i++) { const x = 200 + i * 46; bd += `M${f(x)} ${f(gy)}L${f(200 + (x - 200) * 1.9)} ${f(B + 6)}`; }
      c.el("path", { d: bd, fill: "none", stroke: mix(floorC, ink, 0.2), "stroke-width": 1 }, fl); }
    else if (kind === "lift") { const py = gy + floorH * 0.1;
      c.el("path", { d: `M${f(200 - 128 * s)} ${f(py)}H${f(200 + 128 * s)}L${f(200 + 156 * s)} ${f(B + 6)}H${f(200 - 156 * s)}Z`, fill: mix(floorC, ink, 0.12) }, fl);
      c.el("path", { d: `M${f(200 - 56 * s)} ${f(py)}H${f(200 + 56 * s)}L${f(200 + 68 * s)} ${f(B + 6)}H${f(200 - 68 * s)}Z`, fill: mix(floorC, c3, 0.3) }, fl); }
    else { const mrx = Math.min(196, 150 * s), mry = floorH * 0.3;
      c.el("ellipse", { cx: 200, cy: f(baseY + 2), rx: f(mrx), ry: f(mry), fill: mix(floorC, c2, 0.3) }, fl);
      const ring = c.el("ellipse", { cx: 200, cy: f(baseY + 2), rx: f(mrx * 0.86), ry: f(mry * 0.8), fill: "none", stroke: hi, "stroke-width": 1.8, "stroke-dasharray": "2 7", "stroke-linecap": "round" }, fl);
      if (c.loop) ring.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -72 }], { duration: 9000, iterations: Infinity }); }
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    c.el("ellipse", { cx: 200, cy: f(baseY + 2), rx: f(72 * s), ry: f(floorH * 0.085), fill: mix(floorC, "#000000", 0.22) }, fl);
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* the figure rig: one line with two colour lines riding beside it, flat prints of colour underneath; limbs are rebuilt every frame */
    const G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG);
    const rig = (par, tf) => { const W = c.el("g", {}, c.el("g", tf ? { transform: tf } : {}, par)); W._b = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, W); return W; };
    const part = (par, cols) => { const g = c.el("g", {}, par), cs = cols || [c2, c3, ink]; g._L = [[cs[0], 1.8, -1.3, 0.85], [cs[1], -1.5, 1.5, 0.85], [cs[2], 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 900 + di * 110 + (2 - i) * 90); }); di++; };
    const dyn = (pt) => { const ps = pt._L.map((L, i) => { const p = c.el("path", { d: "M0 0" }, L); c.draw(p, 900, 900 + di * 110 + (2 - i) * 90); return p; }); di++; return (d) => ps.forEach((p) => p.setAttribute("d", d)); };
    const flat = (par, col, d, at) => { const p = c.el("path", { d: d || "M0 0", fill: col, stroke: "none", opacity: 0.92 }, par); c.fade(p, 900, at || 1300, 0.92); return p; };
    const movers = [];
  
    if (kind === "lift") {
      /* the lifter, facing us in the rack: a deadlift from the floor to lockout, or a press from the shoulders to overhead */
      if (!c.node) { const rh = press ? 236 : 196, rk = c.el("g", {}, G);
        c.el("path", { d: `M-50 0V${-rh}H50V0M-64 0H-36M36 0H64M-50 ${-rh + 26}H50`, stroke: wallC, "stroke-width": f(6 / s) }, rk);
        c.el("path", { d: `M-50 -10V${-rh + 32}M50 -10V${-rh + 32}`, stroke: bg, "stroke-width": f(1.8 / s), "stroke-dasharray": "0 9" }, rk);
        c.el("path", { d: "M-50 -150h-10v-7M50 -150h10v-7", stroke: c3, "stroke-width": f(3 / s) }, rk);
        c.fade(rk, 900, 500); }
      const W = rig(G), b = part(W), tF = flat(W._b, c1), legs = [dyn(b), dyn(b)], tor = dyn(b), hd = dyn(b), arms = [dyn(b), dyn(b)], bar = c.el("g", {}, G);
      c.draw(c.el("path", { d: "M-106 0H106", stroke: ink, "stroke-width": f(lw * 1.25) }, bar), 900, 1700);
      for (let sd = -1; sd <= 1; sd += 2) { for (let i = 0; i < plates; i++) { const h = 58 - i * 7, x = sd * (67 + i * 8.5);
          c.fade(c.el("rect", { x: f(x - 3.4), y: f(-h / 2), width: 6.8, height: f(h), rx: 2.6, fill: [c1, sunC, c2, c3][i], stroke: ink, "stroke-width": f(lw * 0.55) }, bar), 500, 1900 + i * 140); }
        c.draw(c.el("path", { d: `M${sd * 60} -4.5v9`, stroke: c3, "stroke-width": f(lw * 1.6) }, bar), 400, 2000); }
      const per = 5600; let was = 1;
      movers.push((t) => { let p = 1; if (c.loop) { const u = (Math.max(0, t - 1500) / per + 0.42) % 1; p = u < 0.2 ? 0 : u < 0.42 ? sm((u - 0.2) / 0.22) : u < 0.72 ? 1 : 1 - sm((u - 0.72) / 0.28); }
        const br = c.loop ? Math.sin(t / 600) * 0.8 : 0, dip = Math.sin(p * Math.PI) * 5, sy = (press ? -151 + dip * 0.6 : lp(-95, -152, p)) + br, hy = press ? -92 + dip : lp(-58, -92, p), kx = press ? 22 + dip : lp(35, 22, p);
        const hx = press ? 34 : 27, hY = press ? lp(-146, -214, p) : lp(-29, -86, p) + br, hc = sy - 21;
        [-1, 1].forEach((sd, i) => { legs[i](poly([[sd * 32, 0], [sd * 21, 0], [sd * kx, hy * 0.52], [sd * 10, hy]])); arms[i](limb([sd * 21, sy + 2], [sd * hx, hY], 32, sd, 0.9)); });
        const td = poly([[-21, sy], [21, sy], [12, hy], [-12, hy]]) + "Z"; tor(td); tF.setAttribute("d", td);
        hd(circ(0, hc, 13) + (hair === 1 ? circ(0, hc - 17, 5) : hair === 2 ? `M9 ${f(hc - 10)}Q25 ${f(hc - 6)} 20 ${f(hc + 13)}` : `M-12 ${f(hc - 5)}Q0 ${f(hc - 15)} 12 ${f(hc - 5)}`));
        bar.setAttribute("transform", `translate(0 ${f(hY)}) rotate(${f(c.loop ? Math.sin(t / 380) * 0.5 * p : 0)})`);
        if (!press && was > 0.03 && p <= 0.03) { hit(...gp(-80, -2), c3, 22); hit(...gp(80, -2), c3, 22); }
        if (press && was < 0.97 && p >= 0.97) hit(...gp(0, -214), hi, 30);
        was = p; });
    } else if (kind === "kendo") {
      /* the kendoka: hakama, do and men; the shinai goes up over the head and comes down in one cut */
      const pose = (q) => { const ph = (78 - 82 * q) * Math.PI / 180, th = (135 - 127 * q) * Math.PI / 180; return [[6 + 36 * Math.cos(ph), -146 - 36 * Math.sin(ph)], [Math.cos(th), -Math.sin(th)]]; };
      const arcD = (r) => { const a = []; for (let i = 0; i <= 12; i++) { const [h, u] = pose(i / 12); a.push([h[0] + u[0] * r + 7 * i / 12, h[1] + u[1] * r]); } return smooth(a); };
      const sw = c.el("g", { opacity: c.loop ? 0 : 0.85 }, G);
      c.el("path", { d: arcD(96), stroke: hi, "stroke-width": f(lw) }, sw); c.el("path", { d: arcD(78), stroke: c3, "stroke-width": f(lw * 0.7) }, sw);
      if (!c.loop) c.fade(sw, 700, 2400, 0.85);
      const W = rig(G), b = part(W);
      flat(W._b, c1, "M-12 -96H14L31 -6H-35Z"); flat(W._b, sunC, "M-13 -146Q0 -152 13 -146L15 -96H-12Z", 1450);
      ln(b, "M-12 -96H14L31 -6H-35Z"); ln(b, "M-37 0H-21M15 0H35"); ln(b, "M-12 -96L-13 -146Q0 -152 13 -146L15 -96");
      ln(b, "M-3 -94L-10 -8M6 -94L11 -8M-10 -96v13h9v-13M3 -96v13h9v-13", true);
      ln(b, circ(3, -166, 14)); ln(b, "M-9 -158Q-20 -153 -23 -142M12 -155Q19 -151 21 -144"); ln(b, "M7 -173H16M6 -167H17M7 -161H16M11.5 -178V-155", true);
      const a1 = dyn(b), a2 = dyn(b), blade = dyn(part(W, [c3, c2, ink]));
      const dot = (r, col) => { const e = c.el("circle", { r, fill: col, stroke: ink, "stroke-width": f(lw * 0.6) }, W); c.fade(e, 500, 2200); return e; }, k1 = dot(5, c1), k2 = dot(5, c1), ts = dot(3.4, hi);
      const at = (e, p) => { e.setAttribute("cx", f(p[0])); e.setAttribute("cy", f(p[1])); }, per = 4400; let was = 1;
      movers.push((t) => { let q = 1; if (c.loop) { const u = (Math.max(0, t - 1700) / per + 0.5) % 1; q = u < 0.44 ? 0 : u < 0.5 ? Math.pow((u - 0.44) / 0.06, 2) : u < 0.72 ? 1 : 1 - sm((u - 0.72) / 0.28);
          sw.setAttribute("opacity", f(u >= 0.47 && u < 0.75 ? 1 - (u - 0.47) / 0.28 : 0)); }
        const [h, u2] = pose(q), wob = c.loop ? Math.sin(t / 500) * 1.2 * (1 - q) : 0, h1 = [h[0], h[1] + wob], h2 = [h1[0] + u2[0] * 14, h1[1] + u2[1] * 14], tip = [h1[0] + u2[0] * 96, h1[1] + u2[1] * 96];
        a1(limb([8, -145], h2, 23, 0.2, 1)); a2(limb([-3, -144], h1, 22, 0.2, 1));
        blade(poly([[h1[0] - u2[0] * 9, h1[1] - u2[1] * 9], tip])); at(k1, h1); at(k2, h2); at(ts, [h1[0] + u2[0] * 20, h1[1] + u2[1] * 20]);
        W.setAttribute("transform", `translate(${f(q * 7)} 0)`);
        if (was < 0.98 && q >= 0.98) hit(...gp(7 + tip[0], tip[1]), hi, 28);
        was = q; });
    } else {
      /* a fighter in stance, side on; used for the one at the bag and for both grapplers */
      const fighter = (tf, cols, cr, fillC, hr, glove) => {
        const W = rig(G, tf), b = part(W, cols), hip = [-2, -88 + 22 * cr], sh = [6 + 14 * cr, -146 + 36 * cr], x = 13 + 20 * cr, y = -167 + 40 * cr, r = 13, fB = [-24 - 6 * cr, 0], fF = [22 + 6 * cr, 0];
        const kB = joint(hip, fB, 47, 1, -0.2), kF = joint(hip, fF, 47, 1, -0.2), mid = (a, k, dx) => [hip[0] + (a[0] - hip[0]) * k + dx, hip[1] + (a[1] - hip[1]) * k];
        flat(W._b, fillC, poly([[hip[0] - 11, hip[1] - 9], [hip[0] + 12, hip[1] - 9], mid(kF, 0.62, 7), mid(kF, 0.55, -6), [hip[0], hip[1] + 10], mid(kB, 0.62, 6), mid(kB, 0.62, -8)]) + "Z");
        ln(b, poly([hip, kB, fB, [fB[0] + 15, 0]])); ln(b, poly([hip, kF, fF, [fF[0] + 15, 0]]));
        ln(b, smooth([[hip[0] - 9, hip[1] - 4], [(hip[0] + sh[0]) / 2 - 13, (hip[1] + sh[1]) / 2], [sh[0] - 8, sh[1] + 1]]));
        ln(b, smooth([[hip[0] + 11, hip[1] - 4], [(hip[0] + sh[0]) / 2 + 12, (hip[1] + sh[1]) / 2], [sh[0] + 8, sh[1] + 4]]));
        ln(b, circ(x, y, r));
        ln(b, hr === 2 ? `M${f(x + r * 0.4)} ${f(y - r)}Q${f(x - r * 1.6)} ${f(y - r * 0.9)} ${f(x - r * 1.25)} ${f(y + r * 1.5)}` : `M${f(x - r)} ${f(y - 1)}Q${f(x - r * 0.9)} ${f(y - r * 1.3)} ${f(x + r * 0.55)} ${f(y - r * 0.95)}`);
        if (hr === 1) ln(b, circ(x - r * 1.05, y - r * 0.8, r * 0.42));
        if (belt) c.draw(c.el("path", { d: `M${f(hip[0] - 10)} ${f(hip[1] - 8)}H${f(hip[0] + 12)}M${f(hip[0] + 4)} ${f(hip[1] - 8)}l-3 13M${f(hip[0] + 4)} ${f(hip[1] - 8)}l7 11`, stroke: hi, "stroke-width": f(lw * 1.3) }, W), 600, 2200);
        const aR = dyn(b), aL = dyn(b), gl = [0, 1].map(() => { const e = c.el("circle", { r: glove ? 7 : 4.5, fill: glove ? hi : bg, stroke: cols[2], "stroke-width": f(lw * 0.6) }, W); c.fade(e, 500, 2200); return e; });
        return { W, sh, set: (lead, rear) => { aR(limb([sh[0] - 4, sh[1] + 4], rear, 25, -0.2, 1)); aL(limb([sh[0] + 4, sh[1] + 4], lead, 25, -0.2, 1)); [rear, lead].forEach((p, i) => { gl[i].setAttribute("cx", f(p[0])); gl[i].setAttribute("cy", f(p[1])); }); } };
      };
      if (kind === "bag") {
        /* jab, cross: the heavy bag hangs from the beam and swings away from every hit */
        const glove = !/karate|taekwondo|kung|武|空手/.test(said), A = fighter("", [c2, c3, ink], 0.12, c1, hair, glove), sh = A.sh;
        const bxg = gp(sh[0] + 76, 0)[0], piv = c.node ? T + 14 : beamY + 7, top = baseY - 208 * s, bot = baseY - 84 * s, bw = 17 * s, bag = c.el("g", {}, gearG);
        c.el("path", { d: `M${f(bxg)} ${f(piv)}V${f(top)}`, stroke: ink, "stroke-width": 1.6, "stroke-dasharray": "3 4" }, bag);
        c.el("rect", { x: f(bxg - bw), y: f(top), width: f(bw * 2), height: f(bot - top), rx: f(bw * 0.7), fill: c1 }, bag);
        c.el("path", { d: `M${f(bxg - bw)} ${f(top + (bot - top) * 0.2)}h${f(bw * 2)}M${f(bxg - bw)} ${f(bot - (bot - top) * 0.2)}h${f(bw * 2)}`, stroke: c3, "stroke-width": c.node ? 3 : 2 }, bag);
        c.el("rect", { x: f(bxg - bw), y: f(top), width: f(bw * 2), height: f(bot - top), rx: f(bw * 0.7), stroke: ink, "stroke-width": c.node ? 3.2 : 1.8 }, bag);
        c.fade(bag, 800, 600);
        const per = 1900, pulse = (u, a, m, z) => (u < a || u > z ? 0 : u < m ? sm((u - a) / (m - a)) : 1 - sm((u - m) / (z - m))); let hitT = -99999, amp = 0, pj = 0, pc = 0;
        movers.push((t) => { let j = 1, x = 0, ang = -dir * 4;
          if (c.loop) { const u = (Math.max(0, t - 2400) % per) / per; j = pulse(u, 0.04, 0.11, 0.26); x = pulse(u, 0.34, 0.43, 0.62);
            if (j >= 0.9 && pj < 0.9) { hitT = t; amp = 4; hit(...gp(sh[0] + 59, sh[1] - 2), hi, 22); }
            if (x >= 0.9 && pc < 0.9) { hitT = t; amp = 7; hit(...gp(sh[0] + 59, sh[1] - 2), c3, 32); }
            pj = j; pc = x; const e = t - hitT; ang = -dir * amp * Math.exp(-e / 800) * Math.sin(e / 150); }
          A.set([sh[0] + 24 + 28 * j, sh[1] - 6 + 4 * j], [sh[0] + 15 + 37 * x, sh[1] - 12 + 10 * x]);
          A.W.setAttribute("transform", `translate(${f(x * 5)} ${f(c.loop ? Math.abs(Math.sin(t / 300)) * -2.2 : 0)})`);
          bag.setAttribute("transform", `rotate(${f(ang)} ${f(bxg)} ${f(piv)})`); });
        if (!c.loop && !c.node) sparkle(c, fx, gp(sh[0] + 60, 0)[0], gp(0, sh[1] - 4)[1], 8, hi);
      } else {
        /* two grapplers tied up, hand-fighting, circling on the mat */
        const A = fighter("", [c2, c3, ink], 0.55, c1, hair), Bf = fighter("translate(118 0) scale(-1 1)", [c1, c3, c2], 0.62, sunC, (hair + 1) % 3), q = c.rnd(0, TAU);
        movers.push((t) => { const tt = c.loop ? t : 0, sx = Math.sin(tt / 1100 + q) * 5, push = Math.pow(Math.max(0, Math.sin(tt / 1700)), 6) * 7;
          [A, Bf].forEach((F, i) => { const k = tt / 420 + i * 2.1, sh = F.sh;
            F.set([sh[0] + 43 + Math.sin(k) * 4, sh[1] - 6 + Math.cos(k * 1.3) * 5], [sh[0] + 33 + Math.cos(k) * 4, sh[1] + 16 + Math.sin(k * 0.9) * 4]);
            F.W.setAttribute("transform", `translate(${f((i ? -1 : 1) * (sx + push))} ${f(c.loop ? Math.sin(tt / 330 + i) * 1.6 : 0)})`); }); });
      }
    }
    c.frame((t) => movers.forEach((m) => m(t)), 30);
  
    if (c.node) return;
    /* chalk and light in the air, one small thing of theirs by the wall */
    for (let i = 0; i < 3; i++) sparkle(c, fx, X(c.rnd(26, 150)), c.rnd(beamY + H * 0.2, gy - H * 0.16), c.rnd(3.5, 6), [c3, ink, c2][i]);
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(figure|knot|dumbbell|barbell)$/.test(id)) : null;
    if (extra) { const sz = Math.min(46, H * 0.1); prop(c, fx, extra, X(34), gy - sz * 0.46, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
  
    /* their words: the lift or the art in script over the beam (ONE text, written once; its colour lines are <use> echoes of that same text, so the word exists only once), a line beneath it, a line on the floor */
    if (w0) c.after(1400, () => {
      const id = c.uid + "w0", cap = Math.min(50, H * 0.1), wy = T + H * 0.125;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.225, { size: 11.5, fill: ink, opacity: 0.95, delay: 2600, maxW: 260 });
    if (w2) { const t = label(c, wordsG, w2, X(96), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 172 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // ride — someone out riding, side-on and moving: a cyclist pedalling, a motorbike, a skater mid-ollie, a car or a race car (chosen from their words) on a road streaming past hills, a city or a coast under sun or moon; their words written in the sky and on the road
  TEMPLATES.ride = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : hi, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12, W = X1 - X0;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase(), guess = c.pick(["bike", "moto", "skate", "car", "bike"]);
    const kind = /\bf1\b|formula|rac(e|ing)\b|grand prix|kart|circuit|赛车/.test(said) ? "racer" : /motor(bike|cycle)|moto\b|motogp|vespa|scooter|ducati|摩托/.test(said) ? "moto"
      : /skat|longboard|\bboard|ollie|滑板/.test(said) ? "skate" : /cycl|bike|v[eé]lo|fixie|gravel|peloton|骑行|自行车|单车/.test(said) ? "bike" : /driv|\bcars?\b|road ?trip|roadster|开车|自驾/.test(said) ? "car" : guess;
    const tod = c.int(0, 2), hair = c.int(0, 2), bag = /work|commut|taf|office/.test(said) || c.rnd(0, 1) < 0.4;
    const spot = c.pick(["hills", "city", "coast", "hills"]), place = kind === "skate" && spot === "hills" ? "city" : /work|commut|taf|city|town|urban/.test(said) ? "city" : spot;
    const motor = kind === "moto" || kind === "car" || kind === "racer";
    const km = { bike: 1, moto: 1.05, skate: 1, car: 1.25, racer: 1.35 }[kind], wid = { bike: 170, moto: 176, skate: 122, car: 192, racer: 208 }[kind], kh = { bike: 152, moto: 134, skate: 150, car: 90, racer: 66 }[kind];
    const roadH = H * (c.node ? 0.2 : tall ? 0.22 : 0.2), gy = B - roadH, baseY = gy + roadH * 0.42, v = 0.115;
    const s = Math.min((c.node ? 1.7 : Math.min(H * 0.42 / 150, 1.3)) * km, (c.node ? 350 : W * 0.76) / wid), ox = X(c.node ? 200 : 192), lw = (c.node ? 3.6 : 2.2) / s;
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    const back = c.el("g"), farG = c.el("g"), nearG = c.el("g"), roadG = c.el("g"), streakG = c.el("g", { fill: "none", "stroke-linecap": "round" }), figG = c.el("g"), fx = c.el("g"), wordsG = c.el("g");
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const ease = "cubic-bezier(.2,.8,.2,1)";
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(W), height: f(H + 8), fill: bg }, back);
  
    /* the sky: a high sun, a low big sun, or a moon with stars */
    const sx = c.node ? 200 : X(c.rnd(258, 330)), sr = c.node ? H * 0.3 : H * (tod === 1 ? 0.15 : 0.08), sy = c.node ? gy - H * 0.3 : tod === 1 ? gy - H * 0.07 : gy - H * (w0 ? 0.32 : 0.42), sunG = c.el("g", {}, back);
    if (tod === 2) { c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr), fill: paper }, sunG); c.el("circle", { cx: f(sx + dir * sr * 0.42), cy: f(sy - sr * 0.2), r: f(sr * 0.9), fill: bg }, sunG); }
    else { c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr), fill: sunC }, sunG);
      if (tod === 1 || c.node) c.draw(c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr - 7), fill: "none", stroke: c3, "stroke-width": 1.5, opacity: 0.9 }, sunG), 1500, 900);
      else { const ring = c.el("circle", { cx: f(sx), cy: f(sy), r: f(sr + 8), fill: "none", stroke: sunC, "stroke-width": 2, "stroke-dasharray": "2 8", "stroke-linecap": "round" }, sunG);
        ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
        if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 40000, iterations: Infinity }); } }
    sunG.style.transformBox = "view-box"; sunG.style.transformOrigin = `${f(sx)}px ${f(sy)}px`;
    if (!c.still) sunG.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
  
    /* scenery in bands that stream past: each band is a tile repeated and slid by one tile width for ever */
    const tiles = (parent, P, dur, make) => { const g = c.el("g", {}, parent);
      for (let k = -1; k <= Math.ceil(W / P); k++) make(c.el("g", { transform: `translate(${f(X0 + k * P)} 0)` }, g));
      if (c.loop) g.animate([{ transform: "translateX(0px)" }, { transform: `translateX(${f(-dir * P)}px)` }], { duration: dur, iterations: Infinity });
      return g; };
    const hillD = (P, n, yb, amp) => { const hs = [], pts = []; for (let i = 0; i < n; i++) hs.push(c.rnd(0.4, 1) * amp * (i % 2 ? 1 : 0.4));
      for (let i = 0; i <= n; i++) pts.push([i * P / n, yb - hs[i % n]]);
      return smooth(pts) + `V${f(yb + 2)}H0Z`; };
    const cityD = (P, yb, h0, h1) => { let x = 0, b = "", wn = "";
      while (x < P - 1) { const w = Math.min(c.rnd(24, 52), P - x), h = c.rnd(h0, h1);
        b += `M${f(x)} ${f(yb + 2)}V${f(yb - h)}H${f(x + w + 0.5)}V${f(yb + 2)}Z`;
        for (let wy = yb - h + 8; wy < yb - 10; wy += 11) for (let wx = x + 6; wx < x + w - 8; wx += 10) if (c.rnd(0, 1) < 0.45) wn += `M${f(wx)} ${f(wy)}h4v5h-4z`;
        x += w; }
      return [b, wn]; };
    const farC = mix(bg, c1, 0.22), midC = mix(bg, c2, 0.3), u = tall ? 1.3 : 1;
    if (!c.node) {
      if (place === "hills") {
        const d1 = hillD(W, 6, gy, H * 0.2), d2 = hillD(340, 4, gy, H * 0.1);
        tiles(farG, W, 46000, (g) => c.el("path", { d: d1, fill: farC, stroke: farC, "stroke-width": 1 }, g));
        tiles(farG, 340, 340 / (v * 0.25), (g) => c.el("path", { d: d2, fill: midC, stroke: midC, "stroke-width": 1 }, g));
      } else if (place === "city") {
        const a = cityD(W, gy, H * 0.12, H * 0.3), b = cityD(360, gy, H * 0.05, H * 0.15), winC = tod === 2 ? hi : mix(farC, paper, 0.45);
        tiles(farG, W, 46000, (g) => { c.el("path", { d: a[0], fill: farC }, g); c.el("path", { d: a[1], fill: winC, opacity: 0.8 }, g); });
        tiles(farG, 360, 360 / (v * 0.25), (g) => { c.el("path", { d: b[0], fill: midC }, g); c.el("path", { d: b[1], fill: mix(midC, paper, 0.5), opacity: 0.7 }, g); });
      } else {
        const hy = gy - H * 0.12, d1 = hillD(W, 4, hy, H * 0.1), seaC = mix(bg, c2, 0.32);
        tiles(farG, W, 60000, (g) => c.el("path", { d: d1, fill: farC, stroke: farC, "stroke-width": 1 }, g));
        c.el("rect", { x: f(X0), y: f(hy), width: f(W), height: f(gy - hy + 2), fill: seaC }, farG);
        c.el("path", { d: `M${f(X0)} ${f(hy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.2, fill: "none", opacity: 0.8 }, farG);
        for (let i = 0; i < 3; i++) { let d = `M${f(X0 - 40)} ${f(hy + (gy - hy) * (0.28 + i * 0.26))}q10 ${i % 2 ? 3 : -3} 20 0`; const n = Math.ceil((W + 80) / 20);
          for (let j = 1; j < n; j++) d += "t20 0";
          const wv = c.el("path", { d, fill: "none", stroke: [paper, c3, paper][i], "stroke-width": 1.1, opacity: 0.5, "stroke-linecap": "round" }, farG);
          if (c.loop) wv.animate([{ transform: "translateX(-18px)" }, { transform: "translateX(18px)" }], { duration: 4200 + i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
        const bx = X(c.rnd(40, 120)), boat = c.el("path", { d: `M${f(bx - 9)} ${f(hy + 9)}h18l-4 5h-10zM${f(bx)} ${f(hy + 8)}v-17l9 15z`, fill: paper }, farG);
        if (c.loop) boat.animate([{ transform: "translate(0px,0px)" }, { transform: `translate(${-26 * dir}px,1.5px)` }], { duration: 9000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      }
      c.fade(farG, 900, 100);
      /* near the road: a tyre wall for the race car, a guard rail on the coast, lamp posts in town, trees in the hills */
      if (kind === "racer") {
        c.el("rect", { x: f(X0), y: f(gy - 11 * u), width: f(W), height: f(11 * u + 1), fill: mix(bg, ink, 0.2) }, nearG);
        const st = c.el("path", { d: `M${f(X0 - 60)} ${f(gy - 5.5 * u)}H${f(X1 + 60)}`, stroke: c3, "stroke-width": f(11 * u), "stroke-dasharray": "14 26", fill: "none" }, nearG);
        if (c.loop) st.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: dir * 40 }], { duration: 40 / v, iterations: Infinity });
      } else if (place === "coast") {
        c.el("path", { d: `M${f(X0)} ${f(gy - 13 * u)}H${f(X1)}`, stroke: ink, "stroke-width": 2.2, fill: "none" }, nearG);
        const po = c.el("path", { d: `M${f(X0 - 60)} ${f(gy - 6.5 * u)}H${f(X1 + 60)}`, stroke: ink, "stroke-width": f(13 * u), "stroke-dasharray": "2.4 37.6", fill: "none" }, nearG);
        if (c.loop) po.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: dir * 40 }], { duration: 40 / v, iterations: Infinity });
      } else if (place === "city") tiles(nearG, 300, 300 / v, (g) => {
        c.el("path", { d: `M70 ${f(gy)}V${f(gy - 78 * u)}q0 ${f(-9 * u)} ${f(dir * 13 * u)} ${f(-9 * u)}`, stroke: ink, "stroke-width": 2, fill: "none", "stroke-linecap": "round" }, g);
        if (tod === 2) c.el("circle", { cx: f(70 + dir * 15 * u), cy: f(gy - 85 * u), r: f(17 * u), fill: hi, opacity: 0.18 }, g);
        c.el("ellipse", { cx: f(70 + dir * 15 * u), cy: f(gy - 86 * u), rx: f(6.5 * u), ry: f(3.2 * u), fill: hi }, g); });
      else tiles(nearG, 300, 300 / v, (g) => [[60, 1], [205, 0.76]].forEach(([x, q], i) => { q *= u;
        c.el("path", { d: `M${x} ${f(gy)}V${f(gy - 30 * q)}`, stroke: ink, "stroke-width": 2, "stroke-linecap": "round" }, g);
        c.el("circle", { cx: x, cy: f(gy - 43 * q), r: f(17 * q), fill: i ? c2 : c3 }, g); c.el("circle", { cx: f(x + 10 * q), cy: f(gy - 31 * q), r: f(9 * q), fill: i ? c2 : c3 }, g); }));
      c.fade(nearG, 900, 400);
      /* one thing of theirs on a roadside board that the rider passes */
      const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure|bike|car)$/.test(id)) : null;
      if (extra) { const bw = Math.min(64, H * 0.13), by = gy - bw * 1.5, bb = c.el("g", {}, nearG);
        c.el("path", { d: `M${f(200 - bw * 0.3)} ${f(gy)}V${f(by)}M${f(200 + bw * 0.3)} ${f(gy)}V${f(by)}`, stroke: ink, "stroke-width": 2, fill: "none" }, bb);
        c.el("rect", { x: f(200 - bw * 0.6), y: f(by - bw / 2), width: f(bw * 1.2), height: f(bw), rx: 3, fill: mix(bg, paper, light ? 0.7 : 0.14), stroke: ink, "stroke-width": 1.6 }, bb);
        prop(c, bb, extra, 200, by, bw * 0.78, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 600, dur: 1200 });
        const far = W / 2 + 70;
        if (c.loop) bb.animate([{ transform: `translateX(${f(dir * far)}px)`, offset: 0 }, { transform: `translateX(${f(-dir * far)}px)`, offset: 0.4 }, { transform: `translateX(${f(-dir * far)}px)`, offset: 1 }], { duration: 2 * far / v / 0.4, delay: 1200, iterations: Infinity, fill: "backwards" });
        else bb.setAttribute("transform", `translate(${f(X(50) - 200)} 0)`); }
      /* clouds, or stars at night */
      const cloud = (x, y, l) => `M${f(x)} ${f(y)}q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 3)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0h${f(-l)}`;
      [[X(64), w0 ? 0.33 : 0.14, 54, c2], [X(180), w0 ? 0.39 : 0.26, 40, c3]].forEach(([x, q, l, col], i) => { const e = c.el("path", { d: cloud(x - l / 2, T + H * q, l), fill: "none", stroke: col, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, back);
        c.draw(e, 900, 900 + i * 250);
        if (c.loop) e.animate([{ transform: `translateX(${14 * dir}px)` }, { transform: `translateX(${-22 * dir}px)` }], { duration: 9000 + i * 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
      if (tod === 2) for (let i = 0; i < 4; i++) sparkle(c, back, X(c.rnd(20, 230)), T + H * c.rnd(w0 ? 0.3 : 0.08, 0.44), c.rnd(3, 5.5), [paper, c3, paper, c2][i]);
    }
  
    /* the road: flat, an edge line, lane marks rushing under the wheels (kerbs for the race car, paving joints for the skater) */
    const roadC = mix(bg, c1, 0.3), rd = c.el("g", {}, roadG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(W), height: f(roadH + 8), fill: roadC }, rd);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, rd);
    if (kind === "racer") { c.el("path", { d: `M${f(X0)} ${f(gy + 4)}H${f(X1)}`, stroke: paper, "stroke-width": 6, fill: "none" }, rd);
      const kb = c.el("path", { d: `M${f(X0 - 60)} ${f(gy + 4)}H${f(X1 + 60)}`, stroke: hi, "stroke-width": 6, "stroke-dasharray": "20 20", fill: "none" }, rd);
      if (c.loop) kb.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: dir * 40 }], { duration: 40 / v, iterations: Infinity }); }
    const skate = kind === "skate", lane = c.el("path", { d: `M${f(X0 - 60)} ${f(gy + roadH * (skate ? 0.5 : 0.6))}H${f(X1 + 60)}`, stroke: skate ? mix(roadC, ink, 0.35) : paper, "stroke-width": skate ? f(roadH) : c.node ? 4 : 2.4, "stroke-dasharray": skate ? "1.4 46.6" : "26 22", fill: "none", opacity: skate ? 1 : 0.85 }, rd);
    if (c.loop) lane.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: dir * 48 }], { duration: 48 / v, iterations: Infinity });
    const shadow = c.el("ellipse", { cx: f(ox), cy: f(baseY + 2), rx: f(wid * s * 0.56), ry: f(roadH * 0.075), fill: mix(roadC, light ? c.fg : bg, 0.4) }, rd);
    if (!c.still) rd.animate([{ transform: `translateY(${f(roadH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* air rushing past */
    [0.15, 0.4, 0.68, 0.9].forEach((q, i) => { const y = baseY - s * kh * q, x = ox - dir * s * wid * 0.3;
      const p = c.el("path", { d: `M${f(x)} ${f(y)}H${f(x - dir * (150 + i * 26))}`, stroke: [c2, ink, c3, hi][i], "stroke-width": c.node ? 3 : 1.8, pathLength: 1, opacity: 0.85 }, streakG);
      if (c.loop) { p.style.strokeDasharray = ".22 1.5"; p.animate([{ strokeDashoffset: 0.23 }, { strokeDashoffset: -1.02 }], { duration: 900 + i * 260, delay: 1600 + i * 330, iterations: Infinity, fill: "backwards", easing: "cubic-bezier(.4,0,.3,1)" }); }
      else { p.style.strokeDasharray = ".3 2"; p.style.strokeDashoffset = -(0.5 + 0.1 * i); } });
  
    /* the rider and the machine: one ink line with two colour lines beside it, flat prints of colour under */
    const G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), Wg = c.el("g", {}, G), blobG = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, Wg);
    const part = () => { const g = c.el("g", {}, Wg); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 700 + di * 90 + (2 - i) * 90); }); di++; };
    const blob = (d, col, o) => { o = o || 0.95; c.fade(c.el("path", { d, fill: col, stroke: "none", opacity: o }, blobG), 800, 1300, o); };
    const dyn = (pt, to) => { const ps = pt._L.map((L) => c.el("path", {}, L)); if (to) pt.setAttribute("opacity", to); c.fade(pt, 600, 1400, to || 1); return (d) => ps.forEach((p) => p.setAttribute("d", d)); };
    const wheel = (x, r, n, fat) => { const y = -r, g = c.el("g", {});
      c.draw(c.el("path", { d: circ(x, y, r), stroke: c2, "stroke-width": f(lw * 0.85), transform: `translate(${f(1.8 / s)} ${f(-1.3 / s)})`, opacity: 0.9 }, Wg), 900, 600);
      Wg.appendChild(g);
      c.el("path", { d: circ(x, y, r), fill: fat ? mix(bg, ink, 0.16) : "none", stroke: ink, "stroke-width": f(lw * (fat ? 1.5 : 1.1)) }, g);
      let sp = ""; const q = r * (fat ? 0.6 : 0.94); for (let i = 0; i < n; i++) { const a = i * Math.PI / n; sp += `M${f(x - Math.cos(a) * q)} ${f(y - Math.sin(a) * q)}L${f(x + Math.cos(a) * q)} ${f(y + Math.sin(a) * q)}`; }
      c.el("path", { d: sp, stroke: ink, "stroke-width": f(lw * 0.5), opacity: 0.8 }, g);
      if (fat && r > 8) c.el("path", { d: circ(x, y, r * 0.6), stroke: c3, "stroke-width": f(lw * 0.8) }, g);
      c.el("path", { d: circ(x, y, r * 0.1 + 1), fill: c3, stroke: "none" }, g);
      g.style.transformBox = "fill-box"; g.style.transformOrigin = "center";
      if (c.loop) g.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: Math.max(260, TAU * r * s / v), iterations: Infinity });
      c.fade(g, 700, 500); };
    const movers = [];
    let pipe = null;
    if (kind === "bike") {
      const hip = [-16, -90], bb = [-2, -28];
      const ik = (hx, hy, px, py, l1, l2) => { const dx = px - hx, dy = py - hy, d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.5), a0 = Math.atan2(dy, dx), a1 = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))); return [hx + Math.cos(a0 - a1) * l1, hy + Math.sin(a0 - a1) * l1]; };
      const legD = (px, py) => { const k = ik(hip[0], hip[1], px, py, 37, 38); return `M${hip[0]} ${hip[1]}L${f(k[0])} ${f(k[1])}L${f(px)} ${f(py)}l7 1`; };
      const setF = dyn(part(), 0.6);
      wheel(-52, 30, 6); wheel(52, 30, 6);
      blob("M-2 -28L-15 -78L33 -82L36 -70Z", c1);
      const fr = part(); ln(fr, "M-52 -30L-2 -28L-15 -78Z"); ln(fr, "M-15 -78L33 -82M-2 -28L36 -70"); ln(fr, "M31 -90L37 -68L52 -30"); ln(fr, "M-26 -86H-6M-15 -78L-17 -86"); ln(fr, "M31 -90L42 -93q7 1 5 8"); ln(fr, circ(-2, -28, 6));
      if (bag) { blob("M-68 -66h24v24h-24z", c3); ln(fr, "M-15 -68H-64L-52 -30"); ln(fr, "M-68 -66h24v24h-24z"); }
      const setC = dyn(part());
      blob("M-21 -90Q-11 -118 12 -131L21 -120Q4 -108 -8 -86Z", c2); blob("M12 -143Q23 -160 37 -144Z", hi);
      const body = part(); ln(body, smooth([[-16, -90], [-6, -114], [14, -126]])); ln(body, circ(24, -140, 11)); ln(body, "M12 -143Q23 -160 37 -144");
      if (hair === 2) ln(body, "M14 -136Q4 -134 0 -124");
      ln(body, smooth([[12, -124], [24, -104], [40, -93]]));
      const setN = dyn(part());
      movers.push((t) => { const a = t / 330, px = Math.cos(a) * 11, py = Math.sin(a) * 11;
        setF(legD(bb[0] - px, bb[1] - py)); setN(legD(bb[0] + px, bb[1] + py)); setC(`M${f(bb[0] - px)} ${f(bb[1] - py)}L${f(bb[0] + px)} ${f(bb[1] + py)}`); });
    } else if (kind === "moto") {
      wheel(-58, 27, 4, true); wheel(58, 27, 4, true);
      blob("M-8 -60Q6 -80 32 -74Q40 -66 34 -56H-8Z", c1); blob("M-18 -54H24L18 -24H-12Z", mix(bg, ink, 0.24)); blob("M-62 -68L-8 -62V-54L-50 -56Z", c3); blob(circ(42, -76, 6), hi);
      if (tod === 2) blob("M46 -78L170 -104V-30L46 -72Z", paper, 0.13);
      const bk = part(); ln(bk, "M-8 -60Q6 -80 32 -74Q40 -66 34 -56H-8Z"); ln(bk, "M-62 -68L-8 -62M-50 -56L-8 -54"); ln(bk, "M-58 -27L-14 -36M-18 -54H24L18 -24H-12Z"); ln(bk, "M32 -82L58 -27M32 -82L26 -92L38 -95"); ln(bk, "M-6 -22H-70"); ln(bk, circ(42, -76, 6)); ln(bk, "M34 -46Q52 -64 76 -50");
      blob("M-31 -68Q-23 -98 0 -112L10 -101Q-2 -88 -10 -64Z", c2); blob(circ(12, -122, 12), c3);
      const body = part(); ln(body, smooth([[-26, -68], [-18, -94], [2, -108]])); ln(body, circ(12, -122, 12)); ln(body, "M13 -126H24", true);
      ln(body, smooth([[2, -106], [16, -90], [32, -92]])); ln(body, smooth([[-24, -68], [-4, -58], [2, -44], [-6, -28]]) + "h10");
      const setS = dyn(part());
      movers.push((t) => { const pts = []; for (let i = 0; i < 6; i++) pts.push([2 - i * 8, -109 - i * 1.5 + Math.sin(t / 160 - i * 0.9) * i * 1.1]); setS(smooth(pts)); });
      pipe = [-72, -22];
    } else if (kind === "skate") {
      blob("M-58 -21Q-50 -12 -40 -12H40Q50 -12 58 -21L56 -24Q48 -17 40 -17H-40Q-48 -17 -56 -24Z", c1);
      const bd = part(); ln(bd, "M-58 -22Q-50 -14 -40 -14H40Q50 -14 58 -22"); ln(bd, "M-30 -14V-9M30 -14V-9", true);
      wheel(-30, 5, 2, true); wheel(30, 5, 2, true);
      blob("M-12 -80Q-10 -108 -2 -122L12 -120Q12 -100 8 -78Z", c2);
      const body = part(); ln(body, smooth([[-6, -80], [-22, -52], [-24, -17]]) + "h9"); ln(body, smooth([[4, -80], [20, -54], [22, -17]]) + "h9");
      ln(body, smooth([[-8, -80], [-8, -104], [0, -122]])); ln(body, smooth([[8, -80], [10, -102], [10, -120]])); ln(body, circ(8, -136, 12));
      if (hair === 0) { blob("M-4 -138Q8 -158 20 -138Z", hi); ln(body, "M-4 -138Q8 -158 20 -138Z"); }
      else if (hair === 1) { blob("M-4 -139Q8 -156 20 -140Z", c3); ln(body, "M-4 -139Q8 -156 20 -140H30"); }
      else { ln(body, "M-3 -140Q4 -152 16 -147"); ln(body, circ(-5, -146, 5)); }
      const a1 = part(), a2 = part(); ln(a1, smooth([[-2, -118], [-22, -108], [-40, -116]])); ln(a2, smooth([[8, -118], [30, -106], [46, -114]]));
      movers.push((t) => { a1.setAttribute("transform", `rotate(${f(Math.sin(t / 700) * 9)} -2 -118)`); a2.setAttribute("transform", `rotate(${f(Math.sin(t / 700 + 1) * -8)} 8 -118)`); });
    } else if (kind === "car") {
      const bodyD = "M-94 -20V-44Q-92 -55 -72 -57L-50 -84Q-45 -90 -34 -90H18Q30 -90 38 -82L58 -58L84 -52Q95 -49 95 -38V-20Z", winC = mix(bg, paper, light ? 0.75 : 0.3);
      blob(bodyD, c1); blob("M-44 -60L-30 -82H-4V-60Z", winC); blob("M4 -60V-82H16Q24 -82 30 -76L42 -60Z", winC); blob("M86 -50h8v8h-8z", hi); blob("M-94 -46h5v8h-5z", c3);
      if (tod === 2) blob("M94 -48L200 -66V-10L94 -42Z", paper, 0.13);
      const cr = part(); ln(cr, bodyD); ln(cr, "M0 -84V-22M-46 -60H44", true); ln(cr, "M-44 -60L-30 -82H-4V-60M4 -60V-82H16Q24 -82 30 -76L42 -60", true); ln(cr, "M-18 -50h8M26 -50h8", true);
      const body = part(); ln(body, circ(16, -72, 7)); ln(body, "M9 -61Q10 -66 16 -65L30 -67M32 -62l4 -9", true);
      wheel(-56, 18, 3, true); wheel(56, 18, 3, true);
      pipe = [-96, -24];
    } else {
      const bodyD = "M-74 -14L-72 -32L-44 -40L-26 -44L-16 -62L-4 -60L2 -42L24 -40L62 -27L100 -19V-12Z";
      blob(bodyD, c1); blob("M-96 -66H-66V-58H-96Z", c3); blob(circ(12, -50, 8), hi);
      const rc = part(); ln(rc, bodyD); ln(rc, "M-96 -66H-66V-58H-96ZM-90 -58V-30M-72 -58V-32"); ln(rc, "M86 -10H108M104 -20V-8"); ln(rc, circ(12, -50, 8)); ln(rc, "M0 -44Q14 -64 30 -39"); ln(rc, "M-40 -27H34", true); ln(rc, circ(-24, -30, 6), true); ln(rc, "M14 -52H21", true);
      wheel(-58, 17, 3, true); wheel(66, 17, 3, true);
      pipe = [-76, -22];
    }
    c.frame((t) => {
      let ty = Math.sin(t / 170) * (motor ? 0.7 : 0.4), rot = Math.sin(t / 900) * 0.6, lift = 0;
      if (skate && (!c.loop || t > 3000)) { const q = ((t % 4000) / 4000 - 0.36) / 0.3; if (q > 0 && q < 1) { lift = Math.sin(Math.PI * q); ty -= lift * 34; rot = -14 * Math.sin(TAU * q) * (q < 0.5 ? 1 : 0.5); } }
      Wg.setAttribute("transform", `translate(0 ${f(ty)}) rotate(${f(rot)})`);
      shadow.setAttribute("opacity", f(1 - lift * 0.55));
      movers.forEach((m) => m(t));
    }, 30);
  
    /* exhaust puffs behind a motor */
    if (pipe) { const px = ox + dir * s * pipe[0], py = baseY + s * pipe[1];
      if (c.still) [[10, 3.5, 0.7], [26, 5.5, 0.4]].forEach(([dx, r, o]) => c.el("circle", { cx: f(px - dir * dx), cy: f(py - dx * 0.2), r, fill: "none", stroke: ink, "stroke-width": 1.4, opacity: o }, fx));
      c.after(2400, () => c.every(kind === "racer" ? 380 : 620, () => { const e = c.el("circle", { cx: f(px), cy: f(py), r: 3, fill: "none", stroke: c.pick([ink, c3, c2]), "stroke-width": 1.4 }, fx);
        e.animate([{ transform: "translate(0px,0px)", r: 2.5, opacity: 0.9 }, { transform: `translate(${f(-dir * c.rnd(40, 64))}px,${f(-c.rnd(4, 16))}px)`, r: 8, opacity: 0 }], { duration: 1100, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); })); }
  
    if (c.node) return;
    /* their words: the first in script across the sky, a line beneath it, a line on the road */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(54, H * 0.11), wy = T + H * 0.14;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const e = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(e, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.245, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(290), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 200 }); if (t) t.setAttribute("stroke", roadC); }
  };

  // dance — a dancer caught mid-phrase in flat colour with running lines: a skater on a frozen lake, a gymnast on the beam, a couple in hold on a ballroom floor, a street dancer by the speaker or a dancer at the barre (chosen from their words), a three-colour ribbon streaming off the moving hand; their style written in script above
  TEMPLATES.dance = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper, sunC = hexOk(ex[3]) ? ex[3] : mix(bg, hi, 0.7);
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase(), guess = c.pick(["solo", "street", "pair", "skate", "gym"]), guess2 = c.pick(["solo", "street", "pair"]);
    const kind = /skat|\bice\b|rink|yuna|axel|lutz|滑冰|花滑/.test(said) ? "skate" : /gymnast|vault|\bbeam\b|tumbl|体操/.test(said) ? "gym"
      : /tango|waltz|bachata|salsa|ballroom|swing|kizomba|foxtrot|milonga|探戈|华尔兹/.test(said) ? "pair" : /hip.?hop|k.?pop|break|street|popping|locking|krump|街舞/.test(said) ? "street"
      : /ballet|contemporary|modern|芭蕾/.test(said) ? "solo" : /danc|舞/.test(said) ? guess2 : guess;
    const pair = kind === "pair", flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const hair = c.int(0, 2), skirtOn = c.rnd(0, 1) < 0.55, late = c.rnd(0, 1) < 0.5, sigR = c.rnd(0, 1);
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    const floorH = H * (tall ? 0.24 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.36, beamH = kind === "gym" ? 34 : 0;
    const topLim = T + H * (c.node ? 0.06 : w0 ? (w1 ? 0.3 : 0.26) : 0.13);
    const s = Math.min((baseY - topLim) / (222 + beamH), c.node ? 1.6 : 1.45), ox = c.node || pair ? 200 : X(178), lw = (c.node ? 3.4 : 2) / s;
    const back = c.el("g"), floorG = c.el("g"), objG = c.el("g"), figW = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    const ease = "cubic-bezier(.2,.8,.2,1)", rad = Math.PI / 180;
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    // a line that keeps drawing and undrawing, like a loader
    const loader = (p, period, delay) => { if (!c.loop) return p; p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2";
      p.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: period, delay: delay || 0, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); return p; };
    const garland = (parent, y0, sag, n, each) => { S(parent, `M${f(X0)} ${f(y0)}Q${f((X0 + X1) / 2)} ${f(y0 + sag * 2)} ${f(X1)} ${f(y0)}`, { stroke: ink, "stroke-width": 1.1, opacity: 0.7 });
      for (let i = 1; i < n; i++) { const u = i / n; each(X0 + (X1 - X0) * u, y0 + sag * 4 * u * (1 - u), i); } };
  
    /* the backdrop: one flat disc (sun, moon or spot) behind the dancer */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
    const dr = 84 * s, dcx = ox + dir * (late ? -34 : 30) * s, dcy = baseY - (beamH + (late ? 106 : 126)) * s, disc = c.el("g", {}, back);
    c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr), fill: sunC }, disc);
    c.draw(c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr - 8), fill: "none", stroke: c3, "stroke-width": c.node ? 3 : 1.5, opacity: 0.9 }, disc), 1500, 900);
    disc.style.transformBox = "view-box"; disc.style.transformOrigin = `${f(dcx)}px ${f(dcy)}px`;
    if (!c.still) disc.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
  
    /* the floor: ice, boards or hall */
    const floorC = kind === "skate" ? mix(bg, paper, light ? 0.55 : 0.14) : mix(bg, c1, 0.3), fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fl);
    if (kind !== "skate" && !c.node) { let bd = ""; for (let i = -7; i <= 7; i++) { const x = 200 + i * 46; bd += `M${f(x)} ${f(gy)}L${f(200 + (x - 200) * 1.9)} ${f(B + 6)}`; }
      S(fl, bd, { stroke: mix(floorC, ink, 0.2), "stroke-width": 1 }); }
    S(fl, `M${f(X0)} ${f(gy)}H${f(X1)}`, { stroke: c3, "stroke-width": 1.6 });
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
    const shadow = c.el("ellipse", { cx: f(ox), cy: f(baseY + 3), rx: f(58 * s), ry: f(floorH * 0.09), fill: light ? mix(floorC, ink, 0.18) : mix(floorC, bg, 0.6) }, floorG);
    c.fade(shadow, 700, 900);
  
    /* the place */
    if (kind === "gym") {
      const by = baseY - beamH * s, bw = 118 * s;
      if (!c.node) { const mat = c.el("rect", { x: f(ox - bw - 22), y: f(baseY - 3), width: f(2 * bw + 44), height: f(floorH * 0.2), rx: 5, fill: c1 }, objG); c.fade(mat, 700, 500);
        c.draw(S(objG, `M${f(ox - bw - 16)} ${f(baseY + floorH * 0.2 - 7)}H${f(ox + bw + 16)}`, { stroke: mix(c1, bg, 0.4), "stroke-width": 1.4 }), 800, 900); }
      c.draw(S(objG, `M${f(ox - bw * 0.7)} ${f(by + 6 * s)}L${f(ox - bw * 0.8)} ${f(baseY + 2)}M${f(ox - bw * 0.7)} ${f(by + 6 * s)}L${f(ox - bw * 0.58)} ${f(baseY + 2)}M${f(ox + bw * 0.7)} ${f(by + 6 * s)}L${f(ox + bw * 0.8)} ${f(baseY + 2)}M${f(ox + bw * 0.7)} ${f(by + 6 * s)}L${f(ox + bw * 0.58)} ${f(baseY + 2)}`, { stroke: ink, "stroke-width": c.node ? 3.4 : 2.2 }), 800, 700);
      c.fade(c.el("rect", { x: f(ox - bw), y: f(by), width: f(2 * bw), height: f(7 * s), rx: f(2 * s), fill: mix(c3, paper, 0.35) }, objG), 600, 500);
      loader(S(objG, `M${f(ox - bw)} ${f(by - 2.5)}H${f(ox + bw)}`, { stroke: hi, "stroke-width": c.node ? 3 : 1.6 }), 5200, 1200);
    }
    if (!c.node) {
      if (kind === "skate") {
        const edge = flip ? X0 : X1, snowC = light ? c3 : paper;
        c.fade(c.el("path", { d: `M${f(X(168))} ${f(gy)}L${f(X(262))} ${f(gy - H * 0.17)}L${f(X(300))} ${f(gy - H * 0.11)}L${f(X(356))} ${f(gy - H * 0.22)}L${f(edge)} ${f(gy - H * 0.1)}L${f(edge)} ${f(gy)}Z`, fill: mix(bg, c2, 0.38) }, back), 900, 300);
        c.draw(S(back, `M${f(X(246))} ${f(gy - H * 0.14)}L${f(X(262))} ${f(gy - H * 0.17)}L${f(X(274))} ${f(gy - H * 0.148)}M${f(X(338))} ${f(gy - H * 0.185)}L${f(X(356))} ${f(gy - H * 0.22)}L${f(X(372))} ${f(gy - H * 0.19)}`, { stroke: snowC, "stroke-width": 1.6 }), 900, 1100);
        for (let i = 0; i < 6; i++) { const x = X(c.rnd(292, 396)), h = c.rnd(H * 0.05, H * 0.1), w = h * 0.3;
          c.fade(c.el("path", { d: `M${f(x - w)} ${f(gy)}L${f(x)} ${f(gy - h)}L${f(x + w)} ${f(gy)}Z`, fill: mix(bg, c1, 0.62) }, back), 600, 500 + i * 90); }
        for (let i = 0; i < 16; i++) { const e = c.el("circle", { cx: f(c.rnd(X0, X1)), cy: f(c.rnd(topLim, gy - 8)), r: f(c.rnd(1, 2.2)), fill: snowC, opacity: 0.8 }, back);
          if (c.loop) e.animate([{ transform: "translate(0px,-40px)", opacity: 0 }, { opacity: 0.8, offset: 0.2 }, { transform: `translate(${f(c.rnd(-14, 14))}px,60px)`, opacity: 0 }], { duration: c.rnd(4200, 7600), delay: -c.rnd(0, 7000), iterations: Infinity }); }
        // tracings on the ice: a figure eight cut again and again
        const r = Math.min(76, 72 * s), ry = floorH * 0.14, tcx = ox - dir * 16, tcy = gy + floorH * 0.5;
        const eight = `M${f(tcx)} ${f(tcy)}a${f(r / 2)} ${f(ry)} 0 1 0 ${f(r)} 0a${f(r / 2)} ${f(ry)} 0 1 0 ${f(-r)} 0a${f(r / 2)} ${f(ry)} 0 1 1 ${f(-r)} 0a${f(r / 2)} ${f(ry)} 0 1 1 ${f(r)} 0`;
        c.draw(S(objG, eight, { stroke: ink, "stroke-width": 1.1, opacity: 0.55 }), 1800, 800);
        loader(S(objG, eight, { stroke: c2, "stroke-width": 1.4, transform: "translate(2.5 2)" }), 6800, 1500);
        loader(S(objG, eight, { stroke: hi, "stroke-width": 1.4, transform: "translate(-2.5 -1.5)" }), 8600, 2100);
        c.draw(S(objG, `M${f(X(250))} ${f(gy + floorH * 0.2)}Q${f(X(320))} ${f(gy + floorH * 0.1)} ${f(X(396))} ${f(gy + floorH * 0.34)}`, { stroke: ink, "stroke-width": 1, opacity: 0.45 }), 1200, 1300);
      } else if (kind === "gym") {
        // rings hanging at the side, bunting over the hall, chalk in the air
        const rx = X(370), ry = T + H * 0.36, rg = c.el("g", {}, back);
        c.draw(S(rg, `M${f(rx - 9)} ${f(T - 6)}V${f(ry - 9)}M${f(rx + 9)} ${f(T - 6)}V${f(ry - 9)}`, { stroke: ink, "stroke-width": 1.3, opacity: 0.8 }), 900, 600);
        c.draw(S(rg, circ(rx - 9, ry, 8) + circ(rx + 9, ry, 8), { stroke: c3, "stroke-width": 2.4 }), 800, 1300);
        loader(S(rg, circ(rx - 9, ry, 8) + circ(rx + 9, ry, 8), { stroke: c2, "stroke-width": 1.6, transform: "translate(2 1.6)" }), 5600, 1800);
        rg.style.transformBox = "view-box"; rg.style.transformOrigin = `${f(rx)}px ${f(T)}px`;
        if (c.loop) rg.animate([{ transform: "rotate(-1.6deg)" }, { transform: "rotate(1.6deg)" }], { duration: 3200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
        const bun = c.el("g", {}, back);
        garland(bun, T + H * 0.012, H * 0.012, 13, (x, y, i) => c.el("path", { d: `M${f(x - 5)} ${f(y)}h10l-5 ${f(Math.min(13, H * 0.028))}Z`, fill: [c1, c2, c3][i % 3] }, bun));
        c.fade(bun, 800, 400);
        c.after(2600, () => c.every(2700, () => { for (let i = 0; i < 3; i++) { const e = c.el("circle", { cx: f(ox + c.rnd(-16, 16)), cy: f(baseY - beamH * s - 4), r: 2, fill: paper, opacity: 0.5 }, fx);
          e.animate([{ r: 2, opacity: 0.5, transform: "translate(0px,0px)" }, { r: c.rnd(7, 12), opacity: 0, transform: `translate(${f(c.rnd(-18, 18))}px,${f(-c.rnd(8, 22))}px)` }], { duration: 1300, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); } }));
      } else if (pair) {
        // festoon lights over the floor, a step chart on the boards
        const lg = c.el("g", {}, back);
        garland(lg, T + H * 0.014, H * 0.014, 12, (x, y, i) => { const b = c.el("circle", { cx: f(x), cy: f(y + 4), r: 3.3, fill: [hi, c3, c2, paper][i % 4] }, lg);
          if (c.loop) b.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: c.rnd(900, 1900), delay: -c.rnd(0, 1500), direction: "alternate", iterations: Infinity }); });
        c.fade(lg, 800, 400);
        const fcx = X(322), fcy = gy + floorH * 0.56, k = Math.min(1.3, floorH / 80), pts = [[-32, -5], [-6, -9], [30, 4], [6, 9]].map((p) => [fcx + p[0] * k, fcy + p[1] * k]);
        const loop = S(objG, `M${pts.map((p) => f(p[0]) + " " + f(p[1])).join("L")}Z`, { stroke: hi, "stroke-width": 1.4, "stroke-dasharray": "2 6" });
        c.fade(loop, 700, 1500); if (c.loop) loop.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -64 }], { duration: 5200, iterations: Infinity });
        pts.forEach((p, i) => { const e = S(objG, `M-3 -6.5C-3 -10 3 -10 3 -6.5C3 -3 2 -1 2 1C2.6 2 2.6 6.5 0 6.5C-2.6 6.5 -2.6 2 -2 1C-2 -1 -3 -3 -3 -6.5Z`, { stroke: i % 2 ? c3 : ink, "stroke-width": 1.2 / k, transform: `translate(${f(p[0])} ${f(p[1])}) rotate(${f(dir * (62 + i * 14))}) scale(${k.toFixed(2)})` });
          if (i % 2) e.setAttribute("fill", c3); c.draw(e, 500, 1200 + i * 200);
          if (c.loop) e.animate([{ opacity: 1 }, { opacity: 0.25, offset: 0.12 }, { opacity: 1, offset: 0.3 }, { opacity: 1 }], { duration: 3200, delay: 2400 + i * 800, iterations: Infinity }); });
      } else if (kind === "street") {
        // an equaliser wall jumping to the beat, two spots, a mat, the speaker
        const n = Math.ceil((X1 - X0) / 22);
        for (let i = 0; i < n; i++) { const hgt = H * c.rnd(0.05, 0.2), e = c.el("rect", { x: f(X0 + i * 22 + 4), y: f(gy - hgt), width: 14, height: f(hgt), fill: mix(bg, [c1, c2, c3][i % 3], 0.45) }, back);
          e.style.transformBox = "fill-box"; e.style.transformOrigin = "50% 100%"; c.fade(e, 500, 300 + i * 30);
          if (c.loop) e.animate([{ transform: `scaleY(${c.rnd(0.3, 0.6).toFixed(2)})` }, { transform: "scaleY(1)" }], { duration: c.pick([240, 480, 480, 720]), delay: -c.rnd(0, 700), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
        [X(96), X(292)].forEach((lx, i) => { const cone = c.el("path", { d: `M${f(lx - 6)} ${f(T - 4)}h12L${f(ox + 96 * s)} ${f(baseY)}H${f(ox - 96 * s)}Z`, fill: i ? c3 : paper, opacity: 0.08 }, back);
          c.fade(cone, 1000, 700, 0.08); if (c.loop) c.after(2000, () => cone.animate([{ opacity: 0.1 }, { opacity: 0.03 }], { duration: 960, delay: i * 480, direction: "alternate", iterations: Infinity })); });
        c.fade(c.el("path", { d: `M${f(ox - 108 * s)} ${f(baseY - 7)}H${f(ox + 104 * s)}L${f(ox + 126 * s)} ${f(baseY + floorH * 0.26)}H${f(ox - 132 * s)}Z`, fill: mix(floorC, c2, 0.35) }, objG), 700, 600);
        const q = Math.min(1.3, s), spx = X(340), sw = 56 * q, sh = 90 * q, sy = baseY + 4 - sh, sp = c.el("g", {}, objG);
        c.fade(c.el("rect", { x: f(spx - sw / 2), y: f(sy), width: f(sw), height: f(sh), rx: 4, fill: c1 }, sp), 600, 700);
        c.draw(S(sp, `M${f(spx - sw / 2 + 2)} ${f(sy - 2)}h${f(sw)}v${f(sh)}h${f(-sw)}Z`, { stroke: ink, "stroke-width": 1.8 }), 900, 1000);
        [[0.26, 0.18], [0.66, 0.31]].forEach(([v, rr], i) => { const g = c.el("g", {}, sp), cy = sy + sh * v, r = sw * rr;
          c.el("circle", { cx: f(spx), cy: f(cy), r: f(r), fill: mix(c1, bg, 0.6), stroke: c3, "stroke-width": 1.6 }, g); c.el("circle", { cx: f(spx), cy: f(cy), r: f(r * 0.36), fill: ink }, g);
          g.style.transformBox = "fill-box"; g.style.transformOrigin = "center"; c.fade(g, 500, 1200);
          if (c.loop) g.animate([{ transform: "scale(1)" }, { transform: "scale(1.13)" }], { duration: 240, delay: i * 120, direction: "alternate", iterations: Infinity, easing: "ease-out" }); });
        c.after(2400, () => c.every(960, () => { const e = c.el("circle", { cx: f(spx), cy: f(sy + sh * 0.66), r: 8, fill: "none", stroke: hi, "stroke-width": 1.6 }, fx);
          e.animate([{ r: 8, opacity: 0.9 }, { r: 70 * q, opacity: 0 }], { duration: 1100, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); }));
      } else {
        // a studio: arched windows, the barre along the wall
        const wt = T + H * 0.36, sill = gy - H * 0.13, ww = Math.min(26, H * 0.055);
        [X(318), X(374)].forEach((wx, i) => { const d = `M${f(wx - ww)} ${f(sill)}V${f(wt + ww)}A${f(ww)} ${f(ww)} 0 0 1 ${f(wx + ww)} ${f(wt + ww)}V${f(sill)}Z`;
          c.fade(c.el("path", { d, fill: mix(bg, light ? c2 : paper, light ? 0.3 : 0.1) }, back), 800, 400 + i * 150);
          c.draw(S(back, d + `M${f(wx)} ${f(wt)}V${f(sill)}`, { stroke: ink, "stroke-width": 1.4, opacity: 0.85 }), 1100, 700 + i * 200);
          loader(S(back, d, { stroke: i ? c2 : hi, "stroke-width": 1.4, transform: "translate(2.5 -2)" }), 6400 + i * 1500, 1600); });
        const by = gy - Math.min(64 * s, H * 0.14); let br = "";
        for (let x = X0 + 30; x < X1; x += 118) br += `M${f(x)} ${f(by)}V${f(gy)}`;
        c.draw(S(back, br, { stroke: ink, "stroke-width": 1.2, opacity: 0.6 }), 700, 700);
        c.draw(S(back, `M${f(X0)} ${f(by)}H${f(X1)}`, { stroke: c3, "stroke-width": 3 }), 1200, 500);
        loader(S(back, `M${f(X0)} ${f(by + 5)}H${f(X1)}`, { stroke: c2, "stroke-width": 1.4 }), 7400, 1400);
      }
    }
  
    /* the dancer: a jointed figure in flat colour, with two lines riding it; poses are keyed and eased between */
    const LT = 50, LA = 25, LF = 23, LG = 41, LS = 41;
    const dv = (a, l) => [Math.sin(a * rad) * l, Math.cos(a * rad) * l], add = (a, v) => [a[0] + v[0], a[1] + v[1]];
    // pose: torso lean, head, front arm (upper, fore), back arm, front leg (thigh, shin), back leg, lift off the ground; angles from straight down, + is forward
    const solve = (p, x0) => {
      const ts = Math.sin(p[0] * rad), tc = -Math.cos(p[0] * rad), neck = [ts * LT, tc * LT], sh = [ts * (LT - 5), tc * (LT - 5)];
      const head = [neck[0] + Math.sin(p[1] * rad) * 18, neck[1] - Math.cos(p[1] * rad) * 18];
      const eF = add(sh, dv(p[2], LA)), hF = add(eF, dv(p[3], LF)), eB = add(sh, dv(p[4], LA)), hB = add(eB, dv(p[5], LF));
      const kF = dv(p[6], LG), fF = add(kF, dv(p[7], LS)), kB = dv(p[8], LG), fB = add(kB, dv(p[9], LS));
      const oy = -Math.max(fF[1], fB[1], hF[1], hB[1]) - p[10];
      const J = { hip: [0, 0], neck, sh, head, eF, hF, eB, hB, kF, fF, kB, fB };
      for (const k in J) J[k] = [J[k][0] + x0, J[k][1] + oy];
      J.tF = p[6]; J.sF = p[7]; J.tB = p[8]; J.sB = p[9]; J.sw = 0;
      return J;
    };
    const mirror = (J) => { for (const k in J) if (J[k].length) J[k] = [-J[k][0], J[k][1]]; return J; };
    const ik = (A, Tg, bend) => { let dx = Tg[0] - A[0], dy = Tg[1] - A[1]; const d0 = Math.hypot(dx, dy) || 1, d = Math.min(Math.max(d0, 6), LA + LF - 0.5); dx /= d0; dy /= d0;
      const a = (LA * LA - LF * LF + d * d) / (2 * d), h = Math.sqrt(Math.max(0, LA * LA - a * a));
      return [[A[0] + dx * a - dy * h * bend, A[1] + dy * a + dx * h * bend], [A[0] + dx * d, A[1] + dy * d]]; };
    const at = (sq, tt) => { let total = 0; sq.forEach((q) => { total += q[1] + q[2]; }); tt = ((tt % total) + total) % total;
      for (let i = 0; i < sq.length; i++) { const q = sq[i]; if (tt < q[1]) return q[0]; tt -= q[1];
        if (tt < q[2]) { const u = tt / q[2], e = u * u * (3 - 2 * u), nx = sq[(i + 1) % sq.length][0]; return q[0].map((v, j) => v + (nx[j] - v) * e); } tt -= q[2]; }
      return sq[0][0]; };
    const pt = (p) => f(p[0]) + " " + f(p[1]);
    const mkFig = (parent, o) => {
      const g = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, parent), flat = c.el("g", {}, g);
      const la = c.el("g", { stroke: c3, "stroke-width": f(lw * 0.85), opacity: 0.9, transform: `translate(${f(-1.7 / s)} ${f(1.6 / s)})` }, g), lb = c.el("g", { stroke: ink, "stroke-width": f(lw), transform: `translate(${f(1.9 / s)} ${f(-1.4 / s)})` }, g);
      const P = {}, sg = o.sgn, dk = (col) => mix(col, bg, 0.32); let n = 0;
      const mk = (k, a, lines) => { const e = [c.el("path", a, flat)]; if (lines !== false) [la, lb].forEach((L, i) => { const p = c.el("path", {}, L); c.draw(p, 800, o.at + n * 110 + (1 - i) * 90); e.push(p); }); n++; P[k] = e; };
      mk("aB", { stroke: dk(o.top), "stroke-width": 6.5 }); mk("lB", { stroke: dk(o.leg), "stroke-width": 8.5 }); mk("to", { stroke: o.top, "stroke-width": 15 });
      if (o.skirt) mk("sk", { fill: o.skirt, stroke: o.skirt, "stroke-width": 4 }, false);
      mk("lF", { stroke: o.leg, "stroke-width": 8.5 }); mk("hd", { fill: paper }); mk("hr", { stroke: o.hairC, "stroke-width": 6 }, false);
      mk("aF", { stroke: o.top, "stroke-width": 6.5 }); mk("hn", { fill: paper }, false);
      c.fade(flat, 800, o.at - 300);
      const set = (k, d) => P[k].forEach((p) => p.setAttribute("d", d));
      const toe = (ft, a) => { const v = dv(a + 80, 8); return `L${f(ft[0] + v[0] * sg)} ${f(ft[1] + v[1])}`; };
      return (J) => {
        set("aB", smooth([J.sh, J.eB, J.hB])); set("aF", smooth([J.sh, J.eF, J.hF]));
        set("lB", smooth([J.hip, J.kB, J.fB]) + toe(J.fB, J.sB)); set("lF", smooth([J.hip, J.kF, J.fF]) + toe(J.fF, J.sF));
        set("to", `M${pt(J.hip)}L${pt(J.neck)}`);
        if (o.skirt) { const a1 = Math.max(J.tF, J.tB) + 24, a2 = Math.min(J.tF, J.tB) - 24, L = o.skirtLen, m = dv((a1 + a2) / 2, L * 1.15), v1 = dv(a1, L), v2 = dv(a2, L), hx = J.hip[0], hy = J.hip[1];
          set("sk", `M${f(hx + (J.neck[0] - hx) * 0.24)} ${f(hy + (J.neck[1] - hy) * 0.24)}L${f(hx + v1[0] * sg)} ${f(hy + v1[1])}Q${f(hx + m[0] * sg)} ${f(hy + m[1])} ${f(hx + v2[0] * sg)} ${f(hy + v2[1])}Z`); }
        const h = J.head; set("hd", circ(h[0], h[1], 12));
        set("hr", `M${f(h[0] + 6 * sg)} ${f(h[1] - 10.5)}A12 12 0 0 ${sg > 0 ? 0 : 1} ${f(h[0] - 11 * sg)} ${f(h[1] + 5)}` + (o.hair === 2 ? `M${f(h[0] - 10 * sg)} ${f(h[1] - 3)}Q${f(h[0] - 24 * sg)} ${f(h[1] + 2)} ${f(h[0] - (20 + J.sw) * sg)} ${f(h[1] + 22)}` : o.hair === 1 ? circ(h[0] - 10 * sg, h[1] - 11, 3) : ""));
        set("hn", circ(J.hF[0], J.hF[1], 3.6) + circ(J.hB[0], J.hB[1], 3.6));
      };
    };
  
    const arab = [52, 40, 100, 108, -95, -102, 0, 0, -100, -102, 0], passe = [-4, -8, 150, 200, -150, -200, 0, 0, 62, -40, 0], lunge = [18, 10, 120, 130, -60, -75, 60, -5, -35, -50, 0],
      leap = [8, 0, 105, 100, -110, -105, 82, 86, -84, -88, 34], crouch = [14, 8, -30, -45, -40, -60, 42, -30, 30, -42, 0], vee = [-6, -12, 158, 162, -158, -162, 3, 0, -6, -4, 0];
    let seq, seqF = null, sigs;
    if (kind === "skate") { const glide = [14, 6, 70, 85, -70, -88, 18, -12, -30, -58, 0], jump = [0, -5, 30, 165, -20, 160, 5, 3, 12, -6, 40], land = [20, 10, 95, 100, -95, -100, 14, -10, -70, -80, 0];
      seq = [[glide, 800, 900], [arab, 1500, 900], [glide, 400, 450], [jump, 130, 450], [land, 900, 1000], [passe, 1400, 900]]; sigs = [1, 3, 4];
    } else if (kind === "gym") { const hand = [180, 170, 0, 0, 0, 0, -215, -222, -150, -143, 0], vee2 = [354, 348, 158, 162, -158, -162, -357, -360, -366, -364, 0];
      seq = [[vee, 900, 500], [crouch, 120, 330], [leap, 140, 360], [lunge, 350, 650], [arab, 1200, 900], [hand, 1100, 900], [vee2, 1, 0]]; sigs = [2, 4, 5];
    } else if (kind === "street") { const h1 = [-8, -15, 150, 165, -35, 60, 22, 8, -28, -12, 0], h2 = [22, 20, 60, 140, -50, 20, 48, -25, -15, -50, 0], h3 = [-24, -10, 80, 60, -110, -140, 78, 50, -6, 4, 0], h4 = [6, 12, 95, 60, -95, -130, 10, -6, -14, 4, 0], h5 = [10, 5, 140, 120, -140, -120, 70, -20, 40, -50, 26];
      seq = [[h1, 420, 230], [h2, 260, 210], [h4, 320, 230], [h2, 200, 210], [h3, 400, 250], [h5, 110, 300], [h2, 240, 280]]; sigs = [0, 4, 5];
    } else if (pair) { const tm = [[500, 600], [350, 550], [350, 550], [250, 500], [1200, 800]], P = (a, b, l) => [a, b, 0, 0, 0, 0].concat(l, [0]);
      const Ls = [P(3, 0, [6, 0, -6, -2]), P(6, 0, [28, 6, -20, -28]), P(4, 0, [-20, -28, 28, 6]), P(3, 0, [6, 0, -6, -2]), P(24, 20, [58, -4, -36, -48])];
      const Fs = [P(3, -6, [6, 0, -6, -2]), P(2, -10, [-26, -8, 16, 2]), P(2, -8, [16, 2, -26, -8]), P(3, -6, [6, 0, -6, -2]), P(-48, -66, [55, 0, -12, -6])];
      seq = tm.map((q, i) => [Ls[i], q[0], q[1]]); seqF = tm.map((q, i) => [Fs[i], q[0], q[1]]); sigs = [4, 1, 4];
    } else { seq = [[arab, 1300, 900], [passe, 1000, 800], [lunge, 700, 650], [crouch, 120, 330], [leap, 150, 380], [lunge, 400, 850]]; sigs = [0, 1, 4]; }
    const sig = sigs[Math.min(sigs.length - 1, Math.floor(sigR * sigs.length))];
    let off = seq[sig][1] * 0.5 - (c.loop ? 1400 : 6000); for (let j = 0; j < sig; j++) off += seq[j][1] + seq[j][2];
  
    const gxAt = (tt) => (kind === "skate" ? Math.sin(tt / 2400) * 24 : pair ? Math.sin(tt / 2100) * 16 : 0);
    const state = (t) => { const tt = t + off, gx = gxAt(tt);
      if (!pair) { const p = at(seq, tt).slice(); p[0] += Math.sin(tt / 700) * 1.2; p[3] += Math.sin(tt / 420) * 3; p[5] += Math.cos(tt / 460) * 3;
        const J = solve(p, 0); J.sw = Math.sin(tt / 500) * 5; return { J: [J], tp: J.hF, gx, lift: p[10] }; }
      const A = solve(at(seq, tt), -17), F = mirror(solve(at(seqF, tt), -17)); F.sw = Math.sin(tt / 500) * 5;
      const joined = [(A.sh[0] + F.sh[0]) / 2 + Math.sin(tt / 900) * 3, Math.min(A.sh[1], F.sh[1]) - 22];
      let r = ik(A.sh, joined, 1); A.eB = r[0]; A.hB = r[1]; r = ik(F.sh, joined, -1); F.eB = r[0]; F.hB = r[1];
      r = ik(A.sh, [(F.hip[0] + F.neck[0]) / 2 + 5, (F.hip[1] + F.neck[1]) / 2 - 6], 1); A.eF = r[0]; A.hF = r[1];
      r = ik(F.sh, [A.sh[0] - 4, A.sh[1] - 2], -1); F.eF = r[0]; F.hF = r[1];
      return { J: [A, F], tp: A.hB, gx, lift: 0 }; };
  
    const G = c.el("g", {}, figW), ribG = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, G);
    const ribs = [[c3, 1.6, 4], [c2, 2.2, -3.4], [hi, 3, 0]].map(([col, w, dy]) => { const p = c.el("path", { stroke: col, "stroke-width": f((c.node ? w * 1.6 : w) / s), transform: `translate(0 ${f(dy / s)})`, opacity: 0.95 }, ribG); return p; });
    c.fade(ribG, 900, 1700);
    const figs = pair ? [mkFig(G, { top: c3, leg: paper, skirt: c3, skirtLen: 34, hair: 2, hairC: hi, sgn: -1, at: 1300 }), mkFig(G, { top: c1, leg: mix(c1, ink, 0.25), skirt: null, hair: 0, hairC: c2, sgn: 1, at: 900 })]
      : [mkFig(G, { top: c2, leg: c1, skirt: kind === "skate" ? c3 : kind === "solo" && skirtOn ? c3 : null, skirtLen: kind === "skate" ? 22 : 32, hair, hairC: c3, sgn: 1, at: 900 })];
    c.frame((t) => {
      const st = state(t), cx = ox + dir * st.gx * s;
      G.setAttribute("transform", `translate(${f(cx)} ${f(baseY - beamH * s)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`);
      if (pair) { figs[0](st.J[1]); figs[1](st.J[0]); } else figs[0](st.J[0]);
      const pts = [];
      for (let k = 0; k < 14; k++) { const q = k ? state(t - k * 60) : st; pts.push([q.tp[0] + q.gx - st.gx - k * 3.4, q.tp[1] + Math.sin(k * 0.7 - t / 420) * k * 0.55]); }
      const d = smooth(pts); ribs.forEach((p) => p.setAttribute("d", d));
      shadow.setAttribute("cx", f(cx)); shadow.setAttribute("rx", f((pair ? 70 : 58 - st.lift * 0.7) * s));
    }, 30);
  
    if (c.node) return;
    /* spray off the blade, light in the air, one small thing of theirs at the back */
    if (kind === "skate") { if (c.still) for (let i = 0; i < 3; i++) sparkle(c, fx, ox - dir * (18 + i * 14), baseY - 4 - i * 5, 3 - i * 0.5, paper, false);
      c.after(2400, () => c.every(700, () => { const e = c.el("path", { d: starD(ox + dir * gxAt(c.now() + off) * s - dir * c.rnd(4, 22), baseY - c.rnd(0, 6), c.rnd(2, 3.6)), fill: c.pick([paper, c3, hi]) }, fx);
        e.animate([{ transform: "translate(0px,0px)", opacity: 1 }, { transform: `translate(${f(-dir * c.rnd(12, 30))}px,${f(-c.rnd(6, 18))}px)`, opacity: 0 }], { duration: 900, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); })); }
    for (let i = 0; i < 3; i++) sparkle(c, fx, X(c.rnd(232, 348)), c.rnd(T + H * 0.36, gy - H * 0.22), c.rnd(3.5, 6), [c3, ink, c2][i]);
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(figure|knot)$/.test(id)) : null;
    if (extra) { const sz = Math.min(50, H * 0.1); prop(c, fx, extra, X(40), gy - sz * 0.5, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
  
    /* their words: the style in script at the top (written once, its colour lines are echoes of that one text), a line beneath it, a line on the floor */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(50, H * 0.1), wy = T + H * 0.16;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 290 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.265, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(150), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 180 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // stage — a musician mid-piece on a line-drawn stage (piano, guitar, viola, sax or voice, chosen from their words): the player in one ink line with two running colour echoes, a five-line staff streaming out of the instrument with open notes riding it, backdrop ring, spot, drape, valance and boards all stroked (no fills anywhere, even the stars are outlines); their words write and unwrite in script above, one at a time
  TEMPLATES.stage = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], ink = c.fg;
    const sunC = hexOk(ex[3]) ? ex[3] : c1;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (c.words.join(" ") + " " + (c.spec.props || []).join(" ")).toLowerCase(), guess = c.pick(["piano", "guitar", "strings", "sax", "voice"]);
    const kind = /piano|chopin|beethoven|bach|nocturne|sonata|keys|钢琴/.test(said) ? "piano" : /viol|cello|fiddle|orchestra|quartet|提琴/.test(said) ? "strings" : /sax|jazz|trumpet|clarinet|flute|萨克斯/.test(said) ? "sax"
      : /sing|vocal|choir|cappella|voice|tenor|soprano|唱/.test(said) ? "voice" : /guitar|ukulele|bass|吉他/.test(said) ? "guitar" : guess;
    const floorH = H * (tall ? 0.24 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.3;
    const s = Math.min(H * (c.node ? 0.56 : 0.5) / 200, kind === "piano" ? 1.15 : 1.3), ox = X(kind === "piano" ? (c.node ? 108 : 92) : c.node ? 160 : 128), lw = (c.node ? 3.6 : 2.4) / s;
    const hasW = !c.node && !!(c.words.length || c.daily.some((d) => d.word));
    const LA = { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" };
    const back = c.el("g", LA), floorG = c.el("g", LA), curtG = c.el("g", LA), ribG = c.el("g", LA), figG = c.el("g", LA), valG = c.el("g", LA), wordsG = c.el("g", LA), fx = c.el("g", LA);
    // every shape of this scene goes through K: a stroked element, never filled
    const K = (tag, attrs, parent) => c.el(tag, Object.assign({ fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, attrs), parent);
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    // an outlined four-point star (twinkles like sparkle, but line only)
    const star = (parent, x, y, r, col) => { const p = sparkle(c, parent, x, y, r, "none"); p.setAttribute("fill", "none"); p.setAttribute("stroke", col); p.setAttribute("stroke-width", 1.3); p.setAttribute("stroke-linejoin", "round"); return p; };
  
    /* line helpers: live = a broken colour echo that keeps running along its path; loader = a line that draws itself and undraws, for ever; tri = a main line with two misregistered echoes */
    const DA = ".17 .21 .09 .25 .12 .16", DB = ".11 .27 .2 .14 .07 .21"; let li = 0;
    const live = (p, e, at, dur) => { li++; if (!c.loop) return c.draw(p, 900, at);
      p.setAttribute("pathLength", 1); p.style.strokeDasharray = e ? DA : DB;
      p.animate([{ strokeDashoffset: e ? 1 : 0 }, { strokeDashoffset: e ? 0 : 1 }], { duration: dur || (e ? 11000 : 15000), delay: -((li * 1700) % 9000), iterations: Infinity });
      c.fade(p, 800, at); };
    const loader = (p, dur, at) => { if (!c.loop) return c.draw(p, 1000, at);
      p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1";
      p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0, offset: 0.45 }, { strokeDashoffset: 0, offset: 0.6 }, { strokeDashoffset: -1 }], { duration: dur, delay: at || 0, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); };
    const tri = (parent, d, col, w, at, dur, ecs) => {
      (ecs || [c2, c3]).forEach((ec, i) => live(K("path", { d, stroke: ec, "stroke-width": f(w * 0.8), opacity: 0.85, transform: `translate(${i ? -2.2 : 2.4} ${i ? 2 : -1.6})` }, parent), i, at + 200 + i * 120));
      const p = K("path", { d, stroke: col, "stroke-width": w }, parent); c.draw(p, dur || 1400, at); return p; };
  
    /* the backdrop: a ring behind the player (no disc), an inner ring that draws and undraws, the two edges of the spot coming down */
    const pcx = ox + dir * s * (kind === "piano" ? 62 : 10), dr = 88 * s, dcy = baseY - 112 * s;
    tri(back, circ(pcx, dcy, dr), sunC, c.node ? 3 : 2, 300, 1800, [c3, c2]);
    loader(K("path", { d: circ(pcx, dcy, dr - 9 * s), stroke: c3, "stroke-width": c.node ? 2 : 1.2, opacity: 0.9 }, back), 7600, 900);
    const lx = pcx - dir * 46, rx = 104 * s;
    if (!c.node) [-1, 1].forEach((k, i) => { const p = K("path", { d: `M${f(lx + k * 5)} ${f(T - 4)}L${f(pcx + k * rx)} ${f(baseY)}`, stroke: ink, "stroke-width": 1, "stroke-dasharray": "2 8", opacity: 0.4 }, back);
      c.fade(p, 1200, 700 + i * 200, 0.4); if (c.loop) p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -10 }], { duration: 1100, iterations: Infinity }); });
    if (!c.node) { const p = K("path", { d: circ(pcx, dcy, dr + 13 * s), stroke: ink, "stroke-width": 1.1, "stroke-dasharray": "1 7", opacity: 0.55 }, back);
      c.fade(p, 1200, 1800, 0.55); if (c.loop) p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: flip ? 8 : -8 }], { duration: 1600, iterations: Infinity }); }
  
    /* the boards: a horizon line, planks running to the front, the pool of the spot as an ellipse of line */
    tri(floorG, `M${f(X0)} ${f(gy)}H${f(X1)}`, ink, c.node ? 2.6 : 1.8, 100, 1200, [c3, c1]);
    if (!c.node) { let bd = ""; for (let i = -7; i <= 7; i++) { const x = 200 + i * 46; bd += `M${f(x)} ${f(gy + 3)}L${f(200 + (x - 200) * 1.9)} ${f(B + 6)}`; }
      c.draw(K("path", { d: bd, stroke: ink, "stroke-width": 1, opacity: 0.32 }, floorG), 1700, 400); }
    const ry = floorH * 0.2;
    tri(floorG, `M${f(pcx - rx)} ${f(baseY + 2)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0`, c3, c.node ? 2.2 : 1.4, 900, 1600, [c2, ink]);
  
    /* the curtain: the edge of a drape tied back on the player's side, its folds, a scalloped valance across the top — all line */
    if (!c.node) {
      const edge = flip ? X1 : X0, ty = T + H * 0.47, fy = gy + floorH * 0.16, cg = c.el("g", LA, curtG);
      tri(cg, `M${f(X(46))} ${f(T - 4)}C${f(X(52))} ${f(T + H * 0.3)} ${f(X(34))} ${f(T + H * 0.4)} ${f(X(12))} ${f(ty)}C${f(X(30))} ${f(T + H * 0.56)} ${f(X(38))} ${f(T + H * 0.7)} ${f(X(40))} ${f(fy)}L${f(edge)} ${f(fy)}`, c1, 2.2, 200, 1900);
      c.draw(K("path", { d: `M${f(X(30))} ${f(T)}C${f(X(34))} ${f(T + H * 0.28)} ${f(X(22))} ${f(T + H * 0.4)} ${f(X(9))} ${f(ty - 3)}M${f(X(14))} ${f(T)}C${f(X(16))} ${f(T + H * 0.25)} ${f(X(10))} ${f(T + H * 0.38)} ${f(X(4))} ${f(ty - 4)}M${f(X(10))} ${f(ty + 4)}C${f(X(20))} ${f(T + H * 0.58)} ${f(X(24))} ${f(T + H * 0.7)} ${f(X(25))} ${f(fy)}M${f(X(5))} ${f(ty + 5)}Q${f(X(10))} ${f(T + H * 0.66)} ${f(X(10))} ${f(fy)}`, stroke: c1, "stroke-width": 1.3, opacity: 0.7 }, cg), 2200, 600);
      c.draw(K("path", { d: `M${f(X(-4))} ${f(ty - 2)}L${f(X(15))} ${f(ty + 1)}`, stroke: c3, "stroke-width": 3.2 }, cg), 500, 1600);
      if (c.loop) c.after(2200, () => cg.animate([{ transform: "skewX(0deg)" }, { transform: `skewX(${0.9 * dir}deg)` }], { duration: 4600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
      const vy = T + H * 0.035, sd = H * 0.03, n = Math.ceil((X1 - X0) / 58), sw = (X1 - X0) / n;
      let sc = `M${f(X1)} ${f(vy)}`, fo = "";
      for (let i = 0; i < n; i++) { const x = X1 - i * sw; sc += `Q${f(x - sw / 2)} ${f(vy + sd * 2)} ${f(x - sw)} ${f(vy)}`; fo += `M${f(x - sw)} ${f(T - 4)}V${f(vy - 1)}`; }
      tri(valG, sc, c1, 2, 100, 1700, [c3, c2]);
      c.draw(K("path", { d: fo, stroke: c1, "stroke-width": 1.2, opacity: 0.6 }, valG), 1200, 500);
    }
  
    /* the player: one ink line, two colour lines running broken beside it; the instrument's outline once more in colour, drawing and undrawing */
    const G = c.el("g", Object.assign({ transform: `translate(${f(ox)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})` }, LA), figG), W = c.el("g", LA, G), blobG = c.el("g", Object.assign({ transform: `translate(${f(4 / s)} ${f(3 / s)})` }, LA), W);
    const part = () => { const g = c.el("g", LA, W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { fill: "none", stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = K("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55));
      const at = 900 + di * 110 + (2 - i) * 90; if (i < 2) live(p, i, at + 250); else c.draw(p, 900, at); }); di++; };
    const blob = (d) => loader(K("path", { d, stroke: c1, "stroke-width": f(lw * 1.1), opacity: 0.9 }, blobG), 6400, 1500);
    const hair = c.int(0, 2), movers = [], body = part();
    const head = (x, y, r) => { ln(body, circ(x, y, r));
      ln(body, hair === 2 ? `M${f(x + r * 0.4)} ${f(y - r)}Q${f(x - r * 1.6)} ${f(y - r * 0.9)} ${f(x - r * 1.25)} ${f(y + r * 1.5)}` : `M${f(x - r)} ${f(y - 1)}Q${f(x - r * 0.9)} ${f(y - r * 1.3)} ${f(x + r * 0.55)} ${f(y - r * 0.95)}`);
      if (hair === 1) ln(body, circ(x - r * 1.05, y - r * 0.8, r * 0.42)); };
    const stance = c.rnd(-3, 5), stand = (lean) => { head(lean, -177, 14);
      ln(body, smooth([[lean - 4, -163], [-14 + lean * 0.6, -148], [-15, -118], [-11, -90], [-16 - stance, -46], [-14 - stance, -3], [2 - stance, 0]]));
      ln(body, smooth([[lean + 4, -162], [10, -142], [8, -112], [1, -90], [10 + stance, -48], [8 + stance, -3], [24 + stance, 0]])); };
    let S = [0, -150], swayA = 1;
    if (kind === "piano") {
      blob("M50 -97L74 -176Q150 -168 174 -98");
      ln(body, "M-40 -50H-6M-34 -50L-38 0M-12 -50L-8 0"); head(-10, -136, 13);
      ln(body, smooth([[-12, -122], [-26, -106], [-28, -78], [-22, -54], [8, -56], [13, -6], [30, 0]]));
      ln(body, smooth([[-4, -122], [0, -104], [-4, -80], [-10, -58]]));
      const pn = part(); ln(pn, "M46 -96H168Q180 -83 168 -70H50V-96M24 -80H50M24 -80V-73H50"); ln(pn, "M50 -97L74 -176Q150 -168 174 -98"); ln(pn, "M118 -97L112 -152M50 -97L43 -120");
      ln(pn, "M60 -70L58 0M158 -70L160 0M102 -70L100 -8M93 -6H108"); ln(pn, "M28 -80v4M32 -80v4M36 -80v4M40 -80v4M44 -80v4", true);
      const a1 = part(), a2 = part(); ln(a1, smooth([[-12, -114], [-2, -88], [14, -80], [34, -84]])); ln(a2, smooth([[-8, -112], [6, -93], [22, -87], [42, -86]]));
      movers.push((t) => { a1.setAttribute("transform", `translate(${f(Math.sin(t / 900) * 2)} ${f(Math.sin(t / 240) * 1.6)})`); a2.setAttribute("transform", `translate(${f(Math.sin(t / 1100 + 1) * 3)} ${f(Math.cos(t / 240) * 1.6)})`); });
      S = [112, -130]; swayA = 0.5;
    } else if (kind === "guitar") {
      const gb = smooth([[-30, -112], [-22, -128], [-2, -128], [12, -132], [28, -136], [40, -124], [36, -108], [22, -102], [14, -86], [-8, -78], [-26, -90], [-30, -112]]);
      blob(gb); stand(2);
      const gt = part(); ln(gt, gb); ln(gt, circ(8, -110, 6)); ln(gt, "M36 -127L94 -155L108 -164L112 -155L97 -148L40 -119"); ln(gt, "M-12 -99L98 -152", true);
      ln(body, smooth([[10, -152], [34, -126], [58, -124], [72, -141]]));
      const strum = part(); ln(strum, smooth([[-12, -150], [-36, -124], [-12, -106], [4, -108]]));
      movers.push((t) => strum.setAttribute("transform", `rotate(${f(Math.sin(t / 230) * 5)} -36 -124)`));
      S = [10, -112];
    } else if (kind === "strings") {
      const vb = smooth([[6, -158], [12, -168], [24, -171], [30, -177], [42, -179], [44, -168], [34, -164], [30, -157], [16, -152], [6, -158]]);
      blob(vb); stand(1);
      const vi = part(); ln(vi, vb); ln(vi, "M43 -174L66 -182" + circ(69, -183, 3));
      ln(body, smooth([[8, -150], [30, -132], [52, -150], [60, -177]]));
      const arm = part(), bow = part(); ln(arm, smooth([[-12, -148], [-6, -122], [12, -126], [27, -138]])); ln(bow, "M29 -128L24 -208"); ln(bow, "M31 -130L26 -206", true);
      movers.push((t) => { const a = Math.sin(t / 620) * 9; bow.setAttribute("transform", `translate(${f(-0.064 * a)} ${f(-a)})`); arm.setAttribute("transform", `rotate(${f(-a * 1.4)} -12 -148)`); });
      S = [36, -173];
    } else if (kind === "sax") {
      const tube = smooth([[11, -173], [20, -176], [26, -168], [28, -150], [32, -112], [40, -98], [52, -100], [56, -116]]);
      blob(tube); stand(-3);
      const sx = part(); ln(sx, tube); ln(sx, "M45 -123Q57 -130 68 -116"); ln(sx, smooth([[34, -150], [39, -116], [46, -107]])); ln(sx, circ(30, -140, 2.4) + circ(31, -128, 2.4), true);
      ln(body, smooth([[-12, -148], [-8, -124], [12, -124], [28, -140]])); ln(body, smooth([[2, -148], [6, -126], [20, -115], [33, -122]]));
      S = [58, -124]; swayA = 2.4;
    } else {
      blob(circ(29, -166, 5.5)); stand(0); ln(body, circ(11, -170, 2.4), true);
      const mc = part(); ln(mc, "M34 0L32 -156M20 0H48"); ln(mc, circ(29, -166, 5) + "M31 -161L33 -150");
      ln(body, smooth([[6, -150], [18, -132], [30, -146], [31, -160]]));
      const up = part(); ln(up, smooth([[-12, -148], [-30, -128], [-44, -150], [-48, -172]]));
      movers.push((t) => up.setAttribute("transform", `rotate(${f(Math.sin(t / 800) * 7)} -12 -148)`));
      S = [22, -174]; swayA = 1.4;
    }
    movers.push((t) => W.setAttribute("transform", `rotate(${f(Math.sin(t / 1500) * swayA)})`));
  
    /* the music: a staff of five lines pours out of the instrument, widens and breathes across the stage; a lit segment runs out along each line, open notes ride it */
    const Sx = ox + dir * s * S[0], Sy = baseY + s * S[1], yMin = hasW ? T + H * 0.3 : T + H * (c.node ? 0.06 : 0.13), endY = hasW ? T + H * 0.42 : T + H * (c.node ? 0.2 : 0.27);
    const Pz = [[Sx, Sy], [Sx + dir * 40, Sy - H * 0.1], [X(300), endY + H * 0.1], [X(428), endY]], ph = c.rnd(0, TAU), amp = Math.min(9, H * 0.02), GAP = tall ? 8 : c.node ? 8 : 6.5;
    const R = (u, k, t) => { const v = 1 - u, b = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u], q = [3 * v * v, 6 * v * u, 3 * u * u];
      const x = b[0] * Pz[0][0] + b[1] * Pz[1][0] + b[2] * Pz[2][0] + b[3] * Pz[3][0]; let y = b[0] * Pz[0][1] + b[1] * Pz[1][1] + b[2] * Pz[2][1] + b[3] * Pz[3][1];
      let tx = q[0] * (Pz[1][0] - Pz[0][0]) + q[1] * (Pz[2][0] - Pz[1][0]) + q[2] * (Pz[3][0] - Pz[2][0]), ty = q[0] * (Pz[1][1] - Pz[0][1]) + q[1] * (Pz[2][1] - Pz[1][1]) + q[2] * (Pz[3][1] - Pz[2][1]);
      const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; if (tx < 0) { tx = -tx; ty = -ty; }
      const gap = 1.2 + GAP * Math.pow(u, 0.7), wv = Math.sin(u * 7.5 - t / 1300 + ph) * amp * Math.min(1, u * 2.5), o = k * gap + wv;
      y = Math.max(y, yMin + 2.5 * gap + amp);
      return [x - ty * o, y + tx * o, Math.atan2(ty, tx) * 180 / Math.PI, gap]; };
    const build = (k, t) => { const pts = []; for (let i = 0; i <= 22; i++) { const p = R(i / 22, k, t); pts.push([p[0], p[1]]); } return smooth(pts); };
    const cols = [c2, ink, c3, ink, c1];
    const lines = cols.map((col, i) => { const p = K("path", { d: build(i - 2, 0), stroke: col, "stroke-width": c.node ? 2.6 : 1.5, opacity: 0.95 }, ribG); c.draw(p, 1800, 1500 + i * 90, "ease-in-out"); return p; });
    const runs = c.loop ? cols.map((col, i) => { const p = K("path", { d: build(i - 1.65, 0), stroke: cols[(i + 2) % 5], "stroke-width": 1.9, pathLength: 1, opacity: 0.9 }, ribG);
      p.style.strokeDasharray = i % 2 ? ".1 .9" : ".16 .34 .06 .44";
      p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 4600 + i * 700, delay: 3000 - i * 900, iterations: Infinity, fill: "backwards" }); c.fade(p, 600, 3000); return p; }) : [];
    const notesG = c.el("g", LA, ribG), nN = c.node ? 5 : 7, notes = [];
    for (let i = 0; i < nN; i++) { const g = c.el("g", LA, notesG), col = [ink, c3, ink, c1][i % 4];
      K("ellipse", { cx: 0, cy: 0, rx: 0.8, ry: 0.56, stroke: col, "stroke-width": 0.26, transform: "rotate(-22)" }, g);
      K("path", { d: "M.78 -.2V-3.4" + (i % 3 === 1 ? "q1.3 .7 1 2" : ""), stroke: col, "stroke-width": 0.26 }, g);
      notes.push({ g, u: (i + c.rnd(0.1, 0.9)) / nN, k: c.pick([-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2]) }); }
    c.fade(notesG, 900, 2500);
    c.frame((t) => {
      lines.forEach((p, i) => p.setAttribute("d", build(i - 2, t)));
      runs.forEach((p, i) => p.setAttribute("d", build(i - 1.65, t)));
      notes.forEach((n) => { const u = (n.u + t / 26000) % 1, p = R(u, n.k, t); n.g.setAttribute("transform", `translate(${f(p[0])} ${f(p[1])}) rotate(${f(p[2])}) scale(${f(p[3])})`); n.g.setAttribute("opacity", f(Math.max(0, Math.min(1, u * 7, (1 - u) * 5)))); });
      movers.forEach((m) => m(t));
    }, 30);
    c.after(2600, () => c.every(2300, () => { const r0 = K("circle", { cx: f(Sx), cy: f(Sy), r: 3, stroke: c3, "stroke-width": 1.6 }, fx); r0.animate([{ r: 3, opacity: 0.9 }, { r: 30 * s, opacity: 0 }], { duration: 1200, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }));
  
    if (c.node) return;
    /* comet streaks arcing round the player, outlined stars in the air, one small thing of theirs at the back of the stage */
    [[c2, 1.28, 0.5, -24, 0.18, 6800], [c3, 1.5, 0.62, 18, 0.13, 9200], [ink, 1.72, 0.44, -8, 0.1, 12400]].forEach(([col, a, b, tilt, seg, dur], i) => {
      const e = K("ellipse", { cx: f(pcx), cy: f(dcy), rx: f(dr * a), ry: f(dr * b), transform: `rotate(${tilt * dir} ${f(pcx)} ${f(dcy)})`, stroke: col, "stroke-width": 2.2 - i * 0.4, pathLength: 1, "stroke-dasharray": `${seg} ${1 - seg}`, "stroke-dashoffset": 0.3 + i * 0.37 }, fx);
      if (c.loop) e.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, delay: -i * 2100, iterations: Infinity });
      c.fade(e, 900, 2400 + i * 300); });
    for (let i = 0; i < 3; i++) star(fx, X(c.rnd(222, 384)), c.rnd(T + H * 0.37, gy - H * 0.17), c.rnd(5, 8), [c3, ink, c2][i]);
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(guitar|clef|figure|knot)$/.test(id)) : null;
    if (extra) { const sz = Math.min(56, H * 0.11); prop(c, fx, extra, X(352), gy - sz * 0.46, sz, { colors: [ink, c3, c2], echo: 1, shimmer: true, width: 1.8, delay: 2700, dur: 1200 }); }
    /* the day's new things: drawn in the accent line above it, a ring running round each, an outlined star beside (their words join the script above) */
    c.daily.forEach((d, i) => c.after(3200 + i * 900, () => {
      const sz = Math.min(40, H * 0.085), x = X(362), y = gy - H * (0.19 + i * 0.115), g = c.el("g", LA, fx);
      if ((root.PROPS || {})[d.prop]) prop(c, g, d.prop, x, y, sz, { colors: [c.accent, c3, ink], echo: 1, shimmer: true, dur: 1200, width: 1.8 });
      else star(g, x, y, sz * 0.4, c.accent);
      const ring = K("path", { d: circ(x, y, sz * 0.7), stroke: c.accent, "stroke-width": 1.1, pathLength: 1, "stroke-dasharray": ".22 .28", opacity: 0.85 }, g);
      c.fade(ring, 700, 200, 0.85); if (c.loop) ring.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 7000, iterations: Infinity });
      star(g, x + sz * 0.6, y - sz * 0.56, Math.max(4, sz * 0.14), ink);
    }));
  
    /* their words: ONE line of script text under the valance, outline only; it writes itself, holds, unwrites, and the next word takes its place. The two colour lines are <use> echoes of that same text */
    if (hasW) c.after(1500, () => {
      const id = c.uid + "w0", period = 7600, cap = Math.min(58, H * 0.115), wy = T + H * 0.175;
      const echoG = c.el("g", LA, wordsG), mainG = c.el("g", { fill: "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = K("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      [[c2, -2.5, 3], [c3, 3, -2]].forEach(([col, dx, dy]) => K("use", { href: "#" + id, stroke: col, "stroke-width": 1.5, transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG));
      let an = null;
      const show = () => {
        const w = c.nextWord(); if (!w) return;
        if (an) { try { an.cancel(); } catch (e) {} an = null; }
        t.setAttribute("font-size", 100); t.textContent = w;
        let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
        if (!len) len = w.length * 44;
        const size = Math.min(cap, 100 * 304 / len), dash = Math.round(size * 9);
        t.setAttribute("font-size", f(size));
        if (c.still || !t.animate) return;
        t.style.strokeDasharray = dash;
        an = c.loop
          ? t.animate([{ strokeDashoffset: dash, easing: "ease-in-out" }, { strokeDashoffset: 0, offset: 0.26 }, { strokeDashoffset: 0, offset: 0.84, easing: "ease-in" }, { strokeDashoffset: -dash }], { duration: period, iterations: 1, fill: "both" })
          : t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1900, fill: "both", easing: "ease-in-out" });
      };
      show(); c.every(period, show);
    });
  };

  // studio — a room given over to music: someone in headphones either at a desk producing (keys, a screen of clips with a running playhead, a pulsing monitor speaker) or sunk in an armchair listening (a giant record turning on the wall under its tonearm, a cabinet of sleeves, a conducting hand for classical); a live waveform streams across the wall, their artist or piece written in script above
  TEMPLATES.studio = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const sunC = hexOk(ex[3]) ? ex[3] : c.accent, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, coin = c.rnd(0, 1) < 0.45, hair = c.int(0, 2), lamp = c.rnd(0, 1) < 0.6, ph = c.rnd(0, TAU);
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (c.words.join(" ") + " " + (c.spec.props || []).join(" ")).toLowerCase();
    // producing or listening: their own words decide; otherwise the seed does
    const make = /produc|compos|beat|daw|synth|remix|mixing|ableton|songwrit|studio|作曲|编曲|制作/.test(said) ? true : /listen|classic|vinyl|record|fan|album|symphon|concerto|floyd|听/.test(said) ? false : coin;
    const classical = /classic|symphon|concerto|sonata|bach|mozart|beethoven|chopin|mahler|orchestra|古典/.test(said);
    const floorH = H * (tall ? 0.24 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.3;
    const s = Math.min(H * (c.node ? 0.56 : 0.5) / 200, 1.2), ox = X(c.node ? 100 : 86), lw = (c.node ? 3.6 : 2.2) / s;
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    const back = c.el("g"), floorG = c.el("g"), figG = c.el("g"), waveG = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), wordsG = c.el("g"), fx = c.el("g");
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const ease = "cubic-bezier(.2,.8,.2,1)";
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the wall: listening — a giant record turning under its tonearm; producing — a flat disc of lamp light behind the screen */
    const pcx = ox + dir * s * (make ? 134 : 70), dr = 88 * s, dcy = baseY - 112 * s, disc = c.el("g", {}, back), spin = c.el("g", {}, disc);
    const arcD = (r, a0, a1) => `M${f(pcx + r * Math.cos(a0))} ${f(dcy + r * Math.sin(a0))}A${f(r)} ${f(r)} 0 0 1 ${f(pcx + r * Math.cos(a1))} ${f(dcy + r * Math.sin(a1))}`;
    [disc, spin].forEach((g) => { g.style.transformBox = "view-box"; g.style.transformOrigin = `${f(pcx)}px ${f(dcy)}px`; });
    if (make) {
      c.el("circle", { cx: f(pcx), cy: f(dcy), r: f(dr), fill: sunC }, spin);
      c.draw(c.el("circle", { cx: f(pcx), cy: f(dcy), r: f(dr - 8), fill: "none", stroke: c3, "stroke-width": 1.5, opacity: 0.9 }, spin), 1500, 900);
    } else {
      const recC = light ? c.fg : mix(bg, paper, 0.13), grv = mix(recC, paper, light ? 0.3 : 0.22);
      c.el("circle", { cx: f(pcx), cy: f(dcy), r: f(dr), fill: recC }, spin);
      [0.9, 0.78, 0.66, 0.54].forEach((q) => c.el("circle", { cx: f(pcx), cy: f(dcy), r: f(dr * q), fill: "none", stroke: grv, "stroke-width": 1 }, spin));
      [[0.84, -0.9, -0.2], [0.72, 2.2, 2.9], [0.6, -0.7, -0.1], [0.84, 2.4, 3]].forEach(([q, a0, a1], i) => c.el("path", { d: arcD(dr * q, a0, a1), fill: "none", stroke: i % 2 ? c2 : paper, "stroke-width": 1.6, "stroke-linecap": "round", opacity: 0.7 }, spin));
      c.el("circle", { cx: f(pcx), cy: f(dcy), r: f(dr * 0.36), fill: sunC }, spin);
      c.el("circle", { cx: f(pcx), cy: f(dcy), r: f(dr * 0.29), fill: "none", stroke: c3, "stroke-width": 1.4 }, spin);
      c.el("path", { d: arcD(dr * 0.2, 0.3, 1.9), fill: "none", stroke: paper, "stroke-width": 2, "stroke-linecap": "round" }, spin);
      c.el("circle", { cx: f(pcx), cy: f(dcy), r: f(Math.max(2.5, dr * 0.04)), fill: bg }, spin);
      if (c.loop) spin.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 7200, iterations: Infinity });
      // the tonearm, resting in the groove
      const px = pcx + dir * dr * 0.98, py = dcy - dr * 0.9, qx = pcx + dir * dr * 0.5, qy = dcy - dr * 0.28, arm = c.el("g", { "stroke-linecap": "round" }, back);
      c.el("path", { d: `M${f(px)} ${f(py)}L${f(qx)} ${f(qy)}`, stroke: ink, "stroke-width": c.node ? 5 : 3.2, fill: "none" }, arm);
      c.el("path", { d: `M${f(qx + (px - qx) * 0.14)} ${f(qy + (py - qy) * 0.14)}L${f(qx)} ${f(qy)}`, stroke: c2, "stroke-width": c.node ? 10 : 7.5, fill: "none" }, arm);
      c.el("circle", { cx: f(px), cy: f(py), r: c.node ? 10 : 7, fill: c3 }, arm);
      arm.style.transformBox = "view-box"; arm.style.transformOrigin = `${f(px)}px ${f(py)}px`;
      c.fade(arm, 900, 1300);
      if (c.loop) arm.animate([{ transform: "rotate(-1.2deg)" }, { transform: "rotate(1.2deg)" }], { duration: 1800, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    }
    if (!c.still) disc.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
  
    /* the floor and a rug */
    const floorC = mix(bg, c1, 0.3), fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fl);
    c.el("path", { d: `M${f(X0)} ${f(gy + floorH * 0.5)}H${f(X1)}M${f(X0)} ${f(gy + floorH * 0.78)}H${f(X1)}`, fill: "none", stroke: mix(floorC, ink, 0.2), "stroke-width": 1 }, fl);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    c.el("ellipse", { cx: f(ox + dir * s * 84), cy: f(baseY + 2), rx: f(150 * s), ry: f(floorH * 0.22), fill: mix(floorC, paper, light ? 0.5 : 0.2) }, fl);
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* the person and their gear: one line with two colour lines riding beside it, flat prints of colour under the things */
    const G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G), blobG = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, W);
    const part = () => { const g = c.el("g", {}, W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 900 + di * 90 + (2 - i) * 90); }); di++; };
    const blob = (d, col) => c.fade(c.el("path", { d, fill: col, stroke: "none", opacity: 0.92 }, blobG), 900, 1500, 0.92);
    const movers = [], body = part(), hd = part();
    // the head, nodding, with headphones on
    const head = (x, y, r) => { ln(hd, circ(x, y, r));
      ln(hd, hair === 2 ? `M${f(x + r * 0.4)} ${f(y - r)}Q${f(x - r * 1.6)} ${f(y - r * 0.9)} ${f(x - r * 1.25)} ${f(y + r * 1.5)}` : `M${f(x - r)} ${f(y - 1)}Q${f(x - r * 0.9)} ${f(y - r * 1.3)} ${f(x + r * 0.55)} ${f(y - r * 0.95)}`);
      if (hair === 1) ln(hd, circ(x - r * 0.2, y - r * 1.25, r * 0.4));
      ln(hd, `M${f(x - r - 2)} ${f(y + 2)}A${f(r + 2)} ${f(r + 3.5)} 0 0 1 ${f(x + r + 2)} ${f(y + 2)}`);
      [x - r - 2, x + r + 2].forEach((px) => c.fade(c.el("ellipse", { cx: f(px), cy: f(y + 4), rx: 4.4, ry: 6.8, fill: c3, stroke: ink, "stroke-width": f(lw * 0.7) }, hd), 600, 1900));
      movers.push((t) => hd.setAttribute("transform", `rotate(${f(Math.sin(t / 480) * 3.2)} ${f(x)} ${f(y + r)})`)); };
    let S, Rg;
    if (make) {
      /* producing: stool, desk, keys, a screen of clips, a monitor speaker */
      blob("M20 -80H218V-72H20Z", c1); blob("M24 -88H86V-80H24Z", c3); blob("M186 -136H212V-80H186Z", c2);
      ln(body, "M-40 -50H-6M-34 -50L-38 0M-12 -50L-8 0"); head(-10, -136, 13);
      ln(body, smooth([[-12, -122], [-26, -106], [-28, -78], [-22, -54], [8, -56], [13, -6], [30, 0]]));
      ln(body, smooth([[-4, -122], [0, -104], [-4, -80], [-10, -58]]));
      const scr = c.el("g", {}, W), scrC = mix(bg, light ? c.fg : c1, light ? 0.88 : 0.24), clips = [];
      c.el("rect", { x: 96, y: -162, width: 80, height: 62, fill: scrC }, scr);
      for (let r = 0; r < 4; r++) { let x = 100; while (x < 164) { const wd = Math.min(c.rnd(8, 26), 172 - x);
        if (c.rnd(0, 1) < 0.82) clips.push(c.el("rect", { x: f(x), y: f(-157 + r * 13.5), width: f(wd), height: 9, rx: 1.5, fill: [c2, c3, sunC, paper][r] }, scr)); x += wd + 3; } }
      const play = c.el("rect", { x: c.loop ? 99 : 141, y: -160, width: 1.3, height: 58, fill: paper }, scr);
      c.fade(scr, 800, 1500);
      if (c.loop) { play.animate([{ transform: "translateX(0px)" }, { transform: "translateX(74px)" }], { duration: 5200, iterations: Infinity });
        c.after(2600, () => c.every(900, () => { const e = c.pick(clips); if (e) e.animate([{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }], { duration: 700 }); })); }
      const dk = part(); ln(dk, "M18 -80H220M18 -72H220M18 -80V-72M220 -80V-72M36 -72L35 0M208 -72L210 0");
      ln(dk, "M96 -162H176V-100H96ZM136 -100V-82M124 -81H148"); ln(dk, "M24 -80V-88H86V-80");
      ln(dk, "M30 -88v4.5M36 -88v4.5M42 -88v4.5M48 -88v4.5M54 -88v4.5M60 -88v4.5M66 -88v4.5M72 -88v4.5M78 -88v4.5", true);
      ln(dk, "M186 -80V-136H212V-80"); ln(dk, circ(199, -122, 4), true);
      const wf = c.el("circle", { cx: 199, cy: -100, r: 8, fill: "none", stroke: ink, "stroke-width": f(lw) }, W); c.fade(wf, 600, 1900);
      const a1 = part(), a2 = part(); ln(a1, smooth([[-12, -114], [-2, -92], [16, -86], [38, -90]])); ln(a2, smooth([[-8, -112], [8, -96], [28, -91], [58, -90]]));
      movers.push((t) => { a1.setAttribute("transform", `translate(${f(Math.sin(t / 900) * 2)} ${f(Math.sin(t / 240) * 1.5)})`); a2.setAttribute("transform", `translate(${f(Math.sin(t / 1100 + 1) * 4)} ${f(Math.cos(t / 240) * 1.5)})`);
        wf.setAttribute("r", f(7 + Math.abs(Math.sin(t / 230)) * 1.8)); });
      S = [199, -140]; Rg = [199, -100];
    } else {
      /* listening: armchair, a cabinet of records, a sleeve on the floor */
      const chair = "M-52 -14V-112Q-54 -128 -40 -128Q-27 -128 -28 -106L-26 -58H34Q42 -58 42 -46V-14Z";
      blob(chair, c1); blob("M118 -62H214V-6H118Z", c1); blob("M122 -36H210V-9H122Z", mix(c1, bg, 0.55));
      blob("M150 -33H158V-9H150Z", c2); blob("M162 -31H168V-9H162Z", c3); blob("M174 -34H187V-9H174Z", sunC); blob("M92 -32L114 -36L117 -1L95 0Z", c2);
      const ch = part(); ln(ch, chair); ln(ch, "M-46 -14V0M36 -14V0");
      head(-14, -138, 13);
      ln(body, smooth([[-18, -124], [-31, -104], [-30, -78], [-20, -60], [20, -64], [38, -58], [42, -6], [58, 0]]));
      ln(body, smooth([[-8, -124], [-4, -106], [-8, -86], [-10, -72]]));
      const leg = part(); ln(leg, smooth([[-10, -66], [24, -74], [48, -62], [62, -41], [77, -40]]));
      movers.push((t) => leg.setAttribute("transform", `rotate(${f(Math.max(0, Math.sin(t / 240)) * 3.5)} 24 -74)`));
      ln(body, smooth([[-14, -114], [-22, -92], [-6, -78], [14, -76]]));
      const arm = part();
      if (classical) { ln(arm, smooth([[-8, -116], [10, -104], [26, -120], [34, -142]])); ln(arm, "M34 -142L50 -168", true);
        movers.push((t) => arm.setAttribute("transform", `rotate(${f(Math.sin(t / 700) * 10 + Math.sin(t / 350) * 3)} -8 -116)`)); }
      else { blob("M24 -110H54V-80H24Z", c3); ln(arm, "M24 -110H54V-80H24Z"); ln(arm, circ(39, -95, 8), true); ln(arm, smooth([[-8, -114], [2, -96], [14, -88], [25, -90]]));
        movers.push((t) => arm.setAttribute("transform", `translate(0 ${f(Math.sin(t / 1300) * 1.2)})`)); }
      const cb = part(); ln(cb, "M118 -62H214V-6H118ZM124 -6V0M208 -6V0M118 -36H214");
      ln(cb, "M126 -33V-9M131 -33V-9M136 -32V-9M141 -33L146 -9M192 -33V-9M197 -32V-9M203 -33L206 -9", true);
      ln(cb, "M126 -62V-69H170V-62M132 -69V-72.5H164V-69"); ln(cb, "M166 -70V-79L152 -74", true);
      if (lamp) { blob("M185 -84L189 -106H203L207 -84Z", sunC); ln(cb, "M196 -62V-84M185 -84L189 -106H203L207 -84Z"); }
      ln(cb, "M92 -32L114 -36L117 -1L95 0Z"); ln(cb, circ(105, -17, 7), true);
      S = [3, -134]; Rg = S;
    }
    movers.push((t) => body.setAttribute("transform", `rotate(${f(Math.sin(t / 1500) * 0.6)})`));
  
    /* the sound: a live waveform leaves the speaker (or the headphones) and runs across the wall */
    const Sx = ox + dir * s * S[0], Sy = baseY + s * S[1], Ex = make ? X(-34) : X(434), endY = T + H * (w0 ? 0.37 : c.node ? 0.2 : 0.3), amp = Math.min(11, H * 0.025);
    const build = (k, t) => { const pts = []; for (let i = 0; i <= 48; i++) { const u = i / 48, v = 1 - u, e = 1 - v * v * v * v * v, on = Math.min(1, u * 5), env = on * amp * (0.55 + 0.45 * Math.sin(u * 5 - t / 1500 + ph));
      pts.push([Sx + (Ex - Sx) * u, Sy + (endY - Sy) * e + (Math.sin(u * 30 - t / 300 + k * 0.7) * 0.65 + Math.sin(u * 11 + t / 800 + k) * 0.35) * env + k * 2.2 * on]); } return smooth(pts); };
    const lines = [[c2, -1], [c3, 1], [ink, 0]].map(([col, k], i) => { const p = c.el("path", { d: build(k, 0), stroke: col, "stroke-width": c.node ? 2.8 : k ? 1.4 : 1.7, opacity: k ? 0.9 : 1 }, waveG); c.draw(p, 1800, 1500 + i * 120, "ease-in-out"); p._k = k; return p; });
    c.frame((t) => { lines.forEach((p) => p.setAttribute("d", build(p._k, t))); movers.forEach((m) => m(t)); }, 30);
    const rx0 = ox + dir * s * Rg[0], ry0 = baseY + s * Rg[1];
    c.after(2600, () => c.every(2300, () => { const r0 = c.el("circle", { cx: f(rx0), cy: f(ry0), r: 3, fill: "none", stroke: c3, "stroke-width": 1.6 }, fx); r0.animate([{ r: 3, opacity: 0.9 }, { r: 30 * s, opacity: 0 }], { duration: 1200, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }));
  
    if (c.node) return;
    /* light in the air; one thing of theirs pinned on the wall like a poster */
    for (let i = 0; i < 3; i++) sparkle(c, fx, X(c.rnd(24, 376)), c.rnd(T + H * 0.4, T + H * 0.46), c.rnd(3.5, 6), [c3, ink, c2][i]);
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(figure|knot)$/.test(id)) : null;
    if (extra) { const sz = Math.min(44, H * 0.09), ex0 = make ? X(368) : X(36), ey = T + H * 0.45;
      c.draw(c.el("rect", { x: f(ex0 - sz * 0.62), y: f(ey - sz * 0.62), width: f(sz * 1.24), height: f(sz * 1.24), fill: "none", stroke: ink, "stroke-width": 1.2, opacity: 0.7 }, fx), 800, 2600);
      prop(c, fx, extra, ex0, ey, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2800, dur: 1200 }); }
  
    /* their words: the artist or piece in script on the wall, a line beneath it, a line on the floor */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(54, H * 0.11), wy = T + H * 0.165;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.28, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(288), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 200 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // reading — an evening in the armchair under a pendant lamp, a wall of books behind: the reader turns pages and the world of the book (a constellation and temple, a ringed planet, a ship at sea or mountains with birds, chosen from their words) rises out of it on a stream of lines; their book written in script on the wall, a stack of finished books with a mug beside the chair
  TEMPLATES.reading = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, XL = Math.min(c.x0, 400 - c.x1) - 12, XR = 400 - XL;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x);
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase(), guess = c.pick(["myth", "scifi", "voyage", "land"]);
    const kind = /myth|legend|gods?\b|greek|norse|epic|saga|神话/.test(said) ? "myth" : /sci-?fi|science fiction|chiang|space|robot|\bai\b|三体|科幻/.test(said) ? "scifi" : /\bsea\b|ocean|voyage|travel|sail|island|adventure|航海/.test(said) ? "voyage" : guess;
    const many = (said.match(/\d+/g) || []).some((n) => +n >= 20 && +n < 1000);
    const hair = c.int(0, 2), specs = c.rnd(0, 1) < 0.45, nBig = c.int(8, 10), nSmall = c.int(3, 6);
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const ease = "cubic-bezier(.2,.8,.2,1)", movers = [];
  
    /* the world of the book: a flat disc with what they read about drawn on it (coordinates in hundredths of its radius) */
    const vision = (parent, vx, vy, vr, lw, at) => {
      const q = 100 / vr, w = lw * q, dcol = kind === "myth" ? mix(bg, c2, 0.5) : kind === "scifi" ? mix(bg, c1, 0.55) : sunC;
      const g = c.el("g", { transform: `translate(${f(vx)} ${f(vy)}) scale(${(vr / 100).toFixed(3)})` }, parent);
      const disc = c.el("circle", { cx: 0, cy: 0, r: 100, fill: dcol }, g);
      disc.style.transformBox = "fill-box"; disc.style.transformOrigin = "center";
      c.anim(disc, [{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1300, delay: at, fill: "both", easing: ease });
      c.draw(c.el("circle", { cx: 0, cy: 0, r: 91, fill: "none", stroke: c3, "stroke-width": f(1.5 * q), opacity: 0.9 }, g), 1500, at + 600);
      const m = c.el("g", {}, g), P = (d, a) => S(m, d, Object.assign({ stroke: ink, "stroke-width": f(w) }, a));
      c.fade(m, 900, at + 700);
      if (kind === "myth") {
        c.draw(P("M-70 -8L-42 -36L-10 -20L12 -50L22 -2L-8 10L-10 -20", { "stroke-width": f(w * 0.6), opacity: 0.85 }), 1400, at + 900);
        [[-70, -8, 9], [-42, -36, 7], [-10, -20, 10], [12, -50, 8], [22, -2, 7], [-8, 10, 8]].forEach(([x, y, r], i) => sparkle(c, m, x, y, r, i % 2 ? c3 : paper));
        c.el("path", { d: "M6 -19A20 20 0 1 0 6 19A24.4 24.4 0 0 1 6 -19Z", fill: paper, transform: "translate(58 -50) rotate(-24)" }, m);
        c.draw(P("M-34 80H34M-32 46H32L0 28Z"), 900, at + 1200);
        c.draw(P("M-22 46V80M-8 46V80M8 46V80M22 46V80", { stroke: c3 }), 900, at + 1400);
      } else if (kind === "scifi") {
        const rg = c.el("g", { transform: "rotate(-18)" }, m);
        c.el("ellipse", { cx: 0, cy: 0, rx: 78, ry: 20, fill: "none", stroke: ink, "stroke-width": f(w) }, rg);
        c.el("circle", { cx: 0, cy: 0, r: 40, fill: c3 }, rg);
        S(rg, "M-36 -14Q0 -4 36 -16M-38 10Q0 22 37 8", { stroke: dcol, "stroke-width": f(w * 0.8) });
        S(rg, circ(0, 0, 40), { stroke: ink, "stroke-width": f(w) });
        S(rg, "M-78 0A78 20 0 0 0 78 0", { stroke: ink, "stroke-width": f(w) });
        const run = c.el("ellipse", { cx: 0, cy: 0, rx: 78, ry: 20, fill: "none", stroke: c2, "stroke-width": f(w * 1.2), pathLength: 1, "stroke-linecap": "round" }, rg);
        run.style.strokeDasharray = ".12 .88";
        if (c.loop) run.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 5200, iterations: Infinity });
        const mo = c.el("circle", { cx: 94, cy: 0, r: 7, fill: paper }, rg);
        movers.push((t) => { const a = t / 2400; mo.setAttribute("cx", f(Math.cos(a) * 94)); mo.setAttribute("cy", f(Math.sin(a) * 30)); });
        sparkle(c, m, -60, -56, 8, paper); sparkle(c, m, 58, -62, 6, c2); sparkle(c, m, -48, 62, 6, paper);
      } else if (kind === "voyage") {
        const boat = c.el("g", {}, m);
        c.el("path", { d: "M5 -54L44 12H5Z", fill: c3 }, boat); c.el("path", { d: "M-5 -42L-34 12H-5Z", fill: paper }, boat);
        c.el("path", { d: "M-40 22H40L28 42H-28Z", fill: paper }, boat); c.el("path", { d: "M0 -60l15 5l-15 5Z", fill: c1 }, boat);
        S(boat, "M5 -54L44 12H5ZM-5 -42L-34 12H-5ZM-40 22H40L28 42H-28ZM0 22V-60", { stroke: ink, "stroke-width": f(w * 0.8) });
        boat.style.transformBox = "fill-box"; boat.style.transformOrigin = "50% 100%";
        if (c.loop) boat.animate([{ transform: "rotate(-3deg)" }, { transform: "rotate(3.5deg)" }], { duration: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
        [paper, ink, c2].forEach((col, i) => { const y = 46 + 15 * i, half = 82 - 12 * i, n = Math.floor(2 * half / 14); let d = `M${-half} ${y}q7 -5 14 0`;
          for (let j = 1; j < n; j++) d += "t14 0";
          const wv = P(d, { stroke: col, "stroke-width": f(w * 0.8) });
          if (c.loop) wv.animate([{ transform: "translateX(-6px)" }, { transform: "translateX(6px)" }], { duration: 2400 + i * 700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
        P("M-70 -40q6 -6 12 0q6 -6 12 0M50 -62q4.5 -5 9 0q4.5 -5 9 0", { "stroke-width": f(w * 0.7) });
      } else {
        c.el("path", { d: "M-88 46L-46 -14L-24 14L12 -40L72 46Z", fill: c1 }, m);
        c.draw(P("M-88 46L-46 -14L-24 14L12 -40L72 46"), 1200, at + 900);
        P("M-58 2l8 6l6 -8l8 7M-2 -18l8 8l7 -9l9 9l6 -5", { stroke: paper, "stroke-width": f(w * 0.7) });
        P("M-60 78Q-20 60 6 70T50 52", { stroke: paper, "stroke-width": f(w * 0.9), "stroke-dasharray": "2 7" });
        P(circ(52, -50, 11), { stroke: paper, "stroke-width": f(w * 0.8) });
        [[-44, -46, 9], [-30, -70, 7], [-60, -64, 6]].forEach(([x, y, a], i) => { const b = P(`M${f(x - a)} ${f(y)}q${f(a / 2)} ${f(-a * 0.7)} ${f(a)} 0q${f(a / 2)} ${f(-a * 0.7)} ${f(a)} 0`, { "stroke-width": f(w * 0.8) });
          b.style.transformBox = "fill-box"; b.style.transformOrigin = "center";
          if (c.loop) b.animate([{ transform: "scaleY(1) translateY(0px)" }, { transform: "scaleY(.35) translateY(-3px)" }], { duration: 380 + i * 60, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
      }
    };
  
    /* node: an open book with its world risen above it */
    if (c.node) { const g = c.el("g");
      vision(g, 200, 124, 94, 3.4, 100);
      c.el("path", { d: "M200 262L72 236V338L200 364L328 338V236Z", fill: c3, transform: "translate(5 9)" }, g);
      c.el("path", { d: "M200 262L72 236V338L200 364L328 338V236Z", fill: paper }, g);
      c.draw(S(g, "M96 266L176 282M96 288L176 304M96 310L150 321M224 282L304 266M224 304L304 288M250 321L304 310", { stroke: c2, "stroke-width": 3.5 }), 900, 700);
      c.draw(S(g, "M200 262L72 236V338L200 364L328 338V236ZM200 262V364", { stroke: light ? ink : mix(bg, c1, 0.3), "stroke-width": 5 }), 1100, 300);
      sparkle(c, g, 46, 170, 13, c3); sparkle(c, g, 356, 196, 10, ink);
      c.frame((t) => movers.forEach((m) => m(t)), 30);
      return; }
  
    const floorH = H * 0.2, gy = B - floorH, baseY = gy + floorH * 0.36, s = Math.min(1.4, H * 0.0027), OX = 180, lw = 2.2 / s;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const M = c.el("g", flip ? { transform: "translate(400 0) scale(-1 1)" } : {});
    const back = c.el("g", {}, M), shelfG = c.el("g", {}, M), floorG = c.el("g", {}, M), lampG = c.el("g", {}, M), visG = c.el("g", {}, M), figG = c.el("g", {}, M), stackG = c.el("g", {}, M), ribG = c.el("g", { fill: "none", "stroke-linecap": "round" }, M), fx = c.el("g", {}, M);
    const propsG = c.el("g"), wordsG = c.el("g");
    c.el("rect", { x: f(XL), y: f(T - 4), width: f(XR - XL), height: f(H + 8), fill: bg }, back);
  
    /* the wall of books behind the chair; now and then one is tipped out */
    const sx1 = 114, shelfC = mix(bg, c1, 0.2), boardC = mix(shelfC, ink, 0.35), rowH = tall ? 62 : Math.max(44, H * 0.125), books = [];
    const cols = [c1, c2, c3, sunC, paper, mix(c2, bg, 0.4), mix(c3, bg, 0.35)];
    c.el("rect", { x: f(XL), y: f(T - 4), width: f(sx1 - XL), height: f(gy - T + 4), fill: shelfC }, shelfG);
    for (let y = gy; y > T - rowH; y -= rowH) {
      let x = XL + 4;
      while (x < sx1 - 8) { const w = c.rnd(7, 13), r = c.rnd(0, 1), h = rowH * c.rnd(0.55, 0.86), col = c.pick(cols);
        if (r < 0.1) { x += c.rnd(8, 16); continue; }
        if (x + w > sx1 - 4) break;
        const b = c.el("rect", { x: f(x), y: f(y - 3 - h), width: f(w), height: f(h), rx: 1, fill: col }, shelfG);
        if (r > 0.88) { b.setAttribute("transform", `rotate(9 ${f(x)} ${f(y - 3)})`); x += h * 0.16; }
        else { books.push(b); if (w > 10.5) c.el("rect", { x: f(x + 1.5), y: f(y - 3 - h + 6), width: f(w - 3), height: 2, fill: boardC, opacity: 0.7 }, shelfG); }
        x += w + 0.8; }
      c.el("rect", { x: f(XL), y: f(y - 3), width: f(sx1 - XL), height: 3, fill: boardC }, shelfG);
    }
    c.el("rect", { x: f(sx1 - 3), y: f(T - 4), width: 4, height: f(gy - T + 4), fill: boardC }, shelfG);
    c.fade(shelfG, 900, 100);
    c.after(4200, () => c.every(3800, () => { const b = c.pick(books); if (b) b.animate([{ transform: "translateY(0px)" }, { transform: "translateY(-6px)", offset: 0.3 }, { transform: "translateY(-6px)", offset: 0.7 }, { transform: "translateY(0px)" }], { duration: 1800, easing: "ease-in-out" }); }));
  
    /* the floor and the rug */
    const floorC = mix(bg, c1, 0.3), fl = c.el("g", {}, floorG), rcx = OX + 10, rry = floorH * 0.26;
    c.el("rect", { x: f(XL), y: f(gy), width: f(XR - XL), height: f(floorH + 8), fill: floorC }, fl);
    c.el("path", { d: `M${f(XL)} ${f(gy)}H${f(XR)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    c.el("ellipse", { cx: f(rcx), cy: f(baseY + 2), rx: f(120 * s), ry: f(rry), fill: mix(floorC, c2, 0.4) }, fl);
    const dots = c.el("ellipse", { cx: f(rcx), cy: f(baseY + 2), rx: f(108 * s), ry: f(rry * 0.8), fill: "none", stroke: paper, "stroke-width": 1.8, "stroke-dasharray": "1 7", "stroke-linecap": "round", opacity: 0.6 }, fl);
    if (c.loop) dots.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -64 }], { duration: 9000, iterations: Infinity });
    c.anim(fl, [{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0px)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* the pendant lamp and its cone of light */
    const lx = OX + 8 * s, ly = Math.min(T + H * 0.27, baseY - 136 * s - 50), lg = c.el("g", {}, lampG), cone = c.el("g", {}, lampG);
    c.fade(c.el("path", { d: `M${f(lx - 20)} ${f(ly)}H${f(lx + 20)}L${f(OX + 108 * s)} ${f(baseY)}H${f(OX - 92 * s)}Z`, fill: light ? c3 : paper, opacity: light ? 0.16 : 0.09 }, cone), 1200, 900, light ? 0.16 : 0.09);
    if (c.loop) c.after(2400, () => cone.animate([{ opacity: 1 }, { opacity: 0.55 }], { duration: 3800, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
    S(lg, `M${f(lx)} ${f(T - 6)}V${f(ly - 18)}`, { stroke: ink, "stroke-width": 1.4 });
    c.el("circle", { cx: f(lx), cy: f(ly + 1), r: 5.5, fill: paper }, lg);
    c.el("path", { d: `M${f(lx - 22)} ${f(ly)}L${f(lx - 10)} ${f(ly - 19)}H${f(lx + 10)}L${f(lx + 22)} ${f(ly)}Z`, fill: sunC }, lg);
    S(lg, `M${f(lx - 22)} ${f(ly)}H${f(lx + 22)}`, { stroke: c3, "stroke-width": 2 });
    c.anim(lg, [{ transform: `translateY(${f(T - ly - 30)}px)` }, { transform: "translateY(0px)" }], { duration: 1000, delay: 300, fill: "both", easing: ease });
    for (let i = 0; i < 3; i++) { const d = c.el("circle", { cx: f(lx + c.rnd(-26, 34) * s), cy: f(c.rnd(ly + 26, baseY - 150 * s)), r: 1.5, fill: paper, opacity: 0.7 }, fx);
      c.fade(d, 600, 1600, 0.7);
      if (c.loop) d.animate([{ transform: "translate(0px,6px)", opacity: 0.15 }, { transform: `translate(${f(c.rnd(-6, 6))}px,-8px)`, opacity: 0.8 }], { duration: c.rnd(2600, 4200), delay: 2300, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
  
    /* the armchair: a flat print of colour slightly off its outline */
    const G = c.el("g", { transform: `translate(${f(OX)} ${f(baseY)}) scale(${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG);
    const chairD = "M-58 -8L-66 -116Q-66 -137 -46 -136Q-28 -135 -26 -116L-22 -60H40Q50 -60 49 -48L46 -8Z";
    const print = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, G);
    c.el("path", { d: chairD, fill: c1 }, print);
    c.el("path", { d: "M-24 -60H42Q49 -60 48 -50H-23Z", fill: mix(c1, bg, 0.25) }, print);
    c.el("path", { d: "M-30 -84H22Q32 -84 32 -74V-60H-28Z", fill: mix(c1, bg, 0.32) }, print);
    c.fade(print, 800, 500);
    c.draw(S(G, chairD, { stroke: c3, "stroke-width": f(lw * 0.85), opacity: 0.9, transform: `translate(${f(-1.5 / s)} ${f(1.5 / s)})` }), 1100, 800);
    c.draw(S(G, chairD + "M-52 -8L-55 0M40 -8L43 0", { stroke: ink, "stroke-width": f(lw) }), 1100, 700);
  
    /* the reader: one line with two colour lines riding beside it */
    const W = c.el("g", {}, G);
    const layers = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, W));
    let di = 0;
    const ln = (d, thin) => { layers.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 1100 + di * 110 + (2 - i) * 90); }); di++; };
    ln(circ(-2, -124, 12));
    ln(hair === 2 ? "M2.8 -136Q-21 -135 -17 -106" : "M-14 -125Q-13 -139.5 4.6 -135.4");
    if (hair === 1) ln(circ(-14.6, -133.6, 5));
    if (specs) ln(circ(6, -124, 3.6) + "M2.4 -124L-9 -126", true);
    ln(smooth([[-10, -112], [-24, -98], [-26, -76], [-20, -61], [14, -59], [40, -61], [46, -40], [46, -8], [52, -2], [68, 0]]));
    ln(smooth([[-1, -111], [4, -96], [2, -82], [10, -75], [32, -77], [50, -74], [58, -58], [58, -30], [58, -13], [70, -6], [69, 0]]));
    ln(smooth([[-8, -106], [-2, -88], [12, -82], [29, -89]]));
    ln(smooth([[-2, -104], [8, -93], [24, -90], [42, -90]]));
  
    /* the book in their hands; a page turns every few seconds */
    const bookG = c.el("g", {}, W), bookD = "M22 -109L36 -105L50 -109V-90L36 -86L22 -90Z";
    c.el("path", { d: bookD, fill: c3, transform: "translate(1.6 2.2)" }, bookG);
    c.el("path", { d: bookD, fill: paper }, bookG);
    S(bookG, "M25 -103l8 2.3M25 -98l8 2.3M39 -100.7l8 -2.3M39 -95.7l8 -2.3", { stroke: c2, "stroke-width": f(lw * 0.5) });
    S(bookG, bookD + "M36 -105V-86", { stroke: light ? ink : mix(bg, c1, 0.3), "stroke-width": f(lw * 0.7) });
    const leaf = c.el("path", { d: "M36 -105L50 -109V-90L36 -86Z", fill: paper, stroke: light ? ink : mix(bg, c1, 0.3), "stroke-width": f(lw * 0.6), "stroke-linejoin": "round" }, bookG);
    leaf.style.transformBox = "fill-box"; leaf.style.transformOrigin = "0% 50%";
    c.fade(bookG, 600, 1900);
    c.after(4600, () => c.every(5200, () => leaf.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(-1)" }], { duration: 760, easing: "ease-in-out" })));
    movers.push((t) => W.setAttribute("transform", `rotate(${f(Math.sin(t / 1700) * 0.5)})`));
  
    /* the stack of finished books beside the chair (taller for those who count theirs), a mug or one thing of theirs on top */
    const Xs = 334, sb = baseY + 6, bh = tall ? 12 : Math.max(8, H * 0.023), nSt = Math.min(many ? nBig : nSmall, tall ? 10 : 9), off = c.int(0, 6);
    for (let i = 0; i < nSt; i++) { const w = c.rnd(40, 56), x = Xs + c.rnd(-6, 6) - w / 2, y = sb - (i + 1) * bh, col = cols[(i * 3 + off) % cols.length], g = c.el("g", {}, stackG);
      c.el("rect", { x: f(x), y: f(y), width: f(w), height: f(bh - 1), rx: 1.5, fill: col }, g);
      S(g, `M${f(x + 4)} ${f(y + bh / 2 - 0.5)}H${f(x + w - 9)}`, { stroke: mix(col, ink, 0.5), "stroke-width": 1 });
      c.anim(g, [{ transform: "translateY(-34px)", opacity: 0 }, { transform: "translateY(0px)", opacity: 1 }], { duration: 520, delay: 1400 + i * 110, fill: "both", easing: ease }); }
    const st = sb - nSt * bh, extra = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure|book)$/.test(id)) : null;
    if (extra) { const sz = Math.min(44, H * 0.1); prop(c, propsG, extra, X(Xs), st - sz / 2 - 1, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
    else { const mug = c.el("g", {}, stackG);
      S(mug, `M${f(Xs + 6)} ${f(st - 10.5)}q7 0 7 4t-7 4`, { stroke: paper, "stroke-width": 2 });
      c.el("rect", { x: f(Xs - 7), y: f(st - 13), width: 14, height: 13, rx: 2, fill: paper }, mug);
      S(mug, `M${f(Xs - 7)} ${f(st - 9)}h14`, { stroke: sunC, "stroke-width": 2 });
      const stm = S(mug, `M${f(Xs - 3)} ${f(st - 17)}q-4 -5 0 -10t0 -10M${f(Xs + 3)} ${f(st - 16)}q4 -5 0 -10t0 -9`, { stroke: ink, "stroke-width": 1.2, opacity: 0.7 });
      if (c.loop) { stm.setAttribute("pathLength", 1); stm.style.strokeDasharray = ".3 .25"; stm.animate([{ strokeDashoffset: 0.55 }, { strokeDashoffset: 0 }], { duration: 2200, iterations: Infinity }); }
      c.fade(mug, 600, 1700 + nSt * 110); }
  
    /* what the book opens onto, and the stream of lines that carries pages up into it */
    const VX = 300, VR = Math.min(66, H * 0.155), VY = T + H * (w0 ? 0.37 : 0.31);
    vision(visG, VX, VY, VR, 1.8, 1500);
    const Bk = [OX + 36 * s, baseY - 112 * s], E = [VX - VR * 0.72, VY + VR * 0.7], Pz = [Bk, [Bk[0] + 44 * s, Bk[1] - 16 * s], [E[0] - 64, E[1] + 22], E], ph = c.rnd(0, TAU), amp = Math.min(6, H * 0.012);
    const R = (u, k, t) => { const v = 1 - u, b = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u], q = [3 * v * v, 6 * v * u, 3 * u * u];
      const x = b[0] * Pz[0][0] + b[1] * Pz[1][0] + b[2] * Pz[2][0] + b[3] * Pz[3][0], y = b[0] * Pz[0][1] + b[1] * Pz[1][1] + b[2] * Pz[2][1] + b[3] * Pz[3][1];
      let tx = q[0] * (Pz[1][0] - Pz[0][0]) + q[1] * (Pz[2][0] - Pz[1][0]) + q[2] * (Pz[3][0] - Pz[2][0]), ty = q[0] * (Pz[1][1] - Pz[0][1]) + q[1] * (Pz[2][1] - Pz[1][1]) + q[2] * (Pz[3][1] - Pz[2][1]);
      const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const o = k * (0.8 + 4.2 * Math.pow(u, 0.8)) + Math.sin(u * 6 - t / 1100 + ph) * amp * Math.sin(Math.PI * u);
      return [x - ty * o, y + tx * o]; };
    const build = (k, t) => { const pts = []; for (let i = 0; i <= 18; i++) pts.push(R(i / 18, k, t)); return smooth(pts); };
    const lines = [c2, ink, c3].map((col, i) => { const p = c.el("path", { d: build(i - 1, 0), stroke: col, "stroke-width": 1.4, opacity: 0.95 }, ribG); c.draw(p, 1500, 2300 + i * 100, "ease-in-out"); return p; });
    const ridG = c.el("g", {}, ribG), riders = [];
    for (let i = 0; i < 5; i++) { const g = c.el("g", {}, ridG);
      if (i % 2) c.el("path", { d: starD(0, 0, 4), fill: c3 }, g);
      else c.el("rect", { x: -2.6, y: -3.3, width: 5.2, height: 6.6, rx: 0.6, fill: paper, stroke: light ? ink : c2, "stroke-width": 0.7 }, g);
      riders.push({ g, u: (i + c.rnd(0.1, 0.9)) / 5, k: c.pick([-1, -0.5, 0, 0.5, 1]), r: c.rnd(0, 360), sp: c.pick([-1, 1]) }); }
    c.fade(ridG, 900, 3200);
    c.frame((t) => {
      lines.forEach((p, i) => p.setAttribute("d", build(i - 1, t)));
      riders.forEach((n) => { const u = (n.u + t / 9000) % 1, p = R(u, n.k, t);
        n.g.setAttribute("transform", `translate(${f(p[0])} ${f(p[1])}) rotate(${f(n.r + n.sp * t / 14)}) scale(${f(0.7 + u * 0.6)})`);
        n.g.setAttribute("opacity", f(Math.max(0, Math.min(1, u * 6, (1 - u) * 5)))); });
      movers.forEach((m) => m(t));
    }, 30);
    c.after(3000, () => c.every(2600, () => { const r0 = c.el("circle", { cx: f(Bk[0]), cy: f(Bk[1]), r: 3, fill: "none", stroke: c3, "stroke-width": 1.5 }, fx); r0.animate([{ r: 3, opacity: 0.9 }, { r: 24 * s, opacity: 0 }], { duration: 1200, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }));
  
    /* light caught in the air round the vision */
    sparkle(c, fx, Math.min(388, VX + VR + c.rnd(-4, 10)), VY - VR * c.rnd(0.5, 0.9), c.rnd(4, 6), c3);
    sparkle(c, fx, VX - VR - c.rnd(8, 20), VY - VR * c.rnd(0.2, 0.7), c.rnd(3.5, 5.5), ink);
    sparkle(c, fx, c.rnd(236, 276), VY + VR + c.rnd(14, 24), c.rnd(3, 4.5), c2);
  
    /* their words: the book in script on the wall (written once, its colour lines echo that one line), a line under the stack, a line on the floor */
    const place = (t, x, y) => { if (t) { t.setAttribute("x", f(Math.min(Math.max(x, 8 + t._hw), 392 - t._hw))); t.setAttribute("y", f(y)); t.setAttribute("stroke", floorC); } };
    if (w0) c.after(1500, () => {
      const id = c.uid + "rw", cap = Math.min(tall ? 52 : 40, H * 0.1), wy = T + H * 0.12;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: f(X(300)), y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 176 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) place(label(c, wordsG, w1, X(Xs), baseY + 24, { size: 10.5, fill: ink, opacity: 0.95, delay: 2900, maxW: 124 }), X(Xs), baseY + 24);
    if (w2) place(label(c, wordsG, w2, X(118), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3200, maxW: 190 }), X(118), B - (c.card ? 26 : 12));
  };

  // screen — a night in front of the screen, seen from behind the sofa or the cinema seats: one or two viewers lit by a big glowing picture (a film landscape, an anime moon, a haunted house or a video with a play bar, chosen from their words), popcorn popping, their title written on the screen with a subtitle under it
  TEMPLATES.screen = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, ink = c.fg, hi = c.accent, N = c.node;
    const paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", sunC = hexOk(ex[3]) ? ex[3] : hi;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    // what is on: their own words decide; otherwise the seed does
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase(), guess = c.pick(["film", "film", "anime", "tube", "horror"]);
    const kind = /anime|manga|sailor|ghibli|miyazaki|hololive|vtuber|otaku|shonen|アニメ|动漫|動漫|动画/.test(said) ? "anime"
      : /horror|scary|ghost|zombie|vampire|slasher|haunt|恐怖/.test(said) ? "horror"
      : /youtube|twitch|stream|vlog|bilibili/.test(said) ? "tube"
      : /film|movie|cinema|letterboxd|criterion|电影|電影|映画/.test(said) ? "film"
      : /\btv\b|shows?\b|series|sitcom|netflix|episode|drama|剧/.test(said) ? "tube" : guess;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const cinema = c.rnd(0, 1) < (kind === "film" ? 0.7 : kind === "horror" ? 0.45 : 0.12) && !N, two = c.rnd(0, 1) < 0.42 && !N, hairA = c.int(0, 2), hairB = c.int(0, 2);
    const sw = 328, sx0 = 36, sx1 = 364, sh = N ? 190 : Math.min(H * 0.36, 204), sy0 = T + (N ? 40 : H * (tall ? 0.16 : 0.07)), sy1 = sy0 + sh, q = sh / 160;
    const fh = N ? 110 : Math.min(H * 0.33, 210), gy = B - fh, k = N ? 1.5 : Math.min(fh / 132, (gy - sy1 - 4) / 90), lw = N ? 4 : 2, ay = cinema ? gy : gy - 14;
    const scr = light ? mix(ink, c1, 0.2) : mix(mix(bg, "#04050c", 0.5), c2, 0.1), sIn = light ? mix(bg, "#ffffff", 0.4) : paper;
    const sofaC = mix(bg, c1, 0.34), skin = mix(paper, c3, 0.4), popC = mix(paper, c3, 0.3), sil = mix(scr, c2, 0.65), ease = "cubic-bezier(.2,.8,.2,1)";
    const w0 = N ? "" : c.words[0] || "", w1 = N ? "" : c.words[1] || "", w2 = N ? "" : c.words[2] || "";
    const U = (u) => X(sx0 + u * sw), V = (v) => sy0 + v * sh;
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const ell = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
    const at = (parent, x, y, sx, sy) => c.el("g", { transform: `translate(${f(x)} ${f(y)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})` }, parent);
    const drift = (e, dx, dy, dur, delay) => { if (c.loop) e.animate([{ transform: "translate(0px,0px)" }, { transform: `translate(${f(dx)}px,${f(dy)}px)` }], { duration: dur, delay: -(delay || 0), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); return e; };
    const pulse = (e, a, b, dur, delay) => { if (c.loop) e.animate([{ opacity: a }, { opacity: b }], { duration: dur, delay: -(delay || 0), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); return e; };
    // one line drawn on and kept alive: an offset colour copy that draws and undraws, a lit segment running along it
    const L = (parent, d, o) => {
      o = o || {}; const w = o.w || lw, t0 = o.at || 0, dur = o.dur || 1000;
      if (o.echo) { const e = S(parent, d, { stroke: o.echo, "stroke-width": f(w * 0.85), opacity: 0.9, transform: `translate(${f(w * 1.3)} ${f(-w)})` });
        if (c.loop) { e.setAttribute("pathLength", 1); e.style.strokeDasharray = "1 1.2";
          e.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: o.period || 6400, delay: t0 + 300, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
        else c.draw(e, dur, t0 + 120); }
      const m = S(parent, d, { stroke: o.col || ink, "stroke-width": f(w) }); c.draw(m, dur, t0);
      if (o.run && c.loop) { const r = S(parent, d, { stroke: o.run, "stroke-width": f(w * 1.3), pathLength: 1 }); r.style.strokeDasharray = ".08 .92";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.runDur || 5200, delay: t0 + dur, iterations: Infinity }); c.fade(r, 500, t0 + dur); }
      return m;
    };
  
    const defs = c.el("defs"), back = c.el("g"), wallG = c.el("g"), scrG = c.el("g"), decoG = c.el("g"), figG = c.el("g"), sofaG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the glow round the screen and the light it throws down on the room */
    const halo = c.el("rect", { x: f(sx0 - 16), y: f(sy0 - 16), width: f(sw + 32), height: f(sh + 32), rx: 22, fill: mix(bg, hi, light ? 0.22 : 0.2) }, wallG);
    c.fade(halo, 900, 800); if (c.loop) c.after(1800, () => pulse(halo, 1, 0.55, 2600));
    const coneW = c.el("g", {}, wallG);
    c.fade(c.el("path", { d: `M${sx0 + 24} ${f(sy1 + 2)}H${sx1 - 24}L${f(X1)} ${f(gy + 30)}H${f(X0)}Z`, fill: light ? c3 : paper, opacity: light ? 0.16 : 0.08 }, coneW), 1200, 900, light ? 0.16 : 0.08);
    if (c.loop) c.after(2200, () => coneW.animate([{ opacity: 1 }, { opacity: 0.55 }, { opacity: 0.9 }, { opacity: 0.45 }, { opacity: 1 }], { duration: 5200, iterations: Infinity, easing: "ease-in-out" }));
  
    /* the screen and the picture on it */
    const rx = cinema ? 2 : 8, cid = c.uid + "sc";
    c.el("rect", { x: sx0, y: f(sy0), width: sw, height: f(sh), rx }, c.el("clipPath", { id: cid }, defs));
    c.el("rect", { x: sx0, y: f(sy0), width: sw, height: f(sh), rx, fill: scr }, scrG);
    const pic = c.el("g", { "clip-path": `url(#${cid})` }, scrG);
    c.fade(pic, 900, 800);
    if (kind === "film") {
      // a wide landscape: low sun, two hills, a path and someone walking it, birds, letterbox bars
      const sun = c.el("circle", { cx: f(U(0.72)), cy: f(V(0.36)), r: f(0.2 * sh), fill: sunC }, pic); drift(sun, 0, sh * 0.08, 16000);
      c.draw(S(pic, ell(U(0.72), V(0.36), 0.2 * sh + 7, 0.2 * sh + 7), { stroke: c3, "stroke-width": 1.2, opacity: 0.8 }), 1400, 1500);
      c.el("path", { d: `M${f(U(-0.05))} ${f(V(0.74))}Q${f(U(0.3))} ${f(V(0.5))} ${f(U(0.62))} ${f(V(0.7))}T${f(U(1.05))} ${f(V(0.6))}V${f(V(1.1))}H${f(U(-0.05))}Z`, fill: mix(scr, c2, 0.45) }, pic);
      c.el("path", { d: `M${f(U(-0.05))} ${f(V(0.82))}Q${f(U(0.28))} ${f(V(0.66))} ${f(U(0.55))} ${f(V(0.84))}T${f(U(1.05))} ${f(V(0.8))}V${f(V(1.1))}H${f(U(-0.05))}Z`, fill: mix(scr, c1, 0.6) }, pic);
      c.draw(S(pic, `M${f(U(0.2))} ${f(V(1))}Q${f(U(0.36))} ${f(V(0.88))} ${f(U(0.27))} ${f(V(0.76))}`, { stroke: sIn, "stroke-width": 1.2, opacity: 0.6 }), 1200, 1600);
      const wk = c.el("g", {}, at(pic, U(0.27), V(0.76), dir * q, q));
      c.draw(S(wk, ell(0, -24, 3.2, 3.2) + "M0 -20.5V-9L-3.5 0M0 -9L3.5 0M0 -17L6 -12M7 -22V0", { stroke: sIn, "stroke-width": 1.5 }), 900, 1800); drift(wk, 0, -1.2, 520);
      for (let i = 0; i < 3; i++) { const b = c.el("g", {}, at(pic, U(0.3 + i * 0.1), V(0.2 + (i % 2) * 0.09), q, q)); S(b, "M-5 0q2.5 -4 5 0q2.5 -4 5 0", { stroke: sIn, "stroke-width": 1.3 }); drift(b, dir * (30 + i * 12), -6, 7000 + i * 1800, i * 900); }
      const bar = mix(scr, "#000000", 0.6);
      c.el("rect", { x: sx0, y: f(sy0), width: sw, height: f(sh * 0.075), fill: bar }, pic); c.el("rect", { x: sx0, y: f(V(0.925)), width: sw, height: f(sh * 0.08), fill: bar }, pic);
    } else if (kind === "horror") {
      // a full moon, a house with one lit window on a hill, a bare tree, bats, fog
      c.el("circle", { cx: f(U(0.74)), cy: f(V(0.3)), r: f(0.17 * sh), fill: mix(sIn, c3, 0.25) }, pic);
      c.draw(S(pic, ell(U(0.74), V(0.3), 0.17 * sh + 6, 0.17 * sh + 6), { stroke: c3, "stroke-width": 1.1, opacity: 0.7 }), 1400, 1500);
      c.el("path", { d: `M${f(U(-0.05))} ${f(V(0.86))}Q${f(U(0.3))} ${f(V(0.58))} ${f(U(0.62))} ${f(V(0.8))}T${f(U(1.05))} ${f(V(0.78))}V${f(V(1.1))}H${f(U(-0.05))}Z`, fill: mix(scr, c1, 0.5) }, pic);
      const hs = at(pic, U(0.3), V(0.715), dir * q, q);
      c.el("path", { d: "M-18 4V-24H-22L-4 -42L0 -38V-58L8 -70L16 -58V-24H20V4Z", fill: sil }, hs);
      pulse(c.el("rect", { x: -11, y: -17, width: 7, height: 9, fill: hi }, hs), 1, 0.35, 700);
      pulse(c.el("circle", { cx: 8, cy: -52, r: 2.6, fill: sunC }, hs), 0.9, 0.2, 1900);
      c.draw(S(at(pic, U(0.56), V(0.79), dir * q, q), "M0 0V-34M0 -18L-12 -32M0 -24L10 -38M-12 -32L-18 -34M10 -38L12 -48M0 -34L-4 -46", { stroke: sIn, "stroke-width": 1.5, opacity: 0.85 }), 1200, 1500);
      for (let i = 0; i < 3; i++) { const b = c.el("g", {}, at(pic, U(0.52 + i * 0.13), V(0.16 + i * 0.1), q * (1 - i * 0.15), q * (1 - i * 0.15)));
        const wg = c.el("path", { d: "M-8 -1Q-5 -6 -2 -1Q0 -4 2 -1Q5 -6 8 -1Q4 -1 0 4Q-4 -1 -8 -1Z", fill: i === 1 ? c3 : sil }, b);
        wg.style.transformBox = "fill-box"; wg.style.transformOrigin = "center";
        if (c.loop) wg.animate([{ transform: "scaleY(1)" }, { transform: "scaleY(.35)" }], { duration: 190 + i * 30, direction: "alternate", iterations: Infinity });
        drift(b, -dir * (46 + i * 16), i % 2 ? 10 : -12, 5200 + i * 1500, i * 1100); }
      for (let i = 0; i < 2; i++) drift(S(pic, smooth([[sx0 - 30, V(0.9 + i * 0.05)], [sx0 + 70, V(0.87 + i * 0.05)], [200, V(0.91 + i * 0.05)], [sx1 - 70, V(0.87 + i * 0.05)], [sx1 + 30, V(0.9 + i * 0.05)]]), { stroke: sIn, "stroke-width": 3, opacity: 0.28 }), i ? -24 : 24, 0, 7000 + i * 2400);
    } else if (kind === "anime") {
      // a big crescent, stars, a ribbon of light, and a twin-tailed heroine at the bottom of the frame
      c.el("path", { d: "M11 -36A38 38 0 1 0 11 36A46 46 0 0 1 11 -36Z", fill: sunC, transform: "rotate(-24)" }, at(pic, U(0.74), V(0.33), dir * q, q));
      for (let i = 0; i < 5; i++) sparkle(c, pic, U(c.rnd(0.06, 0.6)), V(c.rnd(0.1, 0.5)), c.rnd(3, 6) * q, [sIn, c3, c2][i % 3]);
      L(pic, smooth([[U(0.3), V(0.66)], [U(0.42), V(0.38)], [U(0.56), V(0.54)], [U(0.66), V(0.2)], [U(0.92), V(0.1)]]), { w: 1.8, col: hi, echo: c2, at: 1500, dur: 1400, run: sIn, runDur: 3600 });
      const bu = at(pic, U(0.22), V(0.98), dir * q, q);
      ["M-17 -62C-34 -50 -30 -20 -38 6", "M17 -62C34 -50 30 -20 38 6"].forEach((d, i) => { const tg = c.el("g", {}, bu); S(tg, d, { stroke: sil, "stroke-width": 7 });
        tg.style.transformBox = "fill-box"; tg.style.transformOrigin = "50% 0%";
        if (c.loop) tg.animate([{ transform: "rotate(-3deg)" }, { transform: "rotate(4deg)" }], { duration: 2200 + i * 500, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
      c.el("path", { d: "M-30 6C-30 -14 -14 -20 0 -20C14 -20 30 -14 30 6Z", fill: mix(scr, c1, 0.7) }, bu);
      c.el("path", { d: ell(0, -42, 17, 17) + ell(-15, -60, 6, 6) + ell(15, -60, 6, 6), fill: sil }, bu);
      c.el("path", { d: starD(0, -52, 4.5), fill: sunC }, bu);
    } else {
      // a video: someone talking to camera, a play button, sound bars, the progress line running
      c.el("circle", { cx: f(U(0.27)), cy: f(V(0.62)), r: f(0.36 * sh), fill: mix(scr, c2, 0.4) }, pic);
      const pr = at(pic, U(0.27), V(1), dir * q, q);
      c.el("path", { d: "M-34 4C-34 -22 -16 -30 0 -30C16 -30 34 -22 34 4Z", fill: c1 }, pr);
      c.el("rect", { x: -5, y: -38, width: 10, height: 12, fill: skin }, pr);
      c.el("circle", { cx: 0, cy: -50, r: 16, fill: skin }, pr);
      c.el("path", { d: "M-16 -50A16 16 0 0 1 16 -50Q6 -62 -16 -50Z", fill: sil }, pr);
      c.el("path", { d: ell(-6, -49, 1.5, 1.8) + ell(6, -49, 1.5, 1.8), fill: scr }, pr);
      const mo = c.el("ellipse", { cx: 0, cy: -41.5, rx: 3.4, ry: 2.2, fill: scr }, pr); mo.style.transformBox = "fill-box"; mo.style.transformOrigin = "center";
      if (c.loop) mo.animate([{ transform: "scaleY(.3)" }, { transform: "scaleY(1.2)" }, { transform: "scaleY(.6)" }, { transform: "scaleY(1)" }], { duration: 640, direction: "alternate", iterations: Infinity });
      const pr0 = 0.16 * sh, px = U(0.72), py = V(0.36);
      L(pic, ell(px, py, pr0, pr0), { w: 2, col: sIn, echo: c3, at: 1400, run: hi, runDur: 3200 });
      c.fade(c.el("path", { d: `M${f(px - pr0 * 0.32)} ${f(py - pr0 * 0.5)}L${f(px + pr0 * 0.55)} ${f(py)}L${f(px - pr0 * 0.32)} ${f(py + pr0 * 0.5)}Z`, fill: hi }, pic), 600, 1900);
      for (let i = 0; i < 6; i++) { const bh = (10 + ((i * 7) % 5) * 5) * q, e = c.el("rect", { x: f(px - 27 * q + i * 9.4 * q), y: f(V(0.8) - bh), width: f(5 * q), height: f(bh), rx: f(2 * q), fill: [c2, c3, hi][i % 3] }, pic);
        e.style.transformBox = "fill-box"; e.style.transformOrigin = "50% 100%";
        if (c.loop) e.animate([{ transform: "scaleY(.35)" }, { transform: "scaleY(1)" }], { duration: 360 + i * 70, delay: -i * 130, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      const pd = `M${sx0 + 18} ${f(V(0.955))}H${sx1 - 18}`;
      S(pic, pd, { stroke: sIn, "stroke-width": 2.4, opacity: 0.35 });
      const pl = S(pic, pd, { stroke: hi, "stroke-width": 2.4, pathLength: 1 }); pl.style.strokeDasharray = "1 1.1"; pl.style.strokeDashoffset = 0.6;
      if (c.loop) pl.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 26000, iterations: Infinity });
    }
    L(scrG, `M${sx0 + rx} ${f(sy0)}H${sx1 - rx}Q${sx1} ${f(sy0)} ${sx1} ${f(sy0 + rx)}V${f(sy1 - rx)}Q${sx1} ${f(sy1)} ${sx1 - rx} ${f(sy1)}H${sx0 + rx}Q${sx0} ${f(sy1)} ${sx0} ${f(sy1 - rx)}V${f(sy0 + rx)}Q${sx0} ${f(sy0)} ${sx0 + rx} ${f(sy0)}Z`, { w: N ? 4 : 2.4, echo: c3, at: 200, dur: 1300, run: hi, runDur: 7000, period: 7600 });
  
    /* the room: cinema curtains and a valance, or a string of lights at home */
    if (!N && cinema) {
      const fold = mix(c1, bg, 0.42), cy1 = sy1 + (gy - sy1) * 0.5;
      [[X0, sx0 - 7, -1], [sx1 + 7, X1, 1]].forEach(([a, b, sd]) => { const g = c.el("g", {}, decoG), wv = (b - a) / 3;
        c.el("path", { d: `M${f(a)} ${f(T - 4)}H${f(b)}V${f(cy1)}q${f(-wv / 2)} 9 ${f(-wv)} 0t${f(-wv)} 0t${f(-wv)} 0Z`, fill: c1 }, g);
        S(g, `M${f(a + wv)} ${f(T)}V${f(cy1 - 2)}M${f(a + wv * 2)} ${f(T)}V${f(cy1 - 2)}`, { stroke: fold, "stroke-width": 1.4 });
        if (!c.still) g.animate([{ transform: `translateX(${sd * 90}px)` }, { transform: "translateX(0)" }], { duration: 1300, delay: 150, fill: "both", easing: ease });
        if (c.loop) c.after(1700, () => g.animate([{ transform: "skewX(0deg)" }, { transform: `skewX(${0.8 * sd}deg)` }], { duration: 4600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" })); });
      const vy = T + (sy0 - T) * 0.35, sd = (sy0 - T) * 0.2, n = Math.ceil((X1 - X0) / 58), vw = (X1 - X0) / n, vg = c.el("g", {}, decoG);
      let vd = `M${f(X0)} ${f(T - 6)}H${f(X1)}V${f(vy)}`, sc = `M${f(X1)} ${f(vy)}`;
      for (let i = 0; i < n; i++) { const x = X1 - i * vw, s = `Q${f(x - vw / 2)} ${f(vy + sd * 2)} ${f(x - vw)} ${f(vy)}`; vd += s; sc += s; }
      c.el("path", { d: vd + "Z", fill: c1 }, vg); S(vg, sc, { stroke: c3, "stroke-width": 1.6, transform: "translate(0 3)" });
      if (!c.still) vg.animate([{ transform: `translateY(${f(-(sy0 - T) - 20)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
    } else if (!N) {
      const ly = T + H * (tall ? 0.05 : 0.018), sag = H * 0.022, n = 4, seg = (X1 - X0) / n; let d = `M${f(X0)} ${f(ly)}`;
      for (let i = 0; i < n; i++) d += `q${f(seg / 2)} ${f(sag * 2)} ${f(seg)} 0`;
      L(decoG, d, { w: 1.2, at: 500, dur: 1400, echo: c2, period: 8200 });
      for (let i = 0; i < n; i++) [0.2, 0.5, 0.8].forEach((u, j) => { const b = c.el("circle", { cx: f(X0 + (i + u) * seg), cy: f(ly + 4 * u * (1 - u) * sag + 3), r: tall ? 3.6 : 2.6, fill: [hi, c3, paper, c2][(i * 3 + j) % 4] }, decoG);
        c.fade(b, 500, 1200 + (i * 3 + j) * 80); if (c.loop) c.after(2600, () => pulse(b, 1, 0.3, 1100 + ((i * 3 + j) % 4) * 260, (i * 3 + j) * 370)); });
    }
  
    /* the viewers, from behind: flat colour with a running outline and a rim of screen light on the hair */
    const person = (x, hair, torso, hairC, t0) => {
      const g = at(figG, x, gy + 6 * k, dir * k, k), w = lw / k;
      c.el("path", { d: "M-40 12C-40 -20 -22 -29 0 -29C22 -29 40 -20 40 12Z", fill: torso }, g);
      L(g, "M-40 12C-40 -20 -22 -29 0 -29C22 -29 40 -20 40 12", { w, echo: c2, at: t0, period: 5800 });
      const head = c.el("g", {}, g);
      c.el("rect", { x: -6, y: -42, width: 12, height: 16, fill: skin }, head);
      if (hair === 0) c.el("path", { d: ell(-19, -54, 4, 5) + ell(19, -54, 4, 5), fill: skin }, head);
      if (hair === 2) c.el("path", { d: "M-19 -58C-25 -34 -24 -16 -20 -4H20C24 -16 25 -34 19 -58Z", fill: hairC }, head);
      if (hair === 1) c.el("circle", { cx: 0, cy: -79, r: 8, fill: hairC }, head);
      c.el("circle", { cx: 0, cy: -56, r: 19, fill: hairC }, head);
      L(head, ell(0, -56, 19, 19), { w, echo: c3, at: t0 + 200, period: 5200 });
      const rim = S(head, "M-13 -70A19 19 0 0 1 13 -70", { stroke: paper, "stroke-width": f(w * 1.2) }); c.fade(rim, 600, t0 + 900); if (c.loop) c.after(t0 + 1600, () => pulse(rim, 1, 0.3, 1300));
      return { g, head };
    };
    const hairBase = light ? ink : bg, xs = N ? [200] : cinema ? [X(167), X(233)] : two ? [X(128), X(206)] : [X(158)], bx = N ? X(318) : cinema ? X(299) : X(two ? 286 : 262);
    const A = person(xs[0], hairA, c1, mix(hairBase, c2, light ? 0.3 : 0.55), 1100), Bp = two ? person(xs[1], hairB, c3, mix(hairBase, c1, light ? 0.25 : 0.5), 1350) : null;
    const arm = c.el("g", {}, A.g);
    S(arm, "M36 8L27 -40", { stroke: c1, "stroke-width": 10 }); S(arm, "M36 8L27 -40", { stroke: ink, "stroke-width": f(lw / k * 0.6), transform: "translate(6 1)" });
    c.el("circle", { cx: 27, cy: -44, r: 5.5, fill: skin }, arm); c.el("circle", { cx: 25, cy: -50.5, r: 2.8, fill: popC }, arm);
    c.frame((t) => {
      const p = (t / 5200) % 1, lift = p < 0.16 ? p / 0.16 : p < 0.34 ? 1 : p < 0.5 ? 1 - (p - 0.34) / 0.16 : 0, e = lift * lift * (3 - 2 * lift);
      arm.setAttribute("transform", `rotate(${f((1 - e) * 72)} 36 8)`);
      A.head.setAttribute("transform", `rotate(${f(Math.sin(t / 2300) * 2.5)} 0 -38)`);
      if (Bp) Bp.head.setAttribute("transform", `rotate(${f(-7 + Math.sin(t / 3100) * 3)} 0 -38)`);
    }, 30);
  
    /* the sofa back (or the row of seats) between us and them, the popcorn on it */
    const seam = mix(sofaC, ink, 0.3);
    if (cinema) {
      c.el("rect", { x: f(X0), y: f(gy + fh * 0.3), width: f(X1 - X0), height: f(fh), fill: mix(sofaC, bg, 0.35) }, sofaG);
      for (let x = 167 - 66 * Math.ceil((167 - X0) / 66); x - 31 < X1; x += 66) { const l = x - 31;
        c.el("path", { d: `M${f(l)} ${f(B + 8)}V${f(gy + 16)}Q${f(l)} ${f(gy)} ${f(l + 14)} ${f(gy)}H${f(l + 48)}Q${f(l + 62)} ${f(gy)} ${f(l + 62)} ${f(gy + 16)}V${f(B + 8)}Z`, fill: sofaC }, sofaG);
        c.draw(S(sofaG, `M${f(l + 11)} ${f(gy + 14)}H${f(l + 51)}`, { stroke: seam, "stroke-width": 1.3 }), 600, 900);
        c.el("rect", { x: f(l + 60), y: f(gy + fh * 0.32), width: 8, height: f(fh), rx: 3, fill: mix(sofaC, c1, 0.35) }, sofaG); }
      L(sofaG, `M${f(X0)} ${f(gy + fh * 0.3)}H${f(X1)}`, { w: 1.4, col: c3, at: 900, dur: 1200, run: hi, runDur: 8000 });
    } else {
      const armC = mix(sofaC, c1, 0.28);
      c.el("rect", { x: 2, y: f(gy - 14), width: 46, height: f(fh + 40), rx: 20, fill: armC }, sofaG); c.el("rect", { x: 352, y: f(gy - 14), width: 46, height: f(fh + 40), rx: 20, fill: armC }, sofaG);
      c.el("rect", { x: 28, y: f(gy), width: 344, height: f(fh + 40), rx: 18, fill: sofaC }, sofaG);
      c.draw(S(sofaG, `M200 ${f(gy + 13)}V${f(B + 4)}`, { stroke: seam, "stroke-width": 1.3 }), 700, 1000);
      L(sofaG, `M46 ${f(gy + 12)}H354`, { w: N ? 3 : 1.6, col: c3, echo: c2, at: 900, dur: 1200, run: hi, runDur: 7000, period: 7000 });
    }
    const kb = k * 0.9, bk = at(sofaG, bx, gy + 1, kb, kb);
    c.el("path", { d: ell(-9, -36, 5, 5) + ell(-2, -41, 5.5, 5.5) + ell(6, -38, 5, 5) + ell(11, -35, 4.5, 4.5) + ell(2, -34, 5, 5), fill: popC }, bk);
    c.el("path", { d: "M-14 -34L-10 0H10L14 -34Z", fill: paper }, bk);
    c.el("path", { d: "M-8 -34L-6 0H-2L-2.6 -34ZM2.6 -34L2 0H6L8 -34Z", fill: hi }, bk);
    L(bk, "M-14 -34L-10 0H10L14 -34Z", { w: lw / kb * 0.8, echo: c2, at: 1700, period: 5400 });
    if (!c.still) [figG, sofaG].forEach((g) => g.animate([{ transform: `translateY(${f(fh + 110)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 150, fill: "both", easing: ease }));
    if (N) return;
  
    /* one small thing of theirs on the arm of the sofa; kernels popping; dust in the light */
    const own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
    if (own) { const sz = Math.min(34, fh * 0.26); prop(c, sofaG, own, X(cinema ? 365 : 375), ay - sz * 0.46, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2600, dur: 1200 }); }
    if (c.still) { c.el("circle", { cx: f(bx + 7), cy: f(gy - 52 * kb), r: 2.8, fill: popC }, fx); c.el("circle", { cx: f(bx - 8), cy: f(gy - 62 * kb), r: 2.3, fill: popC }, fx); }
    c.after(3200, () => c.every(1900, () => { const e = c.el("circle", { cx: f(bx + c.rnd(-8, 8) * kb), cy: f(gy - 40 * kb), r: f(c.rnd(2.2, 3.2)), fill: popC }, fx), dx = c.rnd(-16, 16);
      e.animate([{ transform: "translate(0px,0px)", opacity: 1, easing: "cubic-bezier(.2,.7,.4,1)" }, { transform: `translate(${f(dx)}px,${f(-c.rnd(22, 36))}px)`, opacity: 1, easing: "cubic-bezier(.6,0,.8,.3)" }, { transform: `translate(${f(dx * 1.7)}px,6px)`, opacity: 0 }], { duration: 1000, fill: "forwards" }).onfinish = () => e.remove(); }));
    for (let i = 0; i < 3; i++) sparkle(c, fx, X(c.rnd(250, 384)), c.rnd(sy1 + 8, Math.max(sy1 + 12, gy - 30)), c.rnd(3, 5.5), [c3, paper, c2][i]);
  
    /* their words: the title written on the screen in script, a subtitle under it, a line stitched on the sofa */
    if (w0) c.after(1700, () => {
      const id = c.uid + "t", cap = Math.min(46, sh * 0.25), wy = V(w1 ? 0.5 : 0.54);
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: sIn, stroke: sIn, "stroke-width": 1.2, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * sw * 0.76 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      [[scr, 0, 0, 5, 0.8], [c2, 2.4, 2.4, 1.4, 0.9]].forEach(([col, dx, dy, wd, op], i) => {
        const u = c.el("use", { href: "#" + id, fill: i ? "none" : col, stroke: col, "stroke-width": wd, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: op }, echoG);
        c.fade(u, 900, 300 + i * 200, op); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) { const t = label(c, wordsG, w1, 200, V(0.89), { size: 11, fill: sIn, opacity: 1, delay: 2700, maxW: sw * 0.8 }); if (t) t.setAttribute("stroke", scr); }
    if (w2) { const t = label(c, wordsG, w2, 200, B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 220 }); if (t) t.setAttribute("stroke", sofaC); }
  };

  // puzzle — game night at a table under a hanging lamp: a player leaning over a chess board, a card mat, a jigsaw or a crossword sheet (chosen from their words), the hand lifting and placing a piece in a loop; shelf of game boxes, a medal on the wall, their game written in script
  TEMPLATES.puzzle = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : hi, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper, dark = light ? c.fg : bg;
    const T = c.y0, B = c.y1, H = B - T, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, P = (p) => f(p[0]) + " " + f(p[1]);
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase(), guess = c.pick(["chess", "cards", "jigsaw", "grid"]);
    const kind = /chess|bughouse|checkers|shogi|xiangqi|grandmaster|棋/.test(said) ? "chess" : /card|yu-?gi|magic|mtg|poker|bridge|deck|pok[eé]mon|tcg|牌/.test(said) ? "cards"
      : /jigsaw|escape|puzzle|rubik|lego|拼图/.test(said) ? "jigsaw" : /quiz|word|cross|sudoku|olymp|kaggle|contest|egmo|\bimo\b|math|trivia|riddle|竞赛/.test(said) ? "grid" : guess;
    const round = c.rnd(0, 1) < 0.5, dome = c.rnd(0, 1) < 0.5, hair = c.int(0, 2), specs = c.rnd(0, 1) < 0.4, pic = c.int(0, 2), coin = c.rnd(0, 1);
    const medal = /medal|silver|bronze|gold|olymp|champion|kaggle|prize|winner|trophy|奖/.test(said) || coin < 0.25;
    const nk = c.node ? 2.2 : 1, ease = "cubic-bezier(.2,.8,.2,1)";
    const tabY = c.node ? 112 : T + H * 0.6, depth = B - tabY;
    const by0 = c.node ? 150 : tabY + depth * 0.2, by1 = c.node ? 340 : B - Math.max(40, H * 0.1) - (c.card ? 12 : 0), bd = by1 - by0;
    const wn = c.node ? 150 : Math.min(128, bd * 1.25), wf = wn * 0.74, bx = 200, s = c.node ? 1.6 : Math.min(1.5, H * 0.29 / 110);
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    const defs = c.el("defs"), back = c.el("g"), wallG = c.el("g"), figG = c.el("g"), tabG = c.el("g"), brdG = c.el("g"), objG = c.el("g"), tokG = c.el("g"), armG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    const ell = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
    const pc = (parent, d, fill, a) => c.el("path", Object.assign({ d, fill: fill || "none" }, a), parent);
    // the board lies on the table in perspective: u across, v from the far edge to the near one
    const wOf = (v) => 1 / ((1 - v) / wf + v / wn), Q = (u, v) => { const w = wOf(v); return [bx + (u - 0.5) * 2 * w, by0 + bd * (w - wf) / (wn - wf)]; };
    const quad = (u0, v0, u1, v1) => `M${P(Q(u0, v0))}L${P(Q(u1, v0))}L${P(Q(u1, v1))}L${P(Q(u0, v1))}Z`;
    const OL = { stroke: dark, "stroke-width": f(1.1 * nk), "stroke-linejoin": "round" };
    const movers = [];
  
    /* wall, floor, table */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
    const tableC = mix(bg, c1, 0.34), rimC = mix(tableC, dark, 0.4), poolC = mix(tableC, paper, light ? 0.5 : 0.18);
    if (!c.node) { c.el("rect", { x: f(X0), y: f(tabY + depth * 0.12), width: f(X1 - X0), height: f(depth + 8), fill: mix(bg, c1, 0.14) }, back);
      c.draw(pc(back, `M${f(X0)} ${f(tabY + depth * 0.12)}H${f(X1)}`, "none", { stroke: c3, "stroke-width": 1.2, opacity: 0.6 }), 1200, 300); }
    const ryT = c.node ? 150 : depth * 0.75, rxT = c.node ? 192 : 270, hwT = c.node ? 150 : 178;
    const td = round ? ell(200, tabY + ryT, rxT, ryT) : `M${f(200 - hwT)} ${f(tabY)}H${f(200 + hwT)}L${f(c.node ? 396 : X1 + 44)} ${f(B + 12)}H${f(c.node ? 4 : X0 - 44)}Z`;
    pc(tabG, td, rimC, { transform: "translate(0 7)" }); pc(tabG, td, tableC);
    c.draw(pc(tabG, td, "none", { stroke: c3, "stroke-width": f(1.6 * nk), "stroke-linecap": "round" }), 1500, 500);
    c.el("ellipse", { cx: bx, cy: f((by0 + by1) / 2), rx: f(wn * 1.3), ry: f(bd * 0.62), fill: poolC }, tabG);
    pc(tabG, quad(-0.05, -0.04, 1.05, 1.1), rimC, { transform: "translate(0 4)", opacity: 0.8 });
    if (!c.still) tabG.animate([{ transform: `translateY(${f(depth + 14)}px)` }, { transform: "translateY(0)" }], { duration: 900, delay: 100, fill: "both", easing: ease });
  
    /* what is on the table: the game itself, and the piece in play */
    let spots = [], setTok = () => {}, liftH = 14, hoff = [0, 0], rim = quad(-0.05, -0.07, 1.05, 1.07);
    const scaleTok = (p, l) => tokG.setAttribute("transform", `translate(${f(p[0])} ${f(p[1] - l)}) scale(${p[2].toFixed(3)})`);
    if (kind === "chess") {
      pc(brdG, rim, c2); pc(brdG, quad(0, 0, 1, 1), paper);
      let sq = ""; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) sq += quad(i / 8, j / 8, (i + 1) / 8, (j + 1) / 8);
      pc(brdG, sq, c1);
      const shapes = ["M-6.5 0Q-6.5 -4 -3.5 -5L-2 -12A5.2 5.2 0 1 1 2 -12L3.5 -5Q6.5 -4 6.5 0Z",
        "M-7 0Q-7 -5 -4 -6L-3 -21L-6.5 -27H6.5L3 -21L4 -6Q7 -5 7 0ZM-1.1 -27V-35H1.1V-27ZM-3.6 -32.6H3.6V-30.4H-3.6Z",
        "M-7 0V-4H-5L-4.5 -17H-7V-24H-3.6V-21H-1.3V-24H1.3V-21H3.6V-24H7V-17H4.5L5 -4H7V0Z"];
      const all = []; for (let i = 0; i < 64; i++) all.push(i);
      const cells = c.shuffle(all), at = (n) => { const v = (Math.floor(n / 8) + 0.5) / 8, p = Q((n % 8 + 0.5) / 8, v); return [p[0], p[1], wOf(v) / 80, 0]; };
      cells.slice(0, 10).sort((a, b) => a - b).forEach((n, i) => { const p = at(n), g = c.el("g", { transform: `translate(${P(p)}) scale(${p[2].toFixed(3)})` }, objG);
        const e = pc(g, shapes[c.int(0, 2)], i % 2 ? c2 : c3, { stroke: dark, "stroke-width": f(1.1 * nk / p[2]), "stroke-linejoin": "round" });
        if (!c.still) e.animate([{ transform: "translateY(-14px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 500, delay: 1200 + i * 90, fill: "both", easing: ease }); });
      spots = cells.slice(10, 13).map(at);
      pc(tokG, shapes[1], sunC, { stroke: dark, "stroke-width": f(0.9 * nk), "stroke-linejoin": "round" });
      setTok = scaleTok; liftH = 18; hoff = [0, -30];
    } else if (kind === "cards") {
      rim = quad(-0.05, -0.08, 1.05, 1.08);
      pc(brdG, rim, mix(c1, dark, 0.35));
      const slots = []; for (let j = 0; j < 2; j++) for (let i = 0; i < 5; i++) slots.push([(i + 0.14) / 5, j * 0.5 + 0.08, (i + 0.86) / 5, j * 0.5 + 0.42]);
      let zd = ""; slots.forEach((z) => { zd += quad(z[0], z[1], z[2], z[3]); });
      c.draw(pc(brdG, zd, "none", { stroke: c3, "stroke-width": f(nk), opacity: 0.7 }), 1400, 1100);
      const order = c.shuffle(slots);
      order.slice(0, 6).forEach((z, i) => { const up = i % 3 !== 2;
        pc(objG, quad(z[0], z[1], z[2], z[3]), up ? paper : c2, OL);
        if (up) { pc(objG, quad(z[0] + 0.02, z[1] + 0.04, z[2] - 0.02, z[1] + 0.2), [sunC, c1, c3][i % 3]);
          pc(objG, `M${P(Q(z[0] + 0.03, z[3] - 0.08))}L${P(Q(z[2] - 0.03, z[3] - 0.08))}`, "none", { stroke: dark, "stroke-width": f(0.9 * nk), opacity: 0.6 }); }
        else pc(objG, quad(z[0] + 0.025, z[1] + 0.05, z[2] - 0.025, z[3] - 0.05), "none", { stroke: paper, "stroke-width": f(0.9 * nk), opacity: 0.8 }); });
      spots = order.slice(6, 9).map((z) => { const v = (z[1] + z[3]) / 2, p = Q((z[0] + z[2]) / 2, v); return [p[0], p[1], wOf(v) / 100, 0]; });
      const hU = bd * 0.34 / ((wf + wn) / 2) * 100;
      pc(tokG, `M-14.4 ${f(-hU / 2)}h28.8v${f(hU)}h-28.8Z`, paper, OL); pc(tokG, `M-11.6 ${f(-hU / 2 + 3)}h23.2v${f(hU * 0.45)}h-23.2Z`, sunC);
      setTok = scaleTok; liftH = 15; hoff = [dir * 6, -4];
    } else if (kind === "jigsaw") {
      const NC = 6, NR = 4, du = 1 / NC, dv = 1 / NR, sg = () => (c.rnd(0, 1) < 0.5 ? 1 : -1), hs = [], vs = [];
      for (let r = 0; r <= NR; r++) { hs.push([]); vs.push([]); for (let k = 0; k <= NC; k++) { hs[r].push(r && r < NR ? sg() : 0); vs[r].push(k && k < NC ? sg() : 0); } }
      const edge = (a, b, n, q) => { const pt = (t, h) => P(Q(a[0] + (b[0] - a[0]) * t + n[0] * h * q, a[1] + (b[1] - a[1]) * t + n[1] * h * q));
        return q ? `L${pt(0.38, 0)}C${pt(0.46, 0.1)} ${pt(0.3, 0.3)} ${pt(0.5, 0.3)}C${pt(0.7, 0.3)} ${pt(0.54, 0.1)} ${pt(0.62, 0)}L${pt(1, 0)}` : `L${pt(1, 0)}`; };
      const piece = (r, k) => { const a = [k * du, r * dv], b = [a[0] + du, a[1]], d = [b[0], a[1] + dv], e = [a[0], d[1]];
        return `M${P(Q(a[0], a[1]))}` + edge(a, b, [0, dv], hs[r][k]) + edge(b, d, [du, 0], vs[r][k + 1]) + edge(d, e, [0, dv], hs[r + 1][k]) + edge(e, a, [du, 0], vs[r][k]) + "Z"; };
      const tint = (r, k) => { const x = (k + 0.5) / NC, y = (r + 0.5) / NR;
        if (pic === 0) return Math.hypot((x - 0.66) * 1.5, y - 0.36) < 0.28 ? sunC : r >= NR - 1 ? mix(c1, dark, 0.25) : r === NR - 2 && k % 3 !== 1 ? c1 : (r + k) % 2 ? c2 : mix(c2, paper, 0.3);
        if (pic === 1) return [c1, c2, sunC, c3][(r + k) % 4];
        const q = Math.hypot((x - 0.5) * 1.5, y - 0.5); return q < 0.2 ? sunC : q < 0.45 ? ((r + k) % 2 ? c3 : mix(c3, paper, 0.3)) : (r + k) % 2 ? c1 : c2; };
      rim = quad(-0.03, -0.04, 1.03, 1.04);
      pc(brdG, rim, mix(tableC, dark, 0.3));
      const all = []; for (let i = 0; i < NC * NR; i++) all.push(i);
      const holes = c.shuffle(all).slice(0, 3), cen = (n) => Q((n % NC + 0.5) * du, (Math.floor(n / NC) + 0.5) * dv);
      all.forEach((n) => { if (holes.indexOf(n) < 0) pc(objG, piece(Math.floor(n / NC), n % NC), tint(Math.floor(n / NC), n % NC), OL); });
      if (!c.node) [[200 - dir * (wn + 38), by1 - 22, -28], [200 + dir * (wn + 34), by0 + bd * 0.32, 40]].forEach((L, i) => { const n = holes[i + 1], m = cen(n);
        pc(c.el("g", { transform: `translate(${f(L[0] - m[0])} ${f(L[1] - m[1])}) rotate(${L[2]} ${P(m)})` }, objG), piece(Math.floor(n / NC), n % NC), tint(Math.floor(n / NC), n % NC), OL); });
      const hc = cen(holes[0]);
      pc(tokG, piece(Math.floor(holes[0] / NC), holes[0] % NC), tint(Math.floor(holes[0] / NC), holes[0] % NC), OL);
      setTok = (p, l) => tokG.setAttribute("transform", `translate(${f(p[0] - hc[0])} ${f(p[1] - hc[1] - l)}) rotate(${f(p[3])} ${P(hc)})`);
      spots = [c.node ? [bx + dir * wn * 0.7, by1 + 28, 1, 24 * dir] : [200 + dir * (wn + 30), by1 - 12, 1, 24 * dir], [hc[0], hc[1], 1, 0], [hc[0], hc[1], 1, 0]];
      hoff = [0, -3];
    } else {
      const N = 7, blk = {};
      rim = quad(-0.03, -0.04, 1.03, 1.04);
      pc(brdG, rim, paper);
      for (let n = 0; n < 24; n++) if (c.rnd(0, 1) < 0.18) { blk[n] = 1; blk[N * N - 1 - n] = 1; }
      let gd = "", bk = ""; const whites = [];
      for (let i = 0; i <= N; i++) gd += `M${P(Q(i / N, 0))}L${P(Q(i / N, 1))}M${P(Q(0, i / N))}L${P(Q(1, i / N))}`;
      for (let n = 0; n < N * N; n++) { const i = n % N, j = Math.floor(n / N); if (blk[n]) bk += quad(i / N, j / N, (i + 1) / N, (j + 1) / N); else whites.push([(i + 0.5) / N, (j + 0.5) / N]); }
      pc(brdG, bk, dark);
      c.draw(pc(brdG, gd, "none", { stroke: mix(paper, dark, 0.55), "stroke-width": f(0.9 * nk) }), 1500, 1000);
      const wsh = c.shuffle(whites), d = 0.3 / N;
      wsh.slice(0, 12).forEach((m, i) => { const col = i % 2 ? c1 : sunC, p = Q(m[0], m[1]);
        const e = i % 3 === 2 ? pc(objG, ell(p[0], p[1], wOf(m[1]) / N * 0.5, bd / N * 0.3), "none", { stroke: col, "stroke-width": f(1.5 * nk) })
          : pc(objG, `M${P(Q(m[0] - d, m[1] - d))}L${P(Q(m[0] + d, m[1] + d))}M${P(Q(m[0] + d, m[1] - d))}L${P(Q(m[0] - d, m[1] + d))}`, "none", { stroke: col, "stroke-width": f(1.5 * nk), "stroke-linecap": "round" });
        c.draw(e, 400, 1500 + i * 130); });
      spots = wsh.slice(12, 15).map((m) => { const p = Q(m[0], m[1]); return [p[0], p[1], 1, 0]; });
      while (spots.length < 2) spots.push([bx + spots.length * 20, by0 + bd / 2, 1, 0]);
      pc(tokG, `M0 0L${f(dir * 12 * s)} ${f(-30 * s)}`, "none", { stroke: sunC, "stroke-width": f(4.5 * s), "stroke-linecap": "round" });
      pc(tokG, `M0 0L${f(dir * 2.2 * s)} ${f(-5.5 * s)}`, "none", { stroke: dark, "stroke-width": f(3.2 * s), "stroke-linecap": "round" });
      setTok = (p, l) => tokG.setAttribute("transform", `translate(${f(p[0])} ${f(p[1] - l)})`);
      liftH = 7; hoff = [dir * 7 * s, -17 * s];
    }
    /* the edge of the board: one drawn line, a lit segment running round it */
    c.draw(pc(brdG, rim, "none", { stroke: ink, "stroke-width": f(1.2 * nk), "stroke-linejoin": "round", opacity: 0.9 }), 1500, 900);
    if (c.loop) { const r = pc(brdG, rim, "none", { stroke: hi, "stroke-width": 2.4, "stroke-linecap": "round", pathLength: 1 }); r.style.strokeDasharray = ".12 .88";
      r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 5600, iterations: Infinity }); c.fade(r, 500, 2400); }
    c.fade(brdG, 700, 600); if (kind !== "chess") c.fade(objG, 700, 1100); c.fade(tokG, 500, 2000);
  
    let armM = null, shM = [0, 0];
    if (!c.node) {
      /* the lamp over the table and its cone of light */
      const q = Math.min(1.4, H / 400), lx = X(292), ly = T + H * 0.1, cone = pc(back, `M${f(lx - 38 * q)} ${f(ly + 34 * q)}H${f(lx + 38 * q)}L${f(bx + wn + 76)} ${f(B + 4)}H${f(bx - wn - 76)}Z`, light ? c3 : paper, { opacity: light ? 0.16 : 0.09 });
      c.fade(cone, 1200, 900, light ? 0.16 : 0.09);
      if (c.loop) c.after(2400, () => cone.animate([{ opacity: light ? 0.16 : 0.09 }, { opacity: light ? 0.09 : 0.05 }], { duration: 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
      const lampW = c.el("g", {}, wallG), lamp = c.el("g", {}, lampW);
      pc(lamp, `M${f(lx)} ${f(T - 6)}V${f(ly)}`, "none", { stroke: ink, "stroke-width": 1.4 });
      c.el("circle", { cx: f(lx), cy: f(ly + 35 * q), r: f(5.5 * q), fill: paper }, lamp);
      pc(lamp, dome ? `M${f(lx - 42 * q)} ${f(ly + 34 * q)}A${f(42 * q)} ${f(36 * q)} 0 0 1 ${f(lx + 42 * q)} ${f(ly + 34 * q)}Z` : `M${f(lx - 11 * q)} ${f(ly)}H${f(lx + 11 * q)}L${f(lx + 44 * q)} ${f(ly + 34 * q)}H${f(lx - 44 * q)}Z`, sunC);
      pc(lamp, `M${f(lx - 44 * q)} ${f(ly + 34 * q)}H${f(lx + 44 * q)}`, "none", { stroke: c3, "stroke-width": 2.2, "stroke-linecap": "round" });
      lamp.style.transformBox = "view-box"; lamp.style.transformOrigin = `${f(lx)}px ${f(T)}px`;
      if (!c.still) lampW.animate([{ transform: `translateY(${f(-ly - 60 * q + T)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 300, fill: "both", easing: ease });
      if (c.loop) lamp.animate([{ transform: "rotate(-1.3deg)" }, { transform: "rotate(1.3deg)" }], { duration: 3200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
  
      /* a shelf of game boxes; one small thing of theirs (or a die) beside them */
      const shY = T + H * 0.46, scx = X(46), bh = Math.min(16, H * 0.032), shelf = c.el("g", {}, wallG);
      c.draw(pc(shelf, `M${f(X(10))} ${f(shY)}H${f(X(106))}M${f(X(24))} ${f(shY)}v7M${f(X(92))} ${f(shY)}v7`, "none", { stroke: c3, "stroke-width": 2.2, "stroke-linecap": "round" }), 900, 700);
      [62, 50, 38].forEach((bw, i) => { const jx = c.rnd(-4, 4), y = shY - 1.5 - (i + 1) * bh, g = c.el("g", {}, shelf);
        c.el("rect", { x: f(scx - bw / 2 + jx), y: f(y), width: bw, height: f(bh - 1.5), rx: 1.5, fill: [c2, sunC, c1][i] }, g);
        pc(g, `M${f(scx - bw / 2 + jx + 6)} ${f(y + bh / 2 - 0.7)}h${f(bw * 0.4)}`, "none", { stroke: paper, "stroke-width": 1.4, "stroke-linecap": "round", opacity: 0.85 });
        c.fade(g, 500, 1100 + i * 160); });
      const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(figure|knot)$/.test(id)) : null, esz = Math.min(30, H * 0.07);
      if (extra) prop(c, shelf, extra, X(92), shY - esz / 2 - 3, esz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2500, dur: 1200 });
      else { const dg = c.el("g", { transform: `translate(${f(X(92))} ${f(shY - 9)}) rotate(${8 * dir})` }, shelf);
        c.el("rect", { x: -7, y: -7, width: 14, height: 14, rx: 2.5, fill: paper, stroke: dark, "stroke-width": 1 }, dg);
        pc(dg, ell(-3.2, -3.2, 1.2, 1.2) + ell(0, 0, 1.2, 1.2) + ell(3.2, 3.2, 1.2, 1.2), dark); c.fade(dg, 500, 1700); }
  
      /* a medal on the wall, swinging on its ribbon */
      if (medal) { const mx = X(368), my = T + H * 0.3, mg = c.el("g", {}, wallG);
        pc(mg, `M${f(mx - 10 * q)} ${f(my)}h${f(8 * q)}l${f(6 * q)} ${f(30 * q)}l${f(-8 * q)} ${f(4 * q)}Z`, c2);
        pc(mg, `M${f(mx + 10 * q)} ${f(my)}h${f(-8 * q)}l${f(-6 * q)} ${f(30 * q)}l${f(8 * q)} ${f(4 * q)}Z`, c1);
        c.el("circle", { cx: f(mx), cy: f(my + 40 * q), r: f(12 * q), fill: sunC, stroke: c3, "stroke-width": 1.6 }, mg);
        pc(mg, starD(mx, my + 40 * q, 6.5 * q), paper);
        mg.style.transformBox = "view-box"; mg.style.transformOrigin = `${f(mx)}px ${f(my)}px`; c.fade(mg, 700, 1500);
        if (c.loop) mg.animate([{ transform: "rotate(-4deg)" }, { transform: "rotate(4deg)" }], { duration: 2400, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
  
      /* the player behind the table, looking down at the game */
      const fxx = 200 - dir * 8, skin = mix(paper, sunC, 0.16);
      const G = c.el("g", { transform: `translate(${f(fxx)} ${f(tabY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})` }, figG);
      pc(G, "M-6 -76h12v16h-12Z", skin);
      const torso = "M-44 8C-46 -28 -40 -56 -16 -64Q0 -57 16 -64C40 -56 46 -28 44 8Z";
      pc(G, torso, c1);
      c.draw(pc(G, torso, "none", { stroke: c3, "stroke-width": f(1.5 / s), transform: `translate(${f(3 / s)} ${f(-2.5 / s)})`, "stroke-linecap": "round" }), 1300, 1300);
      c.draw(pc(G, "M-12 -62Q0 -52 12 -62", "none", { stroke: paper, "stroke-width": f(1.6 / s), "stroke-linecap": "round", opacity: 0.85 }), 600, 1700);
      const headG = c.el("g", {}, G);
      if (hair === 2) pc(headG, "M-17 -92C-23 -76 -21 -62 -17 -57L-11 -60C-14 -70 -14 -80 -13 -90ZM17 -92C23 -76 21 -62 17 -57L11 -60C14 -70 14 -80 13 -90Z", c2);
      c.el("circle", { cx: 0, cy: -88, r: 17, fill: skin, stroke: dark, "stroke-width": f(1.1 / s) }, headG);
      pc(headG, "M-17.5 -87C-20 -112 18 -113 17.5 -89C10 -98 -4 -101 -17.5 -87Z", c2);
      if (hair === 1) c.el("circle", { cx: 0, cy: -109, r: 7, fill: c2 }, headG);
      pc(headG, "M-8.5 -84q3 2.4 6 0M2.5 -84q3 2.4 6 0M-3 -76.5q3 2 6 0", "none", { stroke: dark, "stroke-width": f(1.4 / s), "stroke-linecap": "round" });
      if (specs) pc(headG, ell(-5.5, -84.5, 5, 4.6) + ell(5.5, -84.5, 5, 4.6), "none", { stroke: dark, "stroke-width": f(1.1 / s) });
      movers.push((t) => headG.setAttribute("transform", `rotate(${f(Math.sin(t / 1700) * 2.5 + 2)} 0 -66)`));
      if (!c.still) figG.animate([{ transform: "translateY(26px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 900, delay: 500, fill: "both", easing: ease });
  
      /* a clock (or the deck) at the far corner of the table */
      const kx = 200 - dir * 158, ky = by0 + 6;
      if (kind === "cards") for (let i = 0; i < 4; i++) c.el("rect", { x: f(kx - 15), y: f(ky - 15 - i * 2.4), width: 30, height: 15, rx: 2, fill: i === 3 ? c2 : paper, stroke: dark, "stroke-width": 0.9 }, objG);
      else if (kind !== "jigsaw") { c.el("rect", { x: f(kx - 18), y: f(ky - 21), width: 36, height: 21, rx: 3, fill: c2, stroke: dark, "stroke-width": 1 }, objG);
        pc(objG, `M${f(kx - 11)} ${f(ky - 21)}v-3h6v3M${f(kx + 5)} ${f(ky - 21)}v-5h6v5`, "none", { stroke: ink, "stroke-width": 1.4 });
        pc(objG, ell(kx - 8, ky - 10.5, 6, 6) + ell(kx + 8, ky - 10.5, 6, 6), paper);
        pc(objG, `M${f(kx - 8)} ${f(ky - 10.5)}v-4`, "none", { stroke: dark, "stroke-width": 1.1, "stroke-linecap": "round" });
        const hd = pc(objG, `M${f(kx + 8)} ${f(ky - 10.5)}v-4.6`, "none", { stroke: dark, "stroke-width": 1.1, "stroke-linecap": "round" });
        movers.push((t) => hd.setAttribute("transform", `rotate(${f((t / 22) % 360)} ${f(kx + 8)} ${f(ky - 10.5)})`)); }
  
      /* the arms: one resting (or holding a fan of cards), one moving the piece */
      const shR = [fxx - dir * 36 * s, tabY - 50 * s], rest = kind === "cards" ? [fxx - dir * 26 * s, tabY + (by0 - tabY) * 0.2] : [200 - dir * (wf + 28), by0 + bd * 0.3];
      shM = [fxx + dir * 36 * s, tabY - 50 * s];
      if (kind === "cards") for (let i = 0; i < 4; i++) { const g = c.el("g", { transform: `translate(${P(rest)}) rotate(${f((-24 + i * 16) * dir)})` }, armG);
        c.el("rect", { x: f(-8.5 * s), y: f(-31 * s), width: f(17 * s), height: f(25 * s), rx: f(2 * s), fill: c2, stroke: dark, "stroke-width": 1 }, g);
        c.el("rect", { x: f(-5.5 * s), y: f(-28 * s), width: f(11 * s), height: f(19 * s), rx: f(1.2 * s), fill: "none", stroke: paper, "stroke-width": 0.9, opacity: 0.8 }, g); }
      const arm = () => { const g = c.el("g", { fill: "none", "stroke-linecap": "round" }, armG), a = pc(g, "", "none", { stroke: mix(c1, dark, 0.3), "stroke-width": f(17 * s) }), b = pc(g, "", "none", { stroke: c1, "stroke-width": f(14 * s) });
        const l = pc(g, "", "none", { stroke: c3, "stroke-width": 1.4, "stroke-dasharray": "2 7", opacity: 0.9 }), h = c.el("circle", { r: f(7.5 * s), fill: skin, stroke: dark, "stroke-width": 1.1 }, g);
        if (c.loop) l.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -54 }], { duration: 4200, iterations: Infinity });
        return (sh, el, hd) => { const d = `M${P(sh)}Q${P(el)} ${P(hd)}`; a.setAttribute("d", d); b.setAttribute("d", d); l.setAttribute("d", d); h.setAttribute("cx", f(hd[0])); h.setAttribute("cy", f(hd[1])); }; };
      arm()(shR, [fxx - dir * 64 * s, tabY - 4 * s], rest); armM = arm();
      c.fade(armG, 600, 1700);
  
      /* dust in the lamplight */
      for (let i = 0; i < 3; i++) sparkle(c, fx, X(c.rnd(236, 340)), c.rnd(T + H * 0.3, tabY - H * 0.07), c.rnd(3.5, 5.5), [c3, ink, c2][i]);
    }
  
    /* the move: lift the piece, carry it, set it down, think, again */
    const per = 2700, mvT = 1150;
    c.frame((t) => {
      const tt = Math.max(0, t - 2400), i = Math.floor(tt / per), a = spots[i % spots.length], b = spots[(i + 1) % spots.length];
      let u = Math.min(1, (tt % per) / mvT); u = u * u * (3 - 2 * u);
      const p = a.map((v, j) => v + (b[j] - v) * u), l = Math.sin(u * Math.PI) * liftH;
      setTok(p, l);
      if (armM) { const hd = [p[0] + hoff[0] * p[2], p[1] - l + hoff[1] * p[2]]; armM(shM, [(shM[0] + hd[0]) / 2 + dir * 26 * s, (shM[1] + hd[1]) / 2 + 6 * s], hd); }
      movers.forEach((m) => m(t));
    }, 30);
    if (c.node) return;
  
    /* their words: the game in script on the wall — ONE stroked text that writes itself, its offset colour lines made by a filter (no second copy of the word);
       a line under it, a line on the near edge of the table; no words: a wall clock */
    const wx = X(112), wy = T + Math.max(34, H * 0.14), cap = Math.min(46, H * 0.1);
    if (w0) {
      const fid = c.uid + "pzf";
      const fl = c.el("filter", { id: fid, x: "-15%", y: "-40%", width: "130%", height: "180%", "color-interpolation-filters": "sRGB" }, defs);
      const offs = light ? [[c2, 3, 3, "a"]] : [[c2, -2.5, 3, "a"], [c3, 3, -2, "b"]];
      offs.forEach(([col, dx, dy, r]) => { c.el("feFlood", { "flood-color": col, result: r + "f" }, fl);
        c.el("feComposite", { in: r + "f", in2: "SourceAlpha", operator: "in", result: r + "c" }, fl); c.el("feOffset", { in: r + "c", dx, dy, result: r }, fl); });
      const mg = c.el("feMerge", {}, fl); offs.forEach((o) => c.el("feMergeNode", { in: o[3] }, mg)); c.el("feMergeNode", { in: "SourceGraphic" }, mg);
      const t = c.el("text", { x: f(wx), y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100, fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round", filter: `url(#${fid})` }, wordsG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 184 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, delay: 1500, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 2500, fill: "both" }); }
    } else { const r = Math.min(26, H * 0.06), cy = wy + 8, cg = c.el("g", {}, wallG);
      c.el("circle", { cx: f(wx), cy: f(cy), r: f(r), fill: paper, stroke: c3, "stroke-width": 2.2 }, cg);
      pc(cg, `M${f(wx)} ${f(cy - r + 3)}v4M${f(wx)} ${f(cy + r - 3)}v-4M${f(wx - r + 3)} ${f(cy)}h4M${f(wx + r - 3)} ${f(cy)}h-4M${f(wx)} ${f(cy)}l${f(r * 0.4 * dir)} ${f(r * 0.25)}`, "none", { stroke: dark, "stroke-width": 1.4, "stroke-linecap": "round" });
      const mh = pc(cg, `M${f(wx)} ${f(cy)}V${f(cy - r * 0.7)}`, "none", { stroke: dark, "stroke-width": 1.4, "stroke-linecap": "round" });
      mh.style.transformBox = "view-box"; mh.style.transformOrigin = `${f(wx)}px ${f(cy)}px`;
      if (c.loop) mh.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 60000, iterations: Infinity });
      c.fade(cg, 700, 1200); }
    if (w1) label(c, wordsG, w1, wx, wy + cap * 0.6 + 16, { size: 11.5, fill: ink, opacity: 0.95, delay: 2900, maxW: 180 });
    if (w2) { const t = label(c, wordsG, w2, 200, B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3200, maxW: 220 }); if (t) t.setAttribute("stroke", tableC); }
  };

  // arcade — a night of video games: a player seen from behind in a beanbag, headset on, lit by a big screen running their kind of game (racing, shooter, snake, cards, quest or reaction pads, chosen from their words), console and second pad on the floor, LED halo; the game's name written in script above
  TEMPLATES.arcade = (c) => {
    const [c1, c2, c3] = c.pal, ink = c.fg, hi = c.accent, bg = c.theme.bg, light = c.theme.light, ex = c.spec.palette || [];
    const glowC = hexOk(ex[3]) ? ex[3] : hi, scr = mix(bg, c1, light ? 0.14 : 0.2), bezC = light ? mix(ink, bg, 0.2) : mix(bg, ink, 0.18);
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const guess = c.pick(["race", "fps", "snake", "cards", "quest", "react"]);
    const kind = /f1|racing|\brac(e|er)\b|kart|forza|turismo|drift|rally|赛车/.test(said) ? "race"
      : /fps|shooter|valorant|\bcs2?\b|counter|overwatch|apex|halo|doom|call of duty|\baim|射击/.test(said) ? "fps"
      : /snake|tetris|retro|pixel|pac-?man|8-?bit/.test(said) ? "snake"
      : /\buno\b|card|poker|hearthstone|mahjong|chess|\bboard|牌|棋/.test(said) ? "cards"
      : /rpg|warcraft|\bwow\b|expedition|clair|zelda|elden|souls|fantasy|quest|witcher|skyrim|world|genshin|原神|adventure|dragon/.test(said) ? "quest"
      : /reaction|bluetooth|rhythm|beat|button|dance|osu|reflex/.test(said) ? "react" : guess;
    const flip = c.rnd(0, 1) < 0.5, hair = c.int(0, 2), swap = c.int(0, 2), mirror = flip && !c.node;
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const ell = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
    const heartD = (x, y, r) => `M${f(x)} ${f(y + r)}C${f(x - 2 * r)} ${f(y - 0.3 * r)} ${f(x - 0.9 * r)} ${f(y - 1.7 * r)} ${f(x)} ${f(y - 0.5 * r)}C${f(x + 0.9 * r)} ${f(y - 1.7 * r)} ${f(x + 2 * r)} ${f(y - 0.3 * r)} ${f(x)} ${f(y + r)}Z`;
    // one line: drawn on, then kept alive by offset colour copies that draw and undraw; a lit segment may run along it
    const L = (parent, d, o) => {
      o = o || {};
      const w = o.w || 2, at = o.at || 0, dur = o.dur || 1000, sp = o.sp == null ? w * 1.4 : o.sp;
      (o.echo === 0 ? [] : o.cols || [c2, c3]).forEach((col, i) => {
        const p = S(parent, d, { stroke: col, "stroke-width": f(w * 0.85), opacity: 0.9, transform: i ? `translate(${f(sp)} ${f(-sp * 0.7)})` : `translate(${f(-sp * 0.85)} ${f(sp * 0.85)})` });
        if (c.loop) { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2";
          p.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: (o.period || 6200) * (i ? 1.28 : 1), delay: at + 260 + i * 420, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
        else c.draw(p, dur, at + 120 * (i + 1));
      });
      const m = S(parent, d, { stroke: o.col || ink, "stroke-width": f(w) });
      if (o.fill) m.setAttribute("fill", o.fill);
      c.draw(m, dur, at);
      if (o.run && c.loop) { const r = S(parent, d, { stroke: o.run === true ? hi : o.run, "stroke-width": f(w * 1.25), pathLength: 1 });
        r.style.strokeDasharray = ".1 .9";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.runDur || 4600, delay: at + dur, iterations: Infinity });
        c.fade(r, 500, at + dur); }
      return m;
    };
    // a gamepad in line, its four buttons blinking
    const pad = (parent, x, y, q, rot, at, lw) => {
      const g = c.el("g", { transform: `translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${q.toFixed(3)})` }, parent), w = lw / q;
      L(g, "M-27 -7C-31 -15 -22 -19 -14 -16H14C22 -19 31 -15 27 -7L31 11C32 20 22 21 18 12L14 5H-14L-18 12C-22 21 -32 20 -31 11Z", { w, at, fill: mix(bg, c1, 0.4), run: true, runDur: 5200, period: 5600 });
      c.draw(S(g, "M-16 -10v8M-20 -6h8", { stroke: ink, "stroke-width": f(w) }), 500, at + 500);
      [[13, -10, hi], [19, -5, c3], [7, -5, c2], [13, 0, ink]].forEach(([bx, by, col], i) => { const b = c.el("circle", { cx: bx, cy: by, r: 2.3, fill: col }, g); c.fade(b, 400, at + 600 + i * 90);
        if (c.loop) b.animate([{ opacity: 1 }, { opacity: 0.3 }], { duration: 700, delay: at + 1200 + i * 350, direction: "alternate", iterations: Infinity }); });
      return g;
    };
  
    /* the screen and the game on it; returns the game's frame function */
    const screen = (parent, x, y, w, h, q, at) => {
      const cid = c.uid + "as", tv = c.el("g", { transform: `translate(${f(x)} ${f(y)})` }, parent);
      c.el("rect", { width: f(w), height: f(h) }, c.el("clipPath", { id: cid }, tv));
      c.fade(c.el("rect", { x: -6, y: -6, width: f(w + 12), height: f(h + 12), rx: 7, fill: bezC }, tv), 600, at);
      c.el("rect", { width: f(w), height: f(h), fill: scr }, tv);
      const g = c.el("g", mirror ? { transform: `translate(${f(w)} 0) scale(-1 1)` } : {}, c.el("g", { "clip-path": `url(#${cid})` }, tv));
      const E = (tag, a, p) => c.el(tag, a, p || g), tint = (col, k) => mix(scr, col, k);
      let tick;
      if (kind === "race") {
        const hz = h * 0.44;
        E("circle", { cx: f(w * 0.7), cy: f(hz), r: f(h * 0.2), fill: glowC });
        E("path", { d: `M0 ${f(hz)}L${f(w * 0.14)} ${f(hz - h * 0.16)}L${f(w * 0.3)} ${f(hz - h * 0.05)}L${f(w * 0.44)} ${f(hz - h * 0.22)}L${f(w * 0.6)} ${f(hz - h * 0.04)}L${f(w * 0.82)} ${f(hz - h * 0.13)}L${f(w)} ${f(hz)}Z`, fill: tint(c1, 0.7) });
        E("rect", { x: 0, y: f(hz), width: f(w), height: f(h - hz), fill: tint(c3, 0.22) });
        const road = E("path", { fill: tint(ink, 0.22), stroke: c3, "stroke-width": f(q), "stroke-linejoin": "round" }), dash = E("path", { fill: ink });
        const car = (col) => { const k = E("g", {});
          E("path", { d: "M-31 2v-11h8v11ZM23 2v-11h8v11Z", fill: ink }, k);
          E("path", { d: "M-26 0v-12q0-6 6-6h4l5-10h22l5 10h4q6 0 6 6v12Z", fill: col, stroke: ink, "stroke-width": 1.4, "stroke-linejoin": "round" }, k);
          E("path", { d: "M-9-19l3-7h12l3 7Z", fill: scr }, k);
          E("path", { d: "M-22-11h8v4h-8ZM14-11h8v4h-8Z", fill: hi }, k);
          E("path", { d: "M-28-31H28M-18-31v6M18-31v6", fill: "none", stroke: ink, "stroke-width": 2, "stroke-linecap": "round" }, k); return k; };
        const rival = car(c3), me = car(c2);
        tick = (t) => { const sw = Math.sin(t / 2300), vx = w * (0.5 + 0.16 * sw), cx = (z) => vx + (w / 2 - vx) * z, hw = (z) => 3 + w * 0.44 * z, yy = (z) => hz + (h - hz) * z;
          road.setAttribute("d", `M${f(vx - 3)} ${f(hz)}L${f(vx + 3)} ${f(hz)}L${f(w / 2 + hw(1))} ${f(h)}L${f(w / 2 - hw(1))} ${f(h)}Z`);
          let d = ""; for (let i = 0; i < 6; i++) { const u = (i / 6 + t / 1500) % 1, a = u * u, b = Math.min(1, (u + 0.07) * (u + 0.07));
            d += `M${f(cx(a) - hw(a) * 0.035)} ${f(yy(a))}L${f(cx(a) + hw(a) * 0.035)} ${f(yy(a))}L${f(cx(b) + hw(b) * 0.035)} ${f(yy(b))}L${f(cx(b) - hw(b) * 0.035)} ${f(yy(b))}Z`; }
          dash.setAttribute("d", d);
          const rz = 0.42 + 0.1 * Math.sin(t / 3100);
          rival.setAttribute("transform", `translate(${f(cx(rz) + hw(rz) * 0.4 * Math.sin(t / 1900))} ${f(yy(rz))}) scale(${(rz * h / 120).toFixed(3)})`);
          me.setAttribute("transform", `translate(${f(w / 2 - sw * w * 0.07)} ${f(h * 0.95 + Math.sin(t / 90) * 0.6)}) rotate(${f(-sw * 4)}) scale(${(h / 120).toFixed(3)})`); };
      } else if (kind === "fps") {
        const hz = h * 0.56, a = h * 0.02, b = h * 0.075;
        E("rect", { x: 0, y: f(hz), width: f(w), height: f(h - hz), fill: tint(c1, 0.3) });
        let gd = ""; for (let i = -6; i <= 6; i++) gd += `M${f(w / 2 + i * w * 0.06)} ${f(hz)}L${f(w / 2 + i * w * 0.24)} ${f(h)}`;
        for (let i = 1; i < 4; i++) gd += `M0 ${f(hz + (h - hz) * i * i / 16)}H${f(w)}`;
        E("path", { d: gd, fill: "none", stroke: tint(ink, 0.3), "stroke-width": f(q * 0.5) });
        E("path", { d: `M${f(w * 0.08)} ${f(hz)}v${f(-h * 0.3)}h${f(w * 0.1)}v${f(h * 0.3)}ZM${f(w * 0.8)} ${f(hz)}v${f(-h * 0.2)}h${f(w * 0.13)}v${f(h * 0.2)}Z`, fill: tint(c1, 0.55), stroke: c1, "stroke-width": f(q * 0.6) });
        const pos = (i, t) => [w * (0.5 + 0.33 * Math.sin(t / (1900 + i * 700) + i * 2.1)), h * (0.25 + i * 0.1)];
        const tg = [0, 1, 2].map((i) => { const k = E("g", {}), r = h * (0.065 + i * 0.022);
          E("path", { d: `M0 ${f(r)}V${f(r * 2.3)}`, stroke: ink, "stroke-width": f(q * 0.7), fill: "none" }, k);
          [1, 0.64, 0.28].forEach((m, j) => E("circle", { r: f(r * m), fill: j === 1 ? scr : [c2, c3, glowC][i], stroke: ink, "stroke-width": f(q * 0.5) }, k)); return k; });
        const burst = E("path", { fill: "none", stroke: ink, "stroke-width": f(q), "stroke-linecap": "round" });
        const gun = E("path", { d: `M${f(w * 0.6)} ${f(h * 1.02)}L${f(w * 0.57)} ${f(h * 0.8)}L${f(w * 0.61)} ${f(h * 0.76)}L${f(w * 0.66)} ${f(h * 0.8)}L${f(w * 0.8)} ${f(h * 1.02)}Z`, fill: tint(c1, 0.6), stroke: ink, "stroke-width": f(q * 0.7), "stroke-linejoin": "round" });
        const cross = E("g", { fill: "none", stroke: hi, "stroke-width": f(q * 0.9), "stroke-linecap": "round" });
        E("circle", { r: f(h * 0.045) }, cross); E("path", { d: `M0 ${f(-a)}V${f(-b)}M0 ${f(a)}V${f(b)}M${f(-a)} 0H${f(-b)}M${f(a)} 0H${f(b)}` }, cross); E("circle", { r: f(q * 0.6), fill: hi, stroke: "none" }, cross);
        tick = (t) => { const n = Math.floor(t / 2400), p = (t % 2400) / 2400, A = pos(n % 3, t), Bp = pos((n + 2) % 3, t), e = Math.min(1, p * 2.4), k = e * e * (3 - 2 * e);
          tg.forEach((el, i) => { const P = pos(i, t); el.setAttribute("transform", `translate(${f(P[0])} ${f(P[1])})`); });
          const x = Bp[0] + (A[0] - Bp[0]) * k, y = Bp[1] + (A[1] - Bp[1]) * k, hit = p > 0.46 && p < 0.6;
          cross.setAttribute("transform", `translate(${f(x)} ${f(y)})`);
          let d = ""; if (hit) for (let j = 0; j < 8; j++) { const an = j * TAU / 8 + 0.4; d += `M${f(x + Math.cos(an) * h * 0.09)} ${f(y + Math.sin(an) * h * 0.09)}L${f(x + Math.cos(an) * h * 0.14)} ${f(y + Math.sin(an) * h * 0.14)}`; }
          burst.setAttribute("d", d);
          gun.setAttribute("transform", `translate(${f((x - w / 2) * 0.12)} ${hit ? 4 : 0})`); };
      } else if (kind === "snake") {
        const gs = h / 10, C = Math.floor(w / gs), offx = (w - C * gs) / 2, x1 = 2, x4 = C - 3, xa = Math.round(C * 0.38), xb = Math.round(C * 0.62), P = [];
        const cor = [[x1, 2], [x4, 2], [x4, 7], [xb, 7], [xb, 4], [xa, 4], [xa, 7], [x1, 7]];
        cor.forEach((p, i) => { const n = cor[(i + 1) % 8]; let px = p[0], py = p[1]; while (px !== n[0] || py !== n[1]) { P.push([px, py]); px += Math.sign(n[0] - px); py += Math.sign(n[1] - py); } });
        let gd = ""; for (let i = 0; i <= C; i++) for (let j = 2; j < 10; j++) gd += `M${f(offx + i * gs)} ${f(j * gs)}h.01`;
        E("path", { d: gd, fill: "none", stroke: tint(ink, 0.4), "stroke-width": f(q * 0.8), "stroke-linecap": "round" });
        const cell = (p, m) => { const s = gs - 2 * m; return `M${f(offx + p[0] * gs + m)} ${f(p[1] * gs + m)}h${f(s)}v${f(s)}h${f(-s)}Z`; };
        const food = E("path", { fill: hi }), bA = E("path", { fill: c2 }), bB = E("path", { fill: c3 }), head = E("path", { fill: ink, stroke: ink, "stroke-width": f(q * 0.8), "stroke-linejoin": "round" }), eye = E("circle", { r: f(gs * 0.14), fill: scr });
        tick = (t) => { const i0 = Math.floor(t / 150), N = P.length, len = 5 + Math.floor(i0 / 9) % 7, at2 = (j) => P[((i0 - j) % N + N) % N]; let a = "", b = "";
          for (let j = 1; j < len; j++) { if (j % 2) a += cell(at2(j), 1.2); else b += cell(at2(j), 1.2); }
          bA.setAttribute("d", a); bB.setAttribute("d", b); head.setAttribute("d", cell(at2(0), 1));
          eye.setAttribute("cx", f(offx + (at2(0)[0] + 0.5) * gs)); eye.setAttribute("cy", f((at2(0)[1] + 0.5) * gs));
          food.setAttribute("d", cell(P[(Math.floor(i0 / 9) + 1) * 9 % N], gs * (0.24 + 0.06 * Math.sin(t / 200)))); };
      } else if (kind === "cards") {
        const cw = h * 0.2, ch = cw * 1.45, cols4 = [c2, c3, glowC, c1], px = w * 0.57, py = h * 0.48;
        E("ellipse", { cx: f(w / 2), cy: f(h * 0.56), rx: f(w * 0.46), ry: f(h * 0.4), fill: tint(c1, 0.28), stroke: c1, "stroke-width": f(q * 0.6) });
        const card = (col, backSide) => { const k = E("g", {});
          E("rect", { x: f(-cw / 2), y: f(-ch / 2), width: f(cw), height: f(ch), rx: f(cw * 0.14), fill: backSide ? tint(ink, 0.2) : col, stroke: ink, "stroke-width": f(q * 0.55) }, k);
          E("ellipse", { rx: f(cw * 0.26), ry: f(ch * 0.34), fill: backSide ? "none" : scr, stroke: backSide ? c3 : "none", "stroke-width": f(q * 0.5), transform: "rotate(28)" }, k); return k; };
        for (let i = 0; i < 4; i++) card(null, true).setAttribute("transform", `translate(${f(w / 2 + (i - 1.5) * cw * 0.5)} ${f(h * 0.15)}) rotate(${(i - 1.5) * 8}) scale(.6)`);
        card(null, true).setAttribute("transform", `translate(${f(w * 0.4 - 3)} ${f(py - 2)})`); card(null, true).setAttribute("transform", `translate(${f(w * 0.4)} ${f(py)})`);
        const pile = card(c2); pile.setAttribute("transform", `translate(${f(px)} ${f(py)}) rotate(14)`);
        const hand = [0, 1, 2, 3, 4].map((i) => card(cols4[i % 4])), flyer = card(c2);
        tick = (t) => { const n = Math.floor(t / 2200), p = (t % 2200) / 2200, j = n % 5, e = Math.max(0, Math.min(1, (p - 0.45) / 0.4)), k = e * e * (3 - 2 * e);
          pile.firstChild.setAttribute("fill", cols4[(j + 4) % 5 % 4]); flyer.firstChild.setAttribute("fill", cols4[j % 4]);
          hand.forEach((el, i) => { const a = (i - 2) * 11, hx = w / 2 + (i - 2) * cw * 0.62, hy = h * 0.9 + Math.abs(i - 2) * cw * 0.1 - (i === j ? Math.min(1, p * 4) * cw * 0.3 : 0);
            el.setAttribute("transform", `translate(${f(hx)} ${f(hy)}) rotate(${a})`); el.setAttribute("opacity", i === j && k > 0 ? 0 : 1);
            if (i === j) flyer.setAttribute("transform", `translate(${f(hx + (px - hx) * k)} ${f(hy + (py - hy) * k)}) rotate(${f(a + (194 - a) * k)})`); });
          flyer.setAttribute("opacity", k > 0 ? 1 : 0); };
      } else if (kind === "quest") {
        const hz = h * 0.68, u = h * 0.032, cx = w * 0.7, by = hz - h * 0.15;
        E("circle", { cx: f(w * 0.3), cy: f(h * 0.3), r: f(h * 0.13), fill: glowC });
        const cl = [0, 1].map((i) => E("ellipse", { cx: f(w * (0.5 + 0.32 * i)), cy: f(h * (0.2 + 0.1 * i)), rx: f(w * 0.08), ry: f(h * 0.025), fill: tint(ink, 0.25) }));
        E("path", { d: `M0 ${f(hz)}L${f(w * 0.12)} ${f(hz - h * 0.3)}L${f(w * 0.26)} ${f(hz - h * 0.12)}L${f(w * 0.4)} ${f(hz - h * 0.36)}L${f(w * 0.56)} ${f(hz - h * 0.1)}L${f(w)} ${f(hz - h * 0.2)}V${f(hz)}Z`, fill: tint(c1, 0.45) });
        E("path", { d: `M${f(w * 0.46)} ${f(hz)}Q${f(cx)} ${f(hz - h * 0.34)} ${f(w * 0.96)} ${f(hz)}Z`, fill: tint(c1, 0.8) });
        const tw = (tx, wd, ht) => `M${f(tx - wd / 2)} ${f(by)}v${f(-ht)}l${f(wd / 2)} ${f(-wd)}l${f(wd / 2)} ${f(wd)}v${f(ht)}Z`;
        E("path", { d: `M${f(cx - 4 * u)} ${f(by)}v${f(-3 * u)}h${f(8 * u)}v${f(3 * u)}Z` + tw(cx - 4 * u, 2.2 * u, 5 * u) + tw(cx, 2.8 * u, 8 * u) + tw(cx + 4 * u, 2.2 * u, 5.6 * u), fill: tint(ink, 0.3), stroke: ink, "stroke-width": f(q * 0.5), "stroke-linejoin": "round" });
        const win = E("path", { d: `M${f(cx - u * 0.5)} ${f(by - 6.4 * u)}h${f(u)}v${f(1.6 * u)}h${f(-u)}Z`, fill: hi });
        E("rect", { x: 0, y: f(hz), width: f(w), height: f(h - hz), fill: tint(c3, 0.24) });
        E("path", { d: `M${f(cx)} ${f(by)}C${f(cx - w * 0.1)} ${f(hz + h * 0.04)} ${f(w * 0.5)} ${f(hz + h * 0.06)} ${f(w * 0.3)} ${f(h)}`, fill: "none", stroke: ink, "stroke-width": f(q * 0.5), "stroke-dasharray": "2 5", "stroke-linecap": "round", opacity: 0.7 });
        const mon = E("g", {});
        E("path", { d: "M-15 0C-18 -22 18 -22 15 0ZM-9 -15L-13 -24M9 -15L13 -24", fill: c3, stroke: ink, "stroke-width": 1.6, "stroke-linejoin": "round", "stroke-linecap": "round" }, mon);
        E("circle", { cx: -5, cy: -9, r: 2.2, fill: scr }, mon); E("circle", { cx: 5, cy: -9, r: 2.2, fill: scr }, mon);
        E("rect", { x: -14, y: -34, width: 28, height: 4, rx: 2, fill: "none", stroke: ink, "stroke-width": 1 }, mon);
        const hp = E("rect", { x: -14, y: -34, height: 4, rx: 2, fill: hi }, mon), slash = E("path", { d: "M-22 -26Q-2 -18 -20 2", fill: "none", stroke: ink, "stroke-width": 2.6, "stroke-linecap": "round" }, mon);
        const hero = E("g", {}), sword = E("g", {}, hero);
        E("path", { d: "M-3 -22L-15 -2L-2 -6Z", fill: c2 }, hero);
        E("path", { d: "M0 -22V-8M0 -8L-5 0M0 -8L5 0M0 -19L8 -15", fill: "none", stroke: ink, "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round" }, hero);
        E("circle", { cy: -27, r: 4.6, fill: ink }, hero);
        E("path", { d: "M8 -15L24 -31M10 -20L14 -14", fill: "none", stroke: hi, "stroke-width": 2.2, "stroke-linecap": "round" }, sword);
        tick = (t) => { const s = h / 100, n = Math.floor((t + 1560) / 1800), p = ((t + 1560) % 1800) / 1800, lunge = p < 0.34 ? Math.sin(p / 0.34 * Math.PI) : 0, hit = p > 0.1 && p < 0.3;
          hero.setAttribute("transform", `translate(${f(w * 0.4 + lunge * w * 0.07)} ${f(hz + h * 0.2 - Math.abs(Math.sin(t / 300)) * 1.5)}) scale(${s.toFixed(3)})`);
          sword.setAttribute("transform", `rotate(${f(-30 + lunge * 100)} 8 -15)`);
          mon.setAttribute("transform", `translate(${f(w * 0.63 + (hit ? 4 : 0))} ${f(hz + h * 0.2 - Math.abs(Math.sin(t / 420)) * 5)}) scale(${(s * 1.15).toFixed(3)})`);
          slash.setAttribute("opacity", hit ? 1 : 0); hp.setAttribute("width", f(28 * (1 - ((n % 5) + (p > 0.1 ? 1 : 0)) / 6)));
          win.setAttribute("opacity", f(0.6 + 0.4 * Math.sin(t / 370)));
          cl.forEach((e, i) => e.setAttribute("transform", `translate(${f(Math.sin(t / (5200 + i * 1700)) * w * 0.06)} 0)`)); };
      } else {
        const cols6 = [c2, c3, glowC, c1, hi, c2], r = h * 0.14, seq = []; for (let i = 0; i < 14; i++) seq.push((i * 5 + c.int(0, 1)) % 6);
        const P6 = [0, 1, 2, 3, 4, 5].map((i) => [w * (0.24 + 0.26 * (i % 3)), h * (0.42 + 0.36 * Math.floor(i / 3))]);
        const caps = P6.map((p, i) => { E("ellipse", { cx: f(p[0]), cy: f(p[1] + r * 0.2), rx: f(r), ry: f(r * 0.9), fill: tint(cols6[i], 0.4) });
          E("circle", { cx: f(p[0]), cy: f(p[1]), r: f(r * 0.9), fill: tint(cols6[i], 0.18), stroke: cols6[i], "stroke-width": f(q * 0.7) });
          return E("circle", { cx: f(p[0]), cy: f(p[1]), r: f(r * 0.9), fill: cols6[i] }); });
        const ring = E("circle", { fill: "none", stroke: ink, "stroke-width": f(q * 0.8) });
        tick = (t) => { const n = Math.floor(t / 640), p = (t % 640) / 640, j = seq[n % 14];
          caps.forEach((e, i) => { e.setAttribute("opacity", i === j ? f(1 - p * 0.4) : 0.1); e.setAttribute("transform", i === j ? `translate(0 ${f(r * 0.12 * Math.min(1, p * 3))})` : ""); });
          ring.setAttribute("cx", f(P6[j][0])); ring.setAttribute("cy", f(P6[j][1])); ring.setAttribute("r", f(r * (0.9 + p * 0.7))); ring.setAttribute("opacity", f(1 - p)); };
      }
      // lives and a score bar, a scan band going down the glass
      const hud = E("g", {}), bx = w - h * 0.07 - w * 0.24;
      for (let i = 0; i < 3; i++) E("path", { d: heartD(h * 0.08 + i * h * 0.085, h * 0.075, h * 0.024), fill: i < 2 ? hi : "none", stroke: hi, "stroke-width": f(q * 0.5) }, hud);
      E("rect", { x: f(bx), y: f(h * 0.05), width: f(w * 0.24), height: f(h * 0.04), rx: f(h * 0.02), fill: scr, stroke: ink, "stroke-width": f(q * 0.5) }, hud);
      const bar = E("rect", { x: f(bx), y: f(h * 0.05), height: f(h * 0.04), rx: f(h * 0.02), fill: c3 }, hud);
      const band = E("rect", { y: 0, width: f(w), height: f(h * 0.16), fill: ink, opacity: 0.06 });
      if (c.loop) band.animate([{ transform: `translateY(${f(-h * 0.2)}px)` }, { transform: `translateY(${f(h)}px)` }], { duration: 5200, iterations: Infinity });
      c.fade(g, 800, at + 500);
      if (!c.still) { const pl = c.el("rect", { x: 0, y: f(h / 2 - 1), width: f(w), height: 2, fill: ink }, tv); pl.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], { duration: 700, delay: at + 300, fill: "both" }); }
      L(tv, `M1 -6H${f(w - 1)}a7 7 0 0 1 7 7V${f(h - 1)}a7 7 0 0 1 -7 7H1a7 7 0 0 1 -7 -7V1a7 7 0 0 1 7 -7Z`, { w: q, at, dur: 1300, cols: [c3, c2], sp: q * 1.3, run: true, runDur: 7000, period: 7600 });
      return (t) => { tick(t); bar.setAttribute("width", f(w * 0.24 * (0.15 + 0.85 * ((t / 9000) % 1)))); };
    };
  
    /* node: the screen with their game on it and a pad under it */
    if (c.node) { const g = c.el("g"); c.frame(screen(g, 46, 44, 308, 196, 3.4, 0), 30); pad(g, 200, 326, 2.9, -8, 500, 4.5); return; }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const fh = Math.min(170, H * 0.22), gy = B - fh, base = gy + fh * 0.62, stH = H * 0.12, SW = 292, SH = Math.min(H * 0.4, 208), scx = X(228), sx = scx - SW / 2, sy = gy - stH - SH;
    const floorC = mix(bg, c1, 0.22), poolC = mix(floorC, glowC, light ? 0.3 : 0.2), w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const back = c.el("g"), wallG = c.el("g"), floorG = c.el("g"), tvG = c.el("g"), wordsG = c.el("g"), figG = c.el("g"), fx = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the screen's light on the wall, and a strip of LEDs running round behind it */
    const halo = c.el("rect", { x: f(sx - 26), y: f(sy - 26), width: f(SW + 52), height: f(SH + 52), rx: 26, fill: mix(bg, glowC, light ? 0.2 : 0.13) }, back);
    c.fade(halo, 900, 900);
    if (c.loop) c.after(2000, () => halo.animate([{ opacity: 1 }, { opacity: 0.5 }, { opacity: 0.85 }, { opacity: 0.6 }, { opacity: 1 }], { duration: 5200, iterations: Infinity, easing: "ease-in-out" }));
    const led = c.el("rect", { x: f(sx - 15), y: f(sy - 15), width: f(SW + 30), height: f(SH + 30), rx: 13, fill: "none", stroke: glowC, "stroke-width": 2.4, "stroke-dasharray": "1 8", "stroke-linecap": "round" }, wallG);
    c.fade(led, 800, 1300); if (c.loop) led.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -90 * dir }], { duration: 9000, iterations: Infinity });
  
    /* the floor, with the pool of screen light on it */
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(fh + 8), fill: floorC }, floorG);
    const pool = c.el("path", { d: `M${f(sx + 10)} ${f(gy)}H${f(sx + SW - 10)}L${f(sx + SW + 70)} ${f(B + 6)}H${f(sx - 70)}Z`, fill: poolC }, floorG);
    c.fade(pool, 900, 1000); if (c.loop) c.after(2000, () => pool.animate([{ opacity: 1 }, { opacity: 0.55 }, { opacity: 0.9 }, { opacity: 0.65 }, { opacity: 1 }], { duration: 5200, iterations: Infinity, easing: "ease-in-out" }));
    let bd = ""; for (let i = 1; i < 4; i++) bd += `M${f(X0)} ${f(gy + fh * i * i / 12)}H${f(X1)}`;
    c.el("path", { d: bd, fill: "none", stroke: mix(floorC, ink, 0.16), "stroke-width": 1 }, floorG);
    L(floorG, `M${f(X0)} ${f(gy)}H${f(X1)}`, { w: 1.6, at: 200, dur: 1200, cols: [c3], sp: 2.2, period: 8200 });
  
    /* the low cabinet with the console in it, and the screen standing on top */
    const stT = gy - stH + 14, stW = SW - 36, stB = gy - 5, cnx = scx + dir * stW * 0.2, cnh = (stB - stT) * 0.46, cny = stB - 4 - cnh;
    c.el("path", { d: `M${f(scx - 26)} ${f(sy + SH + 6)}h52l8 ${f(stT - sy - SH - 6)}h-68Z`, fill: bezC }, tvG);
    L(tvG, `M${f(scx - stW / 2)} ${f(stT)}h${f(stW)}v${f(stB - stT)}h${f(-stW)}Z`, { w: 2, at: 500, fill: mix(bg, c1, 0.38), cols: [c2], period: 7000 });
    S(tvG, `M${f(scx - stW / 2 + 10)} ${f(stB)}v5M${f(scx + stW / 2 - 10)} ${f(stB)}v5`, { stroke: ink, "stroke-width": 2 });
    c.el("rect", { x: f(cnx - 44), y: f(stT + 4), width: 88, height: f(stB - stT - 8), rx: 2, fill: bg }, tvG);
    c.fade(c.el("rect", { x: f(cnx - 30), y: f(cny), width: 52, height: f(cnh), rx: 2, fill: bezC, stroke: ink, "stroke-width": 1.3 }, tvG), 600, 1500);
    S(tvG, `M${f(cnx - 22)} ${f(cny + cnh * 0.45)}h24`, { stroke: ink, "stroke-width": 1.1, opacity: 0.7 });
    const lamp = c.el("circle", { cx: f(cnx + 15), cy: f(cny + cnh * 0.45), r: 2, fill: hi }, tvG);
    if (c.loop) lamp.animate([{ opacity: 1 }, { opacity: 0.2 }], { duration: 900, direction: "alternate", iterations: Infinity });
    [c2, c3, glowC].forEach((col, i) => c.fade(c.el("rect", { x: f(cnx + 26 + i * 5), y: f(stB - 4 - cnh * 1.25), width: 4, height: f(cnh * 1.25), fill: col }, tvG), 500, 1700 + i * 120));
    c.frame(screen(tvG, sx, sy, SW, SH, 2, 300), 30);
  
    /* a small shelf beside the screen: one thing of theirs, or a cup they won */
    const shx = X(34), shy = sy + SH * 0.36, own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null, ps = Math.min(44, H * 0.1);
    L(wallG, `M${f(shx - 24)} ${f(shy)}h48`, { w: 2, at: 1900, dur: 500, cols: [c2], period: 5200 });
    if (own) prop(c, wallG, own, shx, shy - ps / 2 - 3, ps, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2300, dur: 1200 });
    else c.draw(S(wallG, "M-8 -25h16v7a8 8 0 0 1-16 0ZM0 -10v7M-7 -2h14M-8 -23h-5v4q0 5 6 5M8 -23h5v4q0 5-6 5", { stroke: c3, "stroke-width": 1.7, transform: `translate(${f(shx)} ${f(shy - 2)})` }), 900, 2300);
    if (tall) { const y = sy - 40;
      L(wallG, `M${f(scx - 96)} ${f(y)}h192`, { w: 2, at: 2000, dur: 700, cols: [c3], period: 6400 });
      for (let i = 0; i < 7; i++) { const bh = c.rnd(22, 34); c.fade(c.el("rect", { x: f(scx - 84 + i * 12), y: f(y - bh - 1), width: 10, height: f(bh), rx: 1.5, fill: [c1, c2, c3, glowC][i % 4], stroke: ink, "stroke-width": 0.8 }, wallG), 500, 2200 + i * 90); }
      c.draw(S(wallG, heartD(scx + 52, y - 13, 8), { stroke: hi, "stroke-width": 1.8 }), 700, 2900); }
    sparkle(c, fx, X(378), T + H * 0.2, 5, c3); sparkle(c, fx, X(20), T + H * 0.22, 4, ink);
  
    /* their words: the game in script above the screen (written once, its colour lines echo it), a line under it; no words: three lives */
    const ty = T + H * (tall ? 0.14 : 0.1), cap = Math.min(tall ? 54 : 40, H * 0.1);
    if (w0) c.after(1500, () => {
      const id = c.uid + "aw", echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(ty), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [glowC, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
      c.every(7000, () => echoG.animate([{ opacity: 1 }, { opacity: 0.2, offset: 0.1 }, { opacity: 1, offset: 0.2 }, { opacity: 0.35, offset: 0.3 }, { opacity: 1 }], { duration: 900 }));
    });
    else [-1, 0, 1].forEach((i) => L(wordsG, heartD(200 + i * 34, ty, 9), { w: 2, col: i > 0 ? c3 : hi, cols: [c2], at: 1600 + (i + 1) * 200, period: 5200 + i * 600 }));
    if (w1) label(c, wordsG, w1, 200, ty + cap * 0.62 + 16, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(296), B - (c.card ? 22 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 180 }); if (t) t.setAttribute("stroke", poolC); }
  
    /* the player, from behind, sunk in a beanbag with a headset on; elbows working the pad */
    const k = Math.min(H * 0.42, 240) / 150, w = 2.1 / k, hoodC = mix(bg, [c1, c2, c3][swap], 0.45), bagC = mix(bg, [c3, c1, c2][swap], 0.38), hairC = mix(bg, ink, light ? 0.75 : 0.3);
    const pg = c.el("g", { transform: `translate(${f(X(92))} ${f(base)}) scale(${(dir * k).toFixed(3)} ${k.toFixed(3)}) translate(-60 -150)` }, figG);
    const bodyG = c.el("g", {}, pg), armsG = c.el("g", {}, bodyG), headG = c.el("g", {}, bodyG), bagG = c.el("g", {}, pg);
    L(bodyG, "M38 124C33 102 33 78 40 65Q50 56 62 56Q76 56 85 65C91 78 91 102 86 124Z", { w, fill: hoodC, at: 1300, run: true, runDur: 5600 });
    c.draw(S(bodyG, "M46 63Q62 77 79 63", { stroke: ink, "stroke-width": f(w * 0.9) }), 500, 1800);
    bodyG.appendChild(armsG); bodyG.appendChild(headG);
    L(armsG, "M40 67C27 76 22 92 30 106Q38 110 44 104", { w, cols: [c3], at: 1500, dur: 700, period: 4800 });
    L(armsG, "M85 67C98 76 103 92 95 106Q87 110 81 104", { w, cols: [c2], at: 1600, dur: 700, period: 5200 });
    if (hair === 2) L(headG, "M48 40C44 60 46 74 50 82H76C80 74 82 60 78 40Z", { w, fill: hairC, cols: [c2], at: 1650, period: 5000 });
    L(headG, ell(63, 38, 15, 15), { w, fill: hairC, at: 1700, period: 5200, run: ink, runDur: 3800 });
    if (hair === 0) c.draw(S(headG, "M55 30q3 6 1 12M63 28v14M71 30q-3 6 -1 12", { stroke: ink, "stroke-width": f(w * 0.7), opacity: 0.7 }), 500, 2100);
    if (hair === 1) L(headG, "M63 51C59 62 67 70 62 80", { w: w * 1.5, col: hairC, cols: [c2], at: 2000, period: 4400 });
    L(headG, "M46 40C44 14 82 14 80 40", { w: w * 1.3, col: c3, cols: [c2], at: 1900, dur: 600, period: 4600 });
    [45, 81].forEach((ex2) => c.fade(c.el("path", { d: ell(ex2, 42, 4.6, 8), fill: glowC, stroke: ink, "stroke-width": f(w * 0.8) }, headG), 500, 2200));
    L(bagG, "M6 150C-4 124 14 104 40 110Q62 118 84 110C110 104 124 124 114 150Z", { w, fill: bagC, cols: [c2, c3], at: 1100, run: true, runDur: 6400, period: 6800 });
    c.draw(S(bagG, "M28 128Q60 138 94 126M16 140q8 -6 14 -2", { stroke: ink, "stroke-width": f(w * 0.8), opacity: 0.7 }), 700, 1700);
    [bodyG, armsG, headG].forEach((e) => { e.style.transformBox = "fill-box"; e.style.transformOrigin = "50% 100%"; });
    if (c.loop) { bodyG.animate([{ transform: "rotate(-1.6deg)" }, { transform: "rotate(1.8deg)" }], { duration: 2300, delay: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      headG.animate([{ transform: "rotate(-3deg)" }, { transform: "rotate(2.5deg)" }], { duration: 3100, delay: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      armsG.animate([{ transform: "translateY(0px)" }, { transform: "translateY(1.3px)" }], { duration: 210, delay: 2800, direction: "alternate", iterations: Infinity }); }
  
    /* on the floor: the second pad with its cable to the console, a can with a straw */
    const pq = tall ? 1.25 : 0.92, padx = X(262), pady = gy + fh * 0.36;
    L(floorG, `M${f(padx)} ${f(pady - 14 * pq)}C${f(padx)} ${f(gy + 2)} ${f(cnx)} ${f(gy + fh * 0.2)} ${f(cnx)} ${f(gy - 3)}`, { w: 1.5, col: c2, cols: [c3], at: 2500, dur: 900, period: 5000, run: true, runDur: 3200 });
    pad(fx, padx, pady, pq, -12 * dir, 2500, 1.9);
    const can = c.el("g", { transform: `translate(${f(X(192))} ${f(base - 2)}) scale(${tall ? 1.4 : 1})` }, fx);
    L(can, "M-6 0v-18h12v18Z", { w: 1.7, fill: mix(bg, c3, 0.4), cols: [c2], at: 2800, dur: 600, period: 4800 });
    c.draw(S(can, "M-6 -14h12M-6 -4h12M2 -18l5 -9", { stroke: hi, "stroke-width": 1.4 }), 500, 3200);
  
    /* points popping off the top of the screen */
    const plus = (x, y, r, col) => S(fx, `M${f(x - r)} ${f(y)}h${f(2 * r)}M${f(x)} ${f(y - r)}v${f(2 * r)}`, { stroke: col, "stroke-width": 1.6 });
    if (c.still) { plus(sx + SW * 0.24, sy - 19, 3.5, hi); plus(sx + SW * 0.78, sy - 21, 3, c3); }
    c.after(3600, () => c.every(2100, () => { const e = plus(sx + c.rnd(0.1, 0.9) * SW, sy - 9, c.rnd(2.5, 4), c.pick([hi, c3, c2, ink]));
      e.animate([{ transform: "translateY(0px)", opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: "translateY(-16px)", opacity: 0 }], { duration: 1700, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); }));
  };

  // code — a desk seen over the builder's shoulder, late at night or at first light: a big monitor where code types itself beside a live preview of what they are making (turtle drawing, crime map, app UI, neural net, task list or peer mesh, chosen from their words), their project typed and untyped at the terminal prompt, a homelab rack or a dev board with a camera eye blinking beside it, a window, a mug, a git graph running along the wall
  TEMPLATES.code = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper, sunC = hexOk(ex[3]) ? ex[3] : hi;
    const scr = light ? mix(c.fg, c1, 0.14) : mix(bg, "#000000", 0.42), sInk = light ? paper : ink, sc = (col) => (light ? mix(col, "#ffffff", 0.42) : col), dim = mix(scr, sInk, 0.24);
    const dv = light ? mix(c.fg, bg, 0.14) : mix(bg, ink, 0.17), bez = light ? c.fg : mix(bg, ink, 0.32);
    const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    // what is on the screen and on the desk: their own words decide; otherwise the seed does
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const guess = c.pick(["turtle", "map", "tasks", "ui", "net", "mesh"]), devGuess = c.rnd(0, 1) < 0.5;
    const kind = /logo|turtle|spider|geometr|fractal|generativ|teach|children|kids/.test(said) ? "turtle"
      : /\bmaps?\b|crime|\bgis\b|geo|data|analy|chart|plot|stat|scrap/.test(said) ? "map"
      : /task|todo|to-do|manager|planner|notes|tracker|habit/.test(said) ? "tasks"
      : /react|animation|flutter|\bui\b|\bux\b|design|dribbble|css|front|\bweb|\bios\b|android|swift|\bapps?\b/.test(said) ? "ui"
      : /\bai\b|jax|\bml\b|model|neural|train|gpu|llm|torch|co-?pilot|agent|learning/.test(said) ? "net"
      : /peer|p2p|network|server|homelab|self.?host|docker|kube|\bnas\b|cluster|linux|distributed/.test(said) ? "mesh" : guess;
    const board = /jetson|nano\b|raspberry|\bpi\b|arduino|robot|esp32|hardware|\biot\b|co-?pilot|drone|sensor|solder/.test(said) ? true
      : /homelab|server|rack|\bnas\b|self.?host|docker|kube|cluster|proxmox|linux|peer|p2p/.test(said) ? false : devGuess;
    const flip = c.rnd(0, 1) < 0.5, night = c.rnd(0, 1) < 0.68, hair = c.int(0, 2), phones = c.rnd(0, 1) < 0.6, turn = c.pick([91, 121, 144.6, 73]);
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const P = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const rr = (parent, x, y, w, h, r, a) => c.el("rect", Object.assign({ x: f(x), y: f(y), width: f(w), height: f(h), rx: f(r) }, a), parent);
    const movers = [];
    // a lit segment that keeps running along a line
    const run = (parent, d, col, w, dur, at) => { const p = P(parent, d, { stroke: col, "stroke-width": f(w), pathLength: 1 }); p.style.strokeDasharray = ".1 .9";
      if (c.loop) { p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, delay: at || 0, iterations: Infinity }); c.fade(p, 500, at || 0); } else p.style.strokeDashoffset = 0.35;
      return p; };
    // nodes and links, packets running along every third link
    const graph = (g, pts, edges, r, lw) => {
      edges.forEach(([a, b], i) => { const d = `M${f(pts[a][0])} ${f(pts[a][1])}L${f(pts[b][0])} ${f(pts[b][1])}`, du = c.rnd(1300, 2600), dl = c.rnd(0, 2400), at = c.rnd(0.15, 0.7);
        P(g, d, { stroke: sInk, "stroke-width": f(lw * 0.5), opacity: 0.32 });
        if (i % 3) return;
        const p = P(g, d, { stroke: sc([hi, c3, c2][(i / 3) % 3]), "stroke-width": f(lw * 1.15), pathLength: 1 }); p.style.strokeDasharray = ".24 1.4";
        if (c.loop) p.animate([{ strokeDashoffset: 0.24 }, { strokeDashoffset: -1.05 }], { duration: du, delay: -dl, iterations: Infinity }); else p.style.strokeDashoffset = (-at).toFixed(2); });
      pts.forEach((p, i) => { const col = sc([c2, c3, c1][i % 3]), du = c.rnd(900, 2200), dl = c.rnd(0, 2000);
        const n = c.el("circle", { cx: f(p[0]), cy: f(p[1]), r: f(r), fill: i % 2 ? scr : col, stroke: col, "stroke-width": f(lw) }, g);
        if (c.loop) n.animate([{ fill: scr }, { fill: col }], { duration: du, delay: -dl, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    };
  
    /* the live preview pane: the thing they are building, running */
    const preview = (g, cx, cy, pw, bh, q) => {
      const lw = 1.5 * q, R = Math.min(pw, bh) / 2 - 8 * q, l = cx - pw / 2, t = cy - bh / 2;
      if (kind === "turtle") {
        const N = turn > 140 ? 20 : 30, pts = [[0, 0]], cum = [0]; let a = -90, far = 1;
        for (let i = 1; i <= N; i++) { const st = 3 + i * (turn > 140 ? 3 : 1.7), p = pts[i - 1], nx = [p[0] + Math.cos(a * TAU / 360) * st, p[1] + Math.sin(a * TAU / 360) * st];
          pts.push(nx); cum.push(cum[i - 1] + st); far = Math.max(far, Math.hypot(nx[0], nx[1])); a += turn; }
        const z = R / far, d = "M" + pts.map((p) => f(cx + p[0] * z) + " " + f(cy + p[1] * z)).join("L");
        const ls = [P(g, d, { stroke: sc(c2), "stroke-width": f(lw * 0.8), transform: `translate(${f(1.6 * q)} ${f(1.6 * q)})`, opacity: 0.9, pathLength: 1 }), P(g, d, { stroke: sInk, "stroke-width": f(lw), pathLength: 1 })];
        ls.forEach((p) => { p.style.strokeDasharray = "1 1.1"; });
        const tri = c.el("path", { d: "M6 0L-4 -4L-2 0L-4 4Z", fill: sc(hi) }, g);
        movers.push((tm) => { const ph = ((tm - 1800) / 12000) % 1, fr = !c.loop ? 1 : tm < 1800 ? 0 : ph < 0.66 ? ph / 0.66 : ph < 0.9 ? 1 : 1 - (ph - 0.9) / 0.1, tg = fr * cum[N];
          let i = 1; while (i < N && cum[i] < tg) i++;
          const A = pts[i - 1], Bp = pts[i], u = (tg - cum[i - 1]) / (cum[i] - cum[i - 1]);
          ls.forEach((p) => { p.style.strokeDashoffset = (1 - fr).toFixed(4); });
          tri.setAttribute("transform", `translate(${f(cx + (A[0] + (Bp[0] - A[0]) * u) * z)} ${f(cy + (A[1] + (Bp[1] - A[1]) * u) * z)}) rotate(${f(Math.atan2(Bp[1] - A[1], Bp[0] - A[0]) * 180 / Math.PI)}) scale(${q})`); });
      } else if (kind === "map") {
        let d = "";
        for (let i = 1; i < 5; i++) d += `M${f(l)} ${f(t + bh * i / 5 + c.rnd(-5, 5) * q)}L${f(l + pw)} ${f(t + bh * i / 5 + c.rnd(-9, 9) * q)}M${f(l + pw * i / 5 + c.rnd(-5, 5) * q)} ${f(t)}L${f(l + pw * i / 5 + c.rnd(-9, 9) * q)} ${f(t + bh)}`;
        P(g, d, { stroke: dim, "stroke-width": f(lw * 0.7) });
        P(g, smooth([[l - 4, t + bh * 0.22], [cx - pw * 0.12, cy - bh * 0.08], [cx + pw * 0.06, cy + bh * 0.2], [l + pw + 4, t + bh * 0.72]]), { stroke: sc(c2), "stroke-width": f(5 * q), opacity: 0.4 });
        const hx = cx + c.rnd(-0.2, 0.2) * pw, hy2 = cy + c.rnd(-0.2, 0.15) * bh;
        c.el("circle", { cx: f(hx), cy: f(hy2), r: f(R * 0.55), fill: sc(hi), opacity: 0.16 }, g);
        for (let i = 0; i < 11; i++) { const near = i < 6, x = near ? hx + c.rnd(-0.5, 0.5) * R : l + c.rnd(0.1, 0.9) * pw, y = near ? hy2 + c.rnd(-0.5, 0.5) * R : t + c.rnd(0.1, 0.9) * bh, r = c.rnd(1.6, near ? 4.6 : 3) * q, du = c.rnd(900, 2200), dl = c.rnd(0, 2000);
          const dot = c.el("circle", { cx: f(x), cy: f(y), r: f(r), fill: sc(near ? hi : c3), opacity: 0.88 }, g);
          dot.style.transformBox = "fill-box"; dot.style.transformOrigin = "center";
          if (c.loop) dot.animate([{ transform: "scale(.55)" }, { transform: "scale(1.2)" }], { duration: du, delay: -dl, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
        P(g, `M${f(hx)} ${f(hy2)}l${f(-4 * q)} ${f(-9 * q)}a${f(4 * q)} ${f(4 * q)} 0 1 1 ${f(8 * q)} 0Z`, { fill: sInk, stroke: "none" });
        c.el("circle", { cx: f(hx), cy: f(hy2 - 9.4 * q), r: f(1.5 * q), fill: scr }, g);
      } else if (kind === "ui") {
        const fw = Math.min(pw * 0.5, bh * 0.5), fh = Math.min(bh - 12 * q, fw * 1.85), fl = cx - fw / 2 + 6 * q, ft = cy - fh / 2, cid = c.uid + "cp", spring = "cubic-bezier(.2,.9,.3,1.25)";
        rr(g, fl, ft, fw, fh, 6 * q, { fill: mix(scr, sInk, 0.1), stroke: sInk, "stroke-width": f(lw) });
        rr(c.el("clipPath", { id: cid }, c.el("defs", {}, g)), fl, ft, fw, fh, 6 * q, {});
        const ph = c.el("g", { "clip-path": `url(#${cid})` }, g), chh = (fh - 26 * q) / 3;
        c.el("circle", { cx: f(fl + 9 * q), cy: f(ft + 10 * q), r: f(3.6 * q), fill: sc(c3) }, ph);
        rr(ph, fl + 16 * q, ft + 8.4 * q, fw * 0.45, 3.2 * q, 1.6 * q, { fill: sInk, opacity: 0.8 });
        [c1, c2, hi].forEach((col, i) => { const cd = c.el("g", {}, ph), y = ft + 19 * q + i * chh;
          rr(cd, fl + 5 * q, y, fw - 10 * q, chh - 4 * q, 3 * q, { fill: sc(col) });
          rr(cd, fl + 9 * q, y + 4 * q, (fw - 10 * q) * 0.5, 2.6 * q, 1.3 * q, { fill: scr, opacity: 0.55 });
          if (c.loop) cd.animate([{ transform: `translateX(${f(fw)}px)`, opacity: 0, offset: 0, easing: spring }, { transform: "translateX(0px)", opacity: 1, offset: 0.1 }, { transform: "translateX(0px)", opacity: 1, offset: 0.82 }, { transform: `translateX(${f(-fw)}px)`, opacity: 0, offset: 0.9 }, { transform: `translateX(${f(-fw)}px)`, opacity: 0, offset: 1 }], { duration: 7600, delay: 1900 + i * 260, iterations: Infinity, fill: "backwards" }); });
        P(g, `M${f(fl - 26 * q)} ${f(ft + fh)}h${f(22 * q)}`, { stroke: dim, "stroke-width": f(lw) });
        const bl = c.el("circle", { cx: f(fl - 15 * q), cy: f(ft + fh - 6 * q), r: f(5 * q), fill: sc(c3) }, g);
        if (c.loop) bl.animate([{ transform: `translateY(${f(-(fh - 22 * q))}px)`, easing: "cubic-bezier(.5,0,.9,.5)" }, { transform: "translateY(0px)" }], { duration: 620, direction: "alternate", iterations: Infinity });
        const tl = `M${f(fl + fw + 13 * q)} ${f(ft + 8 * q)}V${f(ft + fh - 8 * q)}`;
        P(g, tl, { stroke: dim, "stroke-width": f(lw) });
        [0.18, 0.5, 0.8].forEach((u, i) => rr(g, fl + fw + 10.5 * q, ft + fh * u - 2.5 * q, 5 * q, 5 * q, 1, { fill: sc([c2, c3, c1][i]), transform: `rotate(45 ${f(fl + fw + 13 * q)} ${f(ft + fh * u)})` }));
        run(g, tl, sc(hi), lw * 1.7, 2400, 0);
      } else if (kind === "tasks") {
        const m = 5, lh = Math.min(20 * q, (bh - 14 * q) / m), x0 = l + 12 * q, y0 = cy - lh * m / 2, items = [];
        for (let i = 0; i < m; i++) { const yy = y0 + lh * (i + 0.5), bw = c.rnd(0.45, 0.85) * (pw - 42 * q);
          rr(g, x0, yy - 4.5 * q, 9 * q, 9 * q, 2 * q, { fill: "none", stroke: sInk, "stroke-width": f(lw * 0.8) });
          rr(g, x0 + 15 * q, yy - 1.6 * q, bw, 3.2 * q, 1.6 * q, { fill: sc([c2, c3, c1][i % 3]) });
          const tick = P(g, `M${f(x0 + 1.8 * q)} ${f(yy + 0.3 * q)}l${f(2.6 * q)} ${f(2.8 * q)}l${f(5 * q)} ${f(-6.4 * q)}`, { stroke: sc(hi), "stroke-width": f(lw * 1.3), pathLength: 1 });
          const strike = P(g, `M${f(x0 + 13 * q)} ${f(yy)}H${f(x0 + 17 * q + bw)}`, { stroke: sInk, "stroke-width": f(lw * 0.7), pathLength: 1, opacity: 0.85 });
          tick.style.strokeDasharray = strike.style.strokeDasharray = "1 1.1"; items.push([tick, strike]); }
        movers.push((tm) => { const tt = (tm - 2000) % 11000;
          items.forEach((it, i) => { const v = !c.loop ? (i < 3 ? 1 : 0) : tm < 2000 ? 0 : Math.max(0, Math.min(1, (tt - i * 1700) / 450)) * Math.max(0, Math.min(1, (10400 - tt) / 500));
            it[0].style.strokeDashoffset = it[1].style.strokeDashoffset = (1 - v).toFixed(3); }); });
      } else if (kind === "net") {
        const pts = [], edges = [], gw = pw - 26 * q, gl = cx - gw / 2, gy0 = t + 7 * q, gh = bh * 0.6, first = [0, 3, 7, 11], layers = [3, 4, 4, 2];
        layers.forEach((m, li) => { for (let j = 0; j < m; j++) pts.push([gl + gw * li / 3, gy0 + gh * (j + 0.5) / m]); });
        for (let li = 0; li < 3; li++) for (let a = 0; a < layers[li]; a++) for (let b = 0; b < layers[li + 1]; b++) edges.push([first[li] + a, first[li + 1] + b]);
        graph(g, pts, edges, 3.4 * q, lw);
        const lt = t + bh * 0.72, lb = t + bh - 7 * q, lp = [];
        for (let i = 0; i <= 12; i++) lp.push([gl + 4 * q + (gw - 4 * q) * i / 12, lt + (lb - lt - 3 * q) * (1 - Math.exp(-i / 3)) + c.rnd(-1.4, 1.4) * q]);
        P(g, `M${f(gl)} ${f(lt - 2 * q)}V${f(lb)}H${f(gl + gw)}`, { stroke: dim, "stroke-width": f(lw * 0.7) });
        const ls = P(g, smooth(lp), { stroke: sc(hi), "stroke-width": f(lw), pathLength: 1 });
        if (c.loop) { ls.style.strokeDasharray = "1 1.1"; ls.animate([{ strokeDashoffset: 1, offset: 0 }, { strokeDashoffset: 0, offset: 0.7 }, { strokeDashoffset: 0, offset: 0.92 }, { strokeDashoffset: -1.05, offset: 1 }], { duration: 9000, delay: 2000, iterations: Infinity, fill: "backwards" }); }
      } else {
        const m = 6, pts = [], edges = [], ax = pw / 2 - 16 * q, ay = bh / 2 - 13 * q, a0 = c.rnd(0, 60);
        for (let i = 0; i < m; i++) { const a = (a0 + i * 60 + c.rnd(-10, 10)) * TAU / 360; pts.push([cx + Math.cos(a) * ax, cy + Math.sin(a) * ay]);
          edges.push([i, (i + 1) % m]); edges.push([i, (i + 2) % m]); if (i < 3) edges.push([i, i + 3]); }
        graph(g, pts, edges, 5.5 * q, lw);
      }
    };
  
    /* the monitor: title bar, the editor typing its lines, the preview, the terminal strip */
    const screen = (parent, x, y, w, h, q) => {
      const g = c.el("g", {}, parent), id = c.uid + "cs";
      rr(g, x - 5 * q, y - 5 * q, w + 10 * q, h + 10 * q, 6 * q, { fill: bez, stroke: ink, "stroke-width": f(1.4 * q) });
      rr(g, x, y, w, h, 2.5 * q, { fill: scr });
      rr(c.el("clipPath", { id }, c.el("defs", {}, g)), x, y, w, h, 2.5 * q, {});
      const s = c.el("g", { "clip-path": `url(#${id})` }, g);
      const tb = 11 * q, th = Math.max(22 * q, h * 0.16), ew = w * 0.4, by0 = y + tb, bh = h - tb - th, rh = 8.6 * q;
      rr(s, x, y, w, tb, 0, { fill: mix(scr, sInk, 0.14) });
      [c1, c3, c2].forEach((col, i) => c.el("circle", { cx: f(x + (8 + i * 8) * q), cy: f(y + tb / 2), r: f(2.2 * q), fill: sc(col) }, s));
      rr(s, x + w * 0.4, y + 2.5 * q, w * 0.24, tb - 2.5 * q, 2 * q, { fill: scr });
      rr(s, x, y + h - th, w, th, 0, { fill: mix(scr, "#000000", 0.3) });
      P(s, `M${f(x + ew)} ${f(by0)}V${f(y + h - th)}M${f(x)} ${f(y + h - th)}H${f(x + w)}`, { stroke: dim, "stroke-width": f(q) });
      const n = Math.max(4, Math.floor((bh - 8 * q) / rh)), cols = [sInk, sc(c2), sc(c3), sInk, sc(c1), sc(hi)];
      let ind = 0;
      for (let i = 0; i < n; i++) {
        ind = Math.max(0, Math.min(3, ind + c.pick([-1, 0, 0, 1])));
        const blank = c.rnd(0, 1) < 0.14, ry = by0 + 6 * q + i * rh, row = c.el("g", {}, s), k = c.int(1, 3), a = 0.03 + 0.7 * i / n;
        rr(s, x + 4 * q, ry, 3 * q, 2.6 * q, 1, { fill: sInk, opacity: 0.3 });
        let cx = x + 12 * q + ind * 6 * q;
        for (let j = 0; j < k; j++) { const bw = c.rnd(8, 26) * q, col = c.pick(cols); if (!blank && cx + bw < x + ew - 5 * q) rr(row, cx, ry, bw, 2.8 * q, 1.4 * q, { fill: col, opacity: 0.92 }); cx += bw + 4 * q; }
        row.style.transformBox = "fill-box"; row.style.transformOrigin = "0% 50%";
        if (c.loop) row.animate([{ transform: "scaleX(0)", opacity: 1, offset: 0 }, { transform: "scaleX(0)", opacity: 1, offset: a }, { transform: "scaleX(1)", opacity: 1, offset: a + 0.045 }, { transform: "scaleX(1)", opacity: 1, offset: 0.95 }, { transform: "scaleX(1)", opacity: 0, offset: 0.99 }, { transform: "scaleX(0)", opacity: 0, offset: 1 }], { duration: 15000, delay: 1500, iterations: Infinity, fill: "backwards" });
      }
      preview(c.el("g", {}, s), x + ew + (w - ew) / 2, by0 + bh / 2, w - ew, bh, q);
      return { s, tx: x + 8 * q, ty: y + h - th / 2, tw: w - 16 * q };
    };
  
    /* the terminal prompt: words[0] typed out, held, deleted, typed again; no words: bars and a blinking cursor */
    const terminal = (sn, q) => {
      const s = sn.s, ty = sn.ty, x0 = sn.tx + 10 * q;
      P(s, `M${f(sn.tx)} ${f(ty - 3.5 * q)}l${f(3.5 * q)} ${f(3.5 * q)}l${f(-3.5 * q)} ${f(3.5 * q)}`, { stroke: sc(hi), "stroke-width": f(1.6 * q) });
      const cur = rr(s, x0, ty - 5.5 * q, 5 * q, 11 * q, 0.8, { fill: sInk });
      if (!w0) { let bx = x0;
        [18, 10, 26].forEach((bw, i) => { rr(s, bx, ty - 1.6 * q, bw * q, 3.2 * q, 1.6 * q, { fill: [sInk, sc(c3), sInk][i], opacity: 0.9 }); bx += (bw + 4) * q; });
        cur.setAttribute("x", f(bx + 1)); movers.push((tm) => cur.setAttribute("opacity", tm % 1000 < 560 ? 1 : 0)); return; }
      const chars = Array.from(String(w0)), n = chars.length;
      const tx = c.el("text", { x: f(x0), y: f(ty), "dominant-baseline": "central", "font-family": MONO, "font-size": 12, fill: sInk, style: "white-space:pre" }, s);
      tx.textContent = w0;
      let len = 0; try { len = tx.getComputedTextLength(); } catch (e) {}
      if (!len) len = n * 7.2;
      const size = Math.min(tall ? 14 : 12.5, 12 * (sn.tw - 20 * q) / len), cw = len / n * size / 12;
      tx.setAttribute("font-size", f(size)); cur.setAttribute("height", f(size)); cur.setAttribute("y", f(ty - size / 2)); cur.setAttribute("width", f(size * 0.45));
      let last = -1;
      movers.push((tm) => { const a = n * 90, tt = (tm - 2400) % (a + 5600 + n * 28 + 900);
        const k = !c.loop ? n : tm < 2400 ? 0 : tt < a ? Math.floor(tt / 90) : tt < a + 5600 ? n : Math.max(0, n - Math.floor((tt - a - 5600) / 28));
        if (k !== last) { last = k; tx.textContent = chars.slice(0, k).join("");
          let wl = 0; try { wl = k ? tx.getComputedTextLength() : 0; } catch (e) {}
          cur.setAttribute("x", f(x0 + (wl || k * cw) + 2)); }
        cur.setAttribute("opacity", k === n || k === 0 ? (tm % 1000 < 560 ? 1 : 0) : 1); });
    };
    const go = () => c.frame((tm) => movers.forEach((m) => m(tm)), 30);
  
    /* node: the monitor alone, code and preview on it, a small emblem */
    if (c.node) { const g = c.el("g");
      P(g, "M200 300V340M138 346H262", { stroke: ink, "stroke-width": 9 });
      terminal(screen(g, 52, 76, 296, 214, 2.1), 2.1); go(); return; }
  
    const dy = T + H * 0.64, hr = Math.min(H * 0.075, 42), k = hr / 30, hy = dy + hr * 0.1, mcx = X(144), mw = 236, mb = dy - hr * 1.5, mh = H * 0.42, mt = mb - mh, ml = mcx - mw / 2, scx = X(336);
    const deskC = mix(bg, c1, 0.3), ease = "cubic-bezier(.2,.8,.2,1)";
    const defs = c.el("defs"), back = c.el("g"), winG = c.el("g"), deskG = c.el("g"), devG = c.el("g"), monG = c.el("g"), figW = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    rr(back, X0, T - 4, X1 - X0, H + 8, 0, { fill: bg });
  
    /* the glow of the screen on the wall, and a git graph running along above it: main line, a branch that forks and merges, commits */
    const halo = rr(back, ml - 16, mt - 14, mw + 32, mh + 30, 14, { fill: mix(bg, c2, light ? 0.22 : 0.2) });
    c.fade(halo, 1200, 300);
    if (c.loop) c.after(1700, () => halo.animate([{ opacity: 1 }, { opacity: 0.5 }], { duration: 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
    const gy = mt - Math.max(18, H * 0.055), ga = X(92), gb = X(214), up = Math.min(12, H * 0.028);
    const mainD = `M${f(X(-24))} ${f(gy)}H${f(X(424))}`, brD = `M${f(ga)} ${f(gy)}C${f(ga + dir * 18)} ${f(gy)} ${f(ga + dir * 14)} ${f(gy - up)} ${f(ga + dir * 32)} ${f(gy - up)}H${f(gb - dir * 32)}C${f(gb - dir * 14)} ${f(gy - up)} ${f(gb - dir * 18)} ${f(gy)} ${f(gb)} ${f(gy)}`;
    c.draw(P(back, mainD, { stroke: c2, "stroke-width": 1.2, opacity: 0.85, transform: "translate(-1.6 1.8)" }), 1500, 450);
    c.draw(P(back, mainD, { stroke: ink, "stroke-width": 1.5, opacity: 0.8 }), 1400, 300);
    c.draw(P(back, brD, { stroke: c3, "stroke-width": 1.5 }), 1000, 1100);
    run(back, mainD, hi, 2.4, 7000, 1700); run(back, brD, ink, 2, 3600, 2100);
    const headX = X(366);
    [[X(38), 0], [ga, 0], [X(136), 1], [X(176), 1], [gb, 0], [X(292), 0], [headX, 0]].forEach(([x, on], i) => c.fade(c.el("circle", { cx: f(x), cy: f(gy - on * up), r: 3.4, fill: i === 6 ? hi : bg, stroke: on ? c3 : ink, "stroke-width": 1.5 }, back), 400, 900 + i * 200));
    c.after(2800, () => c.every(3200, () => { const r0 = c.el("circle", { cx: f(headX), cy: f(gy), r: 3.4, fill: "none", stroke: hi, "stroke-width": 1.5 }, fx);
      r0.animate([{ r: 3.4, opacity: 0.9 }, { r: 15, opacity: 0 }], { duration: 1100, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }));
  
    /* the window: moon and a lit skyline, or the sun coming up; one thing of theirs on the sill */
    const ww = 92, wl = scx - ww / 2, wt = mt + 4, wh = H * 0.27, sill = wt + wh, wid = c.uid + "cw";
    const sky = night ? mix(light ? c.fg : bg, c2, 0.28) : mix(light ? bg : ink, c3, 0.38), bc = mix(sky, night ? "#000000" : light ? c.fg : bg, night ? 0.4 : 0.5);
    rr(c.el("clipPath", { id: wid }, defs), wl, wt, ww, wh, 3, {});
    rr(winG, wl, wt, ww, wh, 3, { fill: sky });
    const glass = c.el("g", { "clip-path": `url(#${wid})` }, winG), bx = scx - dir * ww * 0.2, byy = wt + wh * 0.26, brr = Math.min(13, wh * 0.13);
    if (night) { c.el("circle", { cx: f(bx), cy: f(byy), r: f(brr), fill: paper }, glass); c.el("circle", { cx: f(bx + dir * brr * 0.5), cy: f(byy - brr * 0.2), r: f(brr * 0.92), fill: sky }, glass);
      for (let i = 0; i < 6; i++) { const du = c.rnd(1400, 3000), dl = c.rnd(0, 3000), st = c.el("circle", { cx: f(wl + c.rnd(6, ww - 6)), cy: f(wt + c.rnd(5, wh * 0.5)), r: f(c.rnd(0.8, 1.5)), fill: paper }, glass);
        if (c.loop) st.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: du, delay: -dl, direction: "alternate", iterations: Infinity }); } }
    else { c.el("circle", { cx: f(bx), cy: f(byy + wh * 0.2), r: f(brr * 1.2), fill: sunC }, glass);
      const cl = c.el("path", { d: `M${f(scx - 20)} ${f(wt + wh * 0.2)}q5 -9 13 -3q7 -9 15 0q9 -3 10 5h-38Z`, fill: paper, opacity: 0.92 }, glass);
      if (c.loop) cl.animate([{ transform: `translateX(${-18 * dir}px)` }, { transform: `translateX(${22 * dir}px)` }], { duration: 15000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    for (let i = 0; i < 5; i++) { const bwid = ww / 5 + 2, bh0 = c.rnd(0.2, 0.5) * wh, x = wl + i * ww / 5 - 1;
      rr(glass, x, sill - bh0, bwid, bh0 + 2, 0, { fill: bc });
      for (let j = 0; j < 4; j++) { const on = c.rnd(0, 1) < 0.55, du = c.rnd(2400, 6000), dl = c.rnd(0, 5000), wy = sill - bh0 + 5 + Math.floor(j / 2) * 9, lit = rr(glass, x + 4 + (j % 2) * 7, wy, 3.4, 4.4, 0.5, { fill: night ? (j % 3 ? paper : hi) : mix(bc, paper, 0.45), opacity: on && wy < sill - 6 ? 0.95 : 0 });
        if (c.loop && on && night && j === i % 4) lit.animate([{ opacity: 0.95 }, { opacity: 0.1 }], { duration: du, delay: -dl, direction: "alternate", iterations: Infinity, easing: "steps(2, end)" }); } }
    c.draw(rr(winG, wl, wt, ww, wh, 3, { fill: "none", stroke: ink, "stroke-width": 2 }), 1100, 500);
    P(winG, `M${f(scx)} ${f(wt)}V${f(sill)}M${f(wl)} ${f(wt + wh * 0.5)}H${f(wl + ww)}`, { stroke: ink, "stroke-width": 1.2, opacity: 0.8 });
    P(winG, `M${f(wl - 7)} ${f(sill + 3)}H${f(wl + ww + 7)}`, { stroke: ink, "stroke-width": 2.8 });
    c.fade(winG, 900, 350);
    const own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
    if (own) prop(c, fx, own, scx + dir * ww * 0.22, sill - 13, 28, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2600, dur: 1200 });
  
    /* the desk, the screen light pooled on it */
    rr(deskG, X0, dy, X1 - X0, B - dy + 8, 0, { fill: deskC });
    P(deskG, `M${f(X0)} ${f(dy)}H${f(X1)}`, { stroke: c3, "stroke-width": 1.6 });
    c.el("ellipse", { cx: f(mcx), cy: f(dy + H * 0.05), rx: f(mw * 0.56), ry: f(H * 0.045), fill: mix(deskC, sc(c2), 0.24) }, deskG);
    if (!c.still) deskG.animate([{ transform: `translateY(${f(B - dy + 12)}px)` }, { transform: "translateY(0)" }], { duration: 900, delay: 100, fill: "both", easing: ease });
  
    /* the machine beside the monitor: a dev board with a camera eye and a voice, or a little homelab rack; a cable carrying data to the screen */
    const by = dy + H * 0.045, cab = `M${f(scx - dir * 40)} ${f(by - 6)}C${f(scx - dir * 70)} ${f(by + 2)} ${f(mcx + dir * (mw / 2 + 2))} ${f(by)} ${f(mcx + dir * (mw / 2 - 14))} ${f(mb + 4)}`;
    P(devG, cab, { stroke: ink, "stroke-width": 1.5, opacity: 0.8 }); run(devG, cab, hi, 2.6, 2600, 2600);
    c.el("ellipse", { cx: f(scx), cy: f(by), rx: 52, ry: 4, fill: mix(deskC, "#000000", 0.25) }, devG);
    const dg = c.el("g", { transform: `translate(${f(scx)} ${f(by)})` }, devG);
    const led = (x, y, col) => { const du = c.rnd(260, 1300), dl = c.rnd(0, 1500), e = c.el("circle", { cx: f(x), cy: f(y), r: 2.1, fill: col }, dg);
      if (c.loop) e.animate([{ opacity: 1 }, { opacity: 0.15 }], { duration: du, delay: -dl, direction: "alternate", iterations: Infinity, easing: "steps(2, end)" }); };
    if (board) {
      const bh2 = Math.min(60, H * 0.15), bt = -8 - bh2, hs = bh2 * 0.46;
      P(dg, "M-34 -8V0M34 -8V0", { stroke: ink, "stroke-width": 2.2 });
      rr(dg, -45, bt, 90, bh2, 5, { fill: mix(c2, bg, 0.3), stroke: ink, "stroke-width": 1.4 });
      P(dg, `M-36 ${f(bt + 7)}H36`, { stroke: ink, "stroke-width": 2.6, "stroke-dasharray": "0.1 4.9" });
      rr(dg, -hs / 2 - 9, bt + bh2 * 0.34, hs, hs, 2, { fill: dv, stroke: ink, "stroke-width": 1.2 });
      let fins = ""; for (let i = 1; i < 5; i++) fins += `M${f(-hs / 2 - 9 + hs * i / 5)} ${f(bt + bh2 * 0.34 + 3)}v${f(hs - 6)}`;
      P(dg, fins, { stroke: mix(dv, sInk, 0.45), "stroke-width": 1.3 });
      [0, 14].forEach((o) => rr(dg, 25, bt + bh2 * 0.3 + o, 17, 10, 1.5, { fill: paper, stroke: ink, "stroke-width": 1 }));
      led(-36, -14, hi); led(-29, -14, c3);
      P(dg, `M-26 ${f(bt)}C-26 ${f(bt - 12)} -35 ${f(bt - 8)} -32 ${f(bt - 20)}`, { stroke: c3, "stroke-width": 4 });
      rr(dg, -44, bt - 40, 24, 20, 4, { fill: dv, stroke: ink, "stroke-width": 1.3 });
      c.el("circle", { cx: -32, cy: f(bt - 30), r: 6.5, fill: scr, stroke: sc(hi), "stroke-width": 1.6 }, dg);
      const pupil = c.el("circle", { cx: -32, cy: f(bt - 30), r: 2.4, fill: sc(hi) }, dg);
      if (c.loop) pupil.animate([{ transform: "translateX(-2.4px)", offset: 0 }, { transform: "translateX(-2.4px)", offset: 0.4 }, { transform: "translateX(2.4px)", offset: 0.5 }, { transform: "translateX(2.4px)", offset: 0.9 }, { transform: "translateX(-2.4px)", offset: 1 }], { duration: 5200, iterations: Infinity, easing: "ease-in-out" });
      [8, 14, 20, 12, 7].forEach((bh3, i) => { const du = c.rnd(260, 520), dl = c.rnd(0, 500), b = rr(dg, -8 + i * 7, bt - 12 - bh3, 3.6, bh3, 1.8, { fill: [c3, hi, ink, hi, c3][i] });
        b.style.transformBox = "fill-box"; b.style.transformOrigin = "50% 100%";
        if (c.loop) b.animate([{ transform: "scaleY(.25)" }, { transform: "scaleY(1)" }], { duration: du, delay: -dl, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    } else {
      const uw = 88, uh = Math.min(26, H * 0.056), top = -3 * (uh + 3);
      P(dg, `M-20 ${f(top - 9)}V${f(top - 25)}M20 ${f(top - 9)}V${f(top - 29)}`, { stroke: ink, "stroke-width": 1.7 });
      rr(dg, -30, top - 10, 60, 9, 3, { fill: dv, stroke: ink, "stroke-width": 1.3 });
      led(-22, top - 5.5, hi); led(-15, top - 5.5, sc(c3));
      for (let i = 0; i < 3; i++) { const y = top + i * (uh + 3);
        rr(dg, -uw / 2, y, uw, uh, 3, { fill: dv, stroke: ink, "stroke-width": 1.4 });
        [hi, sc(c3), sc(c2)].forEach((col, j) => led(-uw / 2 + 9 + j * 7, y + uh / 2, col));
        P(dg, `M4 ${f(y + uh * 0.36)}H${f(uw / 2 - 8)}M4 ${f(y + uh * 0.66)}H${f(uw / 2 - 8)}`, { stroke: mix(dv, sInk, 0.45), "stroke-width": 1.7, "stroke-dasharray": "2 3.2", "stroke-linecap": "butt" }); }
      const wf = P(dg, `M14 ${f(top - 33)}q6 -6 12 0M10 ${f(top - 38)}q10 -10 20 0`, { stroke: hi, "stroke-width": 1.5 });
      if (c.loop) wf.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 900, direction: "alternate", iterations: Infinity });
    }
    /* the mug, steam running off it */
    const mug = c.el("g", { transform: `translate(${f(mcx - dir * 112)} ${f(dy + H * 0.075)}) scale(${tall ? 1.3 : 1})` }, devG);
    P(mug, `M${-dir * 10} -17q${-dir * 10} 1 ${-dir * 9} 7q${dir} 6 ${dir * 9} 5`, { stroke: ink, "stroke-width": 2.4 });
    c.el("path", { d: "M-10 -22V-4Q-10 0 -6 0H6Q10 0 10 -4V-22Z", fill: c3, stroke: ink, "stroke-width": 1.3, "stroke-linejoin": "round" }, mug);
    c.el("ellipse", { cx: 0, cy: -22, rx: 10, ry: 2.8, fill: mix(c3, "#000000", 0.55), stroke: ink, "stroke-width": 1.1 }, mug);
    [-3.5, 3].forEach((sx, i) => { const st = P(mug, `M${sx} -27q-5 -6 0 -12t0 -12`, { stroke: ink, "stroke-width": 1.2, opacity: 0.65, pathLength: 1 }); st.style.strokeDasharray = ".5 .8";
      if (c.loop) st.animate([{ strokeDashoffset: 1.3 }, { strokeDashoffset: 0 }], { duration: 2600 + i * 700, iterations: Infinity }); });
    c.fade(devG, 800, 1200);
  
    /* the monitor on its stand */
    rr(monG, mcx - 8, mb, 16, dy - mb + 4, 0, { fill: bez });
    c.el("ellipse", { cx: f(mcx), cy: f(dy + 5), rx: 34, ry: 5, fill: bez, stroke: ink, "stroke-width": 1.2 }, monG);
    terminal(screen(monG, ml, mt, mw, mh, 1), 1);
    monG.style.transformBox = "view-box"; monG.style.transformOrigin = `${f(mcx)}px ${f(mb)}px`;
    if (!c.still) monG.animate([{ transform: "scale(.86)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 800, delay: 450, fill: "both", easing: ease });
  
    /* the builder, from behind: hoodie, headphones, hands on the keys, the back of the chair */
    const Lb = (B - hy) / k + 24, slv = mix(c1, light ? c.fg : bg, 0.22), hairC = light ? mix(c.fg, c2, 0.3) : mix(c2, bg, 0.35), chairC = light ? mix(c.fg, bg, 0.3) : mix(bg, ink, 0.24);
    const fg = c.el("g", { transform: `translate(${f(mcx)} ${f(hy)}) scale(${k.toFixed(3)})` }, figW);
    rr(fg, -66, 0, 132, 17, 4, { fill: dv, stroke: ink, "stroke-width": 1.3 });
    P(fg, "M-58 5H58M-58 9H58M-54 13H54", { stroke: mix(dv, sInk, 0.5), "stroke-width": 2.2, "stroke-dasharray": "3.4 2.6", "stroke-linecap": "butt" });
    [-1, 1].forEach((sd, i) => { const a = c.el("g", {}, fg);
      P(a, `M${sd * 79} 98L${sd * 47} 13`, { stroke: slv, "stroke-width": 15 });
      c.el("circle", { cx: sd * 46, cy: 9, r: 7, fill: paper, stroke: ink, "stroke-width": 1.2 }, a);
      if (c.loop) a.animate([{ transform: "translateY(0px)" }, { transform: "translateY(-2.4px)" }], { duration: 170 + i * 45, delay: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    P(fg, "M-60 60L-79 98M60 60L79 98", { stroke: c1, "stroke-width": 20 });
    c.el("path", { d: `M-12 24C-34 32 -58 38 -64 60L-62 ${f(Lb)}H62L64 60C58 38 34 32 12 24Z`, fill: c1 }, fg);
    const shD = "M-89 100L-71 58C-67 43 -50 37 -13 25M89 100L71 58C67 43 50 37 13 25";
    c.draw(P(fg, shD, { stroke: c3, "stroke-width": 1.5, transform: "translate(-2 1.8)", opacity: 0.9 }), 900, 1700);
    c.draw(P(fg, shD, { stroke: ink, "stroke-width": 1.7 }), 900, 1550);
    rr(fg, -9, 16, 18, 16, 0, { fill: paper });
    c.el("path", { d: "M-25 29Q0 56 25 29Q0 43 -25 29Z", fill: slv, stroke: ink, "stroke-width": 1.1, "stroke-linejoin": "round" }, fg);
    if (hair === 2) c.el("path", { d: "M-30 -2C-36 30 -34 52 -27 66Q0 74 27 66C34 52 36 30 30 -2Z", fill: hairC, stroke: ink, "stroke-width": 1.2 }, fg);
    const hd = c.el("g", {}, fg);
    [-30, 30].forEach((x) => c.el("circle", { cx: x, cy: 3, r: 5, fill: paper, stroke: ink, "stroke-width": 1 }, hd));
    if (hair === 1) c.el("circle", { cx: 0, cy: -33, r: 11, fill: hairC, stroke: ink, "stroke-width": 1.3 }, hd);
    c.el("circle", { cx: 0, cy: 0, r: 30, fill: hairC, stroke: ink, "stroke-width": 1.4 }, hd);
    P(hd, hair === 2 ? "M0 -29V-6" : "M-9 -13Q2 -21 11 -10", { stroke: mix(hairC, ink, 0.45), "stroke-width": 1.4 });
    if (phones) { P(hd, "M-34 4A34 35 0 0 1 34 4", { stroke: hi, "stroke-width": 5 });
      [-41, 30].forEach((x) => rr(hd, x, -9, 11, 24, 5, { fill: hi, stroke: ink, "stroke-width": 1.2 })); }
    hd.style.transformBox = "fill-box"; hd.style.transformOrigin = "50% 100%";
    if (c.loop) hd.animate([{ transform: "rotate(-2deg)" }, { transform: "rotate(2.4deg)" }], { duration: 1300, delay: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    rr(fg, -54, 86, 108, Lb - 86, 16, { fill: chairC, stroke: ink, "stroke-width": 1.4 });
    P(fg, "M-34 104H34", { stroke: mix(chairC, ink, 0.35), "stroke-width": 2 });
    if (!c.still) figW.animate([{ transform: "translateY(46px)", opacity: 0 }, { transform: "translateY(0px)", opacity: 1 }], { duration: 900, delay: 750, fill: "both", easing: ease });
  
    /* their other words: one under the machine, one on the desk front */
    const place = (t, x, y) => { if (t) { t.setAttribute("x", f(Math.min(Math.max(x, 8 + t._hw), 392 - t._hw))); t.setAttribute("y", f(y)); t.setAttribute("stroke", deskC); } };
    place(label(c, wordsG, w1, scx, 0, { size: 10.5, fill: ink, opacity: 0.95, delay: 3000, maxW: 118 }), scx, by + 16);
    place(label(c, wordsG, w2, X(318), 0, { size: 10.5, fill: ink, opacity: 0.95, delay: 3400, maxW: 150 }), X(318), B - (c.card ? 26 : 12));
  
    /* light in the air */
    const sy1 = mt + mh * c.rnd(0.3, 0.45), sy2 = mt + mh * c.rnd(0.4, 0.6);
    sparkle(c, fx, X(279), sy1, 5, c3); sparkle(c, fx, X(11), sy2, 4.5, ink); sparkle(c, fx, X(284), dy - H * 0.05, 3.5, c2);
    go();
  };

  // maker — a maker on a stool at the workbench under a hanging lamp, mid-build: a LIDAR rover, a walking quadruped, a 3D printer growing a piece, a robot arm following an armband, or a dev board on jumper wires (chosen from their words); pegboard of tools behind, their project written in script on the wall
  TEMPLATES.maker = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const coin = c.rnd(0, 1) < 0.5, flip = !c.node && coin, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase(), guess = c.pick(["rover", "quad", "printer", "arm", "board"]);
    const kind = /quadruped|unitree|go2|robot dog|legged|机器狗/.test(said) ? "quad"
      : /3d|print|keychain|chess|filament|打印/.test(said) ? "printer"
      : /\bcars?\b|lidar|\bros\b|rover|autonomous|drone|toy|transporter|小车/.test(said) ? "rover"
      : /\barm(band)?\b|myo|first robotics|\bfrc\b|robot|gripper|机械臂|机器人/.test(said) ? "arm"
      : /jetson|arduino|raspberry|gadget|solder|pcb|circuit|esp32|electronic|tinker/.test(said) ? "board" : guess;
    const PIECES = { rook: "M-16 -12H16V-18H11L8 -40H14V-52H9V-48H3V-52H-3V-48H-9V-52H-14V-40H-8L-11 -18H-16Z",
      pawn: "M-14 -12H14V-17H9C9 -28 5 -32 4 -38H8V-41H4.5A8 8 0 1 0 -4.5 -41H-8V-38H-4C-5 -32 -9 -28 -9 -17H-14Z",
      tag: "M-18 -12H18V-44Q18 -52 10 -52H-10Q-18 -52 -18 -44ZM-4 -43a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z" };
    const pc = kind !== "printer" ? "rook" : /chess/.test(said) ? c.pick(["rook", "pawn"]) : /key/.test(said) ? "tag" : c.pick(["rook", "pawn", "tag"]), pd = PIECES[pc];
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const ease = "cubic-bezier(.2,.8,.2,1)", movers = [], defs = c.el("defs");
  
    /* a drawing rig: parts made of one ink line with two colour lines riding beside it, and a flat print of colour under each part */
    const rig = (parent, x, y, k, px, at) => {
      const G = c.el("g", { transform: `translate(${f(x)} ${f(y)}) scale(${(dir * k).toFixed(3)} ${k.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, parent), lw = px / k;
      let di = 0;
      const R = { G, lw };
      R.part = (par) => { const g = c.el("g", {}, par || G); g._B = c.el("g", { transform: `translate(${f(4 / k)} ${f(3 / k)})`, stroke: "none" }, g);
        g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, q]) => c.el("g", { stroke: col, "stroke-width": f(lw * q), transform: `translate(${f(dx / k)} ${f(dy / k)})`, opacity: q < 1 ? 0.9 : 1 }, g)); return g; };
      R.ln = (pt, d, thin, col) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); if (col && i === 2) p.setAttribute("stroke", col); c.draw(p, 900, at + di * 90 + (2 - i) * 90); }); di++; };
      R.blob = (pt, d, col) => { const e = c.el("path", { d, fill: col, opacity: 0.92 }, pt._B); c.fade(e, 900, at + 500, 0.92); return e; };
      R.dyn = (pt) => { const ps = pt._L.map((L) => { const p = c.el("path", { d: "M0 0" }, L); c.fade(p, 700, at + 700); return p; }); return (d) => ps.forEach((p) => p.setAttribute("d", d)); };
      return R;
    };
  
    /* the thing being built, standing on the bench top (local box about -90..90 wide, 0..-100 high) */
    const build = (parent, x, y, q, px, at) => {
      const Bd = rig(parent, x, y, q, px, at), lw = Bd.lw;
      if (kind === "rover") {
        const cone = Bd.part(); Bd.blob(cone, "M77 0L84 -19L91 0Z", hi); Bd.ln(cone, "M77 0L84 -19L91 0ZM74 0H94");
        const car = Bd.part(), shell = "M-62 -36H48L64 -22V-14H-62Z";
        Bd.blob(car, shell, c1); Bd.blob(car, "M-52 -47h34v11h-34Z", c3);
        Bd.ln(car, shell); Bd.ln(car, "M-52 -47h34v11h-34Z");
        Bd.ln(car, "M-48 -47v-4M-43 -47v-4M-38 -47v-4M-33 -47v-4M-28 -47v-4M-23 -47v-4", true);
        Bd.ln(car, "M-18 -42C-6 -56 2 -38 14 -48", true, hi);
        Bd.ln(car, "M14 -36V-50M-2 -50H30V-62H-2Z");
        Bd.ln(car, circ(56, -25, 3) + "M-58 -36V-74l11 4l-11 4", true, hi);
        const wh = [-38, 40].map((wx) => { const w = Bd.part(car); Bd.blob(w, circ(wx, -13, 13), mix(bg, c2, 0.55)); Bd.ln(w, circ(wx, -13, 13)); Bd.ln(w, circ(wx, -13, 4.5) + `M${wx - 13} -13h26M${wx} -26v26`, true); return [w, wx]; });
        const sc = c.el("g", {}, car), beam = c.el("path", { d: "M14 -56h74", stroke: hi, "stroke-width": f(lw * 0.6), opacity: 0.8 }, sc), dots = [];
        c.el("ellipse", { cx: 14, cy: -56, rx: 74, ry: 24, stroke: hi, "stroke-width": f(lw * 0.35), "stroke-dasharray": `${f(lw)} ${f(lw * 3)}`, opacity: 0.45 }, sc);
        for (let i = 0; i < 18; i++) dots.push(c.el("circle", { cx: f(14 + 74 * Math.cos(i / 18 * TAU)), cy: f(-56 + 24 * Math.sin(i / 18 * TAU)), r: f(lw * 0.9), fill: hi }, sc));
        c.fade(sc, 800, at + 1500);
        movers.push((t) => { const a = (t / 640) % TAU, dx = Math.sin(t / 1700) * 7;
          beam.setAttribute("d", `M14 -56L${f(14 + 74 * Math.cos(a))} ${f(-56 + 24 * Math.sin(a))}`);
          dots.forEach((e, i) => { const g = ((a - i / 18 * TAU) % TAU + TAU) % TAU; e.setAttribute("opacity", f(Math.max(0.15, 1 - g / TAU * 1.7))); });
          car.setAttribute("transform", `translate(${f(dx)} 0)`);
          wh.forEach(([w, wx]) => w.setAttribute("transform", `rotate(${f(dx / 13 * 57.3)} ${wx} -13)`)); });
      } else if (kind === "quad") {
        const far = c.el("path", { d: "M0 0", stroke: c2, "stroke-width": f(lw), opacity: 0.8 }, Bd.G); c.fade(far, 700, at + 600, 0.8);
        const dg = Bd.part(), shell = "M-50 -70H38Q52 -70 56 -58L54 -46H-50Q-58 -58 -50 -70Z";
        Bd.blob(dg, shell, c1); Bd.ln(dg, shell); Bd.ln(dg, "M56 -63L74 -59L76 -48L54 -46"); Bd.ln(dg, "M20 -70q9 -11 18 0");
        Bd.ln(dg, circ(67, -54, 3) + "M-50 -67L-63 -76", true, hi); Bd.ln(dg, "M-40 -61H14M-40 -55H2", true);
        Bd.ln(dg, circ(-36, -50, 5) + circ(36, -50, 5));
        const nl = Bd.part(), near = Bd.dyn(nl), L = 27;
        const leg = (hx, hy, ph) => { const fx = hx + 3 - 13 * Math.cos(ph), fy = -Math.max(0, Math.sin(ph)) * 9, dx = fx - hx, dy = fy - hy, d = Math.min(Math.hypot(dx, dy), 2 * L - 0.5), a = Math.atan2(dy, dx) + Math.acos(d / (2 * L));
          return `M${f(hx)} ${f(hy)}L${f(hx + L * Math.cos(a))} ${f(hy + L * Math.sin(a))}L${f(fx)} ${f(fy)}h4`; };
        movers.push((t) => { const ph = t / 190, bob = Math.sin(ph * 2) * 1.1, hy = -50 + bob;
          dg.setAttribute("transform", `translate(0 ${f(bob)})`);
          near(leg(36, hy, ph) + leg(-36, hy, ph + Math.PI)); far.setAttribute("d", leg(43, hy, ph + Math.PI) + leg(-29, hy, ph)); });
      } else if (kind === "printer") {
        const fr = Bd.part(), top = pc === "pawn" ? 44 : 40;
        Bd.blob(fr, "M-58 -12H58V-4H-58Z", c1);
        Bd.ln(fr, "M-72 0V-84H72V0M-80 0H80"); Bd.ln(fr, "M-58 -12H58V-4H-58Z"); Bd.ln(fr, circ(40, -95, 11) + circ(40, -95, 3.5)); Bd.ln(fr, "M-68 -6h4", true, hi);
        const fil = c.el("path", { d: "M0 0", stroke: c2, "stroke-width": f(lw * 0.6) }, Bd.G); c.fade(fil, 700, at + 900);
        const ga = c.uid + "mg", gb = c.uid + "ms", cr = c.el("rect", { x: -30, y: -12, width: 60, height: 0 }, c.el("clipPath", { id: ga }, defs));
        c.el("path", { d: pd, "clip-rule": "evenodd" }, c.el("clipPath", { id: gb }, defs));
        const grow = c.el("g", { "clip-path": `url(#${ga})` }, Bd.G), inn = c.el("g", { "clip-path": `url(#${gb})` }, grow);
        c.el("path", { d: pd, fill: c3, "fill-rule": "evenodd" }, inn);
        let st = ""; for (let yy = -15; yy > -60; yy -= 3.5) st += `M-30 ${yy}H30`;
        c.el("path", { d: st, stroke: mix(c3, bg, 0.45), "stroke-width": f(lw * 0.4) }, inn);
        c.el("path", { d: pd, stroke: ink, "stroke-width": f(lw * 0.7) }, grow);
        const gan = Bd.part(), hd = Bd.part(gan);
        Bd.ln(gan, "M-72 0H72"); Bd.blob(hd, "M-9 -17h18v12h-18Z", hi); Bd.ln(hd, "M-9 -17H9V-5H-9ZM-4 -5L0 2L4 -5");
        movers.push((t) => { const p = c.loop ? Math.min(1, (t % 16000) / 12500) : 0.8, h = top * p, ry = -14 - h, hx = p < 1 ? Math.sin(t / 240) * 11 : 0;
          cr.setAttribute("y", f(-12 - h)); cr.setAttribute("height", f(h));
          gan.setAttribute("transform", `translate(0 ${f(ry)})`); hd.setAttribute("transform", `translate(${f(hx)} 0)`);
          fil.setAttribute("d", `M40 -84Q${f(hx + 16)} ${f(ry - 34)} ${f(hx)} ${f(ry - 17)}`); });
      } else if (kind === "arm") {
        const bs = Bd.part();
        Bd.blob(bs, "M-30 0H30L22 -14H-22Z", c1); Bd.blob(bs, "M-84 -30h22v30h-22Z", c3); Bd.blob(bs, "M46 -14h16v14h-16Z", c2);
        Bd.ln(bs, "M-30 0H30L22 -14H-22Z"); Bd.ln(bs, "M-84 -30h22V0h-22Z"); Bd.ln(bs, "M46 -14h16V0H46ZM64 -11h13V0H64Z");
        Bd.ln(bs, "M-26 -6C-46 -6 -44 -22 -62 -22M-79 -12h12" + circ(-78, -22, 1.6) + circ(-71, -22, 1.6), true, hi);
        const lk = Bd.part(), cube = c.el("rect", { width: 12, height: 12, fill: c3 }, lk._B), setA = Bd.dyn(lk), D = Math.PI / 180;
        c.fade(cube, 700, at + 700);
        movers.push((t) => { const a1 = (-104 + 15 * Math.sin(t / 900 - 0.5)) * D, a2 = a1 + (60 + 24 * Math.sin(t / 900 + 0.7)) * D, jx = 42 * Math.cos(a1), jy = -18 + 42 * Math.sin(a1), ex2 = jx + 38 * Math.cos(a2), ey2 = jy + 38 * Math.sin(a2);
          setA(`M0 -18L${f(jx)} ${f(jy)}L${f(ex2)} ${f(ey2)}M${f(ex2 - 7)} ${f(ey2 + 9)}V${f(ey2)}H${f(ex2 + 7)}V${f(ey2 + 9)}` + circ(0, -18, 6) + circ(jx, jy, 4.5));
          cube.setAttribute("x", f(ex2 - 6)); cube.setAttribute("y", f(ey2 + 2)); });
      } else {
        const pb = Bd.part(), outl = "M-62 -80H36V-14H-62Z", tr = "M0 -56H16V-74M0 -42H24V-24M-28 -40H-40V-22H12";
        Bd.blob(pb, outl, c1); Bd.blob(pb, "M-28 -62h28v28h-28Z", c3); Bd.blob(pb, "M50 -9H90V0H50Z", c2);
        Bd.ln(pb, outl); Bd.ln(pb, "M-52 -14L-58 0M26 -14L32 0"); Bd.ln(pb, "M-28 -62h28v28h-28Z");
        Bd.ln(pb, "M-21 -62v28M-14 -62v28M-7 -62v28", true);
        Bd.ln(pb, "M-62 -73h10v12h-10ZM-62 -54h13v11h-13ZM-62 -36h10v10h-10Z");
        let pins = ""; for (let i = 0; i < 11; i++) pins += `M${-36 + i * 6} -80v6`;
        Bd.ln(pb, pins, true); Bd.ln(pb, tr, true, c2);
        Bd.ln(pb, "M50 -9H90V0H50ZM72 -9V-17M78 -9V-17"); Bd.ln(pb, "M55 -4.5H86", true);
        [["M12 -80C16 -102 64 -98 60 -9", hi], ["M24 -80C32 -96 70 -72 66 -9", c3], ["M-6 -80C-8 -106 88 -106 84 -9", c2]].forEach(([d, col]) => Bd.ln(pb, d, true, col));
        const led = c.el("circle", { cx: 75, cy: -23, r: 6, fill: hi }, pb), halo = c.el("circle", { cx: 75, cy: -23, r: 10, stroke: hi, "stroke-width": f(lw * 0.6), opacity: 0.6 }, pb);
        const st = c.el("path", { d: circ(28, -22, 1.8) + circ(28, -30, 1.8), fill: hi }, pb);
        c.fade(led, 600, at + 1400); c.fade(halo, 600, at + 1500, 0.6); c.fade(st, 600, at + 1300);
        if (c.loop) { led.animate([{ opacity: 1 }, { opacity: 0.3 }], { duration: 850, delay: at + 2200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
          halo.animate([{ r: 7, opacity: 0.7 }, { r: 15, opacity: 0 }], { duration: 1700, delay: at + 2200, iterations: Infinity, easing: "ease-out" });
          st.animate([{ opacity: 1 }, { opacity: 0.2 }], { duration: 420, delay: at + 2000, direction: "alternate", iterations: Infinity });
          const r = c.el("path", { d: tr, stroke: hi, "stroke-width": f(lw * 0.8), pathLength: 1 }, pb); r.style.strokeDasharray = ".08 .92";
          r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 2600, delay: at + 1200, iterations: Infinity }); c.fade(r, 500, at + 1200); }
      }
      return Bd;
    };
  
    /* node: the build alone on its bench, a small emblem */
    if (c.node) { const g = c.el("g"), cx = { board: 14, rover: 15, quad: 6, arm: -3, printer: 0 }[kind];
      c.el("circle", { cx: 200, cy: 178, r: 150, fill: mix(bg, c1, 0.4) }, g);
      c.el("path", { d: "M52 312V372M348 312V372", fill: "none", stroke: mix(c1, bg, 0.3), "stroke-width": 12, "stroke-linecap": "round" }, g);
      c.el("rect", { x: 14, y: 300, width: 372, height: 14, rx: 3, fill: c1 }, g);
      c.draw(c.el("path", { d: "M14 300H386", fill: "none", stroke: c3, "stroke-width": 3, "stroke-linecap": "round" }, g), 900, 100);
      build(g, 200 - cx * 1.9, 300, 1.9, 3.6, 200);
      c.frame((t) => movers.forEach((m) => m(t)), 30);
      return; }
  
    const floorH = H * (tall ? 0.24 : c.card ? 0.23 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.3, s = Math.min(H * 0.5 / 200, 1.3), ox = X(78);
    const bt = baseY - 80 * s, th = 7 * s, q = Math.min(H * 0.3 / 100, 1.25), bx = X(tall ? 284 : 276), headTop = baseY - 150 * s;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const back = c.el("g"), wallG = c.el("g"), floorG = c.el("g"), benchG = c.el("g"), buildG = c.el("g"), lampG = c.el("g"), figG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the lamp over the bench and its cone of light */
    const ly = T + H * 0.17, sh = H * 0.06, cw = q * 96, co = light ? 0.16 : 0.09;
    const cone = c.el("path", { d: `M${f(bx - 26)} ${f(ly + sh)}H${f(bx + 26)}L${f(bx + cw)} ${f(bt)}H${f(bx - cw)}Z`, fill: light ? c3 : paper, opacity: co }, back);
    c.fade(cone, 1200, 900, co);
    if (c.loop) c.after(2400, () => cone.animate([{ opacity: co }, { opacity: co * 0.55 }], { duration: 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
    const lg = c.el("g", {}, lampG);
    c.el("path", { d: `M${f(bx)} ${f(T - 6)}V${f(ly)}`, fill: "none", stroke: ink, "stroke-width": 1.4 }, lg);
    c.el("circle", { cx: f(bx), cy: f(ly + sh + 1), r: f(Math.max(4, sh * 0.3)), fill: paper }, lg);
    c.el("path", { d: `M${f(bx - 10)} ${f(ly)}H${f(bx + 10)}L${f(bx + 30)} ${f(ly + sh)}H${f(bx - 30)}Z`, fill: c2 }, lg);
    c.el("path", { d: `M${f(bx - 30)} ${f(ly + sh)}H${f(bx + 30)}`, fill: "none", stroke: c3, "stroke-width": 2, "stroke-linecap": "round" }, lg);
    lg.style.transformBox = "view-box"; lg.style.transformOrigin = `${f(bx)}px ${f(T)}px`;
    if (!c.still) lg.animate([{ transform: `translateY(${f(-(ly + sh + 24 - T))}px)` }, { transform: "translateY(0)" }], { duration: 1100, delay: 300, fill: "both", easing: ease });
    if (c.loop) c.after(1700, () => lg.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(1.4deg)" }, { transform: "rotate(0deg)" }, { transform: "rotate(-1.4deg)" }, { transform: "rotate(0deg)" }], { duration: 7200, iterations: Infinity }));
  
    /* the pegboard behind the maker, four tools hanging on it */
    const px0 = Math.min(X(14), X(150)), py0 = T + H * 0.285, pegH = Math.max(40, headTop - 8 - py0), pg = c.el("g", {}, wallG);
    c.el("rect", { x: f(px0), y: f(py0), width: 136, height: f(pegH), rx: 4, fill: mix(bg, c1, 0.24) }, pg);
    let holes = ""; for (let y = py0 + 9; y < py0 + pegH - 4; y += 12) holes += `M${f(px0 + 8)} ${f(y)}H${f(px0 + 130)}`;
    c.el("path", { d: holes, fill: "none", stroke: mix(bg, ink, 0.3), "stroke-width": 2, "stroke-linecap": "round", "stroke-dasharray": "0 12" }, pg);
    c.fade(pg, 900, 300);
    const tk = Math.min(1.5, (pegH - 14) / 54);
    c.shuffle(["M0 2V14M-4 14h8v16h-8ZM0 30V52", "M-5 3A6.5 6.5 0 1 0 5 3M-2.5 13V47a2.5 2.5 0 0 0 5 0V13", "M-3 2L3 24L7 52M3 2L-3 24L-7 52", "M-11 4h20v9h-20ZM0 13V52", "M-9 4V46H13Z", circ(0, 16, 13) + circ(0, 16, 4) + "M13 16V32"]).slice(0, 4).forEach((d, i) => {
      const g = c.el("g", { transform: `translate(${f(px0 + 136 * (i + 0.5) / 4)} ${f(py0 + 9)}) scale(${tk.toFixed(2)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, wallG), sw = c.el("g", {}, g);
      [[i % 2 ? c2 : c3, 1.6, 1.2], [ink, 0, 0]].forEach(([col, dx, dy], j) => c.draw(c.el("path", { d, stroke: col, "stroke-width": f(1.7 / tk), transform: `translate(${dx} ${dy})`, opacity: j ? 1 : 0.85 }, sw), 800, 700 + i * 160 + j * 100));
      c.el("circle", { r: 1.8, fill: hi }, g);
      if (c.loop) sw.animate([{ transform: "rotate(-2.2deg)" }, { transform: "rotate(2.2deg)" }], { duration: 2400 + i * 500, delay: -i * 700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
  
    /* no words: a blueprint pinned to the wall, two gears turning on it */
    if (!w0) { const bw = 150, bh = H * 0.17, cx = X(128), cy = T + H * 0.15, x0 = cx - bw / 2, y0 = cy - bh / 2, r = bh * 0.25, r2 = r * 0.6, g = c.el("g", { fill: "none", "stroke-linecap": "round" }, wallG);
      c.el("rect", { x: f(x0), y: f(y0), width: bw, height: f(bh), fill: mix(bg, c2, 0.3) }, g);
      let gd = ""; for (let i = 1; i < 10; i++) gd += `M${f(x0 + i * 15)} ${f(y0)}v${f(bh)}`; for (let i = 1; i < 4; i++) gd += `M${f(x0)} ${f(y0 + i * bh / 4)}h${bw}`;
      c.el("path", { d: gd, stroke: mix(bg, ink, 0.28), "stroke-width": 0.6 }, g);
      [[cx - 34, cy, r, 10, 1], [cx - 34 + r + r2 + 4, cy, r2, 6, -1]].forEach(([gx, gyy, rr, n, sg], i) => { const e = c.el("g", {}, g), u = TAU * rr / (n * 2);
        c.el("circle", { cx: f(gx), cy: f(gyy), r: f(rr), stroke: i ? c3 : ink, "stroke-width": 4, "stroke-dasharray": `${f(u)} ${f(u)}`, "stroke-linecap": "butt" }, e);
        c.el("path", { d: circ(gx, gyy, rr - 2) + circ(gx, gyy, rr * 0.3), stroke: i ? c3 : ink, "stroke-width": 1.3 }, e);
        e.style.transformBox = "fill-box"; e.style.transformOrigin = "center";
        if (c.loop) e.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * sg}deg)` }], { duration: 14000 * (i ? 0.6 : 1), iterations: Infinity }); });
      c.draw(c.el("path", { d: `M${f(cx + 34)} ${f(y0 + 9)}V${f(y0 + bh - 9)}M${f(cx + 30)} ${f(y0 + 9)}h8M${f(cx + 30)} ${f(y0 + bh - 9)}h8M${f(cx + 44)} ${f(cy - 8)}h22M${f(cx + 44)} ${f(cy)}h15M${f(cx + 44)} ${f(cy + 8)}h19`, stroke: ink, "stroke-width": 1.2, opacity: 0.85 }, g), 900, 1400);
      c.el("path", { d: circ(x0 + 6, y0 + 6, 2) + circ(x0 + bw - 6, y0 + 6, 2), fill: hi }, g);
      c.fade(g, 900, 500); }
  
    /* the floor */
    const floorC = mix(bg, c1, 0.3), fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fl);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    c.el("ellipse", { cx: f(X(250)), cy: f(baseY + 3), rx: 156, ry: f(floorH * 0.1), fill: mix(floorC, light ? c.fg : "#000000", 0.2) }, fl);
    c.el("ellipse", { cx: f(ox - dir * 22 * s), cy: f(baseY + 2), rx: f(30 * s), ry: f(floorH * 0.06), fill: mix(floorC, light ? c.fg : "#000000", 0.2) }, fl);
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* the bench: slab, legs, a toolbox and a crate (or one thing of theirs) underneath */
    const bA = ox + dir * 30 * s, bZ = flip ? X0 : X1, bL = Math.min(bA, bZ), bW = Math.abs(bZ - bA), legC = mix(c1, bg, 0.4), bn = c.el("g", {}, benchG);
    const leg1 = ox + dir * 48 * s, leg2 = X(378), tbx = X(206), tw = 48 * s, tbh = 22 * s;
    [leg1, leg2].forEach((x) => c.el("rect", { x: f(x - 3.5 * s), y: f(bt + th), width: f(7 * s), height: f(baseY + 2 - bt - th), fill: legC }, bn));
    c.el("path", { d: `M${f(leg1)} ${f(baseY - 16 * s)}H${f(leg2)}`, fill: "none", stroke: legC, "stroke-width": f(3 * s) }, bn);
    c.el("rect", { x: f(tbx - tw / 2), y: f(baseY - tbh), width: f(tw), height: f(tbh), rx: 2, fill: c2 }, bn);
    c.el("path", { d: `M${f(tbx - tw / 2)} ${f(baseY - tbh * 0.62)}h${f(tw)}`, fill: "none", stroke: mix(c2, bg, 0.45), "stroke-width": 1.4 }, bn);
    c.el("path", { d: `M${f(tbx - 9 * s)} ${f(baseY - tbh)}q${f(9 * s)} ${f(-11 * s)} ${f(18 * s)} 0`, fill: "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round" }, bn);
    c.el("rect", { x: f(tbx - 3 * s), y: f(baseY - tbh * 0.74), width: f(6 * s), height: f(5 * s), fill: c3 }, bn);
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(figure|knot)$/.test(id)) : null, crx = X(322);
    if (!extra) { const cs = 34 * s;
      c.el("rect", { x: f(crx - cs * 0.6), y: f(baseY - cs), width: f(cs * 1.2), height: f(cs), fill: mix(bg, c3, 0.5) }, bn);
      c.el("path", { d: `M${f(crx - cs * 0.6)} ${f(baseY - cs)}h${f(cs * 1.2)}v${f(cs)}h${f(-cs * 1.2)}ZM${f(crx - cs * 0.6)} ${f(baseY - cs)}l${f(cs * 1.2)} ${f(cs)}M${f(crx + cs * 0.6)} ${f(baseY - cs)}l${f(-cs * 1.2)} ${f(cs)}`, fill: "none", stroke: ink, "stroke-width": 1.2, "stroke-linejoin": "round", opacity: 0.85 }, bn); }
    c.el("rect", { x: f(bL), y: f(bt), width: f(bW), height: f(th), fill: c1 }, bn);
    c.el("rect", { x: f(bx - cw), y: f(bt), width: f(cw * 2), height: f(th), fill: mix(c1, paper, 0.25) }, bn);
    c.el("rect", { x: f(bL), y: f(bt + th), width: f(bW), height: f(3 * s), fill: mix(c1, bg, 0.5) }, bn);
    c.draw(c.el("path", { d: `M${f(bA)} ${f(bt)}H${f(bZ)}`, fill: "none", stroke: c3, "stroke-width": 1.6, "stroke-linecap": "round" }, bn), 1100, 700);
    if (!c.still) bn.animate([{ transform: "translateY(28px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 900, delay: 350, fill: "both", easing: ease });
    if (extra) { const sz = Math.min(50, 58 * s); prop(c, benchG, extra, crx, baseY - sz * 0.5 - 1, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
  
    /* the build on the bench */
    build(buildG, bx, bt, q, 2.2, 1300);
  
    /* the maker on a stool, safety glasses on; what the hands do follows the build */
    const act = kind === "arm" ? "band" : kind === "printer" ? "hold" : kind === "board" ? "solder" : "remote";
    const F = rig(figG, ox, baseY, s, 2.2, 900), body = F.part(), hair = c.int(0, 2), hx = -9, hy = -136, hr = 13;
    F.blob(body, "M-15 -122C-31 -104 -31 -76 -23 -54L-7 -56C1 -78 3 -102 -2 -122Z", c1);
    F.ln(body, "M-42 -50H-6M-35 -50L-39 0M-12 -50L-8 0M-37 -24H-10");
    F.ln(body, circ(hx, hy, hr));
    F.ln(body, hair === 2 ? `M${f(hx + hr * 0.4)} ${f(hy - hr)}Q${f(hx - hr * 1.6)} ${f(hy - hr * 0.9)} ${f(hx - hr * 1.25)} ${f(hy + hr * 1.5)}` : `M${f(hx - hr)} ${f(hy - 1)}Q${f(hx - hr * 0.9)} ${f(hy - hr * 1.3)} ${f(hx + hr * 0.55)} ${f(hy - hr * 0.95)}`);
    if (hair === 1) F.ln(body, circ(hx - hr * 1.05, hy - hr * 0.8, hr * 0.42));
    F.ln(body, circ(hx + 8, hy - 1, 4.2) + `M${hx + 4} ${hy - 2}L${hx - hr + 1} ${hy - 5}`, true, hi);
    F.ln(body, smooth([[-12, -123], [-27, -106], [-29, -78], [-23, -54], [8, -56], [13, -6], [30, 0]]));
    F.ln(body, smooth([[-3, -123], [1, -104], [-3, -80], [-9, -58]]));
    const rest = () => F.ln(body, smooth([[-6, -112], [6, -93], [24, -86], [45, -84]]));
    let E = [58, -127];
    if (act === "solder") { rest();
      const wp = F.part(); F.blob(wp, "M46 -85h30v5h-30Z", c3); F.ln(wp, "M46 -85h30v5h-30ZM53 -85v-4M61 -85v-5M69 -85v-4", true);
      const a = F.part(); F.ln(a, smooth([[-12, -114], [-3, -91], [14, -90], [32, -98]])); F.ln(a, "M29 -100L50 -92"); F.ln(a, "M50 -92L61 -88", true, hi);
      movers.push((t) => a.setAttribute("transform", `translate(${f(Math.sin(t / 420) * 1.3)} ${f(Math.cos(t / 610) * 0.8)})`));
      E = [61, -88];
    } else if (act === "remote") { const h = F.part();
      F.blob(h, "M30 -111h26v13h-26Z", c3);
      F.ln(h, smooth([[-12, -114], [-4, -93], [14, -91], [33, -100]])); F.ln(h, smooth([[-6, -112], [7, -97], [23, -95], [40, -101]]));
      F.ln(h, "M30 -111H56V-98H30ZM51 -111L58 -127"); F.ln(h, circ(37, -104.5, 2) + circ(49, -104.5, 2), true);
      movers.push((t) => h.setAttribute("transform", `rotate(${f(Math.sin(t / 800) * 2.5)} -10 -113)`));
    } else { rest(); const a = F.part();
      F.ln(a, smooth([[-12, -114], [4, -101], [16, -100], [24, -114], [30, -128]])); F.ln(a, circ(31, -131, 3.5));
      if (act === "band") c.draw(c.el("path", { d: "M18.5 -116L27.5 -111.5M20.5 -120L29 -116", stroke: hi, "stroke-width": f(F.lw * 2.2) }, a), 600, 2300);
      else c.fade(c.el("path", { d: pd, fill: c3, "fill-rule": "evenodd", stroke: ink, "stroke-width": f(F.lw * 1.5), transform: "translate(32 -128) scale(.4)" }, a), 700, 2300);
      movers.push((t) => a.setAttribute("transform", `rotate(${f(Math.sin(t / 900) * (act === "band" ? 8 : 3))} -12 -114)`));
      E = act === "band" ? [23, -116] : [32, -152];
    }
    c.frame((t) => movers.forEach((m) => m(t)), 30);
  
    /* what comes off the hands: solder smoke and a spark, radio pulses from the remote or the armband, a glint on the fresh print */
    const Ex = ox + dir * s * E[0], Ey = baseY + s * E[1];
    if (act === "solder") { const sm = c.el("path", { d: `M${f(Ex)} ${f(Ey - 3)}q7 -9 0 -18t0 -18t0 -18`, fill: "none", stroke: ink, "stroke-width": 1.3, "stroke-linecap": "round", opacity: 0.55, pathLength: 1 }, fx);
      if (c.loop) { sm.style.strokeDasharray = ".35 .65"; sm.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 2600, delay: 2600, iterations: Infinity }); }
      c.fade(sm, 600, 2600, 0.55);
      sparkle(c, fx, Ex, Ey, 5.5, hi);
    } else if (act === "hold") sparkle(c, fx, Ex + dir * 13, Ey - 2, 5, hi);
    else { if (c.still) [9, 17].forEach((r, i) => c.el("circle", { cx: f(Ex), cy: f(Ey), r: f(r * s), fill: "none", stroke: hi, "stroke-width": 1.4, opacity: 0.8 - i * 0.35 }, fx));
      c.after(2800, () => c.every(1700, () => { const r0 = c.el("circle", { cx: f(Ex), cy: f(Ey), r: 3, fill: "none", stroke: hi, "stroke-width": 1.5 }, fx);
        r0.animate([{ r: 3, opacity: 0.9 }, { r: 30 * s, opacity: 0 }], { duration: 1300, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); })); }
    sparkle(c, fx, bx - c.rnd(34, 62), c.rnd(ly + sh + 10, ly + sh + H * 0.06), c.rnd(3.5, 5.5), c3);
    sparkle(c, fx, bx + c.rnd(36, 64), c.rnd(ly + sh + 6, ly + sh + H * 0.05), c.rnd(3, 5), ink);
  
    /* their words: the project in script on the wall — written ONCE as a single text; its colour lines are <use> echoes of that one text (no stacked copies) —, a line under it, a line on the floor under the bench */
    if (w0) c.after(1400, () => {
      const id = c.uid + "w0", cap = Math.min(46, H * 0.1), wx = X(128), wy = T + H * 0.135;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: f(wx), y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 200 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, X(128), T + H * 0.245, { size: 11.5, fill: ink, opacity: 0.95, delay: 2600, maxW: 200 });
    if (w2) { const t = label(c, wordsG, w2, X(262), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3000, maxW: 220 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // writing — a writer at a lamplit desk by an arched window (laptop, pen and paper or typewriter, chosen from their words), a big ruled manuscript page on the wall whose lines write and unwrite themselves in their language(s), small pages riding a ribbon of ink up from the desk, a mug, crumpled drafts on the floor; their title in script at the head of the page
  TEMPLATES.writing = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper, onP = light ? c.fg : bg;
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const ease = "cubic-bezier(.2,.8,.2,1)";
  
    /* node: a written page and a pen on a disc */
    if (c.node) { const g = c.el("g", { "stroke-linecap": "round", "stroke-linejoin": "round" });
      c.el("circle", { cx: 200, cy: 206, r: 168, fill: sunC }, g);
      const sg = c.el("g", { transform: "rotate(-7 200 200)" }, g);
      c.el("rect", { x: 104, y: 62, width: 192, height: 268, rx: 8, fill: c2, transform: "translate(11 10)" }, sg);
      c.el("rect", { x: 104, y: 62, width: 192, height: 268, rx: 8, fill: paper, stroke: onP, "stroke-width": 5 }, sg);
      c.el("path", { d: "M132 106H214", stroke: c1, "stroke-width": 12, fill: "none" }, sg);
      for (let i = 0; i < 5; i++) c.draw(c.el("path", { d: `M132 ${148 + i * 34}H${i === 4 ? 200 : 268}`, stroke: onP, "stroke-width": 7, fill: "none" }, sg), 500, 300 + i * 220);
      c.el("path", { d: "M206 322L214 290L318 150L344 170L240 310Z", fill: c3, stroke: onP, "stroke-width": 5 }, g);
      return; }
  
    /* what they said decides the tool, the language of the lines and the hour; otherwise the seed does */
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const guess = c.pick(["laptop", "pen", "type"]);
    const kind = /blog|medium|newsletter|zhihu|substack|post|article|technical|deep.dive|博客|知乎|公众号/.test(said) ? "laptop" : /novel|fiction|stor(y|ies)|typewriter|manuscript|screenplay|小说/.test(said) ? "type"
      : /essay|opinion|journal|diary|letter|poe[mt]|notebook|随笔|散文|日记|诗/.test(said) ? "pen" : guess;
    const cjk = /chinese|zhihu|japanese|korean|mandarin|中文|知乎|日本/.test(said) || /[\u3040-\u30ff\u4e00-\u9fff]/.test(said), lat = /english|french|spanish|german|italian|portuguese|bilingual|英文/.test(said);
    const two = (said.match(/english|french|chinese|spanish|german|italian|japanese|korean|portuguese|arabic|hindi|中文|英文/g) || []).length > 1;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const todR = c.int(0, 2), tod = /night|midnight|late|夜/.test(said) ? 0 : /morning|dawn|sunrise|早/.test(said) ? 1 : todR, hair = c.int(0, 2), town = c.rnd(0, 1) < 0.55;
    const floorH = H * (tall ? 0.24 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.3;
    const s = Math.min(H * 0.4 / 150, 1.6), ox = X(92), lw = 2.2 / s, dw = (366 - 92) / s;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const back = c.el("g"), winG = c.el("g"), floorG = c.el("g"), sheetG = c.el("g"), ribG = c.el("g", { fill: "none", "stroke-linecap": "round" }), figG = c.el("g"), fx = c.el("g"), wordsG = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the window: night with a moon and lit town, dawn with a low sun, or day with clouds */
    const ww = tall ? 150 : Math.min(118, H * 0.27), hw = ww / 2, wx = X(306), wt = T + H * 0.08, sill = wt + ww * (tall ? 1.4 : 1.25);
    const wd = `M${f(wx - hw)} ${f(sill)}V${f(wt + hw)}A${f(hw)} ${f(hw)} 0 0 1 ${f(wx + hw)} ${f(wt + hw)}V${f(sill)}Z`, cid = c.uid + "wc";
    c.el("path", { d: wd }, c.el("clipPath", { id: cid }, c.el("defs", {}, winG)));
    const sky = mix(bg, [c2, sunC, c3][tod], light ? 0.3 : 0.24);
    c.el("path", { d: wd, fill: sky }, winG);
    const glass = c.el("g", { "clip-path": `url(#${cid})` }, winG), orb = c.el("g", {}, glass);
    const bx = wx - dir * hw * 0.3, by = tod === 1 ? sill - ww * 0.3 : wt + hw * 0.9, br = hw * (tod === 1 ? 0.5 : 0.3);
    if (tod) { c.el("circle", { cx: f(bx), cy: f(by), r: f(br), fill: sunC }, orb);
      const ring = c.el("circle", { cx: f(bx), cy: f(by), r: f(br + 7), fill: "none", stroke: sunC, "stroke-width": 1.8, "stroke-dasharray": "2 7", "stroke-linecap": "round" }, orb);
      ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
      if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 40000, iterations: Infinity }); }
    else { c.el("path", { d: `M${f(br * 0.3)} ${f(-br * 0.95)}A${f(br)} ${f(br)} 0 1 0 ${f(br * 0.3)} ${f(br * 0.95)}A${f(br * 1.22)} ${f(br * 1.22)} 0 0 1 ${f(br * 0.3)} ${f(-br * 0.95)}Z`, fill: paper, transform: `translate(${f(bx)} ${f(by)}) rotate(${-24 * dir}) scale(${dir} 1)` }, orb);
      for (let i = 0; i < 6; i++) sparkle(c, glass, wx + c.rnd(-0.8, 0.8) * hw, c.rnd(wt + hw * 0.3, sill - ww * 0.55), c.rnd(2, 3.4), paper); }
    if (!c.still) orb.animate([{ transform: `translateY(${f(ww * 0.5)}px)` }, { transform: "translateY(0)" }], { duration: 1800, delay: 300, fill: "both", easing: ease });
    if (tod === 2) [[-0.6, 1.5, 0.8], [0.1, 1.9, 0.6]].forEach(([q, v, wq], i) => { const e = c.el("rect", { x: f(wx + q * hw), y: f(wt + hw * v * 0.6), width: f(hw * wq), height: 9, rx: 4.5, fill: paper, opacity: 0.8 }, glass);
      if (c.loop) e.animate([{ transform: `translateX(${-16 * dir}px)` }, { transform: `translateX(${18 * dir}px)` }], { duration: 9000 + i * 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    const landC = mix(bg, c1, 0.55);
    if (town) { let x = wx - hw - 2, sd = "", lit = "";
      while (x < wx + hw) { const bw = c.rnd(13, 24), bh = ww * c.rnd(0.16, 0.44); sd += `M${f(x)} ${f(sill)}v${f(-bh)}h${f(bw)}v${f(bh)}Z`; if (c.rnd(0, 1) < 0.7) lit += `M${f(x + bw * 0.3)} ${f(sill - bh * 0.7)}h3v4h-3Z`; x += bw; }
      c.el("path", { d: sd, fill: landC }, glass);
      if (lit) { const l = c.el("path", { d: lit, fill: tod ? sky : c3 }, glass); if (c.loop && !tod) l.animate([{ opacity: 1 }, { opacity: 0.45 }], { duration: 2600, direction: "alternate", iterations: Infinity }); } }
    else { c.el("path", { d: `M${f(wx - hw)} ${f(sill)}V${f(sill - ww * 0.3)}Q${f(wx - hw / 2)} ${f(sill - ww * 0.58)} ${f(wx)} ${f(sill - ww * 0.26)}T${f(wx + hw)} ${f(sill - ww * 0.36)}V${f(sill)}Z`, fill: landC }, glass);
      c.el("path", { d: `M${f(wx - hw)} ${f(sill)}V${f(sill - ww * 0.12)}Q${f(wx)} ${f(sill - ww * 0.3)} ${f(wx + hw)} ${f(sill - ww * 0.1)}V${f(sill)}Z`, fill: mix(landC, c3, 0.35) }, glass); }
    c.draw(c.el("path", { d: wd, fill: "none", stroke: c3, "stroke-width": 1.6, transform: "translate(3 -2.4)", opacity: 0.9 }, winG), 1300, 500);
    c.draw(c.el("path", { d: wd, fill: "none", stroke: ink, "stroke-width": 2.6, "stroke-linejoin": "round" }, winG), 1300, 300);
    c.draw(c.el("path", { d: `M${f(wx)} ${f(wt)}V${f(sill)}M${f(wx - hw)} ${f(wt + hw + (sill - wt - hw) * 0.4)}H${f(wx + hw)}`, fill: "none", stroke: ink, "stroke-width": 1.4, opacity: 0.85 }, winG), 900, 900);
    c.draw(c.el("path", { d: `M${f(wx - hw - 10)} ${f(sill + 4)}H${f(wx + hw + 10)}`, fill: "none", stroke: ink, "stroke-width": 4, "stroke-linecap": "round" }, winG), 600, 800);
    const own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
    if (own) { const ps = hw * 0.6; prop(c, winG, own, wx + dir * hw * 0.45, sill - ps / 2 - 3, ps, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 1700, dur: 1200 }); }
  
    /* the floor and a rug under the desk */
    const floorC = mix(bg, c1, 0.3), fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fl);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    c.el("ellipse", { cx: f(ox + dir * s * 84), cy: f(baseY + 3), rx: f(s * 150), ry: f(floorH * 0.22), fill: mix(floorC, paper, light ? 0.5 : 0.16) }, fl);
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* the writer at the desk: one line with two colour lines riding beside it, flat prints of colour under the things */
    const G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G);
    const blobG = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, W), coneG = c.el("g", {}, W), person = c.el("g", {}, W);
    const part = (parent) => { const g = c.el("g", {}, parent || W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 900 + di * 110 + (2 - i) * 90); }); di++; };
    const blob = (d, col) => c.fade(c.el("path", { d, fill: col, stroke: "none", opacity: 0.94 }, blobG), 900, 1300, 0.94);
    const movers = [], body = part(person), lx = dw - 16, fur = part(W);
    blob(`M22 -76H${f(dw)}V-68H22Z`, c1);
    ln(fur, "M-40 -50H-6M-34 -50L-38 0M-12 -50L-8 0");
    ln(fur, `M22 -76H${f(dw)}V-68H22Z`); ln(fur, `M30 -68L28 0M${f(dw - 8)} -68L${f(dw - 6)} 0`);
    const shade = `M${f(lx - 40)} -152L${f(lx - 20)} -146L${f(lx - 22)} -126L${f(lx - 50)} -134Z`;
    blob(shade, c3); ln(fur, `M${f(lx - 10)} -76H${f(lx + 10)}M${f(lx)} -76L${f(lx - 4)} -116L${f(lx - 30)} -142`); ln(fur, shade);
    const cone = c.el("path", { d: `M${f(lx - 50)} -134L${f(lx - 22)} -126L${f(lx - 12)} -76H${f(Math.max(30, lx - 120))}Z`, fill: light ? c3 : paper, opacity: tod ? 0.13 : 0.24 }, coneG);
    c.fade(cone, 900, 1800, tod ? 0.13 : 0.24);
    if (c.loop) c.after(2800, () => coneG.animate([{ opacity: 1 }, { opacity: 0.6 }], { duration: 3400, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
    // the writer, seated
    const hx = -10, hy = -136, hr = 13;
    ln(body, circ(hx, hy, hr));
    ln(body, hair === 2 ? `M${f(hx + hr * 0.4)} ${f(hy - hr)}Q${f(hx - hr * 1.6)} ${f(hy - hr * 0.9)} ${f(hx - hr * 1.25)} ${f(hy + hr * 1.5)}` : `M${f(hx - hr)} ${f(hy - 1)}Q${f(hx - hr * 0.9)} ${f(hy - hr * 1.3)} ${f(hx + hr * 0.55)} ${f(hy - hr * 0.95)}`);
    if (hair === 1) ln(body, circ(hx - hr * 1.05, hy - hr * 0.8, hr * 0.42));
    ln(body, smooth([[-12, -122], [-26, -106], [-28, -78], [-22, -54], [8, -56], [13, -6], [30, 0]]));
    ln(body, smooth([[-4, -122], [0, -104], [-4, -80], [-10, -58]]));
    const dev = part(W), a1 = part(person), a2 = part(person);
    let S;
    if (kind === "laptop") {
      blob("M92 -77L102 -122H138L128 -77Z", c2);
      ln(dev, "M40 -77H128M92 -77L102 -122H138L128 -77"); ln(dev, circ(115, -100, 4), true);
      ln(a1, smooth([[-12, -114], [-2, -88], [14, -80], [44, -82]])); ln(a2, smooth([[-8, -112], [6, -93], [26, -86], [58, -83]]));
      movers.push((t) => { a1.setAttribute("transform", `translate(${f(Math.sin(t / 900) * 2)} ${f(Math.sin(t / 130) * 1.3)})`); a2.setAttribute("transform", `translate(${f(Math.sin(t / 1100 + 1) * 3)} ${f(Math.cos(t / 130) * 1.3)})`); });
      S = [120, -122];
    } else if (kind === "pen") {
      blob("M40 -77L50 -86H100L90 -77Z", paper);
      ln(dev, "M40 -77L50 -86H100L90 -77Z"); ln(dev, "M56 -83H88M52 -80H80", true);
      ln(a2, smooth([[-8, -112], [4, -92], [18, -84], [34, -80]]));
      ln(a1, smooth([[-12, -114], [-2, -88], [18, -84], [46, -88]])); ln(a1, "M48 -81L59 -106");
      movers.push((t) => a1.setAttribute("transform", `translate(${f(6 + Math.sin(t / 1300) * 6)} ${f(Math.sin(t / 95) * 0.9)})`));
      S = [74, -86];
    } else {
      blob("M48 -77V-92L58 -100H96V-77Z", c2); blob("M62 -102V-130H92V-102Z", paper);
      ln(dev, "M48 -77V-92L58 -100H96V-77Z"); ln(dev, "M54 -102H102M62 -102V-130H92V-102"); ln(dev, "M67 -122H87M67 -115H83M67 -108H87M53 -86h36M53 -81h36", true);
      ln(a1, smooth([[-12, -114], [-2, -88], [14, -82], [44, -86]])); ln(a2, smooth([[-8, -112], [6, -93], [24, -88], [52, -87]]));
      movers.push((t) => { a1.setAttribute("transform", `translate(0 ${f(Math.max(0, Math.sin(t / 110)) * 2.2)})`); a2.setAttribute("transform", `translate(0 ${f(Math.max(0, Math.cos(t / 110)) * 2.2)})`); });
      S = [77, -130];
    }
    if (dw > 200) { const mx = lx - 42, md = `M${f(mx)} -76V-90H${f(mx + 11)}V-76Z`;
      blob(md, sunC); ln(fur, md + `M${f(mx + 11)} -87q6 1 0 7`);
      [0, 5].forEach((q, i) => { const st = c.el("path", { d: `M${f(mx + 3 + q)} -94q-3 -5 0 -9t0 -9`, stroke: ink, "stroke-width": f(lw * 0.6), opacity: 0.7 }, W);
        if (c.loop) st.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 0.7, offset: 0.4 }, { opacity: 0, transform: "translateY(-8px)" }], { duration: 2600, delay: 2400 + i * 900, iterations: Infinity, fill: "backwards", easing: "ease-out" }); }); }
    movers.push((t) => person.setAttribute("transform", `rotate(${f(Math.sin(t / 1700) * 0.8)} -16 -54)`));
  
    /* the manuscript: a big ruled page on the wall; its lines write themselves word by word, hold, and unwrite — Latin lines as running cursive, CJK lines as small block glyphs, two languages alternate */
    const sw = 188, sh = Math.min(H * 0.36, 240), scx = X(110), st = T + H * 0.06, sl = scx - sw / 2, tilt = c.rnd(2, 4.2) * (c.rnd(0, 1) < 0.5 ? -1 : 1), tcx = scx + 5;
    const sg = c.el("g", { transform: `rotate(${f(tilt)} ${f(scx)} ${f(st + sh / 2)})` }, sheetG), sEnter = c.el("g", {}, sg), sIn = c.el("g", {}, sEnter);
    c.el("rect", { x: f(sl), y: f(st), width: sw, height: f(sh), rx: 3, fill: c2, transform: `translate(${7 * dir} 7)` }, sIn);
    c.el("rect", { x: f(sl), y: f(st), width: sw, height: f(sh), rx: 3, fill: c3, transform: `translate(${-4 * dir} 4)`, opacity: 0.9 }, sIn);
    c.el("rect", Object.assign({ x: f(sl), y: f(st), width: sw, height: f(sh), rx: 3, fill: paper }, light ? { stroke: ink, "stroke-width": 1.4 } : {}), sIn);
    c.el("path", { d: `M${f(sl + 15)} ${f(st + 4)}V${f(st + sh - 4)}`, stroke: sunC, "stroke-width": 1, opacity: 0.7, fill: "none" }, sIn);
    if (!c.still) sEnter.animate([{ transform: `translateY(${f(-sh - H * 0.1 - 40)}px)` }, { transform: "translateY(0)" }], { duration: 1200, delay: 250, fill: "both", easing: ease });
    let ty = st + 30;
    if (w0) { const cap = Math.min(34, sh * 0.2), wy = st + 12 + cap * 0.55, id = c.uid + "wt";
      const echoG = c.el("g", {}, sIn), mainG = c.el("g", { fill: onP, stroke: onP, "stroke-width": 1.1, "stroke-linecap": "round", "stroke-linejoin": "round" }, sIn);
      const t = c.el("text", { id, x: f(tcx), y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * (sw - 46) / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      c.fade(c.el("use", { href: "#" + id, fill: "none", stroke: sunC, "stroke-width": 1.2, "stroke-linejoin": "round", transform: "translate(1.8 1.8)", opacity: 0.8 }, echoG), 900, 2600, 0.8);
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, delay: 1500, fill: "both", easing: "ease-in-out" });
        t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 2500, fill: "both" }); }
      ty = st + 12 + cap * 1.15 + 6;
    } else c.draw(c.el("path", { d: `M${f(sl + 24)} ${f(st + 18)}h${f(sw * 0.4)}`, stroke: sunC, "stroke-width": 5, "stroke-linecap": "round", fill: "none" }, sIn), 600, 1500);
    if (w1) { const t = label(c, sIn, w1, tcx, ty + 9, { size: 10.5, fill: onP, opacity: 0.95, delay: 3000, maxW: sw - 46 }); if (t) t.setAttribute("stroke", paper); ty += 19; }
    const lh = tall ? 15 : 12.5, nL = Math.max(2, Math.floor((st + sh - 12 - ty) / lh)), wp = [], col2 = mix(onP, sunC, 0.7);
    for (let i = 0; i < nL; i++) { const y = ty + 9 + i * lh, end = sl + sw - 14 - (i === nL - 1 ? sw * 0.35 : 0), cj = cjk && (!lat || i % 2 === 1), col = two && i % 2 ? col2 : onP; let x = sl + 24;
      for (let guard = 0; guard < 12; guard++) { const wl = cj ? c.int(2, 4) * 9 : c.rnd(16, 42); if (x + wl + 4 > end) break; let d = "";
        if (cj) for (let k = 0; k < wl / 9; k++) { const gx = x + k * 9; d += `M${f(gx)} ${f(y - 2.5)}h6M${f(gx + 3)} ${f(y - 5.5)}v7M${f(gx + 0.5)} ${f(y + 1.5)}h5`; }
        else { d = `M${f(x)} ${f(y)}q2 ${f(-c.rnd(3, 5.5))} 4 0`; for (let k = 1; k < wl / 4; k++) d += "t4 0"; }
        wp.push(c.el("path", { d, fill: "none", stroke: col, "stroke-width": cj ? 1.1 : 1.3, "stroke-linecap": "round", "stroke-linejoin": "round", opacity: 0.9 }, sIn)); x += wl + (cj ? 7 : 9); } }
    const PER = 15000;
    if (c.loop) { wp.forEach((p, i) => { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2"; const a = 0.04 + 0.62 * i / wp.length;
        p.animate([{ strokeDashoffset: 1.1, offset: 0 }, { strokeDashoffset: 1.1, offset: a }, { strokeDashoffset: 0, offset: a + 0.05 }, { strokeDashoffset: 0, offset: 0.86 }, { strokeDashoffset: -1.1, offset: 0.93 }, { strokeDashoffset: -1.1, offset: 1 }], { duration: PER, delay: 1500, iterations: Infinity, fill: "backwards" }); });
      sIn.animate([{ transform: "translateY(0px)", offset: 0 }, { transform: "translateY(0px)", offset: 0.87 }, { transform: "translateY(-7px)", offset: 0.93 }, { transform: "translateY(0px)", offset: 1 }], { duration: PER, delay: 1500, iterations: Infinity, easing: "ease-in-out" }); }
  
    /* a ribbon of ink from the desk up to the page: offset colour lines that draw and undraw, a lit run, small pages riding it */
    const Sx = ox + dir * s * S[0], Sy = baseY + s * S[1], Ex = X(196), Ey = st + sh - 16;
    const Pz = [[Sx, Sy], [Sx + dir * 70, Sy - H * 0.12], [X(262), Ey + H * 0.12], [Ex, Ey]];
    const bz = (u) => { const v = 1 - u, b = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u], q = [3 * v * v, 6 * v * u, 3 * u * u];
      const x = b[0] * Pz[0][0] + b[1] * Pz[1][0] + b[2] * Pz[2][0] + b[3] * Pz[3][0], y = b[0] * Pz[0][1] + b[1] * Pz[1][1] + b[2] * Pz[2][1] + b[3] * Pz[3][1];
      const tx = q[0] * (Pz[1][0] - Pz[0][0]) + q[1] * (Pz[2][0] - Pz[1][0]) + q[2] * (Pz[3][0] - Pz[2][0]), tyy = q[0] * (Pz[1][1] - Pz[0][1]) + q[1] * (Pz[2][1] - Pz[1][1]) + q[2] * (Pz[3][1] - Pz[2][1]);
      return [x, y, Math.atan2(tyy, tx) * 180 / Math.PI]; };
    const rd = `M${f(Pz[0][0])} ${f(Pz[0][1])}C${f(Pz[1][0])} ${f(Pz[1][1])} ${f(Pz[2][0])} ${f(Pz[2][1])} ${f(Pz[3][0])} ${f(Pz[3][1])}`;
    [[c2, -2.4, 2.4], [c3, 2.8, -2]].forEach(([col, dx, dy], i) => { const p = c.el("path", { d: rd, stroke: col, "stroke-width": 1.4, opacity: 0.9, transform: `translate(${dx} ${dy})` }, ribG);
      if (c.loop) { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2";
        p.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: 6200 * (i ? 1.28 : 1), delay: 2300 + i * 420, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
      else c.draw(p, 1400, 2300 + i * 120); });
    c.draw(c.el("path", { d: rd, stroke: ink, "stroke-width": 1.6, opacity: 0.9 }, ribG), 1500, 2100, "ease-in-out");
    if (c.loop) { const r = c.el("path", { d: rd, stroke: hi, "stroke-width": 2.2, pathLength: 1 }, ribG); r.style.strokeDasharray = ".1 .9";
      r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 4200, delay: 3600, iterations: Infinity }); c.fade(r, 500, 3600); }
    const flyG = c.el("g", {}, ribG), fly = [];
    for (let i = 0; i < 3; i++) { const g = c.el("g", {}, flyG);
      c.el("rect", { x: -6, y: -8, width: 12, height: 16, rx: 1, fill: paper, stroke: light ? ink : [c2, c3, c1][i], "stroke-width": 1 }, g);
      c.el("path", { d: "M-3 -4h6M-3 -1h6M-3 2h4", stroke: onP, "stroke-width": 0.9 }, g);
      fly.push({ g, u: (i + c.rnd(0.15, 0.6)) / 3, w: c.rnd(0, TAU) }); }
    c.fade(flyG, 800, 3200);
    c.frame((t) => {
      fly.forEach((n) => { const u = (n.u + t / 11000) % 1, p = bz(u);
        n.g.setAttribute("transform", `translate(${f(p[0])} ${f(p[1] - 9 + Math.sin(t / 700 + n.w) * 3)}) rotate(${f(p[2] + 90 + Math.sin(t / 900 + n.w) * 14)})`);
        n.g.setAttribute("opacity", f(Math.max(0, Math.min(1, u * 6, (1 - u) * 6)))); });
      movers.forEach((m) => m(t));
    }, 30);
  
    /* crumpled drafts on the floor; now and then another one is tossed */
    const ball = (parent, x, y, r) => { const g = c.el("g", { transform: `translate(${f(x)} ${f(y)})` }, parent);
      c.el("path", { d: `M${f(-r)} 0L${f(-r * 0.6)} ${f(-r * 0.8)}L${f(r * 0.2)} ${f(-r)}L${f(r)} ${f(-r * 0.3)}L${f(r * 0.8)} ${f(r * 0.7)}L${f(-r * 0.2)} ${f(r)}Z`, fill: paper, stroke: light ? ink : c2, "stroke-width": 1, "stroke-linejoin": "round" }, g);
      c.el("path", { d: `M${f(-r * 0.5)} ${f(-r * 0.2)}L${f(r * 0.1)} ${f(r * 0.2)}L${f(r * 0.5)} ${f(-r * 0.4)}`, fill: "none", stroke: onP, "stroke-width": 0.8, "stroke-linejoin": "round" }, g);
      return g; };
    [[24, 0.2, 5.5], [56, 0.1, 4.5], [150, 0.2, 5]].forEach(([x, q, r], i) => c.fade(ball(fx, X(x), baseY + floorH * q, r), 500, 2600 + i * 200));
    c.after(6500, () => c.every(9000, () => { const tx = X(c.rnd(196, 236)), tyy = baseY + floorH * c.rnd(0.06, 0.16), w = c.el("g", {}, fx); ball(w, 0, 0, 4.5);
      w.animate([{ transform: `translate(${f(Sx)}px,${f(Sy)}px)`, opacity: 1, easing: "cubic-bezier(.2,.7,.6,1)" }, { transform: `translate(${f((Sx + tx) / 2 + dir * 20)}px,${f(Sy - 46)}px)`, opacity: 1, offset: 0.3, easing: "cubic-bezier(.5,0,.9,.5)" }, { transform: `translate(${f(tx)}px,${f(tyy)}px)`, opacity: 1, offset: 0.62 }, { transform: `translate(${f(tx + dir * 6)}px,${f(tyy)}px)`, opacity: 1, offset: 0.85 }, { transform: `translate(${f(tx + dir * 6)}px,${f(tyy)}px)`, opacity: 0 }], { duration: 2600, fill: "forwards" }).onfinish = () => w.remove(); }));
  
    /* light in the air; a line of theirs on the floor */
    sparkle(c, fx, X(224), T + H * 0.07, 5, c3); sparkle(c, fx, X(228), sill + 22, 4, ink); sparkle(c, fx, X(382), sill + 30, 4.5, c2);
    if (w2) { const t = label(c, wordsG, w2, X(272), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3300, maxW: 196 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // lingo — a conversation across languages at a café table: two people mid-chat under a striped awning, speech bubbles above them holding greetings in the languages they named (or scribbled scripts when no words), taking turns; rooftops, sun or moon, steaming cups, bunting
  TEMPLATES.lingo = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const sunC = hexOk(ex[3]) ? ex[3] : c.accent, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper, tcol = light ? c.fg : bg;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, tod = c.int(0, 2), hairA = c.int(0, 2), hairB = c.int(0, 2), obj = c.int(0, 2), scr0 = c.int(0, 2), swapH = c.rnd(0, 1) < 0.5, nb0 = c.int(2, 3);
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const ell = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
  
    /* the languages they named, in the order they named them: each brings its own greetings */
    const LANGS = [
      [/english|anglais|englisch|英语|英語|英文/, ["Hello!", "How are you?", "See you!"]],
      [/german|deutsch|allemand|德语|德語/, ["Hallo!", "Wie geht's?", "Tschüss!"]],
      [/mandarin|chinese|putonghua|中文|普通话|汉语|国语|國語/, ["你好", "吃了吗?", "再见"]],
      [/cantonese|粤语|粵語|广东话|廣東話/, ["你好", "食咗飯未?", "拜拜"]],
      [/japanese|nihongo|日本語|日语|日語/, ["こんにちは", "元気?", "またね"]],
      [/french|français|francais|法语|法語/, ["Bonjour !", "Ça va ?", "À bientôt"]],
      [/spanish|español|espanol|castellano|西班牙/, ["¡Hola!", "¿Qué tal?", "¡Adiós!"]],
      [/korean|한국어|韩语|韓語/, ["안녕하세요", "잘 지내요?", "또 봐요"]],
      [/italian/, ["Ciao!", "Come stai?", "A presto"]],
      [/portugu/, ["Olá!", "Tudo bem?", "Até logo"]],
      [/russian|русск/, ["Привет!", "Как дела?", "Пока!"]],
      [/ukrainian|україн/, ["Привіт!", "Як справи?", "Бувай!"]],
      [/hindi|हिन्दी|हिंदी/, ["नमस्ते", "कैसे हो?", "फिर मिलेंगे"]],
      [/arabic|عربي/, ["مرحبا", "كيف حالك؟", "مع السلامة"]],
      [/persian|farsi|فارسی/, ["سلام", "چطوری؟", "خداحافظ"]],
      [/dutch|nederlands/, ["Hallo!", "Hoe gaat het?", "Tot ziens"]],
      [/turkish|türkçe/, ["Merhaba!", "Nasılsın?", "Görüşürüz"]],
      [/romanian|română/, ["Salut!", "Ce faci?", "Pa!"]],
      [/polish|polski/, ["Cześć!", "Jak się masz?", "Pa pa!"]],
      [/swedish|svenska/, ["Hej!", "Hur mår du?", "Hej då"]],
      [/greek|ελληνικ/, ["Γειά σου", "Τι κάνεις;", "Αντίο"]],
      [/vietnamese|tiếng việt/, ["Xin chào", "Khỏe không?", "Tạm biệt"]],
      [/thai|ไทย/, ["สวัสดี", "สบายดีไหม", "แล้วเจอกัน"]],
      [/indonesian|bahasa|malay/, ["Halo!", "Apa kabar?", "Sampai jumpa"]],
    ];
    const said = (" " + c.words.join(" ") + " ").toLowerCase(), hide = c.node || c.spec.hidden;
    const found = hide ? [] : LANGS.map(([re, ph]) => { const m = re.exec(said); return m ? [m.index, ph] : null; }).filter(Boolean).sort((a, b) => a[0] - b[0]).slice(0, 3).map((a) => a[1]);
  
    /* a speech bubble: flat paper shape with an offset colour print and a tail to the speaker; inside, a greeting or lines of pretend writing */
    const bubD = (x, y, w, h, tx, ty) => {
      const r = Math.min(h * 0.42, w * 0.3), l = x - w / 2, rt = x + w / 2, t = y - h / 2, b = y + h / 2, tw = Math.min(9, w * 0.09);
      const ta = Math.min(Math.max(x + (tx - x) * 0.4, l + r + tw), rt - r - tw);
      return `M${f(l + r)} ${f(t)}H${f(rt - r)}Q${f(rt)} ${f(t)} ${f(rt)} ${f(t + r)}V${f(b - r)}Q${f(rt)} ${f(b)} ${f(rt - r)} ${f(b)}H${f(ta + tw)}L${f(tx)} ${f(ty)}L${f(ta - tw)} ${f(b)}H${f(l + r)}Q${f(l)} ${f(b)} ${f(l)} ${f(b - r)}V${f(t + r)}Q${f(l)} ${f(t)} ${f(l + r)} ${f(t)}Z`;
    };
    const scribD = (x, y, w, u, k) => { let d = "";
      if (k === 0) { const n = Math.max(2, Math.floor(w / (2 * u))); d = `M${f(x - n * u)} ${f(y)}`; for (let i = 0; i < n; i++) d += `q${f(u / 2)} ${f(-u * 1.5)} ${f(u)} 0t${f(u)} 0`; }
      else if (k === 1) { const st = u * 2.3, n = Math.max(2, Math.floor(w / st)), x0 = x - (n * st - u * 0.8) / 2; for (let i = 0; i < n; i++) { const xi = x0 + i * st; d += `M${f(xi)} ${f(y - u * 0.75)}h${f(u * 1.5)}v${f(u * 1.5)}h${f(-u * 1.5)}ZM${f(xi)} ${f(y)}h${f(u * 1.5)}`; } }
      else { const st = u * 1.7, n = Math.max(2, Math.floor(w / st)), x0 = x - (n * st - u * 0.5) / 2; for (let i = 0; i < n; i++) { const xi = x0 + i * st; d += `M${f(xi)} ${f(y + u * 0.7)}q${f(u * 0.2)} ${f(-u * 1.6)} ${f(u * 0.6)} ${f(-u * 1.3)}t${f(u * 0.6)} ${f(u * 0.9)}`; } }
      return d; };
    const bubble = (parent, o) => {
      const outer = c.el("g", {}, parent), g = c.el("g", {}, outer), d = bubD(o.x, o.y, o.w, o.h, o.tx, o.ty), bw = o.lw || 1.6, at = o.at || 0;
      c.el("path", { d, fill: o.sh, transform: `translate(${f(bw * 2.2)} ${f(bw * 2.2)})` }, g);
      c.el("path", { d, fill: paper }, g);
      c.draw(S(g, d, { stroke: tcol, "stroke-width": bw }), 900, at + 300);
      outer.style.transformBox = "view-box"; outer.style.transformOrigin = `${f(o.tx)}px ${f(o.ty)}px`;
      if (!c.still && outer.animate) outer.animate([{ transform: "scale(0)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 620, delay: at, fill: "both", easing: "cubic-bezier(.2,1.3,.4,1)" });
      const b = { outer, g, phr: o.phrases || null, pi: o.pi || 0, txt: null, set: () => {} };
      if (b.phr) {
        const txt = b.txt = c.el("text", { x: f(o.x), y: f(o.y), "text-anchor": "middle", "dominant-baseline": "central", "font-family": SANS, "font-weight": 600, fill: tcol }, g);
        b.set = (str) => { txt.textContent = str; txt.setAttribute("font-size", 20); let len = 0; try { len = txt.getComputedTextLength(); } catch (e) {}
          if (!len) len = Array.from(str).reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e7f ? 20 : 11.5), 0);
          txt.setAttribute("font-size", f(Math.min(o.h * 0.42, 20 * (o.w - 22) / len))); };
        b.set(b.phr[b.pi]);
      } else {
        const rows = o.rows || 2, u = Math.max(3, Math.min(o.h * 0.1, o.w * 0.05)), fw = o.w - o.h * 0.6;
        for (let j = 0; j < rows; j++) { const last = j === rows - 1, ww = fw * (last ? 0.6 : 1);
          const p = S(g, scribD(o.x - (fw - ww) / 2, o.y + (j - (rows - 1) / 2) * u * 3, ww, u, o.k || 0), { stroke: j ? mix(tcol, o.sh, 0.5) : tcol, "stroke-width": bw });
          if (c.loop) { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2";
            p.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.3 }, { strokeDashoffset: 0, offset: 0.76 }, { strokeDashoffset: -1.1 }], { duration: 5200 + (o.k || 0) * 700, delay: at + 500 + j * 500, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
          else c.draw(p, 800, at + 500 + j * 220); }
      }
      return b;
    };
  
    /* node: two bubbles answering each other in two scripts */
    if (c.node) { const g = c.el("g");
      bubble(g, { x: 172, y: 150, w: 250, h: 150, tx: 70, ty: 268, sh: c2, k: scr0, lw: 5, at: 0, rows: 3 });
      bubble(g, { x: 250, y: 276, w: 220, h: 120, tx: 345, ty: 372, sh: c3, k: (scr0 + 1) % 3, lw: 5, at: 350, rows: 2 });
      return; }
  
    const floorH = H * (tall ? 0.24 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.3;
    const s = Math.min(H * 0.33 / 150, 1.4), lw = 2.2 / s, ease = "cubic-bezier(.2,.8,.2,1)";
    const w0 = hide ? "" : c.words[0] || "", w1 = hide ? "" : c.words[1] || "", w2 = hide ? "" : c.words[2] || "";
    const back = c.el("g"), floorG = c.el("g"), tableG = c.el("g"), figG = c.el("g"), lineG = c.el("g"), bubG = c.el("g"), buntG = c.el("g"), awnG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* sun or moon low behind the table, and the rooftops of the town */
    const dr = H * c.rnd(0.17, 0.23), dcx = X(c.rnd(150, 270)), dcy = gy - H * [0.1, 0.01, 0.13][tod], discC = tod === 2 ? (light ? c3 : mix(bg, paper, 0.82)) : sunC, disc = c.el("g", {}, back);
    c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr), fill: discC }, disc);
    c.draw(c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr - 7), fill: "none", stroke: tod === 2 && light ? c1 : c3, "stroke-width": 1.5, opacity: 0.9 }, disc), 1500, 900);
    disc.style.transformBox = "view-box"; disc.style.transformOrigin = `${f(dcx)}px ${f(dcy)}px`;
    if (!c.still) disc.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
    const skyC = mix(bg, c1, 0.2), town = c.el("g", {}, back); let hd = `M${f(X0)} ${f(gy + 2)}`, wd = "", hx = X0;
    while (hx < X1) { const hw = c.rnd(26, 52), hh = H * c.rnd(0.06, 0.17), roof = c.int(0, 2);
      hd += `V${f(gy - hh)}` + (roof === 0 ? `L${f(hx + hw / 2)} ${f(gy - hh - hw * 0.35)}L${f(hx + hw)} ${f(gy - hh)}` : roof === 1 ? `H${f(hx + hw)}` : `h${f(hw * 0.3)}v${f(-hw * 0.25)}h${f(hw * 0.4)}v${f(hw * 0.25)}H${f(hx + hw)}`);
      wd += `M${f(hx + hw * 0.3)} ${f(gy - hh * 0.72)}v${f(hh * 0.16)}M${f(hx + hw * 0.7)} ${f(gy - hh * 0.72)}v${f(hh * 0.16)}`;
      hx += hw; }
    c.el("path", { d: hd + `V${f(gy + 2)}Z`, fill: skyC }, town);
    c.el("path", { d: wd, fill: "none", stroke: mix(skyC, sunC, tod ? 0.7 : 0.25), "stroke-width": 2.4, "stroke-linecap": "round" }, town);
    if (!c.still) town.animate([{ transform: `translateY(${f(H * 0.2)}px)` }, { transform: "translateY(0)" }], { duration: 1100, delay: 250, fill: "both", easing: ease });
  
    /* the terrace */
    const floorC = mix(bg, c1, 0.3), fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fl);
    let bd = ""; for (let i = -7; i <= 7; i++) { const x = 200 + i * 46; bd += `M${f(x)} ${f(gy)}L${f(200 + (x - 200) * 1.9)} ${f(B + 6)}`; }
    bd += `M${f(X0)} ${f(gy + floorH * 0.5)}H${f(X1)}`;
    c.el("path", { d: bd, fill: "none", stroke: mix(floorC, ink, 0.2), "stroke-width": 1 }, fl);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    c.el("ellipse", { cx: 200, cy: f(baseY + 2), rx: f(132 * s), ry: f(floorH * 0.2), fill: mix(floorC, paper, light ? 0.5 : 0.2) }, fl);
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* bunting across the top when there is no title; the striped awning */
    if (!w0) { const p0 = [X0, T + H * 0.09], p1 = [200, T + H * 0.25], p2 = [X1, T + H * 0.1], z = tall ? 15 : 11;
      c.draw(S(buntG, `M${f(p0[0])} ${f(p0[1])}Q${f(p1[0])} ${f(p1[1])} ${f(p2[0])} ${f(p2[1])}`, { stroke: ink, "stroke-width": 1.2, opacity: 0.8 }), 1100, 600);
      for (let i = 1; i < 9; i++) { const u = i / 9, v = 1 - u, x = v * v * p0[0] + 2 * v * u * p1[0] + u * u * p2[0], y = v * v * p0[1] + 2 * v * u * p1[1] + u * u * p2[1];
        const pen = c.el("path", { d: `M${f(x - z * 0.55)} ${f(y)}h${f(z * 1.1)}L${f(x)} ${f(y + z * 1.3)}Z`, fill: [c2, c3, sunC, c1][i % 4] }, buntG);
        pen.style.transformBox = "fill-box"; pen.style.transformOrigin = "50% 0%";
        c.fade(pen, 500, 900 + i * 90);
        if (c.loop) pen.animate([{ transform: "rotate(-7deg)" }, { transform: "rotate(7deg)" }], { duration: c.rnd(1500, 2400), delay: -c.rnd(0, 2000), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); } }
    { const vy = T + H * 0.04, sd = H * 0.028, n = Math.ceil((X1 - X0) / 44), sw = (X1 - X0) / n, vg = c.el("g", {}, awnG), c1b = mix(c1, bg, 0.45);
      let sc = `M${f(X0)} ${f(vy)}`;
      for (let i = 0; i < n; i++) { const x = X0 + i * sw; c.el("path", { d: `M${f(x)} ${f(T - 6)}H${f(x + sw + 0.5)}V${f(vy)}Q${f(x + sw / 2)} ${f(vy + sd * 2)} ${f(x)} ${f(vy)}Z`, fill: i % 2 ? c1b : c1 }, vg); sc += `q${f(sw / 2)} ${f(sd * 2)} ${f(sw)} 0`; }
      c.el("path", { d: sc, fill: "none", stroke: c3, "stroke-width": 1.6, transform: "translate(0 3)", "stroke-linecap": "round" }, vg);
      if (!c.still) vg.animate([{ transform: `translateY(${f(-(vy - T) - sd - 40)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
      vg.style.transformBox = "view-box"; vg.style.transformOrigin = `200px ${f(T)}px`;
      if (c.loop) c.after(1400, () => vg.animate([{ transform: "skewX(-.8deg)" }, { transform: "skewX(.8deg)" }], { duration: 4200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" })); }
  
    /* the bistro table: two cups steaming, and one thing between them (their own prop, or books / a flower / a little globe) */
    const tty = baseY - 74 * s, trx = 40 * s; let spin = null;
    c.draw(S(tableG, `M200 ${f(tty)}V${f(baseY - 2)}M${f(200 - 16 * s)} ${f(baseY)}Q200 ${f(baseY - 8 * s)} ${f(200 + 16 * s)} ${f(baseY)}`, { stroke: ink, "stroke-width": 2.2 }), 800, 700);
    c.fade(c.el("ellipse", { cx: 200, cy: f(tty), rx: f(trx), ry: f(6.5 * s), fill: c1 }, tableG), 700, 800);
    c.draw(S(tableG, ell(200, tty, trx, 6.5 * s), { stroke: ink, "stroke-width": 1.8 }), 900, 900);
    const og = c.el("g", {}, tableG), own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
    if (own) { const sz = 30 * s; prop(c, og, own, 200, tty - sz / 2 - 1, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2000, dur: 1200 }); }
    else if (obj === 0) { c.el("rect", { x: f(200 - 13 * s), y: f(tty - 7 * s), width: f(26 * s), height: f(6 * s), fill: c2 }, og); c.el("rect", { x: f(200 - 10 * s), y: f(tty - 13 * s), width: f(22 * s), height: f(6 * s), fill: c3 }, og);
      S(og, `M${f(200 - 13 * s)} ${f(tty - 7 * s)}h${f(26 * s)}v${f(6 * s)}h${f(-26 * s)}ZM${f(200 - 10 * s)} ${f(tty - 13 * s)}h${f(22 * s)}v${f(6 * s)}h${f(-22 * s)}ZM${f(200 - 6 * s)} ${f(tty - 10 * s)}h${f(8 * s)}`, { stroke: ink, "stroke-width": 1.3 }); }
    else if (obj === 1) { c.el("path", { d: `M${f(200 - 5 * s)} ${f(tty)}L${f(200 - 6 * s)} ${f(tty - 12 * s)}H${f(200 + 6 * s)}L${f(200 + 5 * s)} ${f(tty)}Z`, fill: c3 }, og);
      S(og, `M200 ${f(tty - 12 * s)}q${f(3 * s)} ${f(-8 * s)} ${f(-1 * s)} ${f(-15 * s)}M${f(200 + 1 * s)} ${f(tty - 19 * s)}q${f(5 * s)} ${f(-1 * s)} ${f(7 * s)} ${f(-5 * s)}`, { stroke: ink, "stroke-width": 1.4 });
      c.el("circle", { cx: f(200 - 1 * s), cy: f(tty - 30 * s), r: f(4.6 * s), fill: sunC }, og); S(og, circ(200 - 1 * s, tty - 30 * s, 1.6 * s), { stroke: ink, "stroke-width": 1.2 }); }
    else { const gcy = tty - 16 * s, gr = 9 * s; S(og, `M200 ${f(tty)}v${f(-7 * s)}M${f(200 - 6 * s)} ${f(tty)}h${f(12 * s)}`, { stroke: ink, "stroke-width": 1.6 });
      c.el("circle", { cx: 200, cy: f(gcy), r: f(gr), fill: c2 }, og); S(og, circ(200, gcy, gr) + `M${f(200 - gr)} ${f(gcy)}h${f(2 * gr)}`, { stroke: ink, "stroke-width": 1.4 });
      const mer = S(og, ell(200, gcy, gr * 0.45, gr), { stroke: ink, "stroke-width": 1.1 });
      spin = (t) => mer.setAttribute("d", ell(200, gcy, Math.max(0.3, Math.abs(Math.sin(t / 1400)) * gr), gr)); }
    c.fade(og, 700, 1900);
    [-1, 1].forEach((q, i) => { const cx = 200 + q * 27 * s, cy = tty - 1, cg = c.el("g", {}, tableG);
      c.el("path", { d: `M${f(cx - 5 * s)} ${f(cy - 9 * s)}L${f(cx - 4 * s)} ${f(cy)}H${f(cx + 4 * s)}L${f(cx + 5 * s)} ${f(cy - 9 * s)}Z`, fill: paper, stroke: tcol, "stroke-width": 1.1, "stroke-linejoin": "round" }, cg);
      S(cg, `M${f(cx + q * 5 * s)} ${f(cy - 7 * s)}q${f(q * 4 * s)} ${f(2 * s)} ${f(q * -0.6 * s)} ${f(5 * s)}`, { stroke: ink, "stroke-width": 1.2 });
      c.fade(cg, 600, 1700 + i * 200);
      const st = S(tableG, `M${f(cx)} ${f(cy - 12 * s)}q${f(3 * s)} ${f(-4 * s)} 0 ${f(-8 * s)}t0 ${f(-8 * s)}`, { stroke: ink, "stroke-width": 1.2, opacity: 0.7 });
      if (c.loop) st.animate([{ transform: "translateY(4px)", opacity: 0 }, { opacity: 0.7, offset: 0.4 }, { transform: "translateY(-8px)", opacity: 0 }], { duration: 2600, delay: 2400 + i * 900, iterations: Infinity, fill: "backwards" });
      else c.fade(st, 500, 2200, 0.7); });
  
    /* the two of them, seated: one ink line with two colour lines riding beside it, a flat print of colour for the shirt */
    const person = (ox, d, hair, shirt, at) => {
      const G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(d * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G);
      c.fade(c.el("path", { d: "M-14 -122C-31 -106 -32 -78 -25 -54L-8 -56C-1 -80 3 -104 -3 -122Z", fill: shirt, stroke: "none", opacity: 0.92, transform: `translate(${f(4 / s)} ${f(3 / s)})` }, W), 900, at + 600, 0.92);
      let di = 0;
      const part = () => { const g = c.el("g", {}, W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
      const ln = (pt, dd, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d: dd }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.6)); c.draw(p, 900, at + di * 110 + (2 - i) * 90); }); di++; };
      const body = part(), hd = part(), ta = part(), hx0 = -8, hy0 = -136, r = 13;
      ln(body, "M-40 -50H-6M-34 -50L-38 0M-12 -50L-8 0M-38 -50L-45 -106", true);
      ln(hd, circ(hx0, hy0, r));
      ln(hd, hair === 2 ? `M${f(hx0 + r * 0.4)} ${f(hy0 - r)}Q${f(hx0 - r * 1.6)} ${f(hy0 - r * 0.9)} ${f(hx0 - r * 1.25)} ${f(hy0 + r * 1.5)}` : `M${f(hx0 - r)} ${f(hy0 - 1)}Q${f(hx0 - r * 0.9)} ${f(hy0 - r * 1.3)} ${f(hx0 + r * 0.55)} ${f(hy0 - r * 0.95)}`);
      if (hair === 1) ln(hd, circ(hx0 - r * 1.05, hy0 - r * 0.8, r * 0.42));
      ln(hd, "M-1.5 -131q2.6 2 4.6 -.6", true);
      ln(body, smooth([[-12, -123], [-26, -106], [-28, -78], [-22, -54], [8, -56], [13, -6], [30, 0]]));
      ln(body, smooth([[-4, -123], [0, -104], [-4, -80], [-10, -58]]));
      ln(body, smooth([[-12, -114], [-2, -90], [16, -82], [38, -80]]));
      ln(ta, smooth([[-8, -112], [10, -94], [26, -102], [32, -122]])); ln(ta, circ(33, -125, 3), true);
      const ph = c.rnd(0, TAU); let lev = null;
      return { mouth: [ox + d * s * 5, baseY - 131 * s], move: (t, on) => { const tg = on ? 1 : 0; lev = lev == null || !c.loop ? tg : lev + (tg - lev) * 0.12;
        ta.setAttribute("transform", `rotate(${f(Math.sin(t / 1300 + ph) * 2 + 8 - lev * 14 + lev * Math.sin(t / 210) * 7)} -8 -112)`);
        hd.setAttribute("transform", `rotate(${f(Math.sin(t / 800 + ph) * 2.2)} -8 -122)`); } };
    };
    const A = person(X(200 - 80 * s), dir, hairA, c2, 900), Bp = person(X(200 + 80 * s), -dir, hairB, c3, 1300);
  
    /* the thread of talk between them: two dotted arcs, a lit stroke running each way */
    [[A, Bp, -34, c2], [Bp, A, 14, c3]].forEach(([p, q, dy, col], i) => { const sg = q.mouth[0] > p.mouth[0] ? 1 : -1;
      const d = `M${f(p.mouth[0] + sg * 4 * s)} ${f(p.mouth[1])}Q200 ${f(p.mouth[1] + dy * s)} ${f(q.mouth[0] - sg * 4 * s)} ${f(q.mouth[1])}`;
      c.fade(S(lineG, d, { stroke: col, "stroke-width": 1.3, "stroke-dasharray": "1 6", opacity: 0.7 }), 700, 2600 + i * 200, 0.7);
      if (c.loop) { const r = S(lineG, d, { stroke: col, "stroke-width": 2.4, pathLength: 1 }); r.style.strokeDasharray = ".14 .86";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 2400 + i * 500, delay: 2800, iterations: Infinity }); c.fade(r, 500, 2800); } });
  
    /* the bubbles above their heads: one per language named (a lone language is asked and answered); no words: scribbled scripts */
    const headTop = baseY - 150 * s, zb = headTop - 22 * s, zt = T + H * (w0 ? (w1 ? 0.31 : 0.27) : 0.24);
    const nb = found.length >= 2 ? found.length : found.length ? 2 : nb0;
    const bh = Math.min(tall ? 84 : 60, (zb - zt) * 0.56), room = Math.max(0, zb - zt - bh), low = zb - bh / 2, high = low - Math.min(room, bh * 0.9), top3 = low - Math.min(room, bh * 1.55);
    const spots = nb === 3 ? [[X(92), swapH ? low : high, 108], [X(308), swapH ? high : low, 108], [200, top3, 96]] : [[X(108), swapH ? low : high, 150], [X(292), swapH ? high : low, 150]];
    const bubs = spots.map(([x, y, w], i) => { const who = i === 1 ? Bp : A, tgx = who.mouth[0], tgy = who.mouth[1] - 20 * s, bot = y + bh / 2, k = i === 2 ? 0.4 : 0.75;
      return bubble(bubG, { x, y, w, h: bh, tx: x + (tgx - x) * k, ty: bot + (tgy - bot) * k, sh: i === 1 ? c3 : c2, k: (scr0 + i) % 3, at: 2300 + i * 450, rows: bh > 70 ? 3 : 2,
        phrases: found.length ? (found.length === 1 ? found[0] : found[i]) : null, pi: found.length === 1 ? i : 0 }); });
  
    /* taking turns: the speaker's hand goes up, their bubble jumps and says the next thing, a ring leaves their mouth */
    let turn = 0, active = 0;
    c.after(4600, () => c.every(2800, () => { turn++; active = turn % nb; const b = bubs[active], who = active === 1 ? Bp : A;
      b.outer.animate([{ transform: "scale(1)" }, { transform: "scale(1.07)" }, { transform: "scale(1)" }], { duration: 520, easing: "ease-out" });
      if (b.phr) { b.pi = (b.pi + 1) % b.phr.length; b.txt.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" }).onfinish = () => { b.set(b.phr[b.pi]); b.txt.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, fill: "forwards" }); }; }
      const r0 = c.el("circle", { cx: f(who.mouth[0]), cy: f(who.mouth[1]), r: 3, fill: "none", stroke: active === 1 ? c3 : c2, "stroke-width": 1.6 }, fx);
      r0.animate([{ r: 3, opacity: 0.9 }, { r: 26 * s, opacity: 0 }], { duration: 1100, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }));
    c.frame((t) => {
      bubs.forEach((b, i) => b.g.setAttribute("transform", `translate(0 ${f(Math.sin(t / 1100 + i * 2.1) * 2.5)})`));
      A.move(t, active !== 1); Bp.move(t, active === 1);
      if (spin) spin(t);
    }, 30);
  
    /* light in the air at the edges */
    [[X(c.rnd(12, 26)), c3], [X(c.rnd(374, 388)), ink], [X(c.rnd(12, 26)), c2]].forEach(([x, col], i) => sparkle(c, fx, x, i === 2 ? gy - H * c.rnd(0.03, 0.1) : c.rnd(zt, gy - H * 0.22), c.rnd(3.5, 5.5), col));
  
    /* their words: the first in script under the awning, a line beneath it, a line on the terrace */
    if (w0) c.after(1500, () => {
      const id = c.uid + "lw", cap = Math.min(50, H * 0.1), wy = T + H * 0.165;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.275, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 260 });
    if (w2) { const t = label(c, wordsG, w2, 200, B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 240 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // food — a kitchen counter in flat colour: someone mid-task behind it (pouring a pour-over, lifting pasta from the pot, tossing pizza dough by a wood oven, or flipping a wok — chosen from their words), steam running up in lines, a window with sun or moon and roofs, their dish chalked in script on the menu board
  TEMPLATES.food = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const warm = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper, dk = light ? c.fg : bg;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const guess = c.pick(["coffee", "pasta", "pizza", "wok"]), flip = c.rnd(0, 1) < 0.5, night = c.rnd(0, 1) < 0.45, hair = c.int(0, 2), tint = c.int(0, 2);
    const sp = [0, 1, 2].map(() => [c.rnd(0, 1), c.rnd(0, 1), c.rnd(3.5, 6)]);
    const kind = /pizza|napol|neapol|margherita|披萨/.test(said) ? "pizza" : /pasta|carbonara|spaghetti|noodle|ramen|udon|lasagn|面/.test(said) ? "pasta"
      : /coffee|espresso|latte|caf[eé]|brew|barista|cappuccino|pour.?over|咖啡|☕/.test(said) ? "coffee" : /cook|wok|fry|stir|chef|kitchen|recipe|bake|炒|做饭|料理/.test(said) ? "wok" : guess;
    const E = (tag, a, p) => c.el(tag, a, p);
    const S = (p, d, col, w, a) => c.el("path", Object.assign({ d, fill: "none", stroke: col, "stroke-width": f(w), "stroke-linecap": "round", "stroke-linejoin": "round" }, a), p);
    const F = (p, d, col, a) => c.el("path", Object.assign({ d, fill: col }, a), p);
    const pastaC = mix(paper, c3, 0.45), cof = mix(warm, dk, 0.5);
    // a curl of steam: a lit stretch of line that keeps running upward
    const steam = (p, x, y, h, w, at) => { const a = h * 0.12, b = h / 6;
      const e = S(p, `M${f(x)} ${f(y)}q${f(a)} ${f(-b)} 0 ${f(-2 * b)}t0 ${f(-2 * b)}t0 ${f(-2 * b)}`, ink, w, { opacity: 0.8 });
      if (c.loop) { e.setAttribute("pathLength", 1); e.style.strokeDasharray = ".45 1.6";
        e.animate([{ strokeDashoffset: 0.46, opacity: 0 }, { opacity: 0.85, offset: 0.3 }, { strokeDashoffset: -1.02, opacity: 0 }], { duration: 2500 + (at % 700), delay: at, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
      else c.draw(e, 900, at);
      return e; };
    const flame = (p, x, base, h, col, i) => { const e = F(p, `M${f(x - 5)} ${f(base)}Q${f(x - 6)} ${f(base - h * 0.5)} ${f(x)} ${f(base - h)}Q${f(x + 6)} ${f(base - h * 0.5)} ${f(x + 5)} ${f(base)}Z`, col);
      e.style.transformBox = "fill-box"; e.style.transformOrigin = "50% 100%";
      if (c.loop) e.animate([{ transform: "scaleY(.65)" }, { transform: "scaleY(1.12)" }], { duration: 280 + i * 90, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      return e; };
  
    /* node: the dish alone on a disc */
    if (c.node) { const g = E("g");
      E("circle", { cx: 200, cy: 206, r: 176, fill: mix(bg, c1, 0.32) }, g);
      c.draw(E("circle", { cx: 200, cy: 206, r: 164, fill: "none", stroke: c3, "stroke-width": 3 }, g), 1200, 200);
      if (kind === "pizza") { E("circle", { cx: 200, cy: 206, r: 128, fill: pastaC }, g); E("circle", { cx: 200, cy: 206, r: 104, fill: warm }, g);
        c.draw(S(g, "M200 102V310M110 154L290 258M110 258L290 154", pastaC, 4), 900, 500);
        [[236, 150], [160, 170], [250, 222], [170, 256], [214, 270], [150, 214]].forEach(([x, y], i) => E("circle", { cx: x, cy: y, r: 11, fill: i % 3 ? paper : c2 }, g)); }
      else if (kind === "coffee") { E("ellipse", { cx: 200, cy: 318, rx: 120, ry: 16, fill: paper }, g);
        S(g, "M286 196q54 4 44 48q-8 30-52 26", c3, 14); F(g, "M112 170H288L268 296Q200 322 132 296Z", c3);
        E("ellipse", { cx: 200, cy: 170, rx: 88, ry: 16, fill: cof }, g);
        [160, 200, 240].forEach((x, i) => steam(g, x, 146, 90, 5, 500 + i * 300)); }
      else { F(g, "M84 200H316Q306 300 200 306Q94 300 84 200Z", c2);
        if (kind === "pasta") { F(g, "M100 200Q200 108 300 200Z", pastaC); c.draw(S(g, "M124 190q30-44 60-6q24-50 52 0q20-30 40 6M150 196q24-30 48 0q26-30 50 0", mix(pastaC, dk, 0.35), 4), 1000, 500); steam(g, 200, 130, 80, 5, 700); }
        else { S(g, "M90 206L28 186", ink, 12); [[130, 160, warm], [170, 120, c3], [214, 96, paper], [252, 128, c1], [282, 166, warm]].forEach(([x, y, col]) => E("circle", { cx: x, cy: y, r: 11, fill: col }, g)); }
        c.draw(S(g, "M76 200H324", ink, 6), 800, 300); }
      return; }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, ease = "cubic-bezier(.2,.8,.2,1)";
    const ch = H * (tall ? 0.3 : 0.27), cy = B - ch, s = Math.min(1.5, H * 0.36 / 130), ox = X(150), lw = 1.7 / s;
    const tf = `translate(${f(ox)} ${f(cy)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const back = E("g"), winG = E("g"), wallG = E("g"), figG = E("g"), counterG = E("g"), objG = E("g"), armG = E("g"), wordsG = E("g"), fx = E("g");
    E("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the wall: a band of tiles behind the counter */
    const th = H * 0.13; let td = `M${f(X0)} ${f(cy - th)}H${f(X1)}M${f(X0)} ${f(cy - th / 2)}H${f(X1)}`;
    for (let x = X0; x < X1; x += 28) td += `M${f(x)} ${f(cy - th)}v${f(th / 2)}M${f(x + 14)} ${f(cy - th / 2)}v${f(th / 2)}`;
    c.fade(S(back, td, mix(bg, ink, 0.16), 1), 900, 300);
  
    /* the window: sun or moon over the roofs (the pizza kitchen has its oven and chimney there instead) */
    if (kind !== "pizza") {
      const wx = X(314), hw = Math.min(112, H * 0.27) / 2, wt = T + H * 0.08, wb = T + H * 0.4, cid = c.uid + "fw";
      const wd = `M${f(wx - hw)} ${f(wb)}V${f(wt + hw)}A${f(hw)} ${f(hw)} 0 0 1 ${f(wx + hw)} ${f(wt + hw)}V${f(wb)}Z`;
      E("path", { d: wd }, E("clipPath", { id: cid }, E("defs", {}, winG)));
      const gl = E("g", { "clip-path": `url(#${cid})` }, winG), bx = wx - dir * hw * 0.3, by = wt + hw * 0.9, br = hw * 0.34;
      F(gl, wd, night ? mix(bg, c2, 0.28) : mix(bg, paper, light ? 0.7 : 0.24));
      if (night) { F(gl, `M${f(br * 0.3)} ${f(-br * 0.95)}A${f(br)} ${f(br)} 0 1 0 ${f(br * 0.3)} ${f(br * 0.95)}A${f(br * 1.22)} ${f(br * 1.22)} 0 0 1 ${f(br * 0.3)} ${f(-br * 0.95)}Z`, paper, { transform: `translate(${f(bx)} ${f(by)}) rotate(${-24 * dir}) scale(${dir} 1)` });
        [[0.5, 0.5], [0.2, 1.5], [0.62, 1.2], [-0.5, 1.75]].forEach(([q, v], i) => { const st = E("circle", { cx: f(wx + dir * q * hw), cy: f(wt + hw * v), r: 1.5, fill: paper }, gl);
          if (c.loop) st.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 1500 + i * 500, direction: "alternate", iterations: Infinity }); }); }
      else { E("circle", { cx: f(bx), cy: f(by), r: f(br), fill: warm }, gl);
        const ring = E("circle", { cx: f(bx), cy: f(by), r: f(br + 7), fill: "none", stroke: warm, "stroke-width": 1.8, "stroke-dasharray": "2 7", "stroke-linecap": "round" }, gl);
        ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
        if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 40000, iterations: Infinity });
        const cl = F(gl, `M${f(wx)} ${f(wt + hw * 1.5)}q5-9 12-3q7-9 14 0q8-4 10 3Z`, paper, { opacity: 0.85 });
        if (c.loop) cl.animate([{ transform: "translateX(-22px)" }, { transform: "translateX(18px)" }], { duration: 12000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      F(gl, `M${f(wx - hw)} ${f(wb)}V${f(wb - 22)}h14v-12h16v20h12v-26h18v14h14v-8h20v16H${f(wx + hw)}V${f(wb)}Z`, mix(bg, c1, 0.55));
      c.fade(gl, 800, 300);
      c.draw(S(winG, wd, c3, 2.4), 1300, 400);
      c.draw(S(winG, `M${f(wx)} ${f(wt)}V${f(wb)}M${f(wx - hw)} ${f(wt + hw + (wb - wt - hw) * 0.4)}H${f(wx + hw)}`, ink, 1.3, { opacity: 0.8 }), 900, 900);
      c.draw(S(winG, `M${f(wx - hw - 9)} ${f(wb + 4)}H${f(wx + hw + 9)}`, ink, 3), 600, 800);
      const own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
      if (own) { const ps = hw * 0.62; prop(c, winG, own, wx + dir * hw * 0.45, wb - ps / 2 - 2, ps, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2400, dur: 1200 }); }
    }
  
    /* the menu board (their dish chalked on it); with no words, a shelf of jars */
    const bxc = X(118), bw = 188, bh = H * (tall ? 0.17 : 0.2), byt = T + H * 0.06, boardC = mix(bg, c1, 0.2);
    if (w0) { const bd = E("rect", { x: f(bxc - bw / 2), y: f(byt), width: bw, height: f(bh), rx: 4, fill: boardC, stroke: c3, "stroke-width": 1.6 }, wallG); c.fade(bd, 700, 400);
      c.draw(S(wallG, `M${f(bxc - bw / 2 + 10)} ${f(byt + bh + 4)}H${f(bxc + bw / 2 - 10)}`, ink, 2.4), 700, 700);
      const id = c.uid + "fw0", cap = Math.min(tall ? 44 : 36, bh * 0.5), wy = byt + bh * (w1 ? 0.4 : 0.5);
      const echoG = E("g", {}, wordsG), mainG = E("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = E("text", { id, x: f(bxc), y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * (bw - 30) / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      c.fade(E("use", { href: "#" + id, fill: "none", stroke: c2, "stroke-width": 1.4, "stroke-linecap": "round", "stroke-linejoin": "round", transform: "translate(2.4 2.4)", opacity: 0.9 }, echoG), 900, 1900, 0.9);
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, delay: 1500, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 2500, fill: "both" }); }
      if (w1) { const l1 = label(c, wordsG, w1, bxc, byt + bh * 0.86, { size: 11, fill: ink, opacity: 0.95, delay: 2700, maxW: bw - 24 }); if (l1) l1.setAttribute("stroke", boardC); }
    } else { const sy = byt + bh * 0.8;
      [[-58, 30, c2], [-24, 20, warm], [8, 34, c3], [44, 24, c1]].forEach(([dx, h, col], i) => { const j = E("g", {}, wallG);
        E("rect", { x: f(bxc + dx), y: f(sy - 1.5 - h), width: 22, height: h, rx: 3, fill: col }, j); E("rect", { x: f(bxc + dx + 2), y: f(sy - 5.5 - h), width: 18, height: 4, fill: ink }, j); c.fade(j, 600, 700 + i * 150); });
      c.draw(S(wallG, `M${f(bxc - 84)} ${f(sy)}H${f(bxc + 84)}`, ink, 3), 800, 400);
      c.draw(S(wallG, `M${f(bxc - 62)} ${f(sy)}v9M${f(bxc + 62)} ${f(sy)}v9`, ink, 2), 400, 900); }
  
    /* the cook behind the counter: flat shirt, apron, head; the arms come later, in front of the things */
    const bodyC = [c1, c2, c3][tint], apronC = tint === 2 ? c1 : c3, armC = mix(bodyC, dk, 0.2), hairC = mix(tint === 1 ? c1 : c2, light ? c.fg : bg, 0.45);
    const fig = E("g", {}, E("g", { transform: tf }, figG));
    F(fig, "M-30 16V-62Q-30 -83 -10 -84H10Q30 -83 30 -62V16Z", bodyC);
    F(fig, "M-6 -94H6V-82Q0 -78 -6 -82Z", paper);
    S(fig, "M-12 -82L-15 -52M12 -82L15 -52", apronC, 3);
    F(fig, "M-17 -54H17L21 16H-21Z", apronC);
    S(fig, "M-9 -30H9V-16H-9Z", mix(apronC, dk, 0.3), lw);
    const head = E("g", {}, fig);
    if (hair === 2) F(head, "M-17 -112C-23 -96 -21 -84 -17 -76H17C21 -84 23 -96 17 -112Z", hairC);
    E("circle", { cx: 0, cy: -108, r: 16, fill: paper }, head);
    F(head, "M-16.5 -108C-19 -129 16 -133 16.5 -110C9 -117 -2 -121 -16.5 -108Z", hairC);
    if (hair === 1) E("circle", { cx: 0, cy: -129, r: 6.5, fill: hairC }, head);
    const eyes = E("g", { fill: dk }, head); E("circle", { cx: -1, cy: -106, r: 1.6 }, eyes); E("circle", { cx: 10, cy: -106, r: 1.6 }, eyes);
    S(head, "M2 -99q4 3.2 8 0", dk, lw);
    eyes.style.transformBox = "fill-box"; eyes.style.transformOrigin = "center";
    if (c.loop) { eyes.animate([{ transform: "scaleY(1)", offset: 0 }, { transform: "scaleY(1)", offset: 0.92 }, { transform: "scaleY(.1)", offset: 0.96 }, { transform: "scaleY(1)", offset: 1 }], { duration: 4300, delay: 1800, iterations: Infinity });
      head.animate([{ transform: "translateY(0px)" }, { transform: "translateY(1.4px)" }], { duration: 1300, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    c.fade(fig, 700, 500);
  
    /* the counter */
    const counterC = mix(bg, c1, 0.3), topC = mix(counterC, paper, light ? 0.55 : 0.22), cg = E("g", {}, counterG);
    E("rect", { x: f(X0), y: f(cy), width: f(X1 - X0), height: f(ch + 8), fill: counterC }, cg);
    E("rect", { x: f(X0), y: f(cy), width: f(X1 - X0), height: 9, fill: topC }, cg);
    let cd = ""; for (let x = -196; x < X1; x += 88) if (x > X0) cd += `M${f(x)} ${f(cy + 20)}V${f(B + 6)}M${f(x + 34)} ${f(cy + 32)}h20`;
    S(cg, cd, mix(counterC, ink, 0.22), 1.2);
    S(cg, `M${f(X0)} ${f(cy)}H${f(X1)}`, c3, 1.6);
    if (!c.still) cg.animate([{ transform: `translateY(${f(ch + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* arms: a thick line from the shoulder, bent at the elbow, a round hand */
    const O = E("g", {}, E("g", { transform: tf }, objG)), AG = E("g", {}, E("g", { transform: tf }, armG)), movers = [];
    const mkArm = (sx) => { const sg = sx < 0 ? -1 : 1, p = S(AG, "M0 0", armC, 10), h = E("circle", { r: 6.2, fill: paper, stroke: dk, "stroke-width": f(lw * 0.6) }, AG);
      return (hx, hy) => { const up = hy < -70, ex = (sx + hx) / 2 + sg * (up ? 16 : 6), ey = (hy - 70) / 2 + (up ? 6 : 12);
        p.setAttribute("d", `M${sx} -70Q${f(ex)} ${f(ey)} ${f(hx)} ${f(hy)}`); h.setAttribute("cx", f(hx)); h.setAttribute("cy", f(hy)); }; };
    const armL = mkArm(-24), armR = mkArm(24);
    armL(-36, -3);
    const cup = (x, col) => { E("ellipse", { cx: x, cy: 4.5, rx: 16, ry: 2.6, fill: paper }, O); S(O, `M${x + 10} -12q8 1 6 7q-2 4-7 3`, col, 2.4);
      F(O, `M${x - 10} -17H${x + 10}L${x + 8} 1Q${x} 5 ${x - 8} 1Z`, col); E("ellipse", { cx: x, cy: -17, rx: 10, ry: 2.4, fill: cof }, O); steam(O, x, -22, 32, 1.6 / s, 2600 + x * 3); };
  
    if (kind === "coffee") {
      /* pour-over: a gooseneck kettle circling over the dripper, coffee dripping into the server, two cups for the chat */
      const glass = "M84 -30H112L116 0Q116 5 110 5H86Q80 5 80 0Z";
      F(O, glass, mix(bg, paper, light ? 0.8 : 0.3));
      const lvl = F(O, "M82 -14H114L116 0Q116 5 110 5H86Q80 5 80 0Z", cof);
      lvl.style.transformBox = "fill-box"; lvl.style.transformOrigin = "50% 100%";
      if (c.loop) lvl.animate([{ transform: "scaleY(.3)" }, { transform: "scaleY(1)" }], { duration: 9000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      const drip = E("circle", { cx: 98, cy: -30, r: 1.7, fill: cof }, O);
      if (c.loop) drip.animate([{ transform: "translateY(0px)", opacity: 1 }, { transform: "translateY(15px)", opacity: 0.2 }], { duration: 700, iterations: Infinity, easing: "ease-in" });
      c.draw(S(O, glass, ink, lw), 900, 1300);
      F(O, "M72 -62H124L108 -34H88Z", c2); S(O, "M70 -62H126", paper, 3); S(O, "M84 -33H112", ink, 2.4);
      steam(O, 118, -66, 40, 1.6 / s, 2300);
      const stream = S(O, "M98 -83V-61", c2, 1.8, { "stroke-dasharray": "5 3" });
      if (c.loop) stream.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -8 }], { duration: 380, iterations: Infinity });
      const K = E("g", {}, O);
      S(K, "M17 8C32 7 26 -12 40 -14", warm, 3.4); S(K, "M-20 -9C-36 -10 -36 11 -23 10", ink, 3);
      F(K, "M-18 -14H14L19 14H-23Z", warm); S(K, "M-18 -14H14", ink, 2); E("circle", { cx: -2, cy: -17, r: 2.6, fill: ink }, K);
      cup(132, c1); cup(-58, bodyC === c2 ? c3 : c2);
      movers.push((t) => { const dx = Math.cos(t / 700) * 6, dy = Math.sin(t / 700) * 2;
        K.setAttribute("transform", `translate(${f(56 + dx)} ${f(-83 + dy)}) rotate(18)`); stream.setAttribute("d", `M${f(98 + dx)} ${f(-83.5 + dy)}V-61`); armR(27 + dx, -91 + dy); });
    } else if (kind === "pasta") {
      /* the pot on its burner, strands lifted on a fork and swaying; cheese, an egg, and a plate already twirled */
      F(O, "M46 0H104V6H46Z", mix(counterC, dk, 0.5));
      F(O, "M48 -36H102V-4Q102 0 98 0H52Q48 0 48 -4Z", c2); S(O, "M48 -14H102", mix(c2, dk, 0.25), 2); S(O, "M48 -28h-8M102 -28h8", ink, 3);
      c.draw(S(O, "M44 -36H106", ink, 3), 700, 1300);
      steam(O, 56, -40, 44, 1.7 / s, 2200); steam(O, 94, -40, 50, 1.7 / s, 2900);
      const strands = [0, 1, 2, 3, 4, 5].map((i) => S(O, "M0 0", i % 2 ? pastaC : mix(pastaC, warm, 0.22), 2.2)), fork = S(O, "M0 0", ink, 2.2);
      F(O, "M118 4V-14L146 4Z", pastaC); S(O, "M118 4V-14L146 4Z", ink, lw); E("circle", { cx: 124, cy: -3, r: 1.8, fill: mix(pastaC, dk, 0.3) }, O);
      E("ellipse", { cx: 152, cy: -2, rx: 5, ry: 6.5, fill: paper, stroke: dk, "stroke-width": f(lw * 0.6) }, O);
      E("ellipse", { cx: -64, cy: 3, rx: 24, ry: 4.5, fill: paper }, O); F(O, "M-78 2q4-15 14-13q10-2 14 13Z", pastaC);
      S(O, "M-74 -3q8-8 16 0M-70 1q8-8 14 0", mix(pastaC, dk, 0.3), lw); E("rect", { x: -67, y: -9, width: 4, height: 3, fill: warm }, O); E("rect", { x: -60, y: -5, width: 4, height: 3, fill: warm }, O);
      movers.push((t) => { const hy = -92 + Math.sin(t / 900) * 8, fy = hy + 16;
        fork.setAttribute("d", `M62 ${f(hy)}L74 ${f(fy)}`); armR(62, hy);
        strands.forEach((p, i) => { const x0 = 74 + (i - 2.5) * 1.2, xe = 74 + (i - 2.5) * 5, a = Math.sin(t / 420 + i * 1.3) * 7, l = -35 - fy;
          p.setAttribute("d", `M${f(x0)} ${f(fy)}C${f(x0 + a)} ${f(fy + l * 0.33)} ${f(xe - a)} ${f(fy + l * 0.66)} ${f(xe)} -35`); }); });
    } else if (kind === "pizza") {
      /* the wood oven with its chimney and fire; dough spinning up from both hands; one pizza done on the counter */
      const ovenC = mix(bg, c1, 0.5);
      F(O, "M122 -70H142V-900H122Z", ovenC); F(O, "M92 6V-40A40 42 0 0 1 172 -40V6Z", ovenC);
      F(O, "M112 6V-20A20 20 0 0 1 152 -20V6Z", mix(ovenC, "#000000", 0.6));
      [[122, 13, warm], [132, 19, c3], [142, 12, warm]].forEach(([x, h, col], i) => flame(O, x, 5, h, col, i));
      S(O, "M109 6V-20A23 23 0 0 1 155 -20V6", c3, 3.2, { "stroke-dasharray": "7 2.5", "stroke-linecap": "butt" });
      S(O, "M-96 5H-32", ink, 2.4); E("ellipse", { cx: -64, cy: 1, rx: 26, ry: 6.5, fill: pastaC }, O); E("ellipse", { cx: -64, cy: 1, rx: 21.5, ry: 4.8, fill: warm }, O);
      [[-74, 0, paper], [-60, -1.5, paper], [-52, 2, paper], [-67, 3, c2], [-57, 1.5, c2]].forEach(([x, y, col]) => E("ellipse", { cx: x, cy: y, rx: 3, ry: 1.3, fill: col }, O));
      E("circle", { cx: 58, cy: -2, r: 6, fill: warm }, O); E("circle", { cx: 71, cy: -1, r: 5.2, fill: warm }, O); S(O, "M58 -8l2-4M71 -6l2-3", c2, 1.6);
      const dough = E("ellipse", { cx: 0, fill: pastaC, stroke: dk, "stroke-width": f(lw * 0.6) }, O);
      movers.push((t) => { const a = Math.abs(Math.sin(t / 520));
        dough.setAttribute("cy", f(-136 - a * 22)); dough.setAttribute("rx", f(26 + a * 3)); dough.setAttribute("ry", f(3 + 4.5 * Math.abs(Math.cos(t / 300))));
        armL(-23, -122 - (1 - a) * 4); armR(23, -122 - (1 - a) * 4); });
    } else {
      /* the wok over the flame, food flying in an arc with every flick; a board of cut things, a bowl of rice */
      F(O, "M50 -2H96V6H50Z", mix(counterC, dk, 0.5));
      [[62, 12, warm], [73, 16, c3], [84, 11, warm]].forEach(([x, h, col], i) => flame(O, x, -2, h, col, i));
      const wok = E("g", {}, O); S(wok, "M42 -40L22 -46", ink, 4); F(wok, "M42 -40Q73 -4 104 -40Z", mix(c2, dk, 0.45)); S(wok, "M40 -40H106", ink, 2.4);
      const bits = [warm, c3, paper, c1, warm, paper, c3].map((col, i) => E(i % 2 ? "circle" : "rect", i % 2 ? { r: 2.7, fill: col } : { x: -2.5, y: -2.5, width: 5, height: 5, rx: 1, fill: col }, O));
      steam(O, 98, -48, 42, 1.7 / s, 2400);
      F(O, "M118 -12H150Q148 4 134 5Q120 4 118 -12Z", c3); F(O, "M120 -12Q134 -25 148 -12Z", paper); S(O, "M126 -22L156 -30M128 -19L158 -25", ink, 1.6); steam(O, 134, -28, 30, 1.6 / s, 3100);
      F(O, "M-92 2H-44V6H-92Z", mix(counterC, paper, 0.4)); E("circle", { cx: -80, cy: -3, r: 5, fill: warm }, O); E("circle", { cx: -68, cy: -2, r: 4, fill: c2 }, O); S(O, "M-60 0l12-3M-58 2l12-2", c2, 2);
      movers.push((t) => { wok.setAttribute("transform", `rotate(${f(Math.sin(t / 330) * 5)} 24 -46)`); armR(24, -46);
        bits.forEach((b, i) => { const u = (t / 900 + i / 7) % 1; b.setAttribute("transform", `translate(${f(54 + 40 * u)} ${f(-43 - Math.sin(Math.PI * u) * (24 + (i % 3) * 9))}) rotate(${f(t / 3 + i * 50)})`); }); });
    }
    c.fade(O, 700, 1000); c.fade(AG, 600, 1200);
    c.frame((t) => movers.forEach((m) => m(t)), 30);
  
    /* light in the air; a small ring off the work now and then */
    sparkle(c, fx, X(226 + sp[0][0] * 22), T + H * (0.1 + sp[0][1] * 0.08), sp[0][2], c3);
    sparkle(c, fx, X(230 + sp[1][0] * 18), T + H * (0.24 + sp[1][1] * 0.06), sp[1][2], ink);
    sparkle(c, fx, X(380 + sp[2][0] * 10), T + H * (0.46 + sp[2][1] * 0.08), sp[2][2], c2);
    const px = ox + dir * s * (kind === "pizza" ? 0 : kind === "coffee" ? 98 : 73), py = cy + s * (kind === "pizza" ? -150 : -52);
    c.after(2800, () => c.every(2600, () => { const r0 = E("circle", { cx: f(px), cy: f(py), r: 3, fill: "none", stroke: c3, "stroke-width": 1.5 }, fx);
      r0.animate([{ r: 3, opacity: 0.85 }, { r: 26 * s, opacity: 0 }], { duration: 1200, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }));
  
    /* a last line of theirs on the counter front */
    if (w2) { const t2 = label(c, wordsG, w2, X(286), Math.min(B - (c.card ? 26 : 14), cy + ch * 0.6), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 200 }); if (t2) t2.setAttribute("stroke", counterC); }
  };

  // pets — an evening at home on the rug, all in running lines: a person stroking their cat or dog under an arched window, the pet's name writing itself on the wall, a toy, a bowl and paw prints on the floor
  TEMPLATES.pets = (c) => {
    const [c1, c2, c3] = c.pal, ink = c.fg, hi = c.accent;
    // cat or dog: their own words and things decide; otherwise the seed does
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const sayDog = /\b(dogs?|pupp(y|ies)|doggo|perros?|chien|hund)\b|狗|犬/.test(said), sayCat = /\b(cats?|kitt(y|en|ens)|gat[oa]s?|neko|pisic\w*)\b|猫|貓/.test(said);
    const flip = c.rnd(0, 1) < 0.5, coin = c.rnd(0, 1) < 0.4, dog = sayDog === sayCat ? coin : sayDog, day = c.rnd(0, 1) < 0.4, hair = c.int(0, 2), coat = c.int(0, 2);
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, P = (p) => f(p[0]) + " " + f(p[1]);
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const ell = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
    const heartD = (x, y, r) => `M${f(x)} ${f(y + r)}C${f(x - 2 * r)} ${f(y - 0.3 * r)} ${f(x - 0.9 * r)} ${f(y - 1.7 * r)} ${f(x)} ${f(y - 0.5 * r)}C${f(x + 0.9 * r)} ${f(y - 1.7 * r)} ${f(x + 2 * r)} ${f(y - 0.3 * r)} ${f(x)} ${f(y + r)}Z`;
    const starP = (x, y, r) => `M${f(x)} ${f(y - r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + r)}Q${f(x)} ${f(y)} ${f(x - r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - r)}Z`;
    // a four-point star in outline, twinkling
    const spark = (parent, x, y, r, col) => {
      const s = S(parent, starP(x, y, r), { stroke: col, "stroke-width": 1.2 });
      s.style.transformBox = "fill-box"; s.style.transformOrigin = "center";
      if (c.loop) s.animate([{ opacity: 0.25, transform: "scale(.5) rotate(0deg)" }, { opacity: 1, transform: "scale(1) rotate(45deg)" }, { opacity: 0.25, transform: "scale(.5) rotate(90deg)" }], { duration: c.rnd(2600, 4200), delay: -c.rnd(0, 3000), iterations: Infinity, easing: "ease-in-out" });
      return s;
    };
  
    // one solid line: drawn on, then kept alive — offset colour copies draw and undraw in a loop (loader), a lit segment may run along it
    const L = (parent, d, o) => {
      o = o || {};
      const w = o.w || 2, at = o.at || 0, dur = o.dur || 1100, sp = o.sp == null ? w * 1.4 : o.sp;
      const cols = o.echo === 0 ? [] : (o.cols || [c2, c3]).slice(0, o.echo || 2);
      cols.forEach((col, i) => {
        const p = S(parent, d, { stroke: col, "stroke-width": f(w * 0.85), opacity: 0.9, transform: i ? `translate(${f(sp)} ${f(-sp * 0.7)})` : `translate(${f(-sp * 0.85)} ${f(sp * 0.85)})` });
        if (c.loop) { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2";
          p.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: (o.period || 6200) * (i ? 1.28 : 1), delay: at + 260 + i * 420, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
        else c.draw(p, dur, at + 120 * (i + 1));
      });
      const m = S(parent, d, { stroke: o.col || ink, "stroke-width": f(w) });
      if (o.opacity != null) m.setAttribute("opacity", o.opacity);
      c.draw(m, dur, at);
      if (o.run && c.loop) { const r = S(parent, d, { stroke: o.run === true ? hi : o.run, "stroke-width": f(w * 1.25), pathLength: 1 });
        r.style.strokeDasharray = ".1 .9";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.runDur || 4600, delay: at + dur, iterations: Infinity });
        c.fade(r, 500, at + dur); }
      return m;
    };
    const paw = (parent, x, y, q, ang, col) => S(parent, ell(0, 2.2, 4.2, 3.3) + ell(-4.4, -2.8, 1.7, 2) + ell(0, -4.8, 1.7, 2) + ell(4.4, -2.8, 1.7, 2), { stroke: col, "stroke-width": f(1.3 / q), transform: `translate(${f(x)} ${f(y)}) rotate(${f(ang)}) scale(${q.toFixed(3)})` });
  
    /* the pet, sitting, facing us, in line: tail, body, head; returns the top of its head (where the hand goes) */
    const drawPet = (parent, x, y, size, at, d, lw) => {
      const k = size / 100, w = lw / k, g = c.el("g", { transform: `translate(${f(x)} ${f(y)}) scale(${(d * k).toFixed(3)} ${k.toFixed(3)}) translate(-50 -98)` }, parent);
      const tail = c.el("g", {}, g), body = c.el("g", {}, g), head = c.el("g", {}, g), pc = [c2, c3];
      const td = dog ? "M76 90C90 88 98 76 94 61" : "M78 92C99 94 107 76 98 63C94 56 86 60 90 68";
      L(tail, td, { w: w * 1.15, col: coat === 2 ? c3 : c1, cols: [c2], at, dur: 900, period: 4800 });
      tail.style.transformBox = "fill-box"; tail.style.transformOrigin = "0% 100%";
      if (c.loop) tail.animate([{ transform: "rotate(-7deg)" }, { transform: "rotate(9deg)" }], { duration: dog ? 420 : 1900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      const face = c.el("g", {}), eyes = c.el("g", {}, face), thin = (par, dd, col, q, t) => c.draw(S(par, dd, { stroke: col, "stroke-width": f(w * (q || 0.8)) }), 700, t);
      if (dog) {
        L(body, "M36 50C23 60 19 82 21 98Q50 102 79 98C81 82 77 60 64 50", { w, col: c1, cols: pc, at: at + 150, run: true, runDur: 5200 });
        if (coat === 1) thin(body, ell(31, 78, 5, 6) + ell(68, 70, 4, 5), c3, 0.8, at + 600);
        thin(body, "M42 98V73M58 98V73", c1, 0.9, at + 500);
        thin(body, "M34 56Q50 67 66 56", hi, 1.3, at + 700);
        thin(body, ell(50, 66, 3.2, 3.2), hi, 0.8, at + 1000);
        L(head, "M32 38C28 24 37 11 50 11C63 11 72 24 68 38C66 49 58 54 50 54C42 54 34 49 32 38Z", { w, col: c1, cols: pc, at: at + 450, period: 5400, run: ink, runDur: 3800 });
        if (coat === 0) thin(head, ell(57.5, 29, 7, 7.5), c3, 0.8, at + 800);
        L(head, "M36 17C22 12 13 28 19 46C23 52 31 47 33 37", { w, col: c1, cols: [c3], at: at + 600, period: 4400 });
        L(head, "M64 17C78 12 87 28 81 46C77 52 69 47 67 37", { w, col: c1, cols: [c2], at: at + 680, period: 5000 });
        head.appendChild(face);
        S(face, ell(50, 43.5, 10.5, 8), { stroke: c1, "stroke-width": f(w * 0.6), opacity: 0.6 });
        S(eyes, ell(42.5, 29, 2, 2.2) + ell(57.5, 29, 2, 2.2), { stroke: ink, "stroke-width": f(w * 0.95) });
        const tongue = S(face, "M47 47.6q3 9 6 0", { stroke: hi, "stroke-width": f(w * 0.9) });
        tongue.style.transformBox = "fill-box"; tongue.style.transformOrigin = "50% 0%";
        if (c.loop) tongue.animate([{ transform: "scaleY(.55)" }, { transform: "scaleY(1)" }], { duration: 300, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
        S(face, ell(50, 39, 3.4, 2.3), { stroke: ink, "stroke-width": f(w * 0.9) });
        S(face, "M50 42v3.2q-4 4.5-7.5.5M50 45.2q4 4.5 7.5.5", { stroke: ink, "stroke-width": f(w * 0.85) });
      } else {
        L(body, "M30 46C20 56 16 80 20 98Q50 102 80 98C84 80 80 56 70 46", { w, col: c1, cols: pc, at: at + 150, run: true, runDur: 5200 });
        if (coat === 1) thin(body, "M38 53Q50 80 62 53", c3, 0.9, at + 600);
        if (coat === 0) thin(body, "M21 68q7 0 10 4M19.5 79q7 0 10 4M79 68q-7 0-10 4M80.5 79q-7 0-10 4", c3, 1.1, at + 700);
        thin(body, "M43 98C41 88 43 80 45 73M57 98C59 88 57 80 55 73", c1, 0.9, at + 500);
        L(head, "M30 44C23 36 24 24 26 7L42 19Q50 16 58 19L74 7C76 24 77 36 70 44Q50 56 30 44Z", { w, col: c1, cols: pc, at: at + 450, period: 5400, run: ink, runDur: 3800 });
        if (coat === 0) thin(head, "M45.5 20v6M50 19v7.5M54.5 20v6", c3, 1.1, at + 900);
        if (coat === 2) thin(head, "M28.5 12L29 22L36 17M71.5 12L71 22L64 17", c3, 0.9, at + 800);
        head.appendChild(face);
        S(eyes, ell(41, 32, 2, 2.3) + ell(59, 32, 2, 2.3), { stroke: ink, "stroke-width": f(w * 0.95) });
        S(face, "M47.4 37.6h5.2l-2.6 2.8Z", { stroke: hi, "stroke-width": f(w * 0.8) });
        S(face, "M50 40.6q-3 4-6.5 1M50 40.6q3 4 6.5 1M33 38l-13-2.5M33 41.5l-13 2M67 38l13-2.5M67 41.5l13 2", { stroke: ink, "stroke-width": f(w * 0.75) });
      }
      c.fade(face, 500, at + 1000);
      eyes.style.transformBox = "fill-box"; eyes.style.transformOrigin = "center";
      if (c.loop) { eyes.animate([{ transform: "scaleY(1)", offset: 0 }, { transform: "scaleY(1)", offset: 0.92 }, { transform: "scaleY(.1)", offset: 0.96 }, { transform: "scaleY(1)", offset: 1 }], { duration: 4200, delay: at + 1500, iterations: Infinity });
        head.animate([{ transform: "translateY(0px)" }, { transform: "translateY(1.6px)" }], { duration: 1400, delay: 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      return [x + d * ((dog ? 39 : 40) - 50) * k, y + ((dog ? 12.5 : 17.5) - 98) * k];
    };
  
    /* node: the pet alone on its rug, a small line emblem */
    if (c.node) { const g = c.el("g");
      L(g, ell(200, 322, 158, 36), { w: 4, col: c2, cols: [c3], at: 0 });
      const hp = drawPet(g, 196, 336, 286, 150, dir, 4);
      c.draw(S(g, heartD(hp[0] - dir * 96, hp[1] + 4, 13), { stroke: hi, "stroke-width": 4 }), 700, 1300);
      return; }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const fh = Math.min(190, H * (c.card ? 0.3 : 0.27)), gy = B - fh, base = gy + fh * 0.56, ph = Math.min(215, H * 0.44), petS = Math.min(172, H * 0.36);
    const defs = c.el("defs"), wallG = c.el("g"), winG = c.el("g"), floorG = c.el("g"), nameG = c.el("g"), figG = c.el("g"), fxG = c.el("g");
  
    /* comet streaks arcing over the pair, a few sparkles */
    [[c2, 0.24, 0.06, 0.5], [c3, 0.6, 0.16, 0.16], [hi, 0.42, 0.3, 0.74]].forEach(([col, a, b, e], i) => {
      const p = S(wallG, `M${f(X(-30))} ${f(T + H * a)}Q${f(X(190 + i * 30))} ${f(T + H * b - 60)} ${f(X(430))} ${f(T + H * e)}`, { stroke: col, "stroke-width": 2.2 - i * 0.3, pathLength: 1, opacity: 0.85 });
      if (c.loop) { p.style.strokeDasharray = ".16 1.5"; p.animate([{ strokeDashoffset: 0.17 }, { strokeDashoffset: -1.02 }], { duration: 3400 + i * 900, delay: 1800 + i * 1300, iterations: Infinity, fill: "backwards", easing: "cubic-bezier(.4,0,.3,1)" }); }
      else { p.style.strokeDasharray = ".2 2"; p.style.strokeDashoffset = -(0.22 + 0.22 * i); }
    });
  
    /* the window: sun or moon, clouds going by, roofs; their own thing on the sill */
    const ww = tall ? 136 : Math.min(124, H * 0.3), hw = ww / 2, wx = X(304), wt = T + H * 0.06, sill = T + H * (tall ? 0.42 : 0.46);
    const wd = `M${f(wx - hw)} ${f(sill)}V${f(wt + hw)}A${f(hw)} ${f(hw)} 0 0 1 ${f(wx + hw)} ${f(wt + hw)}V${f(sill)}Z`, cid = c.uid + "pc";
    c.el("path", { d: wd, fill: "none" }, c.el("clipPath", { id: cid }, defs));
    const glass = c.el("g", { "clip-path": `url(#${cid})` }, winG);
    const bx = wx - dir * hw * 0.3, byy = wt + hw * 0.95, br = hw * 0.3;
    if (day) { c.draw(S(glass, ell(bx, byy, br, br), { stroke: hi, "stroke-width": 2 }), 900, 900);
      const ring = c.el("circle", { cx: f(bx), cy: f(byy), r: f(br + 7), fill: "none", stroke: hi, "stroke-width": 1.8, "stroke-dasharray": "2 7", "stroke-linecap": "round" }, glass);
      ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center"; c.fade(ring, 700, 1300);
      if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 40000, iterations: Infinity }); }
    else { c.draw(S(glass, `M${f(br * 0.3)} ${f(-br * 0.95)}A${f(br)} ${f(br)} 0 1 0 ${f(br * 0.3)} ${f(br * 0.95)}A${f(br * 1.22)} ${f(br * 1.22)} 0 0 1 ${f(br * 0.3)} ${f(-br * 0.95)}Z`, { stroke: ink, "stroke-width": 1.8, transform: `translate(${f(bx)} ${f(byy)}) rotate(${-24 * dir}) scale(${dir} 1)` }), 900, 900);
      for (let i = 0; i < 7; i++) { const sx = wx + c.rnd(-0.8, 0.8) * hw, sy = c.rnd(wt + hw * 0.4, sill - 44), r = c.rnd(1.6, 2.8);
        const s = S(glass, `M${f(sx - r)} ${f(sy)}h${f(2 * r)}M${f(sx)} ${f(sy - r)}v${f(2 * r)}`, { stroke: ink, "stroke-width": 0.9, opacity: 0.8 });
        if (c.loop) s.animate([{ opacity: 0.15 }, { opacity: 0.95 }], { duration: c.rnd(1500, 3000), delay: -c.rnd(0, 3000), direction: "alternate", iterations: Infinity }); } }
    const cloud = (x, y, l) => `M${f(x)} ${f(y)}q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 3)} ${f(l / 3)} 0q${f(l / 6)} ${f(-l / 4)} ${f(l / 3)} 0h${f(-l)}`;
    [[-0.5, 1.6, 0.9, c2], [0.1, 1.84, 0.7, c3]].forEach(([q, v, wq, col], i) => { const e = S(glass, cloud(wx + q * hw, wt + hw * v, hw * wq), { stroke: col, "stroke-width": 1.5 });
      c.draw(e, 900, 1100 + i * 250);
      if (c.loop) e.animate([{ transform: `translateX(${-16 * dir}px)` }, { transform: `translateX(${18 * dir}px)` }], { duration: 9000 + i * 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    L(glass, `M${f(wx - hw)} ${f(sill - 16)}Q${f(wx - hw / 2)} ${f(sill - 34)} ${f(wx)} ${f(sill - 15)}T${f(wx + hw)} ${f(sill - 22)}`, { w: 1.5, col: ink, cols: [c1], at: 1000, opacity: 0.8, period: 7000 });
    const own = c.props.find((id) => !/^(knot|cat|dog|figure)$/.test(id));
    if (own) { const ps = hw * 0.62; prop(c, winG, own, wx + dir * hw * 0.48, sill - ps / 2 - 3, ps, { colors: [ink, c3, c1], echo: 2, shimmer: true, width: 1.8, delay: 1500, dur: 1400 }); }
    L(winG, wd, { w: 2.4, at: 200, dur: 1300, cols: [c3, c2], sp: 3, run: true, runDur: 6400, period: 7400 });
    c.draw(S(winG, `M${f(wx)} ${f(wt)}V${f(sill)}M${f(wx - hw)} ${f(wt + hw + (sill - wt - hw) * 0.42)}H${f(wx + hw)}`, { stroke: ink, "stroke-width": 1.4, opacity: 0.8 }), 900, 900);
    L(winG, `M${f(wx - hw - 10)} ${f(sill + 5)}H${f(wx + hw + 10)}`, { w: 2.4, at: 700, dur: 600, cols: [c2], period: 5200 });
    spark(wallG, X(216), T + H * 0.09, 6, ink); spark(wallG, X(212), sill - 6, 4, c3); spark(wallG, X(30), T + H * 0.36, 5, c2);
  
    /* the floor: one line, fine wavy boards breathing under it, and the rug */
    L(floorG, `M${f(X0)} ${f(gy)}H${f(X1)}`, { w: 1.6, at: 300, dur: 1200, cols: [c1], sp: 2.4, opacity: 0.75, period: 8200 });
    for (let i = 0; i < 5; i++) { let d = `M${f(X0 - 40)} ${f(gy + fh * (0.14 + i * 0.2))}q10 ${i % 2 ? 4 : -4} 20 0`; const n = Math.ceil((X1 - X0 + 80) / 20);
      for (let j = 1; j < n; j++) d += "t20 0";
      const wv = S(floorG, d, { stroke: [c1, c2, c3][i % 3], "stroke-width": 1, opacity: 0.32 }); c.draw(wv, 1400, 400 + i * 120);
      if (c.loop) wv.animate([{ transform: "translate(-18px,-1.5px)" }, { transform: "translate(18px,1.5px)" }], { duration: 5200 + i * 700, delay: -i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    const rcx = X(204), rcy = base + fh * 0.04, rrx = 162, rry = fh * 0.34, rug = c.el("g", {}, floorG);
    L(rug, ell(rcx, rcy, rrx, rry), { w: 2.2, col: c1, cols: [c3, c2], sp: 3.4, at: 600, dur: 1300, run: ink, runDur: 7000, period: 7800 });
    const dots = S(rug, ell(rcx, rcy, rrx * 0.9, rry * 0.82), { stroke: ink, "stroke-width": 2, "stroke-dasharray": "1 7", opacity: 0.85 });
    c.fade(dots, 700, 1300, 0.85); if (c.loop) dots.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -64 }], { duration: 9000, iterations: Infinity });
    c.draw(S(rug, ell(rcx, rcy, rrx * 0.8, rry * 0.68), { stroke: c2, "stroke-width": 1, opacity: 0.6 }), 1200, 1000);
  
    /* the name on the wall (words[0]): ONE stroked script text that writes itself and unwrites, letter by letter, in a loop;
       its two offset colour lines come from a filter (no stacked copies); a second line under it (words[2]); no words: a framed paw print */
    const nx = X(108), ny = T + H * (tall ? 0.14 : 0.17), cap = tall ? 54 : Math.min(44, H * 0.11);
    const place = (t, x, y) => { if (t) { t.setAttribute("x", f(Math.min(Math.max(x, 8 + t._hw), 392 - t._hw))); t.setAttribute("y", f(y)); } };
    if (c.words[0]) { const word = String(c.words[0]), fid = c.uid + "pn";
      const fl = c.el("filter", { id: fid, x: "-15%", y: "-40%", width: "130%", height: "180%", "color-interpolation-filters": "sRGB" }, defs);
      [[c2, 2.6, 2.6, "a"], [c3, -2.2, 1.6, "b"]].forEach(([col, dx, dy, r]) => { c.el("feFlood", { "flood-color": col, result: r + "f" }, fl);
        c.el("feComposite", { in: r + "f", in2: "SourceAlpha", operator: "in", result: r + "c" }, fl); c.el("feOffset", { in: r + "c", dx, dy, result: r }, fl); });
      const mg = c.el("feMerge", {}, fl); c.el("feMergeNode", { in: "a" }, mg); c.el("feMergeNode", { in: "b" }, mg); c.el("feMergeNode", { in: "SourceGraphic" }, mg);
      const t = c.el("text", { "font-family": SCRIPT, "font-size": 100, "text-anchor": "middle", "dominant-baseline": "middle", x: f(nx), y: f(ny), fill: "none", stroke: ink, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", filter: `url(#${fid})` }, nameG);
      const parts = []; for (const ch of word) { if (ch === " " && parts.length) parts[parts.length - 1] += ch; else parts.push(ch); }
      const spans = parts.map((s) => { const sp = c.el("tspan", {}, t); sp.textContent = s; return sp; });
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = word.length * 44;
      const size = Math.min(cap, 100 * 172 / len), dash = Math.round(size * 9), n = spans.length, step = Math.min(120, 1500 / n);
      t.setAttribute("font-size", f(size));
      if (c.loop) spans.forEach((sp, i) => { sp.style.strokeDasharray = dash;
        sp.animate([{ strokeDashoffset: dash, offset: 0 }, { strokeDashoffset: 0, offset: 0.13 }, { strokeDashoffset: 0, offset: 0.78 }, { strokeDashoffset: -dash, offset: 0.9 }, { strokeDashoffset: -dash, offset: 1 }], { duration: 9400, delay: 1700 + i * step, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); });
      c.draw(S(nameG, heartD(X(206), ny + cap * 0.1, 4.5), { stroke: hi, "stroke-width": 1.5 }), 600, 3400);
      place(label(c, nameG, c.words[2], nx, 0, { size: 11, delay: 3500, opacity: 0.95, maxW: 170 }), nx, ny + cap * 0.6 + 18); }
    else { const fw = tall ? 92 : H * 0.19, fy = ny + 8;
      c.draw(S(nameG, `M${f(nx - fw / 2 + 8)} ${f(fy - fw / 2)}L${f(nx)} ${f(fy - fw / 2 - 12)}L${f(nx + fw / 2 - 8)} ${f(fy - fw / 2)}`, { stroke: ink, "stroke-width": 1.2, opacity: 0.7 }), 600, 1700);
      L(nameG, `M${f(nx - fw / 2)} ${f(fy - fw / 2)}h${f(fw)}v${f(fw)}h${f(-fw)}Z`, { w: 2.2, at: 1800, cols: [c3, c2], sp: 3, run: true, runDur: 5600 });
      c.draw(paw(nameG, nx, fy + 2, fw / 16, -14 * dir, c1), 900, 2500); }
  
    /* the person, cross-legged on the rug, in line */
    const perX = X(138), petX = X(260), k = ph / 130, w = 2 / k, pcs = [c3, c2];
    const pg = c.el("g", { transform: `translate(${f(perX)} ${f(base)}) scale(${(dir * k).toFixed(3)} ${k.toFixed(3)}) translate(-53 -130)` }, figG);
    L(pg, "M14 119C13 107 30 101 52 103C72 101 93 107 92 119C92 128 72 130 52 128C32 130 14 129 14 119Z", { w, cols: pcs, at: 1100, run: true, runDur: 5600 });
    c.draw(S(pg, "M30 113Q52 123 78 111", { stroke: ink, "stroke-width": f(w * 0.9) }), 600, 1700);
    c.draw(S(pg, ell(21, 121, 7, 4.5) + ell(87, 120, 7, 4.5), { stroke: c2, "stroke-width": f(w * 0.8) }), 700, 1300);
    L(pg, "M32 103C30 86 30 62 36 48Q40 42 45 40M53 40Q59 42 63 48C69 62 70 86 68 103", { w, cols: pcs, at: 1350, period: 5600 });
    if (hair === 2) L(pg, "M36 24C31 40 32 52 35 60M62 24C67 40 66 52 63 60", { w, col: c2, cols: [c3], at: 1500, period: 4600 });
    L(pg, "M38 50C28 66 30 88 47 99", { w, cols: [c3], at: 1600, dur: 800, period: 5000 });
    c.draw(S(pg, ell(49, 100, 4.4, 3.8), { stroke: ink, "stroke-width": f(w * 0.8) }), 400, 2100);
    L(pg, ell(49, 27, 13.5, 13.5), { w, cols: pcs, at: 1600, period: 5200, run: true, runDur: 3600 });
    L(pg, "M35.5 27C33 14 41 9 50 9.5C59 10 65 16 62.5 27C60 20 56 16 50 17C44 16 38 20 35.5 27", { w, col: c2, cols: [c3], at: 1750, period: 4800 });
    if (hair === 1) c.draw(S(pg, ell(47, 5, 6, 5), { stroke: c2, "stroke-width": f(w) }), 500, 1850);
    c.fade(S(pg, "M46 27q2.5 2.2 5 0M55 27q2.2 2.2 4.4 0M50 32.5q3.5 3 6.5-.3", { stroke: ink, "stroke-width": f(w * 0.85) }), 500, 2300);
  
    /* the pet beside them, and the arm that strokes its head */
    const hand = drawPet(figG, petX, base, petS, 1700, dir, 2), sh = [perX + dir * 7 * k, base - 79 * k];
    hand[1] -= 2 * k;
    const dist = Math.hypot(hand[0] - sh[0], hand[1] - sh[1]), elb = [(sh[0] + hand[0]) / 2, Math.max(sh[1], hand[1]) + dist * 0.2], armG = c.el("g", {}, figG);
    L(armG, `M${P(sh)}Q${P(elb)} ${P(hand)}`, { w: 2.2, cols: pcs, at: 2700, dur: 900, period: 4600, run: true, runDur: 2800 });
    c.draw(S(armG, ell(hand[0], hand[1], 5 * k, 4.4 * k), { stroke: ink, "stroke-width": 1.7 }), 400, 3400);
    armG.style.transformBox = "view-box"; armG.style.transformOrigin = `${f(sh[0])}px ${f(sh[1])}px`;
    if (c.loop) armG.animate([{ transform: "rotate(-2.5deg)" }, { transform: "rotate(2deg)" }], { duration: 1400, delay: 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
  
    /* the bowl (words[1] under it) */
    const bwx = X(36), bwy = base + 4;
    L(floorG, `M${f(bwx - 15)} ${f(bwy - 13)}L${f(bwx - 19)} ${f(bwy)}H${f(bwx + 19)}L${f(bwx + 15)} ${f(bwy - 13)}`, { w: 1.8, col: c3, cols: [c2], at: 2500, period: 5000 });
    c.draw(S(floorG, ell(bwx, bwy - 13, 15, 3.6), { stroke: ink, "stroke-width": 1.5 }), 700, 2700);
    place(label(c, fxG, c.words[1], bwx, 0, { size: 10.5, delay: 3300, opacity: 0.95, maxW: 120 }), bwx, bwy + 17);
  
    /* the toy: a ball of yarn for a cat, a bouncing ball for a dog */
    const tr = tall ? 14 : 11, tx = X(352), ty = base + fh * 0.1;
    if (!dog) L(fxG, `M${f(tx)} ${f(ty + tr)}C${f(tx - dir * 16)} ${f(ty + tr + 6)} ${f(tx - dir * 28)} ${f(ty + tr - 8)} ${f(tx - dir * 46)} ${f(ty + tr - 1)}`, { w: 1.6, col: hi, cols: [c2], at: 3100, dur: 900, period: 4200 });
    else c.draw(S(fxG, `M${f(tx - tr)} ${f(ty + tr + 2)}h${f(2 * tr)}`, { stroke: ink, "stroke-width": 1.2, opacity: 0.5 }), 500, 2900);
    const toy = c.el("g", {}, fxG);
    c.draw(S(toy, ell(tx, ty, tr, tr), { stroke: c2, "stroke-width": 1.4, transform: "translate(2 -1.6)" }), 800, 3000);
    c.draw(S(toy, ell(tx, ty, tr, tr), { stroke: hi, "stroke-width": 1.8 }), 800, 2900);
    c.draw(S(toy, dog ? `M${f(tx - tr)} ${f(ty)}Q${f(tx)} ${f(ty - tr * 0.8)} ${f(tx + tr)} ${f(ty)}` : `M${f(tx - tr * 0.7)} ${f(ty - tr * 0.3)}Q${f(tx)} ${f(ty - tr * 0.9)} ${f(tx + tr * 0.8)} ${f(ty - tr * 0.1)}M${f(tx - tr * 0.9)} ${f(ty + tr * 0.1)}Q${f(tx)} ${f(ty - tr * 0.3)} ${f(tx + tr * 0.6)} ${f(ty + tr * 0.6)}M${f(tx - tr * 0.3)} ${f(ty + tr * 0.9)}Q${f(tx + tr * 0.2)} ${f(ty)} ${f(tx - tr * 0.1)} ${f(ty - tr * 0.95)}`, { stroke: hi, "stroke-width": 1.2 }), 800, 3200);
    toy.style.transformBox = "fill-box"; toy.style.transformOrigin = "center";
    if (c.loop) c.after(3900, () => toy.animate(dog ? [{ transform: "translateY(0px)", easing: "cubic-bezier(.2,.7,.4,1)" }, { transform: `translateY(${f(-fh * 0.32)}px)`, easing: "cubic-bezier(.6,0,.8,.3)" }, { transform: "translateY(0px)" }] : [{ transform: "translateX(0px) rotate(0deg)" }, { transform: `translateX(${8 * dir}px) rotate(${70 * dir}deg)` }], dog ? { duration: 1100, iterations: Infinity } : { duration: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
  
    /* paw prints across the rug in outline, walked again now and then */
    const paws = [];
    for (let i = 0; i < 6; i++) { const p = paw(fxG, X(150 + i * 28), base + fh * 0.15 + (i % 2 ? 4 : -4), tall ? 1.15 : 0.9, 90 * dir + (i % 2 ? 12 : -12), i % 2 ? c2 : ink); p.setAttribute("opacity", 0.85); c.draw(p, 500, 3200 + i * 190); paws.push(p); }
    c.after(5200, () => c.every(6400, () => paws.forEach((p, i) => p.animate([{ opacity: 0.85 }, { opacity: 0.1, offset: 0.4 }, { opacity: 0.85 }], { duration: 900, delay: i * 170 }))));
  
    /* little line hearts rise from the stroking hand */
    if (c.still) { S(fxG, heartD(hand[0] + dir * 12, hand[1] - 26, 5.5), { stroke: hi, "stroke-width": 1.5 }); S(fxG, heartD(hand[0] + dir * 28, hand[1] - 46, 3.8), { stroke: c3, "stroke-width": 1.3 }); }
    c.after(3800, () => c.every(2300, () => { const e = S(fxG, heartD(hand[0] + dir * c.rnd(4, 24), hand[1] - 14, c.rnd(3.5, 6)), { stroke: c.pick([hi, c3, c2]), "stroke-width": 1.5 });
      e.animate([{ transform: "translate(0px,0px)", opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translate(${f(c.rnd(-10, 14))}px,${f(-c.rnd(38, 58))}px)`, opacity: 0 }], { duration: 2400, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); }));
  };

  // people — an evening with people under string lights: friends round a table, a couple hand in hand by a bench, or a mentor at a board with listeners (chosen from their words), speech bubbles popping between them, a low sun or moon behind
  TEMPLATES.people = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, ink = c.fg, hi = c.accent;
    const sunC = hexOk(ex[3]) ? ex[3] : hi, paper = light ? "#ffffff" : mix(bg, ink, 0.14);
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    const heartD = (x, y, r) => `M${f(x)} ${f(y + r)}C${f(x - 2 * r)} ${f(y - 0.3 * r)} ${f(x - 0.9 * r)} ${f(y - 1.7 * r)} ${f(x)} ${f(y - 0.5 * r)}C${f(x + 0.9 * r)} ${f(y - 1.7 * r)} ${f(x + 2 * r)} ${f(y - 0.3 * r)} ${f(x)} ${f(y + r)}Z`;
    // a line that draws itself and undraws, over and over
    const loopDraw = (p, period, delay) => { p.setAttribute("pathLength", 1); p.style.strokeDasharray = "1 1.2";
      p.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.32 }, { strokeDashoffset: 0, offset: 0.66 }, { strokeDashoffset: -1.1 }], { duration: period, delay, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); };
    // one solid line with offset colour copies that keep running like loaders; a lit segment may travel along it
    const L = (parent, d, o) => {
      o = o || {};
      const w = o.w || 2, at = o.at || 0, dur = o.dur || 1000, sp = o.sp == null ? w * 1.4 : o.sp;
      (o.cols || [c2, c3]).forEach((col, i) => {
        const p = S(parent, d, { stroke: col, "stroke-width": f(w * 0.85), opacity: 0.9, transform: i ? `translate(${f(sp)} ${f(-sp * 0.7)})` : `translate(${f(-sp * 0.85)} ${f(sp * 0.85)})` });
        if (c.loop) loopDraw(p, (o.period || 6200) * (i ? 1.28 : 1), at + 260 + i * 420); else c.draw(p, dur, at + 120 * (i + 1));
      });
      const m = S(parent, d, { stroke: o.col || ink, "stroke-width": f(w) });
      if (o.opacity != null) m.setAttribute("opacity", o.opacity);
      c.draw(m, dur, at);
      if (o.run && c.loop) { const r = S(parent, d, { stroke: hi, "stroke-width": f(w * 1.25), pathLength: 1 });
        r.style.strokeDasharray = ".1 .9";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.runDur || 4600, delay: at + dur, iterations: Infinity });
        c.fade(r, 500, at + dur); }
      return m;
    };
  
    /* one person in line, side on, facing d: standing or sitting on a stool; arms by pose */
    const movers = [];
    const person = (parent, x, y, k, d, o) => {
      const w = (o.lw || 2) / k, at = o.at || 0, sit = !!o.sit, hy = sit ? -128 : -172, sy = sit ? -106 : -150, cols = o.cols || [c2, c3], r = 13.5, hx = 2, ph = x * 0.07;
      const g = c.el("g", { transform: `translate(${f(x)} ${f(y)}) scale(${(d * k).toFixed(3)} ${k.toFixed(3)})` }, parent), bd = c.el("g", {}, g);
      if (sit) {
        L(g, "M-24 -52H12M-19 -52L-23 0M7 -52L11 0", { w, col: c3, cols: [c1], at, period: 7000 });
        L(bd, "M-5 -115C-17 -104 -18 -78 -13 -56H24Q31 -55 30 -46L29 -4L43 0", { w, cols, at: at + 150, run: o.run, runDur: 5200 });
        L(bd, "M6 -114C10 -100 8 -80 5 -66Q20 -69 30 -60", { w, cols: [cols[1]], at: at + 300, period: 5000 });
      } else {
        L(bd, "M-4 -158C-16 -146 -15 -118 -11 -92C-15 -60 -14 -30 -13 -3L2 0", { w, cols, at: at + 150, run: o.run, runDur: 5200 });
        L(bd, "M6 -158C12 -142 10 -114 5 -92C10 -60 9 -30 9 -3L24 0", { w, cols: [cols[1]], at: at + 300, period: 5000 });
      }
      let A2 = null;
      if (o.arm2) { A2 = o.arm2 === "back" ? [[-3, sy], [-17, sy + 24], [-12, sy + 46]] : [[-3, sy], [-22, sy - 8], [-44, sy - 22]];
        L(bd, smooth(A2), { w, cols: [cols[1]], at: at + 500, dur: 700, period: 5200 });
        c.draw(S(bd, circ(A2[2][0], A2[2][1], 3.6), { stroke: ink, "stroke-width": f(w * 0.8) }), 400, at + 1100); }
      const hd = c.el("g", {}, bd), hc = o.hc || c2, hair = o.hair || 0;
      L(hd, circ(hx, hy, r), { w, cols, at: at + 450, period: 5200 });
      if (hair === 2) L(hd, `M${f(hx + r * 0.4)} ${f(hy - r)}Q${f(hx - r * 1.6)} ${f(hy - r * 0.9)} ${f(hx - r * 1.3)} ${f(hy + r * 1.6)}`, { w, col: hc, cols: [cols[1]], at: at + 600, period: 4600 });
      else L(hd, `M${f(hx - r)} ${f(hy - 1)}Q${f(hx - r * 0.9)} ${f(hy - r * 1.35)} ${f(hx + r * 0.6)} ${f(hy - r * 0.95)}`, { w, col: hc, cols: [cols[1]], at: at + 600, period: 4600 });
      if (hair === 1) c.draw(S(hd, circ(hx - r * 1.05, hy - r * 0.8, r * 0.42), { stroke: hc, "stroke-width": f(w) }), 500, at + 750);
      const face = c.el("g", {}, hd);
      c.el("path", { d: circ(hx + 6, hy - 2, 1.1), fill: ink }, face);
      S(face, `M${f(hx + 3)} ${f(hy + 5)}q4 3.2 8 .2`, { stroke: ink, "stroke-width": f(w * 0.8) });
      c.fade(face, 500, at + 1000);
      const A = { lap: [[0, sy], [4, sy + 24], [22, sy + 40]], up: [[0, sy], [16, sy - 2], [20, sy - 36]], cup: [[0, sy], [8, sy + 22], [32, sy + 24]], reach: [[0, sy], [14, sy + 26], [36, sy + 44]], hold: [[0, sy], [12, sy + 26], [34, sy + 28]] }[o.arm || "lap"];
      const arm = c.el("g", {}, bd);
      L(arm, smooth(A), { w, cols: [cols[0]], at: at + 650, dur: 700, period: 4600, run: o.run, runDur: 3000 });
      c.draw(S(arm, circ(A[2][0], A[2][1], 3.6), { stroke: ink, "stroke-width": f(w * 0.8) }), 400, at + 1250);
      if (o.wave) movers.push((t) => arm.setAttribute("transform", `rotate(${f(Math.sin(t / o.wave + ph) * 7)} 0 ${sy})`));
      if (sit || o.calm) movers.push((t) => hd.setAttribute("transform", `rotate(${f(Math.sin(t / 1300 + ph) * 3)} 0 ${hy + 15})`));
      else movers.push((t) => bd.setAttribute("transform", `rotate(${f(Math.sin(t / 1700 + ph) * 1.2)})`));
      const P = (p) => [x + d * p[0] * k, y + p[1] * k];
      return { hand: P(A[2]), hand2: A2 ? P(A2[2]) : null, head: [x + d * hx * k, y + (hy - r) * k, d] };
    };
  
    /* node: two people hand in hand in front of the sun, a heart between them */
    if (c.node) { const g = c.el("g");
      c.el("circle", { cx: 200, cy: 236, r: 132, fill: sunC }, g);
      c.draw(S(g, "M24 372H376", { stroke: ink, "stroke-width": 4 }), 800, 0);
      person(g, 139, 370, 1.7, 1, { lw: 4.4, arm: "reach", hair: 2, calm: true, at: 100 });
      person(g, 261, 370, 1.7, -1, { lw: 4.4, arm: "reach", hair: 0, calm: true, at: 300, hc: c3 });
      c.fade(S(g, heartD(200, 74, 15), { stroke: ink, "stroke-width": 4, fill: hi }), 600, 1300);
      return; }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase(), guess = c.pick(["table", "pair", "teach", "table"]);
    const kind = /mentor|teach|student|outreach|volunteer|\bstem\b|club|meetup|lectur|workshop|tutor|communit|coach|导师|志愿|学生/.test(said) ? "teach"
      : /wife|husband|girlfriend|boyfriend|partner|fianc|\blov(e|ing)\b|spouse|\bdate\b|married|老婆|老公|女朋友|男朋友|爱/.test(said) ? "pair"
      : /friend|famil|chat|dinner|surpris|party|kids|parent|朋友|家/.test(said) ? "table" : guess;
    const surprise = /surpris|gift|present|birthday|礼物|惊喜/.test(said) || c.rnd(0, 1) < 0.25, night = c.rnd(0, 1) < 0.5, four = c.rnd(0, 1) < 0.55, hs = c.shuffle([0, 1, 2, 0, 1, 2]);
    const floorH = H * (tall ? 0.24 : 0.2), gy = B - floorH, base = gy + floorH * 0.32, s = Math.min(H * 0.42 / 190, kind === "pair" ? 1.15 : 1), u = (x) => 200 + dir * x * s;
    const w0 = c.words[0] || "", w1 = c.words[1] || "", w2 = c.words[2] || "";
    const back = c.el("g"), groundG = c.el("g"), lightG = c.el("g"), sceneG = c.el("g"), fxG = c.el("g"), wordsG = c.el("g");
    const own = (c.spec.props || []).length ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
  
    /* the low sun or moon behind them, a dotted ring turning round it, a far hill */
    const dr = Math.min(150, Math.max(84 * s, H * 0.2)), dcx = X(200 + c.rnd(-50, 50)), dcy = gy - dr * c.rnd(0.3, 0.75), disc = c.el("g", {}, back);
    c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr), fill: sunC }, disc);
    if (night) c.el("circle", { cx: f(dcx + dir * dr * 0.36), cy: f(dcy - dr * 0.22), r: f(dr * 0.84), fill: bg }, disc);
    const ring = c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(dr + 10), fill: "none", stroke: c3, "stroke-width": 1.6, "stroke-dasharray": "2 8", "stroke-linecap": "round", opacity: 0.9 }, disc);
    ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
    if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 60000, iterations: Infinity });
    if (!c.still) disc.animate([{ transform: `translateY(${f(dr)}px)`, opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 1500, delay: 150, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });
    L(back, `M${f(X0)} ${f(gy - 8)}Q90 ${f(gy - H * c.rnd(0.06, 0.12))} 200 ${f(gy - 14)}T${f(X1)} ${f(gy - 10)}`, { w: 1.5, cols: [c1], at: 500, dur: 1400, opacity: 0.8, period: 8600 });
  
    /* the ground: a flat band, fine grass lines breathing, a lighter patch where they gather */
    const floorC = mix(bg, c1, 0.3);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, groundG);
    L(groundG, `M${f(X0)} ${f(gy)}H${f(X1)}`, { w: 1.6, cols: [c3], sp: 2.4, at: 300, dur: 1200, period: 8200 });
    c.fade(c.el("ellipse", { cx: 200, cy: f(base + 2), rx: 180, ry: f(floorH * 0.2), fill: mix(floorC, paper, light ? 0.5 : 0.25) }, groundG), 900, 500);
    for (let i = 0; i < 3; i++) { let d = `M${f(X0 - 40)} ${f(gy + floorH * (0.5 + i * 0.17))}q10 ${i % 2 ? 4 : -4} 20 0`; const n = Math.ceil((X1 - X0 + 80) / 20);
      for (let j = 1; j < n; j++) d += "t20 0";
      const wv = S(groundG, d, { stroke: [c2, c3, c1][i], "stroke-width": 1, opacity: 0.35 }); c.draw(wv, 1400, 400 + i * 120);
      if (c.loop) wv.animate([{ transform: "translate(-18px,-1.5px)" }, { transform: "translate(18px,1.5px)" }], { duration: 5200 + i * 700, delay: -i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
  
    /* a string of lights across the top */
    const ly = T + H * 0.015, sag = H * 0.045, nb = 11;
    L(lightG, `M${f(X0)} ${f(ly)}Q200 ${f(ly + 2 * sag)} ${f(X1)} ${f(ly)}`, { w: 1.2, cols: [c1], at: 200, dur: 1400, opacity: 0.7, period: 9000 });
    for (let i = 1; i < nb; i++) { const q = i / nb, b = c.el("circle", { cx: f(X0 + (X1 - X0) * q), cy: f(ly + 4 * sag * q * (1 - q) + 5), r: 3.2, fill: [hi, c2, c3][i % 3] }, lightG);
      c.fade(b, 400, 600 + i * 90);
      if (c.loop) b.animate([{ opacity: 1 }, { opacity: 0.3 }], { duration: c.rnd(900, 2200), delay: 1700 + c.rnd(0, 1500), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
  
    /* small things: a wrapped gift, a speech bubble */
    const gift = (parent, x, y, z, at) => { const g = c.el("g", {}, parent);
      c.el("rect", { x: f(x - z / 2), y: f(y - z * 0.8), width: f(z), height: f(z * 0.8), rx: 1.5, fill: hi }, g);
      S(g, `M${f(x - z / 2)} ${f(y - z * 0.8)}h${f(z)}v${f(z * 0.8)}h${f(-z)}ZM${f(x)} ${f(y - z * 0.8)}v${f(z * 0.8)}M${f(x)} ${f(y - z * 0.8)}c${f(-z * 0.5)} ${f(-z * 0.5)} ${f(-z * 0.6)} ${f(z * 0.1)} 0 0c${f(z * 0.5)} ${f(-z * 0.5)} ${f(z * 0.6)} ${f(z * 0.1)} 0 0`, { stroke: ink, "stroke-width": 1.5 });
      c.fade(g, 600, at); g.style.transformBox = "fill-box"; g.style.transformOrigin = "50% 100%";
      if (c.loop) g.animate([{ transform: "rotate(0deg)", offset: 0 }, { transform: "rotate(0deg)", offset: 0.78 }, { transform: "rotate(-7deg)", offset: 0.84 }, { transform: "rotate(7deg)", offset: 0.9 }, { transform: "rotate(-4deg)", offset: 0.95 }, { transform: "rotate(0deg)", offset: 1 }], { duration: 3800, delay: at + 800, iterations: Infinity });
      return g; };
    const speakers = [];
    const bubble = (sp, what, stay) => { const g = c.el("g", { transform: `translate(${f(Math.min(Math.max(sp[0] + sp[2] * 12, 24), 376))} ${f(sp[1] - 16)})` }, fxG), q = c.el("g", {}, g);
      S(q, "M-17 -12Q-17 -22 -7 -22H7Q17 -22 17 -12V-8Q17 2 7 2H3L0 9L-3 2H-7Q-17 2 -17 -8Z", { fill: paper, stroke: ink, "stroke-width": 1.5 });
      if (what === 0) c.el("path", { d: circ(-7, -10, 1.7) + circ(0, -10, 1.7) + circ(7, -10, 1.7), fill: ink }, q);
      else if (what === 1) c.el("path", { d: heartD(0, -10.5, 4.6), fill: hi }, q);
      else if (what === 2) c.el("path", { d: starD(0, -10, 6.5), fill: c3 }, q);
      else S(q, "M-9 -10q3 -5 6 0t6 0t6 0", { stroke: c2, "stroke-width": 1.6 });
      if (stay) return;
      q.style.transformBox = "fill-box"; q.style.transformOrigin = "50% 100%";
      q.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1, offset: 0.15 }, { transform: "scale(1)", opacity: 1, offset: 0.8 }, { transform: "scale(1) translateY(-6px)", opacity: 0 }], { duration: 1900, fill: "forwards", easing: "ease-out" }).onfinish = () => g.remove(); };
    let whats = [0, 3, 1, 2, 0];
  
    if (kind === "table") {
      /* friends and family round a table: one standing behind with a raised hand, two seated with cups, maybe a fourth arriving */
      const U = (x) => u(x + (four ? 24 : 0)), tx = U(0), ty = base - 76 * s;
      const bh = person(sceneG, U(22), base - 5 * s, s * 0.95, dir, { arm: "up", wave: 520, hair: hs[0], at: 900, hc: c3 });
      const tg = c.el("g", {}, sceneG);
      c.el("path", { d: `M${f(tx - 64 * s)} ${f(ty)}H${f(tx + 64 * s)}L${f(tx + 57 * s)} ${f(base - 18 * s)}Q${f(tx)} ${f(base - 9 * s)} ${f(tx - 57 * s)} ${f(base - 18 * s)}Z`, fill: c1 }, tg);
      S(tg, `M${f(tx - 57 * s)} ${f(base - 24 * s)}Q${f(tx)} ${f(base - 15 * s)} ${f(tx + 57 * s)} ${f(base - 24 * s)}`, { stroke: c3, "stroke-width": 1.6 });
      c.fade(tg, 800, 500);
      L(sceneG, `M${f(tx - 68 * s)} ${f(ty)}H${f(tx + 68 * s)}`, { w: 2.2, cols: [c3, c2], at: 700, run: true, runDur: 5200 });
      [-50, 50].forEach((q, i) => { const x = tx + q * s, z = 9 * s;
        c.fade(c.el("path", { d: `M${f(x - z / 2)} ${f(ty - z)}h${f(z)}l${f(-z * 0.12)} ${f(z)}h${f(-z * 0.76)}Z`, fill: paper, stroke: ink, "stroke-width": 1.4, "stroke-linejoin": "round" }, sceneG), 500, 1900 + i * 200);
        const st = S(fxG, `M${f(x)} ${f(ty - z - 4)}q4 -5 0 -10t0 -10`, { stroke: i ? c3 : c2, "stroke-width": 1.4, opacity: 0.8 });
        if (c.loop) st.animate([{ transform: "translateY(4px)", opacity: 0 }, { opacity: 0.9, offset: 0.4 }, { transform: "translateY(-8px)", opacity: 0 }], { duration: 2600, delay: 2400 + i * 900, iterations: Infinity, fill: "backwards" }); });
      const kx = U(-12);
      if (surprise && !four) gift(sceneG, kx, ty, 22 * s, 2300);
      else if (own) prop(c, sceneG, own, kx, ty - 17 * s, 32 * s, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2300, dur: 1200 });
      else { const cw = 30 * s, ch = 13 * s, cg = c.el("g", {}, sceneG);
        c.el("path", { d: `M${f(kx - cw / 2)} ${f(ty)}v${f(-ch)}h${f(cw)}v${f(ch)}Z`, fill: paper, stroke: ink, "stroke-width": 1.5, "stroke-linejoin": "round" }, cg);
        S(cg, `M${f(kx - cw / 2)} ${f(ty - ch * 0.55)}q${f(cw / 8)} ${f(ch * 0.4)} ${f(cw / 4)} 0t${f(cw / 4)} 0t${f(cw / 4)} 0t${f(cw / 4)} 0`, { stroke: hi, "stroke-width": 1.6 });
        S(cg, `M${f(kx)} ${f(ty - ch)}v${f(-8 * s)}`, { stroke: c3, "stroke-width": 2 });
        const fl = c.el("path", { d: `M${f(kx)} ${f(ty - ch - 16 * s)}q${f(4 * s)} ${f(5 * s)} 0 ${f(7 * s)}q${f(-4 * s)} ${f(-2 * s)} 0 ${f(-7 * s)}Z`, fill: hi }, cg);
        fl.style.transformBox = "fill-box"; fl.style.transformOrigin = "50% 100%";
        if (c.loop) fl.animate([{ transform: "scale(1,1)" }, { transform: "scale(.8,1.25)" }, { transform: "scale(1.1,.9)" }], { duration: 520, direction: "alternate", iterations: Infinity });
        c.fade(cg, 600, 2200); }
      const a = person(sceneG, U(-94), base, s, dir, { sit: true, arm: "cup", hair: hs[1], at: 1200, run: true });
      const b = person(sceneG, U(94), base, s, -dir, { sit: true, arm: hs[3] ? "cup" : "up", wave: hs[3] ? 0 : 700, hair: hs[2], at: 1500, hc: c3, cols: [c3, c2] });
      speakers.push(a.head, b.head, bh.head);
      if (four) { const p4 = person(sceneG, U(-176), base + 3 * s, s, dir, { arm: surprise ? "hold" : "up", wave: surprise ? 0 : 450, calm: surprise, hair: hs[4], at: 2000, cols: [c3, c2] });
        if (surprise) gift(sceneG, p4.hand[0] + dir * 9 * s, p4.hand[1] + 9 * s, 20 * s, 2900);
        speakers.push(p4.head); }
    } else if (kind === "pair") {
      /* two people hand in hand by a street lamp and a bench, a balloon tied to it, hearts rising between them */
      const lampX = u(-150), bx = u(108), px = u(-29);
      L(sceneG, `M${f(lampX)} ${f(base)}V${f(base - 196 * s)}Q${f(lampX)} ${f(base - 214 * s)} ${f(lampX + dir * 18 * s)} ${f(base - 214 * s)}M${f(lampX - 10 * s)} ${f(base)}H${f(lampX + 10 * s)}`, { w: 2.2, cols: [c3], at: 600, dur: 1200 });
      const glow = c.el("circle", { cx: f(lampX + dir * 24 * s), cy: f(base - 206 * s), r: f(26 * s), fill: hi, opacity: 0.25 }, sceneG);
      c.fade(glow, 800, 1500, 0.25);
      if (c.loop) c.after(2400, () => glow.animate([{ opacity: 0.25 }, { opacity: 0.1 }], { duration: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
      c.fade(c.el("circle", { cx: f(lampX + dir * 24 * s), cy: f(base - 206 * s), r: f(7 * s), fill: paper, stroke: ink, "stroke-width": 1.6 }, sceneG), 500, 1500);
      c.fade(c.el("rect", { x: f(bx - 52 * s), y: f(base - 50 * s), width: f(104 * s), height: f(7 * s), rx: 2, fill: c1 }, sceneG), 700, 700);
      L(sceneG, `M${f(bx - 52 * s)} ${f(base - 50 * s)}H${f(bx + 52 * s)}M${f(bx - 42 * s)} ${f(base - 43 * s)}V${f(base)}M${f(bx + 42 * s)} ${f(base - 43 * s)}V${f(base)}`, { w: 2, cols: [c3], at: 800, period: 7000 });
      L(sceneG, `M${f(bx - 50 * s)} ${f(base - 84 * s)}H${f(bx + 50 * s)}M${f(bx - 44 * s)} ${f(base - 84 * s)}V${f(base - 50 * s)}M${f(bx + 44 * s)} ${f(base - 84 * s)}V${f(base - 50 * s)}`, { w: 2, cols: [c2], at: 950, period: 7600 });
      if (own) prop(c, sceneG, own, bx - dir * 12 * s, base - 68 * s, 34 * s, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2400, dur: 1200 });
      const bax = bx + dir * 44 * s, bay = base - 150 * s, bal = c.el("g", {}, sceneG);
      S(bal, `M${f(bx + dir * 50 * s)} ${f(base - 84 * s)}Q${f(bax + dir * 8 * s)} ${f(base - 110 * s)} ${f(bax)} ${f(bay + 17 * s)}`, { stroke: ink, "stroke-width": 1.2 });
      c.el("ellipse", { cx: f(bax), cy: f(bay), rx: f(14 * s), ry: f(17 * s), fill: c2 }, bal);
      S(bal, `M${f(bax - 7 * s)} ${f(bay - 6 * s)}q${f(2 * s)} ${f(-6 * s)} ${f(7 * s)} ${f(-7 * s)}`, { stroke: paper, "stroke-width": 1.4 });
      c.fade(bal, 700, 2200); bal.style.transformBox = "view-box"; bal.style.transformOrigin = `${f(bx + dir * 50 * s)}px ${f(base - 84 * s)}px`;
      if (c.loop) bal.animate([{ transform: "rotate(-3deg)" }, { transform: "rotate(4deg)" }], { duration: 3200, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      const a = person(sceneG, u(-65), base, s, dir, { arm: "reach", arm2: "back", calm: true, hair: hs[0], at: 1000, run: true });
      const b = person(sceneG, u(7), base, s, -dir, { arm: "reach", calm: true, hair: hs[1] === hs[0] ? (hs[0] + 1) % 3 : hs[1], at: 1300, hc: c3, cols: [c3, c2] });
      const h2 = a.hand2;
      if (surprise) gift(sceneG, h2[0] - dir * 6 * s, h2[1] + 12 * s, 17 * s, 2600);
      else { c.draw(S(sceneG, `M${f(h2[0])} ${f(h2[1])}L${f(h2[0] - dir * 9 * s)} ${f(h2[1] - 30 * s)}`, { stroke: c3, "stroke-width": 1.6 }), 500, 2500);
        c.fade(c.el("circle", { cx: f(h2[0] - dir * 9 * s), cy: f(h2[1] - 32 * s), r: f(5.5 * s), fill: hi, stroke: ink, "stroke-width": 1.3 }, sceneG), 500, 2900); }
      const hy0 = base - 192 * s;
      if (c.still) { S(fxG, heartD(px, hy0 - 4, 6), { stroke: hi, "stroke-width": 1.6 }); S(fxG, heartD(px + dir * 14, hy0 - 26, 4), { stroke: c3, "stroke-width": 1.4 }); }
      c.after(3400, () => c.every(2000, () => { const e = S(fxG, heartD(px + c.rnd(-8, 8), hy0, c.rnd(4, 6.5)), { stroke: c.pick([hi, c3, c2]), "stroke-width": 1.6 });
        e.animate([{ transform: "translate(0px,0px)", opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translate(${f(c.rnd(-12, 12))}px,${f(-c.rnd(30, 46))}px)`, opacity: 0 }], { duration: 2400, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); }));
      speakers.push(a.head, b.head); whats = [1, 0, 1, 2];
    } else {
      /* a mentor at a board on an easel, a drawing on it that keeps redrawing; listeners on stools, one with a hand up */
      const bx = u(-124), bw = 98 * s, bt = base - 180 * s, bb = base - 86 * s, chart = c.rnd(0, 1) < 0.4;
      L(sceneG, `M${f(bx - 30 * s)} ${f(bb)}L${f(bx - 42 * s)} ${f(base)}M${f(bx + 30 * s)} ${f(bb)}L${f(bx + 42 * s)} ${f(base)}M${f(bx)} ${f(bt)}V${f(bt - 8 * s)}`, { w: 2, cols: [c3], at: 600, period: 7000 });
      c.fade(c.el("rect", { x: f(bx - bw / 2), y: f(bt), width: f(bw), height: f(bb - bt), rx: 3, fill: paper }, sceneG), 700, 700);
      L(sceneG, `M${f(bx - bw / 2)} ${f(bt)}h${f(bw)}v${f(bb - bt)}h${f(-bw)}Z`, { w: 2.2, cols: [c3, c2], sp: 3, at: 800, dur: 1200, run: true, runDur: 6000, period: 7400 });
      const bp = (qx, qy) => [bx + dir * (qx - 0.5) * bw, bt + qy * (bb - bt)], pp = (p) => f(p[0]) + " " + f(p[1]);
      if (chart) {
        c.draw(S(sceneG, `M${pp(bp(0.12, 0.14))}L${pp(bp(0.12, 0.86))}L${pp(bp(0.9, 0.86))}`, { stroke: ink, "stroke-width": 1.5 }), 700, 1700);
        [[[0.14, 0.8], [0.35, 0.72], [0.55, 0.5], [0.72, 0.4], [0.88, 0.16]], [[0.14, 0.7], [0.36, 0.76], [0.58, 0.66], [0.88, 0.5]]].forEach((pts, i) => { const p = S(sceneG, smooth(pts.map((q) => bp(q[0], q[1]))), { stroke: i ? c2 : hi, "stroke-width": i ? 1.5 : 2.2 });
          if (c.loop) loopDraw(p, 5600 + i * 1200, 2000 + i * 500); else c.draw(p, 900, 2000 + i * 300); });
      } else {
        const N = [[0.14, 0.3], [0.14, 0.72], [0.5, 0.18], [0.5, 0.5], [0.5, 0.82], [0.86, 0.5]].map((q) => bp(q[0], q[1]));
        [[0, 2], [0, 3], [1, 3], [1, 4], [2, 5], [3, 5], [4, 5], [0, 4], [1, 2]].forEach(([i, j], n) => { const p = S(sceneG, `M${pp(N[i])}L${pp(N[j])}`, { stroke: [c1, c2, c3][n % 3], "stroke-width": 1.4 });
          if (c.loop) loopDraw(p, 5200, 1800 + n * 260); else c.draw(p, 600, 1800 + n * 100); });
        N.forEach((p, i) => { const n = c.el("circle", { cx: f(p[0]), cy: f(p[1]), r: f(4.2 * s), fill: i === 5 ? hi : ink }, sceneG);
          c.fade(n, 400, 1700 + i * 120); n.style.transformBox = "fill-box"; n.style.transformOrigin = "center";
          if (c.loop) n.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 2400, delay: 2600 + i * 400, iterations: Infinity, easing: "ease-in-out" }); });
      }
      if (own) prop(c, sceneG, own, bx, base - 24 * s, 38 * s, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 });
      const t = person(sceneG, u(-36), base, s, dir, { arm: "hold", wave: 600, arm2: "point", hair: hs[0], at: 1100, run: true });
      speakers.push(t.head);
      const nL = c.int(2, 3), ask = c.int(0, nL - 1);
      for (let i = 0; i < nL; i++) { const p = person(sceneG, u(44 + i * 60), base + (i % 2) * 3 * s, s * (i === 1 ? 0.9 : 0.97), -dir, { sit: true, arm: i === ask ? "up" : "lap", wave: i === ask ? 480 : 0, hair: hs[i + 1], at: 1500 + i * 300, hc: i % 2 ? c2 : c3, cols: i % 2 ? [c2, c3] : [c3, c2] });
        if (i === ask) speakers.push(p.head); }
      whats = [0, 3, 2, 0];
    }
  
    /* talk: bubbles pop up over them in turn */
    if (c.still) { bubble(speakers[0], whats[0], true); if (speakers[1]) bubble(speakers[1], whats[2], true); }
    let turn = 0;
    c.after(3600, () => c.every(2100, () => bubble(speakers[turn++ % speakers.length], c.pick(whats))));
  
    /* light in the air */
    for (let i = 0; i < 3; i++) sparkle(c, fxG, c.rnd(20, 380), c.rnd(T + H * 0.3, T + H * 0.42), c.rnd(3.5, 6), [c3, ink, c2][i]);
    c.frame((t) => movers.forEach((m) => m(t)), 30);
  
    /* their words: the first in script under the lights — ONE text element that writes itself; its colour lines are <use> echoes of it (no stacked copies of the word) —, a line beneath it, a line on the ground */
    const cap = Math.min(tall ? 54 : 44, H * 0.1), wy = T + H * 0.16;
    if (w0) c.after(1400, () => {
      const id = c.uid + "w0";
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const e = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(e, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, wy + cap * 0.6 + 20, { size: 11.5, opacity: 0.95, delay: 2800, maxW: 260 });
    if (w2) { const t = label(c, wordsG, w2, 200, B - (c.card ? 26 : 14), { size: 10.5, opacity: 0.95, delay: 3200, maxW: 220 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // sky — quiet time under an open sky: a figure sitting, meditating, walking or birdwatching on a rise above a sea, a park or far ridges, with the moon and its phases or a low sun, a flock on the wing, a perched bird or a panda in the bamboo, all chosen from their words
  TEMPLATES.sky = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light, ink = c.fg, nd = c.node;
    const sunC = hexOk(ex[3]) ? ex[3] : c.accent, paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : mix(c.fg, bg, 0.06);
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    /* what they said decides the place, the pose and what is in the sky; the seed decides the rest */
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase(), has = (re) => re.test(said);
    const sSea = has(/\b(sea|seaside|ocean|beach|coast|shore|waves?|surf|island|lake|harbou?r)\b|海|湖/), sPark = has(/\b(parks?|walk\w*|stroll\w*|gardens?|trails?|forest|woods|hik\w+|trees?)\b|公园|公園|散步/);
    const sMoon = has(/\b(moon\w*|lunar|phases?|stars?|stargaz\w*|astro\w*|night\w*)\b|月|星/), sBird = has(/\b(bird\w*|owls?|herons?|sparrows?|cranes?|gulls?)\b|鸟|鳥/), sPanda = has(/\bpandas?\b|熊猫|熊貓/);
    const sZen = has(/\b(meditat\w*|empty\w*|focus\w*|relax\w*|calm|quiet|stillness|breath\w*|yoga|zen|mindful\w*)\b|冥想|静|靜|禅/);
    const flip = c.rnd(0, 1) < 0.5, rPlace = c.pick(["hill", "hill", "sea", "park"]), rPose = c.pick(["sit", "sit", "zen", "watch"]), rTod = c.int(0, 2), rK = c.pick([1, 0.78, 0.3, 0.5]), wan = c.rnd(0, 1) < 0.5, hair = c.int(0, 2), ph = c.rnd(0, TAU);
    const place = sSea ? "sea" : sPark ? "park" : rPlace, pose = sZen ? "zen" : sBird ? "watch" : sPark ? "walk" : sPanda ? "sit" : rPose;
    const tod = sMoon ? 2 : rTod, moonK = has(/crescent/) ? 0.25 : has(/\b(half|quarter)\b/) ? 0.5 : sMoon || has(/\bfull\b/) ? 1 : rK;
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, ease = "cubic-bezier(.2,.8,.2,1)";
    const w0 = nd ? "" : c.words[0] || "", w1 = nd ? "" : c.words[1] || "", w2 = nd ? "" : c.words[2] || "";
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    // a line drawn on and kept alive: an offset colour copy draws and undraws, a lit segment may run along it
    const L = (parent, d, o) => { o = o || {}; const w = o.w || 1.6, at = o.at || 0;
      if (o.echo) { const e = S(parent, d, { stroke: o.echo, "stroke-width": f(w * 0.85), opacity: 0.85, transform: `translate(${f(w * 1.3)} ${f(w * 1.3)})` });
        if (c.loop) { e.setAttribute("pathLength", 1); e.style.strokeDasharray = "1 1.2";
          e.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0, offset: 0.34 }, { strokeDashoffset: 0, offset: 0.62 }, { strokeDashoffset: -1.1 }], { duration: o.period || 6400, delay: at + 300, iterations: Infinity, fill: "backwards", easing: "ease-in-out" }); }
        else c.draw(e, 900, at + 120); }
      const m = S(parent, d, { stroke: o.col || ink, "stroke-width": f(w) }); if (o.opacity != null) m.setAttribute("opacity", o.opacity); c.draw(m, o.dur || 1100, at);
      if (o.run && c.loop) { const r = S(parent, d, { stroke: o.run, "stroke-width": f(w * 1.3), pathLength: 1 }); r.style.strokeDasharray = ".1 .9";
        r.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: o.runDur || 5200, delay: at + 1100, iterations: Infinity }); c.fade(r, 500, at + 1100); }
      return m; };
    const moonD = (x, y, R, k, wn) => `M${f(x)} ${f(y - R)}A${f(R)} ${f(R)} 0 0 ${wn ? 0 : 1} ${f(x)} ${f(y + R)}A${f(Math.max(0.01, R * Math.abs(1 - 2 * k)))} ${f(R)} 0 0 ${(k > 0.5) !== wn ? 1 : 0} ${f(x)} ${f(y - R)}Z`;
  
    const fh = H * (tall ? 0.34 : 0.36), gy = B - fh, lo = Math.min(X0, 400 - X1) - 10, hi = Math.max(X1, 400 - X0) + 10;
    const topY = (u) => B - fh * (0.42 + 0.3 * Math.exp(-Math.pow((u - 120) / 130, 2)));
    const r = nd ? 62 : Math.min(tall ? 56 : 46, H * 0.11), du = sMoon && !nd ? 232 : 276, dcx = X(du), dcy = tod === 1 ? gy - r * 0.2 : T + H * (nd ? 0.3 : w0 || w1 ? 0.41 : 0.3);
    const moonC = light ? mix(bg, c3, 0.6) : paper, discC = tod === 2 ? moonC : sunC, moundC = mix(bg, c1, 0.32);
    const back = c.el("g"), skyG = c.el("g"), farG = c.el("g"), fgG = c.el("g"), critG = c.el("g"), figG = c.el("g"), flyG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
  
    /* the sky: flat bands of light settling on the horizon */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
    const tint = tod === 1 ? sunC : tod === 2 ? c2 : c3;
    [0.07, 0.14, 0.22].forEach((q, i) => { const y = gy - H * 0.08 * (3 - i); c.fade(c.el("rect", { x: f(X0), y: f(y), width: f(X1 - X0), height: f(gy - y + 2), fill: mix(bg, tint, q) }, back), 900, 150 * i); });
  
    /* the sun or the moon in its phase */
    const discG = c.el("g", {}, skyG);
    if (tod === 2) {
      c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(r * 1.5), fill: mix(bg, moonC, 0.1), opacity: 0.6 }, discG);
      c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(r), fill: mix(bg, moonC, 0.22) }, discG);
      c.el("path", { d: moonD(dcx, dcy, r, moonK, wan), fill: moonC }, discG);
      if (moonK > 0.7) [[-0.3, -0.2, 0.16], [0.25, 0.3, 0.11], [0.1, -0.45, 0.08]].forEach(([a, b, q]) => c.el("circle", { cx: f(dcx + r * a), cy: f(dcy + r * b), r: f(r * q), fill: mix(moonC, bg, 0.16) }, discG));
      L(discG, circ(dcx, dcy, r + 7), { col: c3, w: nd ? 2.6 : 1.3, echo: c2, run: paper, runDur: 8000, at: 900 });
    } else {
      c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(r), fill: sunC }, discG);
      if (tod === 1) [10, 22].forEach((q, i) => c.draw(S(discG, circ(dcx, dcy, r + q), { stroke: sunC, "stroke-width": 1.4, opacity: 0.55 - i * 0.2 }), 1400, 900 + i * 200));
      else { const ring = c.el("circle", { cx: f(dcx), cy: f(dcy), r: f(r + 9), fill: "none", stroke: sunC, "stroke-width": nd ? 3 : 1.8, "stroke-dasharray": "2 8", "stroke-linecap": "round" }, discG);
        ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center"; c.fade(ring, 700, 1200);
        if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 44000, iterations: Infinity }); }
    }
    discG.style.transformBox = "view-box"; discG.style.transformOrigin = `${f(dcx)}px ${f(dcy)}px`;
    if (!c.still) discG.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
  
    /* moon watchers: the phases strung in an arc either side of the full moon, lighting up in turn */
    if (sMoon && !nd) { const sm = [], R = tall ? 11 : 9; let arc = "";
      [-3, -2, -1, 1, 2, 3].forEach((i, j) => { const a = Math.abs(i), x = dcx + Math.sign(i) * (r + 22 + (a - 1) * 30), y = dcy + a * a * 4, g = c.el("g", {}, skyG);
        c.el("circle", { cx: f(x), cy: f(y), r: R, fill: mix(bg, moonC, 0.2) }, g); c.el("path", { d: moonD(x, y, R, [0.82, 0.5, 0.15][a - 1], i > 0), fill: moonC }, g);
        g.style.transformBox = "fill-box"; g.style.transformOrigin = "center"; c.fade(g, 700, 1500 + j * 180); sm.push(g);
        arc += `${j ? "L" : "M"}${f(x)} ${f(y + R + 7)}`; });
      c.fade(S(skyG, arc, { stroke: c3, "stroke-width": 1.2, "stroke-dasharray": "1 6", opacity: 0.7 }), 900, 2400, 0.7);
      let k = 0; c.after(3200, () => c.every(1000, () => sm[k++ % sm.length].animate([{ transform: "scale(1)" }, { transform: "scale(1.4)" }, { transform: "scale(1)" }], { duration: 900, easing: "ease-in-out" }))); }
  
    /* stars by night, flat clouds by day; two long breaths of wind running across */
    const skyTop = T + H * (w0 || w1 ? 0.27 : 0.06);
    if (tod === 2) for (let i = 0; i < (nd ? 4 : 10); i++) { const x = c.rnd(12, 388), y = c.rnd(skyTop, gy - H * 0.12);
      if (Math.hypot(x - dcx, y - dcy) < r * 1.7) continue; sparkle(c, skyG, x, y, c.rnd(2.5, 5.5) * (nd ? 2 : 1), [paper, c3, c2][i % 3]); }
    else if (!nd) for (let i = 0; i < 3; i++) { const x = X(40 + i * 120 + c.rnd(-20, 20)), y = c.rnd(skyTop + 10, gy - H * 0.16), l = c.rnd(34, 58), cc = mix(bg, light ? c2 : paper, 0.2), g = c.el("g", {}, skyG);
      S(g, `M${f(x - l / 2)} ${f(y)}h${f(l)}M${f(x - l * 0.2)} ${f(y - 9)}h${f(l * 0.45)}`, { stroke: cc, "stroke-width": 12 });
      c.fade(g, 900, 600 + i * 200); if (c.loop) g.animate([{ transform: `translateX(${-22 * dir}px)` }, { transform: `translateX(${24 * dir}px)` }], { duration: 15000 + i * 5000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    if (!nd) [[c2, 0.32, 0.5], [c3, 0.54, 0.38]].forEach(([col, a, b], i) => { const p = S(skyG, `M${f(X(-40))} ${f(T + H * a)}Q${f(X(200))} ${f(T + H * (a + b) / 2 - 30)} ${f(X(440))} ${f(T + H * b)}`, { stroke: col, "stroke-width": 1.8, pathLength: 1, opacity: 0.8 });
      if (c.loop) { p.style.strokeDasharray = ".14 1.5"; p.animate([{ strokeDashoffset: 0.15 }, { strokeDashoffset: -1.02 }], { duration: 4200 + i * 1300, delay: 2000 + i * 1700, iterations: Infinity, fill: "backwards", easing: "cubic-bezier(.4,0,.3,1)" }); }
      else { p.style.strokeDasharray = ".18 2"; p.style.strokeDashoffset = -(0.2 + 0.4 * i); } });
  
    /* the far place: a sea with the light laid on it, a park's trees, or ridges with mist */
    const far = c.el("g", {}, farG), ridge = (yf, fill) => { const pts = []; for (let u = lo; u <= hi + 1; u += 40) pts.push([X(u), yf(u)]);
      c.el("path", { d: smooth(pts) + `L${f(pts[pts.length - 1][0])} ${f(B + 8)}L${f(pts[0][0])} ${f(B + 8)}Z`, fill }, far); return smooth(pts); };
    if (place === "sea") { const seaC = mix(bg, c2, 0.34);
      c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(fh + 8), fill: seaC }, far);
      L(far, `M${f(X0)} ${f(gy)}H${f(X1)}`, { col: c3, w: 1.5, at: 500, run: paper, runDur: 9000 });
      for (let i = 0; i < 5; i++) { let d = `M${f(X0 - 40)} ${f(gy + fh * (0.1 + i * 0.13))}q10 ${i % 2 ? 3 : -3} 20 0`; const n = Math.ceil((X1 - X0 + 80) / 20); for (let j = 1; j < n; j++) d += "t20 0";
        const wv = S(far, d, { stroke: mix(seaC, paper, 0.45), "stroke-width": 1.1, opacity: 0.7 }); c.draw(wv, 1400, 600 + i * 120);
        if (c.loop) wv.animate([{ transform: "translate(-18px,-1px)" }, { transform: "translate(18px,1px)" }], { duration: 4600 + i * 700, delay: -i * 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      for (let j = 0; j < 5; j++) { const y = gy + 7 + j * fh * 0.065, hw = r * (0.75 - j * 0.11), e = S(far, `M${f(dcx - hw)} ${f(y)}H${f(dcx + hw)}`, { stroke: discC, "stroke-width": 2.2, opacity: 0.8 });
        e.style.transformBox = "fill-box"; e.style.transformOrigin = "center"; c.fade(e, 600, 1400 + j * 120, 0.8);
        if (c.loop) e.animate([{ transform: "scaleX(.55)", opacity: 0.4 }, { transform: "scaleX(1)", opacity: 0.9 }], { duration: 1500 + j * 260, delay: 2400, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      if (!sPanda && !nd) { const bt = c.el("g", { transform: `translate(${f(X(354))} ${f(gy)})` }, far), bi = c.el("g", {}, bt);
        c.el("path", { d: "M-11 0h22l-4 6h-14Z", fill: c3 }, bi); c.el("path", { d: "M0 -2V-24L12 -4Z", fill: paper }, bi); c.el("path", { d: "M-2 -3V-20L-10 -4Z", fill: mix(paper, c2, 0.4) }, bi);
        if (c.loop) bi.animate([{ transform: "translate(-12px,0px) rotate(-2deg)" }, { transform: "translate(12px,1px) rotate(2deg)" }], { duration: 7000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    } else if (place === "park") {
      c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(fh + 8), fill: mix(bg, c2, 0.2) }, far);
      S(far, `M${f(X0)} ${f(gy)}H${f(X1)}`, { stroke: c3, "stroke-width": 1.4 });
      [6, 62, 196, 268, 340, 394].forEach((u, i) => { if (nd && i % 2) return; let R = H * c.rnd(0.05, 0.085); if (Math.abs(u - du) < 90) R *= 0.6;
        const x = X(u), by = gy + c.rnd(2, fh * 0.1), cy = by - R * 2.1, g = c.el("g", {}, far);
        S(g, `M${f(x)} ${f(by)}V${f(cy)}M${f(x)} ${f(cy + R * 0.7)}l${f(R * 0.4)} ${f(-R * 0.5)}`, { stroke: ink, "stroke-width": 1.6 });
        c.el("circle", { cx: f(x), cy: f(cy), r: f(R), fill: mix(bg, i % 2 ? c2 : c3, 0.42) }, g);
        L(g, circ(x, cy, R), { col: i % 2 ? c2 : c3, w: 1.4, echo: ink, at: 700 + i * 130, period: 6000 + i * 500 });
        g.style.transformBox = "view-box"; g.style.transformOrigin = `${f(x)}px ${f(by)}px`;
        if (c.loop) g.animate([{ transform: "rotate(-1.3deg)" }, { transform: "rotate(1.3deg)" }], { duration: 3200 + i * 400, delay: -i * 600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
      if (!sPanda && !nd) c.draw(S(far, "M-22 0v-14M22 0v-14M-26 -14h52M-26 -27h52M-22 -14v-13M22 -14v-13", { stroke: ink, "stroke-width": 1.6, transform: `translate(${f(X(306))} ${f(gy + fh * 0.24)})` }), 900, 1500);
    } else {
      const d1 = ridge((u) => gy - H * (0.05 + 0.05 * Math.sin(u / 70 + ph)), mix(bg, c2, 0.25)), d2 = ridge((u) => gy + H * 0.035 - H * 0.03 * Math.sin(u / 45 + ph * 2), mix(bg, c2, 0.4));
      L(far, d1, { col: c2, w: 1.3, at: 500, opacity: 0.9 }); L(far, d2, { col: c3, w: 1.3, at: 700, run: paper, runDur: 10000 });
      if (!nd) [0.14, 0.22].forEach((q, i) => L(far, `M${f(X(-30 + i * 90))} ${f(gy + fh * q)}q40 -5 80 0t80 0t80 0`, { col: paper, w: 1.2, opacity: 0.5, echo: c3, at: 1200 + i * 300, period: 7000 + i * 1500 }));
    }
    if (!c.still) far.animate([{ transform: `translateY(${f(fh * 0.5)}px)`, opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* the rise they are on, its edge a running line, grass moving on it */
    const fu = pose === "walk" ? 134 : 120, mp = []; for (let u = lo; u <= hi + 1; u += 30) mp.push([X(u), topY(u)]);
    const mound = c.el("g", {}, fgG), md = smooth(mp);
    c.el("path", { d: md + `L${f(mp[mp.length - 1][0])} ${f(B + 8)}L${f(mp[0][0])} ${f(B + 8)}Z`, fill: moundC }, mound);
    if (place === "park") c.el("path", { d: `M${f(X(170))} ${f(B + 6)}Q${f(X(118))} ${f(B - fh * 0.35)} ${f(X(126))} ${f(topY(126) + 3)}L${f(X(144))} ${f(topY(144) + 3)}Q${f(X(152))} ${f(B - fh * 0.35)} ${f(X(250))} ${f(B + 6)}Z`, fill: mix(moundC, paper, 0.22) }, mound);
    L(mound, md, { col: c3, w: nd ? 3 : 1.6, echo: c2, run: paper, runDur: 9000, at: 600, period: 8200 });
    for (let i = 0; i < (nd ? 0 : 10); i++) { const u = c.rnd(8, 392); if (Math.abs(u - fu) < 36 || (sPanda && Math.abs(u - 312) < 46)) continue;
      const x = X(u), y = topY(u) + 2, h = c.rnd(8, 13), t = S(mound, `M${f(x)} ${f(y)}q-3 ${f(-h * 0.6)} -6 ${f(-h * 0.8)}M${f(x)} ${f(y)}v${f(-h)}M${f(x)} ${f(y)}q3 ${f(-h * 0.6)} 6 ${f(-h * 0.75)}`, { stroke: i % 2 ? c2 : c3, "stroke-width": 1.3 });
      t.style.transformBox = "fill-box"; t.style.transformOrigin = "50% 100%"; c.draw(t, 500, 1300 + i * 90);
      if (c.loop) t.animate([{ transform: "skewX(-9deg)" }, { transform: "skewX(9deg)" }], { duration: c.rnd(1700, 2600), delay: -c.rnd(0, 2000), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    if (!c.still) mound.animate([{ transform: `translateY(${f(fh + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 200, fill: "both", easing: ease });
    const own = (c.spec.props || []).length && !nd ? c.props.find((id) => !/^(knot|figure)$/.test(id)) : null;
    if (own) { const sz = Math.min(40, H * 0.09); prop(c, fgG, own, X(40), topY(40) - sz * 0.45, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2600, dur: 1200 }); }
  
    /* the figure: one line with two colour lines riding beside it */
    const sitting = pose === "sit" || pose === "zen", s = Math.min(1.25, H * (sitting ? 0.2 : 0.3) / (sitting ? 105 : 188)) * (nd ? 1.5 : 1), lw = (nd ? 3.4 : 2.1) / s, baseY = topY(fu) + 3;
    const G = c.el("g", { transform: `translate(${f(X(fu))} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G);
    const part = () => { const g = c.el("g", {}, W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((Lr, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, Lr); if (thin) p.setAttribute("stroke-width", f(lw * 0.6)); c.draw(p, 900, 1200 + di * 110 + (2 - i) * 90); }); di++; };
    const body = part(), movers = [];
    const head = (x, y, R) => { ln(body, circ(x, y, R));
      ln(body, hair === 2 ? `M${f(x + R * 0.4)} ${f(y - R)}Q${f(x - R * 1.6)} ${f(y - R * 0.9)} ${f(x - R * 1.25)} ${f(y + R * 1.5)}` : `M${f(x - R)} ${f(y - 1)}Q${f(x - R * 0.9)} ${f(y - R * 1.3)} ${f(x + R * 0.55)} ${f(y - R * 0.95)}`);
      if (hair === 1) ln(body, circ(x - R * 1.05, y - R * 0.8, R * 0.42)); };
    if (pose === "zen") {
      ln(body, "M-38 -11C-39 -23 -22 -29 0 -27C20 -29 41 -23 40 -11C40 -2 20 0 0 -2C-20 0 -38 -1 -38 -11Z"); ln(body, "M-22 -17Q0 -7 26 -19", true);
      ln(body, "M-20 -27C-22 -44 -22 -68 -16 -82Q-12 -88 -7 -90M1 -90Q7 -88 11 -82C17 -68 18 -44 16 -27");
      ln(body, "M-17 -78C-32 -62 -36 -40 -30 -22"); ln(body, "M12 -78C27 -62 31 -40 27 -22"); ln(body, circ(-29, -19, 3.6) + circ(26, -19, 3.6), true);
      ln(body, circ(-3, -103, 13.5)); ln(body, "M-16.5 -103C-19 -116 -11 -121 -2 -120.5C7 -120 13 -114 10.5 -103C8 -110 4 -114 -2 -113C-8 -114 -14 -110 -16.5 -103");
      if (hair === 1) ln(body, circ(-3, -125, 5.5)); if (hair === 2) ln(body, "M-16 -106C-21 -90 -20 -78 -17 -70M10 -106C15 -90 14 -78 11 -70");
      ln(body, "M-8 -102q2.5 2 5 0M1 -102q2.5 2 5 0", true);
      movers.push((t) => W.setAttribute("transform", `translate(0 ${f(Math.sin(t / 1700) * 1.2)}) scale(1 ${(1 + Math.sin(t / 1700) * 0.012).toFixed(4)})`));
      const hx = X(fu) - dir * 3 * s, hy = baseY - 103 * s;
      if (c.still) c.el("circle", { cx: f(hx), cy: f(hy), r: f(27 * s), fill: "none", stroke: c3, "stroke-width": 1.3, opacity: 0.6 }, fx);
      c.after(3000, () => c.every(3400, () => { const e = c.el("circle", { cx: f(hx), cy: f(hy), r: 6, fill: "none", stroke: c3, "stroke-width": 1.4 }, fx);
        e.animate([{ r: 14 * s, opacity: 0.8 }, { r: 58 * s, opacity: 0 }], { duration: 3200, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); }));
    } else if (pose === "sit") {
      head(-8, -96, 13); ln(body, smooth([[-10, -83], [-20, -62], [-26, -34], [-24, -8]]));
      ln(body, smooth([[-24, -8], [0, -30], [20, -46], [30, -22], [38, -2], [52, 0]])); ln(body, smooth([[-20, -4], [4, -24], [12, -38], [22, -18], [28, -1], [42, 0]]));
      ln(body, smooth([[-12, -76], [2, -58], [18, -48]])); ln(body, smooth([[-14, -76], [-34, -48], [-42, -2]]));
      movers.push((t) => W.setAttribute("transform", `rotate(${f(Math.sin(t / 1900) * 0.9)})`));
    } else if (pose === "watch") {
      const st = c.rnd(-3, 5); head(2, -177, 14);
      ln(body, smooth([[-2, -163], [-13, -148], [-15, -118], [-11, -90], [-16 - st, -46], [-14 - st, -3], [2 - st, 0]]));
      ln(body, smooth([[6, -162], [10, -142], [8, -112], [1, -90], [10 + st, -48], [8 + st, -3], [24 + st, 0]]));
      ln(body, smooth([[-10, -150], [6, -134], [18, -160], [20, -172]])); ln(body, smooth([[9, -148], [24, -146], [27, -166]]));
      ln(body, "M15 -183h17v10h-17Z" + circ(35, -178, 4.5));
      movers.push((t) => W.setAttribute("transform", `rotate(${f(-1.5 + Math.sin(t / 2300) * 2.2)})`));
    } else {
      head(3, -174, 13.5); ln(body, smooth([[-6, -160], [-11, -128], [-8, -94], [9, -94], [12, -128], [7, -160]]));
      const l1 = part(), l2 = part(), a1 = part(), a2 = part();
      ln(l1, "M-3 -94L-2 -48L-4 -2H9"); ln(l2, "M4 -94L5 -48L3 -2H16"); ln(a1, "M0 -152L-3 -122L4 -100"); ln(a2, "M2 -152L5 -122L12 -102");
      movers.push((t) => { const a = Math.sin(t / 420) * 17; l1.setAttribute("transform", `rotate(${f(a)} 0 -94)`); l2.setAttribute("transform", `rotate(${f(-a)} 0 -94)`);
        a1.setAttribute("transform", `rotate(${f(-a * 0.8)} 0 -152)`); a2.setAttribute("transform", `rotate(${f(a * 0.8)} 0 -152)`); W.setAttribute("transform", `translate(0 ${f(-Math.abs(Math.cos(t / 420)) * 1.6)})`); });
    }
  
    /* a panda in the bamboo, for those who love them */
    if (sPanda && !nd) { const pu = 312, px = X(pu), py = topY(pu) + 5, q = Math.min(1.15, H * 0.2 / 90), dark = light ? ink : mix(bg, "#000000", 0.35), leaf = mix(c2, bg, 0.12);
      const leafD = (l) => `M0 0Q${f(l / 2)} ${f(-l * 0.24)} ${f(l)} 0Q${f(l / 2)} ${f(l * 0.24)} 0 0Z`;
      [-36, 32, 50, 64].forEach((off, i) => { const x = X(pu + off), y0 = topY(pu + off) + 4, top = gy - H * c.rnd(0.12, 0.22), lean = dir * c.rnd(-5, 9), g = c.el("g", {}, critG);
        L(g, `M${f(x)} ${f(y0)}L${f(x + lean)} ${f(top)}`, { col: leaf, w: 3, echo: c3, at: 1200 + i * 150, period: 6000 + i * 600 });
        for (let j = 1; j < 4; j++) { const u = j / 4, jx = x + lean * u, jy = y0 + (top - y0) * u; S(g, `M${f(jx - 3)} ${f(jy)}h6`, { stroke: ink, "stroke-width": 1.1, opacity: 0.8 }); }
        [[-150, 16], [-40, 18], [-95, 14]].forEach(([a, l]) => c.fade(c.el("path", { d: leafD(l), fill: leaf, transform: `translate(${f(x + lean)} ${f(top + 3)}) rotate(${a})` }, g), 600, 2000 + i * 150));
        g.style.transformBox = "view-box"; g.style.transformOrigin = `${f(x)}px ${f(y0)}px`;
        if (c.loop) g.animate([{ transform: "rotate(-1.6deg)" }, { transform: "rotate(1.6deg)" }], { duration: 3000 + i * 500, delay: -i * 700, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
      const g = c.el("g", { transform: `translate(${f(px)} ${f(py)}) scale(${(dir * q).toFixed(3)} ${q.toFixed(3)})`, stroke: ink, "stroke-width": f(1.1 / q), "stroke-linejoin": "round", "stroke-linecap": "round" }, critG);
      c.el("ellipse", { cx: 0, cy: -28, rx: 31, ry: 28, fill: paper }, g); c.el("ellipse", { cx: -21, cy: -7, rx: 13, ry: 9, fill: dark }, g); c.el("ellipse", { cx: 21, cy: -7, rx: 13, ry: 9, fill: dark }, g);
      c.el("ellipse", { cx: -25, cy: -34, rx: 9, ry: 16, fill: dark, transform: "rotate(18 -25 -34)" }, g);
      const hg = c.el("g", {}, g); c.el("circle", { cx: -17, cy: -80, r: 8.5, fill: dark }, hg); c.el("circle", { cx: 17, cy: -80, r: 8.5, fill: dark }, hg); c.el("circle", { cx: 0, cy: -62, r: 23, fill: paper }, hg);
      c.el("ellipse", { cx: -9.5, cy: -63, rx: 6, ry: 8, fill: dark, transform: "rotate(22 -9.5 -63)" }, hg); c.el("ellipse", { cx: 9.5, cy: -63, rx: 6, ry: 8, fill: dark, transform: "rotate(-22 9.5 -63)" }, hg);
      c.el("circle", { cx: -8.5, cy: -63.5, r: 1.6, fill: paper, stroke: "none" }, hg); c.el("circle", { cx: 8.5, cy: -63.5, r: 1.6, fill: paper, stroke: "none" }, hg);
      c.el("ellipse", { cx: 0, cy: -54, rx: 3.2, ry: 2.2, fill: dark }, hg); c.el("path", { d: "M0 -52v3q-3 3-6 0M0 -49q3 3 6 0", fill: "none" }, hg);
      const sg = c.el("g", {}, g); c.el("path", { d: "M8 -22L34 -74", fill: "none", stroke: leaf, "stroke-width": 3.4 }, sg);
      c.el("path", { d: leafD(17), fill: leaf, stroke: "none", transform: "translate(34 -74) rotate(-20)" }, sg); c.el("path", { d: leafD(15), fill: leaf, stroke: "none", transform: "translate(31 -68) rotate(-150)" }, sg);
      c.el("ellipse", { cx: 20, cy: -38, rx: 9, ry: 15, fill: dark, transform: "rotate(-30 20 -38)" }, g);
      hg.style.transformBox = "fill-box"; hg.style.transformOrigin = "50% 100%"; sg.style.transformBox = "fill-box"; sg.style.transformOrigin = "0% 100%";
      c.fade(g, 800, 1500);
      if (c.loop) { hg.animate([{ transform: "rotate(-3deg)" }, { transform: "rotate(3deg) translateY(1px)" }], { duration: 560, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
        sg.animate([{ transform: "rotate(-4deg)" }, { transform: "rotate(5deg)" }], { duration: 1120, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
    }
  
    /* birdwatchers: one bird close by on a branch, cocking its head */
    if (sBird && !sPanda && !nd) { const yb = sMoon ? gy - H * 0.03 : T + H * 0.56, bx = X(350), q = tall ? 1.5 : 1.15, dim = mix(c3, bg, 0.32);
      L(critG, `M${f(X(416))} ${f(yb + 4)}C${f(X(380))} ${f(yb - 4)} ${f(X(346))} ${f(yb + 6)} ${f(X(300))} ${f(yb - 3)}M${f(X(372))} ${f(yb)}q${f(-dir * 10)} -12 ${f(-dir * 22)} -15`, { col: ink, w: 2.2, echo: c2, at: 1300, period: 7000 });
      const g = c.el("g", { transform: `translate(${f(bx)} ${f(yb + 1)}) scale(${(dir * q).toFixed(3)} ${q.toFixed(3)})` }, critG), bb = c.el("g", {}, g);
      c.el("path", { d: "M11 -6l14 7h-12Z", fill: dim }, bb); S(bb, "M-2 -2v5M3 -2v5", { stroke: ink, "stroke-width": 1.1 });
      c.el("ellipse", { cx: 0, cy: -10, rx: 13, ry: 9, fill: c3, transform: "rotate(-20 0 -10)" }, bb); c.el("path", { d: "M-4 -12q8 -6 14 4q-8 4 -14 -4Z", fill: dim }, bb);
      const hd = c.el("g", {}, bb); c.el("path", { d: "M-16 -21l-8 2l8 2.5Z", fill: sunC }, hd); c.el("circle", { cx: -11, cy: -19, r: 6.5, fill: c3 }, hd); c.el("circle", { cx: -12.5, cy: -20.5, r: 1.1, fill: bg }, hd);
      hd.style.transformBox = "fill-box"; hd.style.transformOrigin = "70% 80%"; bb.style.transformBox = "fill-box"; bb.style.transformOrigin = "50% 100%";
      c.fade(g, 700, 2000);
      if (c.loop) { hd.animate([{ transform: "rotate(0deg)", offset: 0 }, { transform: "rotate(0deg)", offset: 0.55 }, { transform: "rotate(-16deg)", offset: 0.62 }, { transform: "rotate(-16deg)", offset: 0.85 }, { transform: "rotate(0deg)", offset: 0.92 }, { transform: "rotate(0deg)", offset: 1 }], { duration: 3800, iterations: Infinity });
        bb.animate([{ transform: "translateY(0px)", offset: 0 }, { transform: "translateY(0px)", offset: 0.9 }, { transform: "translateY(-5px)", offset: 0.95 }, { transform: "translateY(0px)", offset: 1 }], { duration: 5200, iterations: Infinity }); }
    }
  
    /* the flock crossing the sky, wings beating */
    const nB = nd ? 2 : sBird ? 7 : place === "sea" ? 4 : 3, by0 = T + H * (nd ? 0.14 : w0 || w1 ? 0.29 : 0.14), by1 = gy - H * 0.1, span = X1 - X0 + 80, birds = [];
    for (let i = 0; i < nB; i++) { const sw = nd ? 3.2 : 1.6;
      birds.push({ e: S(flyG, "", { stroke: c3, "stroke-width": sw * 0.85, opacity: 0.9, transform: "translate(1.6 1.6)" }), p: S(flyG, "", { stroke: ink, "stroke-width": sw }),
        x: nd ? 0.3 + i * 0.22 : c.rnd(0, 1), y: by0 + (by1 - by0) * (0.1 + 0.6 * ((i * 0.37) % 1)), sp: c.rnd(0.8, 1.25), w: c.rnd(7, 11) * (nd ? 2.2 : tall ? 1.25 : 1), ph: c.rnd(0, TAU) }); }
    c.fade(flyG, 900, 1800);
    c.frame((t) => {
      birds.forEach((b) => { const u = (((b.x + dir * t / 38000 * b.sp) % 1) + 1) % 1, x = X0 - 40 + u * span, y = b.y + Math.sin(t / 1700 + b.ph) * 5, a = Math.sin(t / 190 * b.sp + b.ph), w = b.w, ty = y - w * 0.45 * a, cy = y - w * 0.5 - w * 0.2 * a;
        const d = `M${f(x - w)} ${f(ty)}Q${f(x - w * 0.45)} ${f(cy)} ${f(x)} ${f(y)}Q${f(x + w * 0.45)} ${f(cy)} ${f(x + w)} ${f(ty)}`; b.p.setAttribute("d", d); b.e.setAttribute("d", d); });
      movers.forEach((m) => m(t));
    }, 30);
  
    if (nd) return;
    /* their words: one in script high in the sky — ONE line of text that writes itself, its colour lines are <use> echoes of it (never a second copy of the word); a line under it, a line on the ground */
    const cap = Math.min(50, H * 0.1), wy = T + H * 0.12;
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0";
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, wy + cap * 0.62 + 14, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 260 });
    if (w2) { const t = label(c, wordsG, w2, X(282), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 200 }); if (t) t.setAttribute("stroke", moundC); }
  };

  // summitflat — a mountain day: one big peak with offset-colour ridgelines, a switchback trail (or a rope, or ski tracks) with a small figure moving on it, sun behind the shoulder, summit flag, cairn and pines; their words in the sky, on the summit and at the trailhead
  TEMPLATES.summitflat = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", skyInk = light ? c.fg : paper;
    const best = (on, list) => list.slice().sort((a, b) => contrast(b, on) - contrast(a, on))[0];
    const rock = c.theme.low || c1, ink = best(rock, [paper, bg, c.fg]), shade = mix(rock, best(ink, [bg, c.fg, paper]), 0.24);
  
    /* node: a small emblem — the peak, its three ridgelines, the sun, the way up, the flag */
    if (c.node) {
      const g = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), rd = "M30 332L112 214L138 236L204 86L258 192L296 150L372 332";
      c.fade(c.el("circle", { cx: 268, cy: 150, r: 64, fill: sunC }, g), 700, 0);
      c.el("path", { d: rd + "Z", fill: rock }, g);
      c.el("path", { d: "M204 86L258 192L296 150L372 332H236L262 262L226 204Z", fill: shade }, g);
      c.el("path", { d: "M204 86L234 144L220 134L206 156L190 138L174 154Z", fill: paper }, g);
      [[c2, 5, { transform: "translate(8 -16)" }], [c3, 5, { transform: "translate(-6 -8)" }], [skyInk, 7, {}]].forEach(([col, w, a], i) => c.draw(c.el("path", Object.assign({ d: rd, stroke: col, "stroke-width": w }, a), g), 1100, 200 + i * 140));
      c.draw(c.el("path", { d: smooth([[96, 328], [176, 298], [122, 264], [212, 238], [172, 206], [214, 180], [204, 156]]), stroke: ink, "stroke-width": 6 }, g), 1200, 700);
      c.draw(c.el("path", { d: "M204 86V40", stroke: skyInk, "stroke-width": 5 }, g), 400, 1300);
      c.fade(c.el("path", { d: "M204 40L242 51L204 64Z", fill: sunC }, g), 400, 1600);
      return;
    }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12, flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x);
    const uL = flip ? 400 - X1 : X0, uR = flip ? 400 - X0 : X1;
    const W = c.words.map((w) => String(w).trim()).filter(Boolean), all = W.join(" ").toLowerCase();
    const guess = c.pick(["hike", "hike", "hike", "climb", "ski"]), mode = /climb|boulder|crag|攀/.test(all) ? "climb" : /ski|snowboard|滑雪/.test(all) ? "ski" : /hik|trek|walk|trail|徒步/.test(all) ? "hike" : guess;
    const by = W[0] ? T + (tall ? 118 : 78) : T + (tall ? 60 : 34), peakY = by + (W[1] ? 44 : 22), gy = B - H * 0.16, D = gy - peakY, sxu = c.rnd(150, 200), px = X(sxu);
    const defs = c.el("defs"), skyG = c.el("g"), sunG = c.el("g"), farG = c.el("g"), cloudG = c.el("g"), mtG = c.el("g", { "stroke-linecap": "round", "stroke-linejoin": "round" }), trailG = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }), fgG = c.el("g", { "stroke-linecap": "round", "stroke-linejoin": "round" }), figG = c.el("g"), wordG = c.el("g");
    const poly = (pts) => pts.map((p, i) => (i ? "L" : "M") + f(X(p[0])) + " " + f(p[1])).join("");
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const rise = (g, dy, dur, delay) => { if (!c.still) g.animate([{ transform: `translateY(${f(dy)}px)`, opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: dur, delay, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" }); };
  
    /* the sky: thin air glowing towards the valley, a few stars, the sun behind the shoulder of the mountain */
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, skyG);
    const gid = c.uid + "sm", gr = c.el("linearGradient", { id: gid, gradientUnits: "userSpaceOnUse", x1: 0, y1: f(peakY - 30), x2: 0, y2: f(gy) }, defs);
    c.el("stop", { offset: 0, "stop-color": c1, "stop-opacity": 0 }, gr); c.el("stop", { offset: 0.7, "stop-color": c1, "stop-opacity": 0.28 }, gr); c.el("stop", { offset: 1, "stop-color": mix(c1, c3, 0.55), "stop-opacity": 0.58 }, gr);
    c.fade(c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(gy - T + 10), fill: `url(#${gid})` }, skyG), 2000, 300);
    if (!light) for (let i = 0; i < (c.card ? 14 : 26); i++) { const d = c.el("circle", { cx: f(c.rnd(X0, X1)), cy: f(c.rnd(T + 6, peakY + D * 0.3)), r: f(c.rnd(0.6, 1.4)), fill: skyInk, opacity: f(c.rnd(0.25, 0.75)) }, skyG); if (c.loop && i % 3 === 0) d.animate([{ opacity: 0.1 }, { opacity: 0.9 }], { duration: c.rnd(1500, 3200), direction: "alternate", iterations: Infinity, delay: -c.rnd(0, 3000) }); }
    const sr = tall ? 66 : c.rnd(40, 50), sunX = X(sxu + c.rnd(96, 130)), sunY = peakY + D * c.rnd(0.2, 0.36), sun = c.el("g", {}, sunG);
    c.el("circle", { cx: f(sunX), cy: f(sunY), r: f(sr), fill: sunC }, sun);
    c.draw(c.el("circle", { cx: f(sunX), cy: f(sunY), r: f(sr - 7), fill: "none", stroke: c3, "stroke-width": 1.5, opacity: 0.9 }, sun), 1400, 1200);
    const halo = c.el("circle", { cx: f(sunX), cy: f(sunY), r: f(sr + 10), fill: "none", stroke: c3, "stroke-width": 2, "stroke-dasharray": "2 9", "stroke-linecap": "round" }, sun);
    halo.style.transformBox = "view-box"; halo.style.transformOrigin = `${f(sunX)}px ${f(sunY)}px`; c.fade(halo, 900, 1500);
    if (c.loop) halo.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 90000, iterations: Infinity });
    rise(sun, sr * 1.6, 2000, 200);
    for (let i = 0; i < 3; i++) { const bx = X(c.rnd(Math.max(uL + 20, 20), sxu - 70)), b0 = peakY + 8 + c.rnd(0, D * 0.22), w = c.rnd(5, 8), b = c.el("path", { d: `M${f(bx - w)} ${f(b0)}q${f(w / 2)} ${f(-w * 0.8)} ${f(w)} 0q${f(w / 2)} ${f(-w * 0.8)} ${f(w)} 0`, fill: "none", stroke: skyInk, "stroke-width": 1.4, "stroke-linecap": "round" }, skyG);
      c.fade(b, 600, 2200 + i * 200, 0.9); if (c.loop) b.animate([{ transform: "translate(0,0)" }, { transform: `translate(${f(c.rnd(6, 14))}px,${f(c.rnd(-7, -3))}px)` }], { duration: c.rnd(2600, 4200), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
  
    /* far ranges, and bands of cloud passing between them and the peak */
    for (let j = 0; j < 2; j++) { const pts = [], st = c.rnd(38, 52); let k = 0;
      for (let x = uL - 12; x < uR + st; x += st, k++) pts.push([x, peakY + D * (0.4 + j * 0.2) + (k % 2 ? 1 : -1) * c.rnd(8, 24)]);
      const g = c.el("g", {}, farG); c.el("path", { d: poly(pts) + `L${f(X(pts[pts.length - 1][0]))} ${f(B + 6)}L${f(X(pts[0][0]))} ${f(B + 6)}Z`, fill: mix(bg, j ? c2 : c1, 0.26 + j * 0.16) }, g); rise(g, 50, 1100, 250 + j * 200); }
    const bh = tall ? 9 : 7, span = X1 - X0 + 380, tones = [mix(skyInk, bg, 0.3), mix(mix(c1, skyInk, 0.5), bg, 0.35), mix(skyInk, bg, 0.5)];
    const band = (x, y, parts) => parts.map(([dx, row, w]) => `M${f(x + dx + bh / 2)} ${f(y + row * (bh + 2.5))}h${f(w - bh)}a${f(bh / 2)} ${f(bh / 2)} 0 0 1 0 ${f(bh)}h${f(-(w - bh))}a${f(bh / 2)} ${f(bh / 2)} 0 0 1 0 ${f(-bh)}Z`).join("");
    [[c.rnd(0.12, 0.3), 0.2, [[26, 0, 80], [0, 1, 150], [44, 2, 96]]], [c.rnd(0.6, 0.82), 0.36, [[0, 0, 120], [36, 1, 140], [14, 2, 70]]], [c.rnd(0.36, 0.52), 0.56, [[18, 0, 64], [0, 1, 128]]]].forEach(([q, v, parts], i) => { const g = c.el("g", {}, cloudG), e = c.el("path", { d: band(X0 - 190 + span * q, peakY + D * v, parts), fill: tones[i] }, g), dur = 80000 + i * 16000;
      c.fade(e, 1600, 500 + i * 250);
      if (c.loop) g.animate([{ transform: `translateX(${f(-span * q)}px)` }, { transform: `translateX(${f(span * (1 - q))}px)` }], { duration: dur, delay: -dur * q, iterations: Infinity, easing: "linear" }); });
  
    /* the mountain: one massif in their main colour, a shadowed face, a snow cap, and the ridge drawn three times in offset colour */
    const right = uR + 8, R = [[uL - 8, gy - 10]];
    for (let k = 1; k < 5; k++) R.push([uL - 8 + (sxu - uL + 8) * k / 5 + c.rnd(-6, 6), gy - 10 + (peakY - gy + 10) * k / 5 + (k % 2 ? 7 : -5) + c.rnd(-4, 4)]);
    const si = R.length, shx = sxu + c.rnd(124, 148); R.push([sxu, peakY]);
    R.push([sxu + 30 + c.rnd(-4, 4), peakY + D * 0.2], [sxu + 60, peakY + D * 0.37 + c.rnd(-5, 5)], [sxu + 88, peakY + D * 0.5], [shx, peakY + D * c.rnd(0.3, 0.38)], [shx + (right - shx) * 0.4, peakY + D * 0.6], [shx + (right - shx) * 0.72, peakY + D * 0.74 + c.rnd(-6, 6)], [right, gy - 18]);
    const rd = poly(R), S = R[si], sa = lerp(S, R[si - 1], 0.8), sb = lerp(S, R[si + 1], 0.85);
    c.el("path", { d: rd + `L${f(X(right))} ${f(B + 6)}L${f(X(uL - 8))} ${f(B + 6)}Z`, fill: rock }, mtG);
    c.el("path", { d: poly([S].concat(R.slice(si + 1), [[right, B + 6], [sxu + 12, B + 6], [sxu + 26, peakY + D * 0.85], [sxu - 4, peakY + D * 0.55], [sxu + 14, peakY + D * 0.3]])) + "Z", fill: shade }, mtG);
    c.el("path", { d: poly([S, sb].concat([1, 2, 3].map((q) => { const p = lerp(sb, sa, q / 4); return [p[0], p[1] + (q % 2 ? -8 : 6)]; }), [sa])) + "Z", fill: paper }, mtG);
    c.draw(c.el("path", { d: R.slice(1, -1).map((p, i) => { if (i + 1 === si) return ""; const sg = p[0] < sxu ? 1 : -1; return poly([p, [p[0] + sg * c.rnd(6, 14), p[1] + c.rnd(18, 30)], [p[0] + sg * c.rnd(0, 8), p[1] + c.rnd(40, 62)]]); }).join(""), fill: "none", stroke: ink, "stroke-width": 1.2, opacity: 0.42 }, mtG), 1400, 1500);
    [[c2, 1.3, { transform: "translate(3 -7)", opacity: 0.85 }], [c3, 1.5, { transform: "translate(-2 -3.5)" }], [skyInk, 2.2, {}]].forEach(([col, w, a], i) => c.draw(c.el("path", Object.assign({ d: rd, fill: "none", stroke: col, "stroke-width": w }, a), mtG), 1700, 1100 + (2 - i) * 160));
    rise(mtG, 70, 1200, 350);
  
    /* the way up: switchbacks for a walker, a near-straight rope for a climber, twin tracks for a skier */
    const startY = B - (c.card ? 58 : tall ? 60 : 46), sx0 = sxu - (mode === "climb" ? c.rnd(10, 30) : c.rnd(40, 80)), n = mode === "climb" ? 5 : c.int(5, 7), amp0 = mode === "climb" ? 13 : c.rnd(44, 60), endY = peakY + 3, tp = [];
    for (let i = 0; i <= n; i++) { const t = i / n, a = i && i < n ? (i % 2 ? 1 : -1) * amp0 * (1 - t) : 0; tp.push([Math.min(376, Math.max(24, sx0 + (sxu - sx0) * t + a)), startY + (endY - startY) * t]); }
    const td = smooth(tp.map((p) => [X(p[0]), p[1]])), probe = c.el("path", { d: td, stroke: "none" }, trailG);
    let TL = 0; try { TL = probe.getTotalLength(); } catch (e) {}
    const at = (t) => { if (TL) { try { const p = probe.getPointAtLength(TL * t); return [p.x, p.y]; } catch (e) {} } const q = t * n, i = Math.min(n - 1, Math.floor(q)), u = q - i; return [X(tp[i][0] + (tp[i + 1][0] - tp[i][0]) * u), tp[i][1] + (tp[i + 1][1] - tp[i][1]) * u]; };
    c.draw(c.el("path", { d: td, stroke: c3, "stroke-width": 1.2, opacity: 0.8, transform: "translate(2 3)" }, trailG), 2200, 1700, "ease-in-out");
    if (mode === "hike") c.fade(c.el("path", { d: td, stroke: ink, "stroke-width": 2, "stroke-dasharray": "5 6" }, trailG), 1100, 2300);
    else if (mode === "ski") [-2.2, 2.2].forEach((dx, i) => c.draw(c.el("path", { d: td, stroke: ink, "stroke-width": 1.4, transform: `translate(${dx} 0)` }, trailG), 2200, 1800 + i * 120, "ease-in-out"));
    else { c.draw(c.el("path", { d: td, stroke: ink, "stroke-width": 1.6 }, trailG), 2200, 1800, "ease-in-out"); tp.slice(1, -1).forEach((p, i) => c.fade(c.el("circle", { cx: f(X(p[0])), cy: f(p[1]), r: 2.6, fill: sunC, stroke: ink, "stroke-width": 1.2 }, trailG), 300, 2400 + i * 200)); }
  
    /* at the foot: a cairn where the way starts, pines, one or two of their things */
    const cu = tp[0][0] - 22, cy0 = startY + 8, cairn = c.el("g", {}, fgG), hasP = (c.spec.props || []).length > 0;
    [[0, 0, 10, 5], [1, -8, 7.5, 4], [-0.5, -14.5, 5, 3.2], [0.5, -20, 3, 2.4]].forEach(([dx, dy, rx, ry]) => c.el("ellipse", { cx: f(X(cu) + dx), cy: f(cy0 + dy), rx, ry, fill: shade, stroke: ink, "stroke-width": 1.5 }, cairn));
    c.fade(cairn, 600, 1900);
    const nT = c.int(5, 8);
    for (let i = 0; i < nT; i++) { const xu = uL + (uR - uL) * (i + c.rnd(0.15, 0.85)) / nT, h = c.rnd(26, 44) * (tall ? 1.3 : 1), yb = B - c.rnd(c.card ? 26 : 8, c.card ? 40 : 30);
      if ((xu > cu - (W[2] ? 95 : 26) && xu < tp[0][0] + 30) || (hasP && xu > 262 && xu < 376)) continue;
      const x = X(xu), g = c.el("g", {}, fgG); let d = "";
      for (let k = 0; k < 3; k++) { const w = h * (0.3 - k * 0.07), y0 = yb - h * (0.16 + k * 0.24); d += `M${f(x - w)} ${f(y0)}L${f(x)} ${f(y0 - h * 0.36)}L${f(x + w)} ${f(y0)}Z`; }
      c.el("path", { d: `M${f(x)} ${f(yb)}V${f(yb - h * 0.2)}`, stroke: ink, "stroke-width": 1.6, fill: "none" }, g);
      c.el("path", { d, fill: "none", stroke: c3, "stroke-width": 1.1, opacity: 0.85, transform: "translate(2 1.5)" }, g);
      c.el("path", { d, fill: shade, stroke: ink, "stroke-width": 1.4 }, g);
      rise(g, 24, 800, 1300 + i * 110);
      if (c.loop) { const s2 = c.el("g", {}, fgG); s2.appendChild(g); s2.style.transformBox = "fill-box"; s2.style.transformOrigin = "50% 100%"; s2.animate([{ transform: "skewX(-1.6deg)" }, { transform: "skewX(2deg)" }], { duration: c.rnd(1900, 3000), direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); } }
    if (hasP) c.props.slice(0, 2).forEach((id, i) => prop(c, fgG, id, X(i ? 292 : 340), B - (c.card ? 50 : 36) + (i ? 6 : 0), i ? 26 : 40, { colors: [ink, c3, ink], echo: 1, width: 1.9, delay: 2600 + i * 300, dur: 1200 }));
  
    /* the summit flag, and spindrift blowing off the top */
    const flag = c.el("g", {}, fgG), pen = c.el("path", { d: `M${f(px)} ${f(peakY - 22)}l14 4.5l-14 5.5Z`, fill: sunC }, flag);
    c.draw(c.el("path", { d: `M${f(px)} ${f(peakY + 2)}V${f(peakY - 22)}`, stroke: skyInk, "stroke-width": 1.8, fill: "none" }, flag), 500, 2400);
    c.fade(pen, 400, 2800); pen.style.transformBox = "fill-box"; pen.style.transformOrigin = "0% 50%";
    if (c.loop) pen.animate([{ transform: "skewY(-7deg) scaleX(1)" }, { transform: "skewY(8deg) scaleX(.84)" }], { duration: 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    c.after(3200, () => c.every(2600, () => { const y = peakY + c.rnd(0, 8), p = c.el("path", { d: `M${f(px + 4)} ${f(y)}q${f(c.rnd(24, 36))} ${f(c.rnd(-14, -6))} ${f(c.rnd(64, 90))} ${f(c.rnd(-8, 4))}`, fill: "none", stroke: paper, "stroke-width": 1.6, "stroke-linecap": "round", pathLength: 1, opacity: 0.85 }, fgG);
      p.style.strokeDasharray = ".3 1.5"; p.animate([{ strokeDashoffset: 0.3 }, { strokeDashoffset: -1.02 }], { duration: 1500, fill: "both", easing: "cubic-bezier(.3,0,.2,1)" }).onfinish = () => p.remove(); }));
  
    /* the figure: walking with a pack and pole, climbing on the rope, or skiing down — it keeps moving along the way */
    const s = tall ? 50 : 38, fig = c.el("g", { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), P = (x, y) => f(x * s) + " " + f(y * s);
    const pose = (ph) => { const sw = Math.sin(ph), cw = Math.cos(ph);
      if (mode === "climb") { const b = sw * 0.03; return `M${P(0.02, -0.44)}L${P(0.1, -0.78 + b)}M${P(0.1, -0.72 + b)}L${P(0.24, -0.86 + b)}L${P(0.2, -1.08)}M${P(0.1, -0.72 + b)}L${P(0.26, -0.64 + b)}L${P(0.32, -0.8 + b * 2)}M${P(0.02, -0.44)}L${P(0.24, -0.34 + b)}L${P(0.2, -0.14)}M${P(0.02, -0.44)}L${P(0.08, -0.2)}L${P(-0.04, 0)}`; }
      if (mode === "ski") { const b = sw * 0.015; return `M${P(-0.06, -0.4 + b)}L${P(0.1, -0.72 + b)}M${P(0.1, -0.66 + b)}L${P(0.24, -0.52 + b)}L${P(0.16, -0.42 + b)}L${P(-0.3, -0.06)}M${P(-0.06, -0.4 + b)}L${P(0.16, -0.24)}L${P(0.02, -0.02)}M${P(-0.42, 0)}L${P(0.4, 0)}Q${P(0.48, 0)} ${P(0.5, -0.07)}`; }
      const leg = (q) => { const lx = 0.17 * q * sw, ly = -Math.max(0, q * cw) * 0.06; return `M${P(0, -0.42)}L${P(lx / 2 + 0.07, -0.21 + ly / 2)}L${P(lx, ly)}`; };
      return `M${P(0, -0.42)}L${P(0.07, -0.77)}M${P(0.06, -0.7)}L${P(0.15, -0.56)}L${P(0.25 + 0.04 * sw, -0.52)}L${P(0.31 + 0.07 * sw, 0)}` + leg(1) + leg(-1); };
    const echo = c.el("path", { stroke: c3, "stroke-width": 1.6, opacity: 0.9, transform: "translate(1.8 1.6)" }, fig);
    if (mode === "hike") c.el("path", { d: `M${P(-0.03, -0.75)}Q${P(-0.27, -0.78)} ${P(-0.25, -0.57)}Q${P(-0.23, -0.42)} ${P(-0.05, -0.45)}Z`, fill: sunC, stroke: ink, "stroke-width": 1.5 }, fig);
    else if (mode === "climb") c.el("circle", { cx: f(-0.07 * s), cy: f(-0.4 * s), r: f(0.065 * s), fill: sunC, stroke: ink, "stroke-width": 1.3 }, fig);
    else c.el("path", { d: `M${P(0.08, -0.75)}Q${P(-0.08, -0.82)} ${P(-0.22, -0.7)}`, stroke: sunC, "stroke-width": 3 }, fig);
    const body = c.el("path", { stroke: ink, "stroke-width": 2.2 }, fig);
    c.el("circle", { cx: f(0.12 * s), cy: f(-0.89 * s), r: f(0.1 * s), fill: rock, stroke: ink, "stroke-width": 2 }, fig);
    c.fade(figG, 700, 2700);
    const p0 = c.rnd(0.15, 0.85), lo = 0.1, hi = 0.84;
    c.frame((ms) => { let t, up = 1, op = 1;
      if (mode === "ski") { const u = (p0 + ms / 26000) % 1; t = hi - (hi - lo) * u; if (c.loop) op = Math.max(0, Math.min(1, u * 12, (1 - u) * 12)); }
      else { const u = (p0 + ms / (mode === "climb" ? 150000 : 110000)) % 2; up = u < 1 ? 1 : -1; t = lo + (hi - lo) * (u < 1 ? u : 2 - u); }
      const a = at(t), b = at(t + (mode === "ski" ? -0.01 : 0.01 * up)), face = b[0] - a[0] >= 0 ? 1 : -1, d = pose(ms / (mode === "climb" ? 700 : mode === "ski" ? 400 : 260));
      fig.setAttribute("transform", `translate(${f(a[0])} ${f(a[1])}) scale(${face} 1)`); fig.setAttribute("opacity", f(op));
      body.setAttribute("d", d); echo.setAttribute("d", d); }, 30);
  
    /* their words: a phrase written once across the sky in script (its two offset colour lines come from a filter, so the word exists only once), a name on the summit, a name at the trailhead */
    if (W[0]) { const fid = c.uid + "wf", fl = c.el("filter", { id: fid, x: "-10%", y: "-30%", width: "120%", height: "160%" }, defs);
      [[c2, -2.5, 3, "a"], [c3, 3, -2, "b"]].forEach(([col, dx, dy, k]) => { c.el("feFlood", { "flood-color": col, result: "f" + k }, fl); c.el("feComposite", { in: "f" + k, in2: "SourceAlpha", operator: "in", result: "c" + k }, fl); c.el("feOffset", { in: "c" + k, dx, dy, result: "o" + k }, fl); });
      const mg = c.el("feMerge", {}, fl); ["oa", "ob", "SourceGraphic"].forEach((i) => c.el("feMergeNode", { in: i }, mg));
      const cap = tall ? 58 : 42, t = text(c, wordG, W[0], { "font-family": SCRIPT, "font-size": 100, "text-anchor": "middle", "dominant-baseline": "middle", x: 200, y: f(T + (tall ? 62 : 42)), fill: skyInk, filter: `url(#${fid})` });
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = W[0].length * 44;
      t.setAttribute("font-size", f(Math.min(cap, 100 * 300 / len)));
      rise(t, -14, 1400, 500); }
    if (W[1]) label(c, wordG, W[1], px, peakY - 30, { size: 11, fill: skyInk, opacity: 0.95, maxW: 170, delay: 3000 });
    if (W[2]) label(c, wordG, W[2], X(cu), startY + 30, { size: 11, opacity: 0.95, maxW: 170, delay: 3300 });
  };

  // petsflat — an evening at home on the rug: a person stroking their cat or dog under an arched window, the pet's name written on the wall, a toy, a bowl and paw prints on the floor
  TEMPLATES.petsflat = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", wallInk = light ? c.fg : paper, rugC = c.theme.low || c1;
    const best = (on, list) => list.slice().sort((a, b) => contrast(b, on) - contrast(a, on))[0];
    // cat or dog: their own words and things decide; otherwise the seed does
    const said = (" " + c.words.join(" ") + " " + (c.spec.props || []).join(" ") + " ").toLowerCase();
    const sayDog = /\b(dogs?|pupp(y|ies)|doggo|perros?|chien|hund)\b|狗|犬/.test(said), sayCat = /\b(cats?|kitt(y|en|ens)|gat[oa]s?|neko|pisic\w*)\b|猫|貓/.test(said);
    const flip = c.rnd(0, 1) < 0.5, coin = c.rnd(0, 1) < 0.4, dog = sayDog === sayCat ? coin : sayDog, day = c.rnd(0, 1) < 0.4, hair = c.int(0, 2), coat = c.int(0, 2);
    const fur = c.pick([paper, mix(c3, paper, 0.5), mix(c2, paper, 0.62), mix(c1, paper, 0.7)]), patch = c.pick([c3, c2, mix(c.fg, bg, 0.5)]);
    const X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1, P = (p) => f(p[0]) + " " + f(p[1]);
    const S = (parent, d, a) => c.el("path", Object.assign({ d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a), parent);
    const ell = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
    const heartD = (x, y, r) => `M${f(x)} ${f(y + r)}C${f(x - 2 * r)} ${f(y - 0.3 * r)} ${f(x - 0.9 * r)} ${f(y - 1.7 * r)} ${f(x)} ${f(y - 0.5 * r)}C${f(x + 0.9 * r)} ${f(y - 1.7 * r)} ${f(x + 2 * r)} ${f(y - 0.3 * r)} ${f(x)} ${f(y + r)}Z`;
    // a flat shape with its line, and one offset colour line riding along
    const shape = (g, d, fill, w, at, echo) => {
      const ink = best(fill, [paper, bg, c.fg]);
      if (echo) c.draw(S(g, d, { stroke: echo, "stroke-width": f(w * 0.85), opacity: 0.9, transform: `translate(${f(w * 1.5)} ${f(-w * 1.2)})` }), 1100, at + 120);
      c.fade(S(g, d, { fill, stroke: "none" }), 600, at + 250);
      c.draw(S(g, d, { stroke: ink, "stroke-width": f(w) }), 1100, at);
      return ink;
    };
    const paw = (parent, x, y, q, ang, fill) => c.el("path", { d: ell(0, 2.2, 4.2, 3.3) + ell(-4.4, -2.8, 1.7, 2) + ell(0, -4.8, 1.7, 2) + ell(4.4, -2.8, 1.7, 2), fill, transform: `translate(${f(x)} ${f(y)}) rotate(${f(ang)}) scale(${q.toFixed(3)})` }, parent);
  
    /* the pet, sitting, facing us: tail, body, head; returns the top of its head (where the hand goes) */
    const drawPet = (parent, x, y, size, at, d, lw) => {
      const k = size / 100, w = lw / k, g = c.el("g", { transform: `translate(${f(x)} ${f(y)}) scale(${(d * k).toFixed(3)} ${k.toFixed(3)}) translate(-50 -98)` }, parent);
      const tail = c.el("g", {}, g), body = c.el("g", {}, g), head = c.el("g", {}, g), ink = best(fur, [paper, bg, c.fg]);
      const td = dog ? "M76 90C90 88 98 76 94 61" : "M78 92C99 94 107 76 98 63C94 56 86 60 90 68", tw = dog ? 6 : 7;
      c.draw(S(tail, td, { stroke: ink, "stroke-width": f(tw + 2 * w) }), 900, at);
      c.draw(S(tail, td, { stroke: coat === 2 ? patch : fur, "stroke-width": f(tw) }), 900, at + 60);
      tail.style.transformBox = "fill-box"; tail.style.transformOrigin = "0% 100%";
      if (c.loop) tail.animate([{ transform: "rotate(-7deg)" }, { transform: "rotate(9deg)" }], { duration: dog ? 420 : 1900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      const face = c.el("g", {}), eyes = c.el("g", {}, face);
      if (dog) {
        shape(body, "M36 48C23 60 19 82 21 98Q50 102 79 98C81 82 77 60 64 48Z", fur, w, at + 150, sunC);
        if (coat === 1) c.fade(c.el("path", { d: ell(31, 78, 5, 6) + ell(68, 70, 4, 5), fill: patch }, body), 500, at + 600);
        c.draw(S(body, "M42 98V73M58 98V73", { stroke: ink, "stroke-width": f(w) }), 700, at + 500);
        c.draw(S(body, "M34 54Q50 65 66 54", { stroke: sunC, "stroke-width": 4.5 }), 600, at + 700);
        c.fade(c.el("circle", { cx: 50, cy: 64, r: 3.4, fill: paper, stroke: ink, "stroke-width": f(w * 0.7) }, body), 400, at + 1000);
        shape(head, "M32 38C28 24 37 11 50 11C63 11 72 24 68 38C66 49 58 54 50 54C42 54 34 49 32 38Z", fur, w, at + 450, sunC);
        if (coat === 0) c.fade(c.el("path", { d: ell(57.5, 29, 7, 7.5), fill: patch }, head), 500, at + 800);
        shape(head, "M36 17C22 12 13 28 19 46C23 52 31 47 33 37Z", patch, w, at + 600);
        shape(head, "M64 17C78 12 87 28 81 46C77 52 69 47 67 37Z", patch, w, at + 680);
        c.fade(c.el("path", { d: ell(50, 43.5, 10.5, 8), fill: mix(fur, paper, 0.7) }, head), 500, at + 800);
        head.appendChild(face);
        [42.5, 57.5].forEach((ex2) => c.el("circle", { cx: ex2, cy: 29, r: 2.7, fill: ink }, eyes));
        const tongue = c.el("path", { d: "M47 47.6q3 9 6 0Z", fill: sunC, stroke: ink, "stroke-width": f(w * 0.6), "stroke-linejoin": "round" }, face);
        tongue.style.transformBox = "fill-box"; tongue.style.transformOrigin = "50% 0%";
        if (c.loop) tongue.animate([{ transform: "scaleY(.55)" }, { transform: "scaleY(1)" }], { duration: 300, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
        c.el("path", { d: ell(50, 39, 4, 2.8), fill: ink }, face);
        S(face, "M50 42v3.2q-4 4.5-7.5.5M50 45.2q4 4.5 7.5.5", { stroke: ink, "stroke-width": f(w * 0.85) });
      } else {
        shape(body, "M30 44C20 56 16 80 20 98Q50 102 80 98C84 80 80 56 70 44Z", fur, w, at + 150, sunC);
        if (coat === 1) c.fade(c.el("path", { d: "M38 50Q50 78 62 50Z", fill: patch }, body), 500, at + 600);
        if (coat === 0) c.draw(S(body, "M21 68q7 0 10 4M19.5 79q7 0 10 4M79 68q-7 0-10 4M80.5 79q-7 0-10 4", { stroke: patch, "stroke-width": f(w * 1.3) }), 700, at + 700);
        c.draw(S(body, "M43 98C41 88 43 80 45 73M57 98C59 88 57 80 55 73", { stroke: ink, "stroke-width": f(w) }), 700, at + 500);
        shape(head, "M30 44C23 36 24 24 26 7L42 19Q50 16 58 19L74 7C76 24 77 36 70 44Q50 56 30 44Z", fur, w, at + 450, sunC);
        if (coat === 0) c.draw(S(head, "M45.5 20v6M50 19v7.5M54.5 20v6", { stroke: patch, "stroke-width": f(w * 1.3) }), 500, at + 900);
        if (coat === 2) c.fade(c.el("path", { d: "M26.5 8L27 21L36 15ZM73.5 8L73 21L64 15Z", fill: patch }, head), 500, at + 800);
        head.appendChild(face);
        [41, 59].forEach((ex2) => c.el("circle", { cx: ex2, cy: 32, r: 2.7, fill: ink }, eyes));
        c.el("path", { d: "M47.4 37.6h5.2l-2.6 2.8Z", fill: sunC }, face);
        S(face, "M50 40.6q-3 4-6.5 1M50 40.6q3 4 6.5 1M33 38l-13-2.5M33 41.5l-13 2M67 38l13-2.5M67 41.5l13 2", { stroke: ink, "stroke-width": f(w * 0.8) });
      }
      c.fade(face, 500, at + 1000);
      eyes.style.transformBox = "fill-box"; eyes.style.transformOrigin = "center";
      if (c.loop) { eyes.animate([{ transform: "scaleY(1)", offset: 0 }, { transform: "scaleY(1)", offset: 0.92 }, { transform: "scaleY(.1)", offset: 0.96 }, { transform: "scaleY(1)", offset: 1 }], { duration: 4200, delay: at + 1500, iterations: Infinity });
        head.animate([{ transform: "translateY(0px)" }, { transform: "translateY(1.6px)" }], { duration: 1400, delay: 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); }
      return [x + d * ((dog ? 39 : 40) - 50) * k, y + ((dog ? 12.5 : 17.5) - 98) * k];
    };
  
    /* node: the pet alone on its rug */
    if (c.node) { const g = c.el("g");
      c.fade(c.el("path", { d: ell(200, 322, 158, 36), fill: rugC }, g), 600, 0);
      const hp = drawPet(g, 196, 336, 286, 150, dir, 4);
      c.fade(c.el("path", { d: heartD(hp[0] - dir * 96, hp[1] + 4, 13), fill: sunC }, g), 600, 1300);
      return; }
  
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const fh = Math.min(190, H * (c.card ? 0.3 : 0.27)), gy = B - fh, base = gy + fh * 0.56, ph = Math.min(215, H * 0.44), petS = Math.min(172, H * 0.36);
    const defs = c.el("defs"), wallG = c.el("g"), winG = c.el("g"), floorG = c.el("g"), nameG = c.el("g"), figG = c.el("g"), fxG = c.el("g");
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, wallG);
  
    /* the window: sun or moon, clouds going by, roofs; their own thing on the sill */
    const ww = tall ? 136 : Math.min(124, H * 0.3), hw = ww / 2, wx = X(304), wt = T + H * 0.06, sill = T + H * (tall ? 0.42 : 0.46);
    const wd = `M${f(wx - hw)} ${f(sill)}V${f(wt + hw)}A${f(hw)} ${f(hw)} 0 0 1 ${f(wx + hw)} ${f(wt + hw)}V${f(sill)}Z`;
    const skyA = day ? mix(c1, paper, 0.5) : mix(bg, c2, 0.42), skyB = mix(skyA, day ? paper : c3, 0.45), gid = c.uid + "pw", cid = c.uid + "pc";
    const gr = c.el("linearGradient", { id: gid, gradientUnits: "userSpaceOnUse", x1: 0, y1: f(wt), x2: 0, y2: f(sill) }, defs);
    c.el("stop", { offset: 0, "stop-color": skyA }, gr); c.el("stop", { offset: 1, "stop-color": skyB }, gr);
    c.el("path", { d: wd }, c.el("clipPath", { id: cid }, defs));
    const glass = c.el("g", { "clip-path": `url(#${cid})` }, winG);
    c.el("path", { d: wd, fill: `url(#${gid})` }, glass);
    const bx = wx - dir * hw * 0.3, byy = wt + hw * 0.95, br = hw * 0.3;
    if (day) { c.el("circle", { cx: f(bx), cy: f(byy), r: f(br), fill: sunC }, glass);
      const ring = c.el("circle", { cx: f(bx), cy: f(byy), r: f(br + 7), fill: "none", stroke: sunC, "stroke-width": 2, "stroke-dasharray": "2 7", "stroke-linecap": "round" }, glass);
      ring.style.transformBox = "fill-box"; ring.style.transformOrigin = "center";
      if (c.loop) ring.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * dir}deg)` }], { duration: 40000, iterations: Infinity }); }
    else { c.el("path", { d: `M${f(br * 0.3)} ${f(-br * 0.95)}A${f(br)} ${f(br)} 0 1 0 ${f(br * 0.3)} ${f(br * 0.95)}A${f(br * 1.22)} ${f(br * 1.22)} 0 0 1 ${f(br * 0.3)} ${f(-br * 0.95)}Z`, fill: paper, transform: `translate(${f(bx)} ${f(byy)}) rotate(${-24 * dir}) scale(${dir} 1)` }, glass);
      for (let i = 0; i < 7; i++) { const s = c.el("circle", { cx: f(wx + c.rnd(-0.8, 0.8) * hw), cy: f(c.rnd(wt + hw * 0.4, sill - 44)), r: f(c.rnd(0.7, 1.5)), fill: paper, opacity: 0.8 }, glass);
        if (c.loop) s.animate([{ opacity: 0.15 }, { opacity: 0.95 }], { duration: c.rnd(1500, 3000), delay: -c.rnd(0, 3000), direction: "alternate", iterations: Infinity }); } }
    [[-0.5, 1.5, 0.9], [0.1, 1.72, 0.7]].forEach(([q, v, wq], i) => { const bh = tall ? 8 : 6.5, e = c.el("rect", { x: f(wx + q * hw), y: f(wt + hw * v), width: f(hw * wq), height: f(bh), rx: f(bh / 2), fill: mix(paper, skyA, 0.25), opacity: 0.9 }, glass);
      if (c.loop) e.animate([{ transform: `translateX(${-16 * dir}px)` }, { transform: `translateX(${18 * dir}px)` }], { duration: 9000 + i * 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }); });
    c.el("path", { d: `M${f(wx - hw)} ${f(sill)}V${f(sill - 16)}Q${f(wx - hw / 2)} ${f(sill - 34)} ${f(wx)} ${f(sill - 15)}T${f(wx + hw)} ${f(sill - 22)}V${f(sill)}Z`, fill: mix(skyB, bg, 0.55) }, glass);
    c.fade(glass, 900, 200);
    const own = c.props.find((id) => !/^(knot|cat|dog|figure)$/.test(id));
    if (own) { const ps = hw * 0.62; prop(c, winG, own, wx + dir * hw * 0.48, sill - ps / 2 - 2, ps, { colors: [best(skyB, [paper, bg, c.fg]), c3, c1], echo: 1, width: 1.8, delay: 1500, dur: 1200 }); }
    c.draw(S(winG, wd, { stroke: c3, "stroke-width": 1.6, opacity: 0.9, transform: "translate(3 -2.4)" }), 1300, 320);
    c.draw(S(winG, wd, { stroke: wallInk, "stroke-width": 2.6 }), 1300, 200);
    c.draw(S(winG, `M${f(wx)} ${f(wt)}V${f(sill)}M${f(wx - hw)} ${f(wt + hw + (sill - wt - hw) * 0.42)}H${f(wx + hw)}`, { stroke: wallInk, "stroke-width": 1.6 }), 900, 900);
    c.fade(c.el("rect", { x: f(wx - hw - 9), y: f(sill), width: f(ww + 18), height: 7, rx: 3, fill: mix(wallInk, bg, 0.08) }, winG), 600, 700);
    sparkle(c, wallG, X(216), T + H * 0.09, 5, c2); sparkle(c, wallG, X(212), sill - 6, 4, c3);
  
    /* the floor and the rug */
    c.fade(c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(B - gy + 6), fill: mix(bg, c1, light ? 0.16 : 0.24) }, floorG), 800, 300);
    c.draw(S(floorG, `M${f(X0)} ${f(gy)}H${f(X1)}`, { stroke: wallInk, "stroke-width": 1.4, opacity: 0.6 }), 1200, 300);
    const rcx = X(204), rcy = base + fh * 0.04, rrx = 162, rry = fh * 0.34, rugInk = best(rugC, [paper, bg, c.fg]), rug = c.el("g", {}, floorG);
    S(rug, ell(rcx, rcy, rrx, rry), { stroke: c3, "stroke-width": 1.6, transform: "translate(4 -2.5)" });
    c.el("path", { d: ell(rcx, rcy, rrx, rry), fill: rugC }, rug);
    S(rug, ell(rcx, rcy, rrx * 0.9, rry * 0.82), { stroke: rugInk, "stroke-width": 2, "stroke-dasharray": "1 7", opacity: 0.85 });
    S(rug, ell(rcx, rcy, rrx * 0.8, rry * 0.68), { stroke: rugInk, "stroke-width": 1, opacity: 0.5 });
    rug.style.transformBox = "view-box"; rug.style.transformOrigin = `${f(rcx)}px ${f(rcy)}px`;
    if (!c.still) rug.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 900, delay: 600, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });
  
    /* the name on the wall (words[0]), ONE script text whose offset colour lines come from a filter (no stacked copies);
       a second line under it (words[2]); no words: a framed paw print */
    const nx = X(108), ny = T + H * (tall ? 0.14 : 0.17), cap = tall ? 54 : Math.min(44, H * 0.11);
    const place = (t, x, y) => { if (t) { t.setAttribute("x", f(Math.min(Math.max(x, 8 + t._hw), 392 - t._hw))); t.setAttribute("y", f(y)); } };
    if (c.words[0]) { const word = String(c.words[0]), fid = c.uid + "pn";
      const fl = c.el("filter", { id: fid, x: "-15%", y: "-40%", width: "130%", height: "180%", "color-interpolation-filters": "sRGB" }, defs);
      [[c2, 2.6, 2.6, "a"], [c3, -2.2, 1.6, "b"]].forEach(([col, dx, dy, r]) => { c.el("feFlood", { "flood-color": col, result: r + "f" }, fl);
        c.el("feComposite", { in: r + "f", in2: "SourceAlpha", operator: "in", result: r + "c" }, fl); c.el("feOffset", { in: r + "c", dx, dy, result: r }, fl); });
      const mg = c.el("feMerge", {}, fl); c.el("feMergeNode", { in: "a" }, mg); c.el("feMergeNode", { in: "b" }, mg); c.el("feMergeNode", { in: "SourceGraphic" }, mg);
      const sg = c.el("g", {}, nameG), t = text(c, sg, word, { "font-family": SCRIPT, "font-size": 100, "text-anchor": "middle", "dominant-baseline": "middle", x: f(nx), y: f(ny), fill: wallInk, filter: `url(#${fid})` });
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = word.length * 44;
      t.setAttribute("font-size", f(Math.min(cap, 100 * 172 / len)));
      if (!c.still) sg.animate([{ transform: "translateY(8px)", opacity: 0 }, { transform: "translateY(0px)", opacity: 1 }], { duration: 1100, delay: 1900, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });
      c.fade(c.el("path", { d: heartD(X(206), ny + cap * 0.1, 4.5), fill: sunC }, nameG), 600, 3400);
      place(label(c, nameG, c.words[2], nx, 0, { size: 11, delay: 3500, opacity: 0.95, fill: wallInk, maxW: 170 }), nx, ny + cap * 0.6 + 18); }
    else { const fw = tall ? 92 : H * 0.19, fy = ny + 8, fd = `M${f(nx - fw / 2)} ${f(fy - fw / 2)}h${f(fw)}v${f(fw)}h${f(-fw)}Z`;
      c.draw(S(nameG, `M${f(nx - fw / 2 + 8)} ${f(fy - fw / 2)}L${f(nx)} ${f(fy - fw / 2 - 12)}L${f(nx + fw / 2 - 8)} ${f(fy - fw / 2)}`, { stroke: wallInk, "stroke-width": 1.2, opacity: 0.7 }), 600, 1700);
      c.draw(S(nameG, fd, { stroke: c3, "stroke-width": 1.6, transform: "translate(3 -2.4)" }), 1100, 1920);
      c.draw(S(nameG, fd, { stroke: wallInk, "stroke-width": 2.4 }), 1100, 1800);
      c.fade(paw(nameG, nx, fy + 2, fw / 16, -14 * dir, c1), 700, 2500); }
  
    /* the person, cross-legged on the rug */
    const perX = X(138), petX = X(260), k = ph / 130, w = 2 / k, skinInk = best(paper, [bg, c.fg, c2]);
    const pg = c.el("g", { transform: `translate(${f(perX)} ${f(base)}) scale(${(dir * k).toFixed(3)} ${k.toFixed(3)}) translate(-53 -130)` }, figG);
    const legInk = shape(pg, "M14 119C13 107 30 101 52 103C72 101 93 107 92 119C92 128 72 130 52 128C32 130 14 129 14 119Z", c2, w, 1100, wallInk);
    c.draw(S(pg, "M30 113Q52 123 78 111", { stroke: legInk, "stroke-width": f(w) }), 600, 1700);
    shape(pg, ell(21, 121, 7, 4.5) + ell(87, 120, 7, 4.5), paper, w, 1300);
    const topInk = shape(pg, "M35 46C30 62 29 86 31 106H69C71 86 67 60 61 45Q48 39 35 46Z", c3, w, 1350, wallInk);
    if (hair === 2) shape(pg, "M34 26C31 44 32 55 36 62H62C66 55 67 44 64 26Z", c2, w, 1500, wallInk);
    c.draw(S(pg, "M39 50C29 66 31 88 47 99", { stroke: topInk, "stroke-width": f(9 + 2 * w) }), 800, 1600);
    c.draw(S(pg, "M39 50C29 66 31 88 47 99", { stroke: c3, "stroke-width": 9 }), 800, 1660);
    shape(pg, ell(49, 100, 4.6, 4), paper, w, 2100);
    shape(pg, ell(49, 27, 13.5, 13.5), paper, w, 1600, wallInk);
    shape(pg, "M35.5 27C33 14 41 9 50 9.5C59 10 65 16 62.5 27C60 20 56 16 50 17C44 16 38 20 35.5 27Z", c2, w, 1750);
    if (hair === 1) shape(pg, ell(47, 8, 6, 5.5), c2, w, 1850);
    c.fade(S(pg, "M46 27q2.5 2.2 5 0M55 27q2.2 2.2 4.4 0M50 32.5q3.5 3 6.5-.3", { stroke: skinInk, "stroke-width": f(w * 0.85) }), 500, 2300);
  
    /* the pet beside them, and the arm that strokes its head */
    const hand = drawPet(figG, petX, base, petS, 1700, dir, 2), sh = [perX + dir * 7 * k, base - 79 * k];
    hand[1] -= 2 * k;
    const dist = Math.hypot(hand[0] - sh[0], hand[1] - sh[1]), elb = [(sh[0] + hand[0]) / 2, Math.max(sh[1], hand[1]) + dist * 0.2], ad = `M${P(sh)}Q${P(elb)} ${P(hand)}`, armG = c.el("g", {}, figG);
    c.draw(S(armG, ad, { stroke: topInk, "stroke-width": f(9 * k + 3.4) }), 900, 2700);
    c.draw(S(armG, ad, { stroke: c3, "stroke-width": f(9 * k) }), 900, 2760);
    c.fade(c.el("circle", { cx: f(hand[0]), cy: f(hand[1]), r: f(5.2 * k), fill: paper, stroke: skinInk, "stroke-width": 1.7 }, armG), 400, 3400);
    armG.style.transformBox = "view-box"; armG.style.transformOrigin = `${f(sh[0])}px ${f(sh[1])}px`;
    if (c.loop) armG.animate([{ transform: "rotate(-2.5deg)" }, { transform: "rotate(2deg)" }], { duration: 1400, delay: 3600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
  
    /* the bowl (words[1] under it) */
    const bwx = X(36), bwy = base + 4, bowl = c.el("g", {}, floorG);
    shape(bowl, `M${f(bwx - 15)} ${f(bwy - 13)}L${f(bwx - 19)} ${f(bwy)}H${f(bwx + 19)}L${f(bwx + 15)} ${f(bwy - 13)}Z`, c3, 1.8, 2500, wallInk);
    shape(bowl, ell(bwx, bwy - 13, 15, 3.6), mix(c2, bg, 0.3), 1.6, 2700);
    place(label(c, fxG, c.words[1], bwx, 0, { size: 10.5, delay: 3300, opacity: 0.95, maxW: 120 }), bwx, bwy + 17);
  
    /* the toy: a ball of yarn for a cat, a bouncing ball for a dog */
    const tr = tall ? 14 : 11, tx = X(352), ty = base + fh * 0.1, toy = c.el("g", {}, fxG), ballInk = best(sunC, [paper, bg, c.fg]);
    if (!dog) c.draw(S(fxG, `M${f(tx)} ${f(ty + tr)}C${f(tx - dir * 16)} ${f(ty + tr + 6)} ${f(tx - dir * 28)} ${f(ty + tr - 8)} ${f(tx - dir * 46)} ${f(ty + tr - 1)}`, { stroke: sunC, "stroke-width": 1.7 }), 900, 3100);
    else c.fade(c.el("path", { d: ell(tx, ty + tr, tr * 0.9, 2.4), fill: bg, opacity: 0.35 }, fxG), 500, 2900, 0.35);
    fxG.appendChild(toy);
    c.el("circle", { cx: f(tx), cy: f(ty), r: tr, fill: sunC, stroke: ballInk, "stroke-width": 1.6 }, toy);
    S(toy, dog ? `M${f(tx - tr)} ${f(ty)}Q${f(tx)} ${f(ty - tr * 0.8)} ${f(tx + tr)} ${f(ty)}` : `M${f(tx - tr * 0.7)} ${f(ty - tr * 0.3)}Q${f(tx)} ${f(ty - tr * 0.9)} ${f(tx + tr * 0.8)} ${f(ty - tr * 0.1)}M${f(tx - tr * 0.9)} ${f(ty + tr * 0.1)}Q${f(tx)} ${f(ty - tr * 0.3)} ${f(tx + tr * 0.6)} ${f(ty + tr * 0.6)}M${f(tx - tr * 0.3)} ${f(ty + tr * 0.9)}Q${f(tx + tr * 0.2)} ${f(ty)} ${f(tx - tr * 0.1)} ${f(ty - tr * 0.95)}`, { stroke: ballInk, "stroke-width": 1.3 });
    c.fade(toy, 500, 2900);
    toy.style.transformBox = "fill-box"; toy.style.transformOrigin = "center";
    if (c.loop) c.after(3600, () => toy.animate(dog ? [{ transform: "translateY(0px)", easing: "cubic-bezier(.2,.7,.4,1)" }, { transform: `translateY(${f(-fh * 0.32)}px)`, easing: "cubic-bezier(.6,0,.8,.3)" }, { transform: "translateY(0px)" }] : [{ transform: "translateX(0px) rotate(0deg)" }, { transform: `translateX(${8 * dir}px) rotate(${70 * dir}deg)` }], dog ? { duration: 1100, iterations: Infinity } : { duration: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
  
    /* paw prints across the rug, walked again now and then */
    const paws = [];
    for (let i = 0; i < 6; i++) { const p = paw(fxG, X(150 + i * 28), base + fh * 0.15 + (i % 2 ? 4 : -4), tall ? 1.15 : 0.9, 90 * dir + (i % 2 ? 12 : -12), rugInk); p.setAttribute("opacity", 0.8); c.fade(p, 350, 3200 + i * 190, 0.8); paws.push(p); }
    c.after(5200, () => c.every(6400, () => paws.forEach((p, i) => p.animate([{ opacity: 0.8 }, { opacity: 0.12, offset: 0.4 }, { opacity: 0.8 }], { duration: 900, delay: i * 170 }))));
  
    /* little hearts rise from the stroking hand */
    if (c.still) { c.el("path", { d: heartD(hand[0] + dir * 12, hand[1] - 26, 5.5), fill: sunC }, fxG); c.el("path", { d: heartD(hand[0] + dir * 28, hand[1] - 46, 3.8), fill: c3 }, fxG); }
    c.after(3800, () => c.every(2300, () => { const e = c.el("path", { d: heartD(hand[0] + dir * c.rnd(4, 24), hand[1] - 14, c.rnd(3.5, 6)), fill: c.pick([sunC, c3, paper]) }, fxG);
      e.animate([{ transform: "translate(0px,0px)", opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translate(${f(c.rnd(-10, 14))}px,${f(-c.rnd(38, 58))}px)`, opacity: 0 }], { duration: 2400, fill: "forwards", easing: "ease-out" }).onfinish = () => e.remove(); }));
  };

  // stageflat — a musician mid-piece on a lit stage (piano, guitar, viola, sax or voice, chosen from their words), a staff of music streaming out of the instrument with notes riding it, curtain, backdrop disc and boards; their piece written in script above
  TEMPLATES.stageflat = (c) => {
    const [c1, c2, c3] = c.pal, ex = c.spec.palette || [], bg = c.theme.bg, light = c.theme.light;
    const sunC = hexOk(ex[3]) ? ex[3] : "#E8442A", paper = hexOk(ex[4]) ? ex[4] : light ? "#ffffff" : "#FFF1DC", ink = light ? c.fg : paper;
    const T = c.y0, B = c.y1, H = B - T, tall = H > 560, X0 = c.x0 - 12, X1 = c.x1 + 12;
    const flip = c.rnd(0, 1) < 0.5, X = (x) => (flip ? 400 - x : x), dir = flip ? -1 : 1;
    const said = (c.words.join(" ") + " " + (c.spec.props || []).join(" ")).toLowerCase(), guess = c.pick(["piano", "guitar", "strings", "sax", "voice"]);
    const kind = /piano|chopin|beethoven|bach|nocturne|sonata|keys|钢琴/.test(said) ? "piano" : /viol|cello|fiddle|orchestra|quartet|提琴/.test(said) ? "strings" : /sax|jazz|trumpet|clarinet|flute|萨克斯/.test(said) ? "sax"
      : /sing|vocal|choir|cappella|voice|tenor|soprano|唱/.test(said) ? "voice" : /guitar|ukulele|bass|吉他/.test(said) ? "guitar" : guess;
    const floorH = H * (tall ? 0.24 : 0.2), gy = B - floorH, baseY = gy + floorH * 0.3;
    const s = Math.min(H * (c.node ? 0.56 : 0.5) / 200, kind === "piano" ? 1.15 : 1.3), ox = X(kind === "piano" ? (c.node ? 108 : 92) : c.node ? 160 : 128), lw = (c.node ? 3.6 : 2.2) / s;
    const w0 = c.node ? "" : c.words[0] || "", w1 = c.node ? "" : c.words[1] || "", w2 = c.node ? "" : c.words[2] || "";
    const back = c.el("g"), floorG = c.el("g"), curtG = c.el("g"), ribG = c.el("g", { fill: "none", "stroke-linecap": "round" }), figG = c.el("g"), valG = c.el("g"), wordsG = c.el("g"), fx = c.el("g");
    const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    const ease = "cubic-bezier(.2,.8,.2,1)";
    c.el("rect", { x: f(X0), y: f(T - 4), width: f(X1 - X0), height: f(H + 8), fill: bg }, back);
  
    /* the backdrop: one flat disc behind the player, and the cone of the spot coming down on them */
    const pcx = ox + dir * s * (kind === "piano" ? 62 : 10), dr = 88 * s, dcy = baseY - 112 * s, disc = c.el("g", {}, back);
    c.el("circle", { cx: f(pcx), cy: f(dcy), r: f(dr), fill: sunC }, disc);
    c.draw(c.el("circle", { cx: f(pcx), cy: f(dcy), r: f(dr - 8), fill: "none", stroke: c3, "stroke-width": 1.5, opacity: 0.9 }, disc), 1500, 900);
    disc.style.transformBox = "view-box"; disc.style.transformOrigin = `${f(pcx)}px ${f(dcy)}px`;
    if (!c.still) disc.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1400, delay: 200, fill: "both", easing: ease });
    const lx = pcx - dir * 46, rx = 104 * s, coneW = c.el("g", {}, back);
    c.fade(c.el("path", { d: `M${f(lx - 7)} ${f(T - 4)}L${f(lx + 7)} ${f(T - 4)}L${f(pcx + rx)} ${f(baseY)}L${f(pcx - rx)} ${f(baseY)}Z`, fill: light ? c3 : paper, opacity: light ? 0.16 : 0.09 }, coneW), 1200, 700, light ? 0.16 : 0.09);
    if (c.loop) c.after(2200, () => coneW.animate([{ opacity: 1 }, { opacity: 0.55 }], { duration: 3800, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
  
    /* the boards */
    const floorC = mix(bg, c1, 0.3), fl = c.el("g", {}, floorG);
    c.el("rect", { x: f(X0), y: f(gy), width: f(X1 - X0), height: f(floorH + 8), fill: floorC }, fl);
    let bd = ""; for (let i = -7; i <= 7; i++) { const x = 200 + i * 46; bd += `M${f(x)} ${f(gy)}L${f(200 + (x - 200) * 1.9)} ${f(B + 6)}`; }
    c.el("path", { d: bd, fill: "none", stroke: mix(floorC, ink, 0.2), "stroke-width": 1 }, fl);
    c.el("path", { d: `M${f(X0)} ${f(gy)}H${f(X1)}`, stroke: c3, "stroke-width": 1.6, fill: "none" }, fl);
    c.el("ellipse", { cx: f(pcx), cy: f(baseY + 2), rx: f(rx), ry: f(floorH * 0.2), fill: mix(floorC, paper, light ? 0.5 : 0.2) }, fl);
    if (!c.still) fl.animate([{ transform: `translateY(${f(floorH + 12)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
  
    /* the curtain: a drape tied back on the player's side, a valance across the top */
    if (!c.node) {
      const edge = flip ? X1 : X0, ty = T + H * 0.47, fy = gy + floorH * 0.16, cg = c.el("g", {}, curtG), fold = mix(c1, bg, 0.42);
      c.el("path", { d: `M${f(edge)} ${f(T - 4)}L${f(X(46))} ${f(T - 4)}C${f(X(52))} ${f(T + H * 0.3)} ${f(X(34))} ${f(T + H * 0.4)} ${f(X(12))} ${f(ty)}C${f(X(30))} ${f(T + H * 0.56)} ${f(X(38))} ${f(T + H * 0.7)} ${f(X(40))} ${f(fy)}L${f(edge)} ${f(fy)}Z`, fill: c1 }, cg);
      c.el("path", { d: `M${f(X(30))} ${f(T)}C${f(X(34))} ${f(T + H * 0.28)} ${f(X(22))} ${f(T + H * 0.4)} ${f(X(9))} ${f(ty - 3)}M${f(X(14))} ${f(T)}C${f(X(16))} ${f(T + H * 0.25)} ${f(X(10))} ${f(T + H * 0.38)} ${f(X(4))} ${f(ty - 4)}M${f(X(10))} ${f(ty + 4)}C${f(X(20))} ${f(T + H * 0.58)} ${f(X(24))} ${f(T + H * 0.7)} ${f(X(25))} ${f(fy)}M${f(X(5))} ${f(ty + 5)}Q${f(X(10))} ${f(T + H * 0.66)} ${f(X(10))} ${f(fy)}`, fill: "none", stroke: fold, "stroke-width": 1.4, "stroke-linecap": "round" }, cg);
      c.el("path", { d: `M${f(X(-4))} ${f(ty - 2)}L${f(X(15))} ${f(ty + 1)}`, stroke: c3, "stroke-width": 4.5, "stroke-linecap": "round" }, cg);
      if (!c.still) cg.animate([{ transform: `translateX(${150 * dir}px)` }, { transform: "translateX(0)" }], { duration: 1500, delay: 150, fill: "both", easing: "cubic-bezier(.5,0,.2,1)" });
      if (c.loop) c.after(1800, () => cg.animate([{ transform: "skewX(0deg)" }, { transform: `skewX(${0.9 * dir}deg)` }], { duration: 4600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
      const vy = T + H * 0.035, sd = H * 0.03, n = Math.ceil((X1 - X0) / 58), sw = (X1 - X0) / n, vg = c.el("g", {}, valG);
      let vd = `M${f(X0)} ${f(T - 6)}H${f(X1)}V${f(vy)}`, sc = `M${f(X1)} ${f(vy)}`, fo = "";
      for (let i = 0; i < n; i++) { const x = X1 - i * sw, q = `Q${f(x - sw / 2)} ${f(vy + sd * 2)} ${f(x - sw)} ${f(vy)}`; vd += q; sc += q; fo += `M${f(x - sw)} ${f(T - 4)}V${f(vy - 1)}`; }
      c.el("path", { d: vd + "Z", fill: c1 }, vg); c.el("path", { d: fo, stroke: fold, "stroke-width": 1.3, fill: "none" }, vg);
      c.el("path", { d: sc, fill: "none", stroke: c3, "stroke-width": 1.6, transform: "translate(0 3)", "stroke-linecap": "round" }, vg);
      if (!c.still) vg.animate([{ transform: `translateY(${f(-vy - sd - 40 + T)}px)` }, { transform: "translateY(0)" }], { duration: 1000, delay: 100, fill: "both", easing: ease });
    }
  
    /* the player: one line with two colour lines riding beside it, a flat print of colour under the instrument */
    const G = c.el("g", { transform: `translate(${f(ox)} ${f(baseY)}) scale(${(dir * s).toFixed(3)} ${s.toFixed(3)})`, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, figG), W = c.el("g", {}, G), blobG = c.el("g", { transform: `translate(${f(4 / s)} ${f(3 / s)})` }, W);
    const part = () => { const g = c.el("g", {}, W); g._L = [[c2, 1.8, -1.3, 0.85], [c3, -1.5, 1.5, 0.85], [ink, 0, 0, 1]].map(([col, dx, dy, k]) => c.el("g", { stroke: col, "stroke-width": f(lw * k), transform: `translate(${f(dx / s)} ${f(dy / s)})`, opacity: k < 1 ? 0.9 : 1 }, g)); return g; };
    let di = 0;
    const ln = (pt, d, thin) => { pt._L.forEach((L, i) => { if (thin && i < 2) return; const p = c.el("path", { d }, L); if (thin) p.setAttribute("stroke-width", f(lw * 0.55)); c.draw(p, 900, 900 + di * 110 + (2 - i) * 90); }); di++; };
    const blob = (d, col, sw) => c.fade(c.el("path", sw ? { d, fill: "none", stroke: col, "stroke-width": sw, opacity: 0.92 } : { d, fill: col, stroke: "none", opacity: 0.92 }, blobG), 900, 1500, 0.92);
    const hair = c.int(0, 2), movers = [], body = part();
    const head = (x, y, r) => { ln(body, circ(x, y, r));
      ln(body, hair === 2 ? `M${f(x + r * 0.4)} ${f(y - r)}Q${f(x - r * 1.6)} ${f(y - r * 0.9)} ${f(x - r * 1.25)} ${f(y + r * 1.5)}` : `M${f(x - r)} ${f(y - 1)}Q${f(x - r * 0.9)} ${f(y - r * 1.3)} ${f(x + r * 0.55)} ${f(y - r * 0.95)}`);
      if (hair === 1) ln(body, circ(x - r * 1.05, y - r * 0.8, r * 0.42)); };
    const stance = c.rnd(-3, 5), stand = (lean) => { head(lean, -177, 14);
      ln(body, smooth([[lean - 4, -163], [-14 + lean * 0.6, -148], [-15, -118], [-11, -90], [-16 - stance, -46], [-14 - stance, -3], [2 - stance, 0]]));
      ln(body, smooth([[lean + 4, -162], [10, -142], [8, -112], [1, -90], [10 + stance, -48], [8 + stance, -3], [24 + stance, 0]])); };
    let S = [0, -150], swayA = 1;
    if (kind === "piano") {
      blob("M50 -97L74 -176Q150 -168 174 -98Z", c1);
      ln(body, "M-40 -50H-6M-34 -50L-38 0M-12 -50L-8 0"); head(-10, -136, 13);
      ln(body, smooth([[-12, -122], [-26, -106], [-28, -78], [-22, -54], [8, -56], [13, -6], [30, 0]]));
      ln(body, smooth([[-4, -122], [0, -104], [-4, -80], [-10, -58]]));
      const pn = part(); ln(pn, "M46 -96H168Q180 -83 168 -70H50V-96M24 -80H50M24 -80V-73H50"); ln(pn, "M50 -97L74 -176Q150 -168 174 -98"); ln(pn, "M118 -97L112 -152M50 -97L43 -120");
      ln(pn, "M60 -70L58 0M158 -70L160 0M102 -70L100 -8M93 -6H108"); ln(pn, "M28 -80v4M32 -80v4M36 -80v4M40 -80v4M44 -80v4", true);
      const a1 = part(), a2 = part(); ln(a1, smooth([[-12, -114], [-2, -88], [14, -80], [34, -84]])); ln(a2, smooth([[-8, -112], [6, -93], [22, -87], [42, -86]]));
      movers.push((t) => { a1.setAttribute("transform", `translate(${f(Math.sin(t / 900) * 2)} ${f(Math.sin(t / 240) * 1.6)})`); a2.setAttribute("transform", `translate(${f(Math.sin(t / 1100 + 1) * 3)} ${f(Math.cos(t / 240) * 1.6)})`); });
      S = [112, -130]; swayA = 0.5;
    } else if (kind === "guitar") {
      const gb = smooth([[-30, -112], [-22, -128], [-2, -128], [12, -132], [28, -136], [40, -124], [36, -108], [22, -102], [14, -86], [-8, -78], [-26, -90], [-30, -112]]);
      blob(gb, c1); stand(2);
      const gt = part(); ln(gt, gb); ln(gt, circ(8, -110, 6)); ln(gt, "M36 -127L94 -155L108 -164L112 -155L97 -148L40 -119"); ln(gt, "M-12 -99L98 -152", true);
      ln(body, smooth([[10, -152], [34, -126], [58, -124], [72, -141]]));
      const st = part(); ln(st, smooth([[-12, -150], [-36, -124], [-12, -106], [4, -108]]));
      movers.push((t) => st.setAttribute("transform", `rotate(${f(Math.sin(t / 230) * 5)} -36 -124)`));
      S = [10, -112];
    } else if (kind === "strings") {
      const vb = smooth([[6, -158], [12, -168], [24, -171], [30, -177], [42, -179], [44, -168], [34, -164], [30, -157], [16, -152], [6, -158]]);
      blob(vb, c1); stand(1);
      const vi = part(); ln(vi, vb); ln(vi, "M43 -174L66 -182" + circ(69, -183, 3));
      ln(body, smooth([[8, -150], [30, -132], [52, -150], [60, -177]]));
      const arm = part(), bow = part(); ln(arm, smooth([[-12, -148], [-6, -122], [12, -126], [27, -138]])); ln(bow, "M29 -128L24 -208"); ln(bow, "M31 -130L26 -206", true);
      movers.push((t) => { const a = Math.sin(t / 620) * 9; bow.setAttribute("transform", `translate(${f(-0.064 * a)} ${f(-a)})`); arm.setAttribute("transform", `rotate(${f(-a * 1.4)} -12 -148)`); });
      S = [36, -173];
    } else if (kind === "sax") {
      const tube = smooth([[11, -173], [20, -176], [26, -168], [28, -150], [32, -112], [40, -98], [52, -100], [56, -116]]);
      blob(tube, c1, 9); stand(-3);
      const sx = part(); ln(sx, tube); ln(sx, "M45 -123Q57 -130 68 -116"); ln(sx, smooth([[34, -150], [39, -116], [46, -107]])); ln(sx, circ(30, -140, 2.4) + circ(31, -128, 2.4), true);
      ln(body, smooth([[-12, -148], [-8, -124], [12, -124], [28, -140]])); ln(body, smooth([[2, -148], [6, -126], [20, -115], [33, -122]]));
      S = [58, -124]; swayA = 2.4;
    } else {
      blob(circ(29, -166, 5.5), c3); stand(0); ln(body, circ(11, -170, 2.4), true);
      const mc = part(); ln(mc, "M34 0L32 -156M20 0H48"); ln(mc, circ(29, -166, 5) + "M31 -161L33 -150");
      ln(body, smooth([[6, -150], [18, -132], [30, -146], [31, -160]]));
      const up = part(); ln(up, smooth([[-12, -148], [-30, -128], [-44, -150], [-48, -172]]));
      movers.push((t) => up.setAttribute("transform", `rotate(${f(Math.sin(t / 800) * 7)} -12 -148)`));
      S = [22, -174]; swayA = 1.4;
    }
    movers.push((t) => W.setAttribute("transform", `rotate(${f(Math.sin(t / 1500) * swayA)})`));
  
    /* the music: a staff of five lines pours out of the instrument and widens across the stage; notes ride along it */
    const Sx = ox + dir * s * S[0], Sy = baseY + s * S[1], yMin = w0 ? T + H * (w1 ? 0.32 : 0.28) : T + H * (c.node ? 0.06 : 0.13), endY = w0 ? T + H * 0.42 : T + H * (c.node ? 0.2 : 0.27);
    const Pz = [[Sx, Sy], [Sx + dir * 40, Sy - H * 0.1], [X(300), endY + H * 0.1], [X(428), endY]], ph = c.rnd(0, TAU), amp = Math.min(9, H * 0.02), GAP = tall ? 8 : c.node ? 8 : 6.5;
    const R = (u, k, t) => { const v = 1 - u, b = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u], q = [3 * v * v, 6 * v * u, 3 * u * u];
      const x = b[0] * Pz[0][0] + b[1] * Pz[1][0] + b[2] * Pz[2][0] + b[3] * Pz[3][0]; let y = b[0] * Pz[0][1] + b[1] * Pz[1][1] + b[2] * Pz[2][1] + b[3] * Pz[3][1];
      let tx = q[0] * (Pz[1][0] - Pz[0][0]) + q[1] * (Pz[2][0] - Pz[1][0]) + q[2] * (Pz[3][0] - Pz[2][0]), ty = q[0] * (Pz[1][1] - Pz[0][1]) + q[1] * (Pz[2][1] - Pz[1][1]) + q[2] * (Pz[3][1] - Pz[2][1]);
      const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; if (tx < 0) { tx = -tx; ty = -ty; }
      const gap = 1.2 + GAP * Math.pow(u, 0.7), wv = Math.sin(u * 7.5 - t / 1300 + ph) * amp * Math.min(1, u * 2.5), o = k * gap + wv;
      y = Math.max(y, yMin + 2.5 * gap + amp);
      return [x - ty * o, y + tx * o, Math.atan2(ty, tx) * 180 / Math.PI, gap]; };
    const build = (k, t) => { const pts = []; for (let i = 0; i <= 22; i++) { const p = R(i / 22, k, t); pts.push([p[0], p[1]]); } return smooth(pts); };
    const lines = [c2, ink, c3, ink, c1].map((col, i) => { const p = c.el("path", { d: build(i - 2, 0), stroke: col, "stroke-width": c.node ? 2.6 : 1.5, opacity: 0.95 }, ribG); c.draw(p, 1800, 1500 + i * 90, "ease-in-out"); return p; });
    const notesG = c.el("g", {}, ribG), nN = c.node ? 5 : 7, notes = [];
    for (let i = 0; i < nN; i++) { const g = c.el("g", {}, notesG), col = [ink, c3, ink, c1][i % 4];
      c.el("ellipse", { cx: 0, cy: 0, rx: 0.8, ry: 0.56, fill: col, transform: "rotate(-22)" }, g);
      c.el("path", { d: "M.72 -.2V-3.4" + (i % 3 === 1 ? "q1.3 .7 1 2" : ""), fill: "none", stroke: col, "stroke-width": 0.24, "stroke-linecap": "round" }, g);
      notes.push({ g, u: (i + c.rnd(0.1, 0.9)) / nN, k: c.pick([-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2]) }); }
    c.fade(notesG, 900, 2500);
    c.frame((t) => {
      lines.forEach((p, i) => p.setAttribute("d", build(i - 2, t)));
      notes.forEach((n) => { const u = (n.u + t / 26000) % 1, p = R(u, n.k, t); n.g.setAttribute("transform", `translate(${f(p[0])} ${f(p[1])}) rotate(${f(p[2])}) scale(${f(p[3])})`); n.g.setAttribute("opacity", f(Math.max(0, Math.min(1, u * 7, (1 - u) * 5)))); });
      movers.forEach((m) => m(t));
    }, 30);
    c.after(2600, () => c.every(2300, () => { const r0 = c.el("circle", { cx: f(Sx), cy: f(Sy), r: 3, fill: "none", stroke: c3, "stroke-width": 1.6 }, fx); r0.animate([{ r: 3, opacity: 0.9 }, { r: 30 * s, opacity: 0 }], { duration: 1200, fill: "forwards", easing: "ease-out" }).onfinish = () => r0.remove(); }));
  
    if (c.node) return;
    /* light caught in the air, one small thing of theirs at the back of the stage */
    for (let i = 0; i < 3; i++) sparkle(c, fx, X(c.rnd(222, 384)), c.rnd(T + H * 0.37, gy - H * 0.17), c.rnd(3.5, 6), [c3, ink, c2][i]);
    const extra = (c.spec.props || []).length ? c.props.find((id) => !/^(guitar|clef|figure|knot)$/.test(id)) : null;
    if (extra) { const sz = Math.min(56, H * 0.11); prop(c, fx, extra, X(352), gy - sz * 0.46, sz, { colors: [ink, c3, c2], echo: 1, width: 1.8, delay: 2700, dur: 1200 }); }
  
    /* their words: the piece in script under the valance (written once; its colour lines are echoes of that one line of text), a line beneath it, a line on the boards */
    if (w0) c.after(1500, () => {
      const id = c.uid + "w0", cap = Math.min(54, H * 0.11), wy = T + H * 0.175;
      const echoG = c.el("g", {}, wordsG), mainG = c.el("g", { fill: light ? ink : "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, wordsG);
      const t = c.el("text", { id, x: 200, y: f(wy), "text-anchor": "middle", "dominant-baseline": "middle", "font-family": SCRIPT, "font-size": 100 }, mainG);
      t.textContent = w0;
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) {}
      if (!len) len = w0.length * 44;
      const size = Math.min(cap, 100 * 300 / len), dash = Math.round(size * 9);
      t.setAttribute("font-size", f(size));
      (light ? [[c2, 3, 3]] : [[c2, -2.5, 3], [c3, 3, -2]]).forEach(([col, dx, dy], i) => {
        const u = c.el("use", { href: "#" + id, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${dx} ${dy})`, opacity: 0.9 }, echoG);
        c.fade(u, 900, 300 + i * 160, 0.9); });
      if (!c.still && t.animate) { t.style.strokeDasharray = dash;
        t.animate([{ strokeDashoffset: dash }, { strokeDashoffset: 0 }], { duration: 1700, fill: "both", easing: "ease-in-out" });
        if (light) t.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 600, delay: 1000, fill: "both" }); }
    });
    if (w1) label(c, wordsG, w1, 200, T + H * 0.285, { size: 11.5, fill: ink, opacity: 0.95, delay: 2700, maxW: 240 });
    if (w2) { const t = label(c, wordsG, w2, X(288), B - (c.card ? 26 : 12), { size: 10.5, fill: ink, opacity: 0.95, delay: 3100, maxW: 200 }); if (t) t.setAttribute("stroke", floorC); }
  };

  // stealth: for cards shown before a two-way reveal, keep only what cannot point to the person — template, palette, ground, tone, props and the seed's layout. Words, tags, asks, daily words, the
  // name, affiliation, line, domain, brand and avatar are dropped (their words are quotes from their own papers and pages)
  function stealth(spec) {
    const s = {}, keep = ["template", "palette", "bg", "bg2", "tone", "props"];
    for (const k of keep) if (spec[k] != null) s[k] = Array.isArray(spec[k]) ? spec[k].slice() : spec[k];
    s.seed = spec.seed != null ? spec.seed : hash(spec.handle || spec.name || "x");
    // poster is built around its words (the props sit beside them): with none it is an empty rule, so its props hang as a mobile
    if (s.template === "poster") s.template = "mobile";
    s.words = [];
    return s;
  }
  function renderScene(svg, spec, opts) {
    opts = opts || {};
    // hidden figure: the caller passes hidden:true while the viewer and this person have not added each other (stealth is
    // the older name of the same option)
    if (opts.hidden || opts.stealth) spec = stealth(spec);
    if (svg.__scene) svg.__scene.stop();
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (!svg.getAttribute("viewBox")) svg.setAttribute("viewBox", "0 0 400 400");
    const c = makeCtx(svg, spec, opts);
    svg.style.color = c.fg;
    if (c.node) nodeScene(c);
    else {
      // two-tone: a large disc of the second colour behind the scene
      if (c.theme.bg2 && spec.tone === "wave") {
        const w = c.x1 - c.x0, y = 236, n = 4, L = w / 2; let d = `M${f(c.x0 - w)} ${c.y1 + 10}V${y}`;
        for (let i = 0; i < n * 2; i++) d += `q${f(L / 4)} ${i % 2 ? 26 : -26} ${f(L / 2)} 0`;
        const p = c.el("path", { d: d + `V${c.y1 + 10}Z`, fill: c.theme.bg2 });
        if (c.loop) p.animate([{ transform: "translateX(0)" }, { transform: `translateX(${f(L)}px)` }], { duration: 16000, iterations: Infinity, easing: "linear" });
        if (!c.still) c.fade(p, 900, 0);
      } else if (c.theme.bg2) { const d = c.el("circle", { cx: 200, cy: 200, r: 176, fill: c.theme.bg2 }); if (!c.still) { d.style.transformBox = "fill-box"; d.style.transformOrigin = "center"; d.animate([{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1100, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" }); } }
      (TEMPLATES[spec.template] || TEMPLATES.orbit)(c);
    }
    return (svg.__scene = { theme: c.theme, stop: c.stop });
  }
  /* The match card's picture: two people in one scene. The viewer's things stand on the left on the viewer's ground and in
     the viewer's colours, the other person's on the right in theirs; where the two share something a line joins the two
     props and the shared point rides on it. shared = [{ a:<viewer prop>, b:<person prop>, text }] (first = top row). */
  function renderMatch(svg, A, B, shared, opts) {
    opts = opts || {};
    if (svg.__scene) svg.__scene.stop();
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const c = makeCtx(svg, B, { mode: "card", still: opts.still }), TA = themeOf(A), TB = c.theme, P = root.PROPS || {};
    svg.style.color = c.fg; shared = (shared || []).filter((x) => P[x.a] && P[x.b]).slice(0, 3);
    const uniq = (l) => l.filter((x, i) => P[x] && l.indexOf(x) === i).slice(0, 3);
    const aL = uniq(shared.map((x) => x.a).concat(A.props || [])), bL = uniq(shared.map((x) => x.b).concat(B.props || [])), n = Math.max(aL.length, bL.length, 1);
    const gap = Math.min(118, 330 / n), ys = (i) => 206 + (i - (n - 1) / 2) * gap, ax = 62, bx = 338, big = Math.min(74, gap * 0.74), ph = c.rnd(0, TAU);
    // the viewer's ground comes in from the left with a soft edge
    if (TA.bg.toLowerCase() !== TB.bg.toLowerCase()) { let d = `M${f(c.x0 - 4)} ${f(c.y0 - 4)}H126`; for (let y = c.y0 - 4; y <= c.y1 + 4; y += 12) d += `L${f(126 + 13 * Math.sin(y / 44 + ph))} ${f(y)}`;
      const g = c.el("path", { d: d + `H${f(c.x0 - 4)}Z`, fill: TA.bg }); if (!c.still) g.animate([{ transform: "translateX(-160px)" }, { transform: "translateX(0)" }], { duration: 900, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" }); }
    const defs = c.el("defs"), lines = c.el("g", { fill: "none", "stroke-linecap": "round" }), layer = c.el("g"), words = c.el("g");
    const col = (T, i) => [T.pal[i % 3], T.pal[(i + 1) % 3], T.pal[(i + 2) % 3]];
    aL.forEach((id, i) => { const on = i < shared.length, g = c.el("g", { opacity: on ? 1 : 0.5 }, layer); prop(c, g, id, ax, ys(i), on ? big : big * 0.72, { colors: col(TA, i), echo: 1, delay: 200 + i * 220 }); });
    bL.forEach((id, i) => { const on = i < shared.length, g = c.el("g", { opacity: on ? 1 : 0.5 }, layer); prop(c, g, id, bx, ys(i), on ? big : big * 0.72, { colors: col(TB, i), echo: 1, delay: 320 + i * 220 }); });
    const cap = (str, x, T, anchor) => { const t = text(c, words, str, { x, y: f(ys(0) - big / 2 - 14), "text-anchor": anchor, "font-size": f(Math.min(10.5, 100 / (String(str || "").length * 0.78))), "letter-spacing": 1.2, "font-weight": 600, fill: T.fg, opacity: 0.7 }); t.textContent = String(str || "").toUpperCase(); c.fade(t, 700, 500, 0.7); };
    cap(A.name, ax - big / 2, TA, "start"); cap(B.name, bx + big / 2, TB, "end");
    shared.forEach((sh, i) => {
      const y = ys(i), x1 = ax + big / 2 + 8, x2 = bx - big / 2 - 8, bow = (i % 2 ? 1 : -1) * 20, id = c.uid + "m" + i;
      const d = `M${f(x1)} ${f(y)}C${f(x1 + 70)} ${f(y + bow)} ${f(x2 - 70)} ${f(y - bow)} ${f(x2)} ${f(y)}`;
      const gr = c.el("linearGradient", { id: id + "g", gradientUnits: "userSpaceOnUse", x1: f(x1), y1: 0, x2: f(x2), y2: 0 }, defs);
      c.el("stop", { offset: 0, "stop-color": TA.pal[i % 3] }, gr); c.el("stop", { offset: 1, "stop-color": TB.pal[i % 3] }, gr);
      c.el("path", { id, d }, defs);
      c.draw(c.el("path", { d, stroke: `url(#${id}g)`, "stroke-width": 1.8 }, lines), 1100, 1100 + i * 260, "ease-in-out");
      c.draw(c.el("path", { d, stroke: TB.pal[(i + 1) % 3], "stroke-width": 1, opacity: 0.5, transform: "translate(2 4)" }, lines), 1100, 1200 + i * 260, "ease-in-out");
      [x1, x2].forEach((x, j) => c.fade(c.el("circle", { cx: f(x), cy: f(y), r: 3, fill: j ? TB.pal[i % 3] : TA.pal[i % 3] }, lines), 300, 1100 + i * 260 + j * 1000));
      if (c.loop) { const p = c.el("path", { d, stroke: c.fg, "stroke-width": 2.2, pathLength: 1, opacity: 0 }, lines); p.style.strokeDasharray = ".05 1"; c.fade(p, 300, 2400); p.animate([{ strokeDashoffset: 0.05 }, { strokeDashoffset: -1 }], { duration: 3600 + i * 700, iterations: Infinity, delay: 2400 + i * 500 }); }
      const t = text(c, words, null, { "font-size": 12.5, "font-weight": 600, "letter-spacing": 0.3, dy: -8, "text-anchor": "middle", stroke: TB.bg, "stroke-width": 4, "paint-order": "stroke", "stroke-linejoin": "round" }), tp = c.el("textPath", { href: "#" + id, startOffset: "54%" }, t);
      tp.textContent = sh.text || ""; c.fade(t, 700, 1900 + i * 260, 1);
      try { const room = (x2 - x1) * 0.86, len = tp.getComputedTextLength(); if (len > room) t.setAttribute("font-size", f(Math.max(9, 12.5 * room / len))); } catch (e) {}
    });
    return (svg.__scene = { theme: TB, viewer: TA, stop: c.stop });
  }
  // nothing is said twice on one page or card: says() = the phrases a scene shows, repeats() = does this text say one of them again
  const norm = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ").trim();
  function says(spec, extra) { return (spec.words || []).map((w) => (typeof w === "string" ? w : w && w.text)).concat(((spec.daily && spec.daily.elements) || []).map((d) => d.word), extra || []).filter(Boolean); }
  function repeats(text, list) { const a = norm(text); if (!a) return false; return (list || []).some((x) => { const b = norm(x); return b && (a === b || (" " + a + " ").indexOf(" " + b + " ") >= 0 || (" " + b + " ").indexOf(" " + a + " ") >= 0); }); }
  /* The agent mark, one per person: the same black octopus for everyone, with one small accent of their own —
     their first prop as a tiny badge at its edge, in their main colour. Returns SVG markup; reads at 30 px. */
  function mark(spec, size, opts) {
    // by default the octopus is drawn in currentColor on no disc, so it takes the colour of whatever bar or page it sits on; opts.solid keeps the old black disc
    const solid = !!(opts && opts.solid), fg = solid ? "#fff" : "currentColor";
    const P = (root.PROPS || {})[(spec.props || [])[0]], main = pal3(spec)[0], badge = contrast(main, "#000000") < 2.2 ? mix(main, "#ffffff", 0.45) : main, ink = contrast(badge, "#000000") > contrast(badge, "#ffffff") ? "#000000" : "#ffffff";
    const acc = P ? `<circle cx="21.6" cy="21.4" r="6.6" fill="${badge}"${solid ? ' stroke="#000" stroke-width="1.3"' : ""}/><g transform="translate(17.1 16.9) scale(.09)" fill="none" stroke="${ink}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">${P.paths.map((d) => `<path d="${d}"/>`).join("")}</g>` : "";
    const disc = solid ? `<circle cx="12" cy="13" r="15" fill="#000"/><circle cx="12" cy="13" r="14.6" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width=".8"/>` : "";
    return `<svg class="mark" width="${size || 30}" height="${size || 30}" viewBox="-3 -2 31 31" role="img" aria-label="agent">${disc}<g fill="none" stroke="${fg}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 15c-1-1.1-2-2.4-2-4a6 6 0 0 1 12 0c0 1.6-1 2.9-2 4"/><path d="M8 15c-1 2-3 3-4 3M10 16c0 2-1 4-2 5M14 16c0 2 1 4 2 5M16 15c1 2 3 3 4 3"/></g><circle cx="10" cy="10" r=".75" fill="${fg}"/><circle cx="14" cy="10" r=".75" fill="${fg}"/>${acc}</svg>`;
  }

  /* What opens a point on the recommendation / match card: glyph = one of the person's props, small, in their colour;
     joinGlyph = the joining line of the match picture (two ends in the two people's colours); propFor = which of their
     props a sentence is about (by the props' subjects), else the next one not used yet. */
  function glyph(id, colour, size) { const P = (root.PROPS || {})[id]; if (!P) return ""; return `<svg class="pg" width="${size || 18}" height="${size || 18}" viewBox="-4 -4 108 108" aria-hidden="true"><g fill="none" stroke="${colour}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${P.paths.map((d) => `<path d="${d}"/>`).join("")}</g></svg>`; }
  function joinGlyph(a, b, size) { return `<svg class="pg" width="${size || 18}" height="${size || 18}" viewBox="0 0 100 100" aria-hidden="true"><path d="M14 58C36 30 64 86 86 44" fill="none" stroke="${b}" stroke-width="7" stroke-linecap="round"/><circle cx="14" cy="58" r="11" fill="${a}"/><circle cx="86" cy="44" r="11" fill="${b}"/></svg>`; }
  function propFor(textStr, spec, used) { const P = root.PROPS || {}, t = " " + norm(textStr) + " ", ids = (spec.props || []).filter((id) => P[id]);
    let hit = ids.find((id) => !used[id] && P[id].subjects.some((sub) => t.indexOf(" " + norm(sub) + " ") >= 0)) || ids.find((id) => !used[id]) || ids[0]; if (hit) used[hit] = 1; return hit; }
  function propOnly(svg, id, pal) {
    const c = makeCtx(svg, { palette: pal, seed: hash(id), props: [id] }, { mode: "page" });
    prop(c, svg, id, 200, 200, 320, { echo: 2, shimmer: false, width: 1.8 });
  }

  root.Scenes = { renderScene, renderMatch, stealth, hidden: stealth, themeOf, localize, propOnly, says, repeats, mark, glyph, joinGlyph, propFor, templates: Object.keys(TEMPLATES), hash };
})(typeof window !== "undefined" ? window : globalThis);
