/* props.js — the line-illustration library.
   Every prop is a few continuous strokes in a 100 × 100 box, meant to be drawn on stroke by stroke
   (engine.js draws them, optionally with the multicolour offset-line look).
   Each: { id, subjects:[...], paths:[SVG path d, ...] }  — the first path is the main line.
   Authoring helpers: S("x,y x,y ... | x,y ...") = one stroke through the points, smooth; "|" makes a corner. */
(function (root) {
  "use strict";
  const f = (n) => +n.toFixed(1);
  const pts = (s) => s.trim().split(/\s+/).map((p) => p.split(",").map(Number));
  function smooth(P, closed) {
    const n = P.length;
    if (n === 2) return `M${f(P[0][0])} ${f(P[0][1])}L${f(P[1][0])} ${f(P[1][1])}`;
    const g = (i) => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
    let d = `M${f(P[0][0])} ${f(P[0][1])}`;
    for (let i = 0, m = closed ? n : n - 1; i < m; i++) {
      const a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2);
      d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
    }
    return d + (closed ? "Z" : "");
  }
  const Sp = (P, closed) => smooth(P, closed);
  const S = (str, closed) => str.split("|").map((seg, i) => { const d = smooth(pts(seg), closed); return i ? d.slice(d.search(/[CL]/)) : d; }).join("");
  const O = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${r} ${r} 0 1 1 ${f(2 * r)} 0a${r} ${r} 0 1 1 ${f(-2 * r)} 0`;
  const EL = (cx, cy, rx, ry, deg) => { const a = deg * Math.PI / 180, dx = rx * Math.cos(a), dy = rx * Math.sin(a); return `M${f(cx - dx)} ${f(cy - dy)}a${rx} ${ry} ${deg} 1 1 ${f(2 * dx)} ${f(2 * dy)}a${rx} ${ry} ${deg} 1 1 ${f(-2 * dx)} ${f(-2 * dy)}`; };
  const F = (fn, t0, t1, n) => Array.from({ length: n + 1 }, (_, i) => fn(t0 + (t1 - t0) * i / n));
  const R = (P, deg, cx = 50, cy = 50) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return P.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); };
  const TAU = Math.PI * 2;
  const L = (a, b) => `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`;

  const LIST = [];
  const add = (id, subjects, paths) => LIST.push({ id, subjects, paths });

  /* ---------- research: objects and metaphors ---------- */

  add("neuron", ["neuroscience", "brain", "neural networks", "deep learning", "representation learning"], [
    S("30,36 24,24 12,20"), S("27,28 26,14 20,8"), S("38,31 42,18 36,8"), S("41,22 52,14"),
    S("28,46 16,50 8,62"), S("18,49 10,44"),
    S("26,36 34,29 44,33 47,43 39,51 29,48", 1),
    S("45,47 56,54 61,66 72,70 80,78 84,86"), S("80,78 92,76"), S("84,86 94,90"), S("84,86 80,95"),
    O(37, 40, 2.4),
  ]);

  add("brain", ["cognition", "reasoning", "memory", "cognitive science", "intelligence", "psychology"], [
    S("47,84 45,70 34,68 22,62 14,50 16,36 26,26 34,16 48,11 62,13 74,20 84,32 88,46 84,58 74,64 64,67 58,76 56,86"),
    S("26,26 34,30 36,40 28,46 30,56 40,58"), S("48,11 46,22 54,28 52,38 60,44"),
    S("74,20 68,28 72,38 82,42"), S("84,58 74,52 64,54 58,48"), S("44,46 50,54 46,62"),
  ]);

  add("eye", ["computer vision", "vision", "perception", "image", "recognition", "visual"], [
    S("6,52 22,34 38,26 54,25 70,30 84,42 94,54 | 94,54 80,66 64,74 48,76 32,72 18,64 6,52"),
    O(50, 50, 15), O(50, 50, 5.5), S("40,43 44,38 50,36"),
    S("14,32 30,18 50,13 70,16 86,26"),
  ]);

  add("bubble", ["language models", "llm", "nlp", "dialogue", "conversation", "text", "translation", "chat"], [
    S("50,12 76,15 91,32 89,54 73,68 50,71 | 50,71 38,80 22,90 | 22,90 27,77 29,67 | 29,67 13,57 9,38 22,19 50,12"),
    S("26,36 33,29 38,39 45,30 51,40 58,31 64,40 72,34"), S("28,53 37,48 45,54 55,49"),
  ]);

  add("signal", ["speech", "audio", "signal processing", "time series", "sound", "voice"], [
    Sp(F((x) => [x, 50 + 34 * Math.exp(-Math.pow((x - 50) / 21, 2)) * Math.sin(x * 0.62)], 5, 95, 72)),
    S("5,82 30,80 50,84 70,80 95,82"),
  ]);

  add("helix", ["biology", "genomics", "dna", "bioinformatics", "computational biology", "genetics"], (() => {
    const A = F((u) => [50 + 15 * Math.sin(u * TAU * 1.8), 6 + 88 * u], 0, 1, 48), B = F((u) => [50 - 15 * Math.sin(u * TAU * 1.8), 6 + 88 * u], 0, 1, 48);
    const out = [Sp(R(A, 24)), Sp(R(B, 24))];
    for (let k = 1; k < 16; k++) { const u = k / 16, s = Math.sin(u * TAU * 1.8); if (Math.abs(s) < 0.45) continue; const [a, b] = R([[50 + 15 * s, 6 + 88 * u], [50 - 15 * s, 6 + 88 * u]], 24); out.push(L(a, b)); }
    return out;
  })());

  add("molecule", ["chemistry", "molecules", "drug discovery", "materials", "molecular"], (() => {
    const c = [46, 54], hex = F((t) => [c[0] + 19 * Math.cos(t), c[1] + 19 * Math.sin(t)], -Math.PI / 2, -Math.PI / 2 + TAU, 6).slice(0, 6);
    const ring = "M" + hex.map((p) => f(p[0]) + " " + f(p[1])).join("L") + "Z";
    const inner = [0, 2, 4].map((i) => { const a = hex[i], b = hex[(i + 1) % 6], m = (p) => [c[0] + (p[0] - c[0]) * 0.74, c[1] + (p[1] - c[1]) * 0.74]; return L(m(a), m(b)); });
    return [ring, ...inner, L(hex[1], [80, 32]), O(85, 28, 6), L(hex[5], [17, 34]), O(12.5, 30.5, 5), L(hex[3], [46, 86]), O(46, 91.5, 5), L(hex[0], [46, 20]), O(46, 13, 6.5)];
  })());

  add("protein", ["protein", "structural biology", "protein design", "folding"], (() => {
    const coil = R(F((u) => { const p = u * TAU * 4.25; return [8 + 52 * u - 9 * Math.sin(p), 62 + 12 * Math.cos(p)]; }, 0, 1, 64), -18, 30, 62);
    const end = coil[coil.length - 1];
    return [Sp(coil), S(`${f(end[0])},${f(end[1])} 72,40 70,26 80,16 90,12`), S("78,10 91,11 88,24")];
  })());

  add("graph", ["graph learning", "networks", "gnn", "social networks", "knowledge graphs", "recommendation", "federated"], (() => {
    const N = [[22, 26, 6], [62, 14, 4.5], [86, 42, 6.5], [50, 52, 9], [18, 72, 5], [72, 84, 6]], E = [[0, 3], [1, 3], [2, 3], [4, 3], [5, 3], [0, 1], [2, 5], [0, 4]];
    const edge = ([i, j], k) => { const a = N[i], b = N[j], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, s = [a[0] + ux * a[2], a[1] + uy * a[2]], e = [b[0] - ux * b[2], b[1] - uy * b[2]], bow = (k % 2 ? 1 : -1) * l * 0.08;
      return `M${f(s[0])} ${f(s[1])}Q${f((s[0] + e[0]) / 2 - uy * bow)} ${f((s[1] + e[1]) / 2 + ux * bow)} ${f(e[0])} ${f(e[1])}`; };
    return [...N.map((n) => O(n[0], n[1], n[2])), ...E.map(edge)];
  })());

  add("contour", ["optimization", "learning theory", "loss landscape", "theory", "convex", "gradient"], (() => {
    const ring = (Rr, j) => Sp(F((t) => { const r = Rr * (1 + 0.13 * Math.sin(2 * t + 0.8) + 0.07 * Math.sin(3 * t + j)); return [54 + j * 2.2 + r * Math.cos(t) * 1.08, 53 + j * 1.6 + r * Math.sin(t) * 0.92]; }, 0, TAU, 28).slice(0, 28), 1);
    return [ring(41, 0), ring(30, 1), ring(19.5, 2), ring(9.5, 3), S("8,14 18,22 24,34 36,38 44,48 54,52 60,57"), O(61, 58, 2.2)];
  })());

  add("bell", ["statistics", "probability", "bayesian", "uncertainty", "probabilistic", "kernel"], [
    Sp(F((x) => [x, 78 - 60 * Math.exp(-Math.pow((x - 42) / 13, 2) / 2)], 5, 95, 60)),
    Sp(F((x) => [x, 78 - 30 * Math.exp(-Math.pow((x - 70) / 8.5, 2) / 2)], 44, 95, 40)),
    S("5,80 95,80"), O(28, 88, 1.6), O(37, 88, 1.6), O(42, 88, 1.6), O(47, 88, 1.6), O(58, 88, 1.6), O(70, 88, 1.6),
  ]);

  add("spiral", ["diffusion", "generative models", "sampling", "generation", "image generation"], (() => {
    const sp = F((u) => { const r = 2 + 31 * u, a = u * TAU * 3.1 + 1; return [46 + r * Math.cos(a), 54 + r * Math.sin(a)]; }, 0, 1, 80), out = [Sp(sp)];
    for (let k = 1; k <= 9; k++) { const u = 1 + k * 0.035, r = 2 + 31 * u + k * 0.9 * (k % 2 ? 1 : -0.6), a = u * TAU * 3.1 + 1 + k * 0.05; out.push(O(46 + r * Math.cos(a), 54 + r * Math.sin(a), Math.max(0.9, 2.4 - k * 0.17))); }
    return out;
  })());

  add("cube", ["3d", "geometry", "reconstruction", "rendering", "spatial", "graphics"], [
    "M50 9L86 29V70L50 91L14 70V29Z", "M14 29L50 50L86 29", "M50 50V91",
    "M50 30L68 40V60L50 71L32 60V40Z",
  ]);

  add("atom", ["physics", "quantum", "scientific computing", "ai for science", "simulation"], [
    EL(50, 50, 42, 15, 0), EL(50, 50, 42, 15, 60), EL(50, 50, 42, 15, 120), O(50, 50, 4.5), O(92, 50, 2.6), O(29, 13.6, 2.6), O(29, 86.4, 2.6),
  ]);

  add("knot", ["mathematics", "topology", "theory", "algebra", "proofs", "formal"], [
    Sp(F((t) => [50 + 12.6 * (Math.sin(t) + 2 * Math.sin(2 * t)), 53 - 12.6 * (Math.cos(t) - 2 * Math.cos(2 * t))], 0, TAU, 72).slice(0, 72), 1),
  ]);

  add("globe", ["climate", "earth", "multilingual", "society", "social", "global", "geospatial", "remote sensing"], (() => {
    const par = (y, w, sag) => Sp(R([[50 - w, y], [50 - w * 0.55, y + sag * 0.75], [50, y + sag], [50 + w * 0.55, y + sag * 0.75], [50 + w, y]], -20));
    const ax = R([[50, 6], [50, 94]], -20);
    return [O(50, 50, 39), EL(50, 50, 39, 16, 70), L(ax[0], ax[1]), par(50, 39, 8), par(29, 33, 7), par(70, 33, 7)];
  })());

  add("leaf", ["climate", "energy", "sustainability", "nature", "agriculture", "environment", "gardening"], [
    "M12 92C24 78 34 66 46 54", "M46 54C22 50 22 22 50 12C66 8 80 8 90 8C92 20 92 34 86 48C76 72 54 76 46 54Z",
    "M46 54C58 42 72 26 90 8", S("58,42 56,30 60,22"), S("58,42 70,44 78,40"), S("68,31 68,22"), S("68,31 78,30"),
  ]);

  add("heart", ["health", "medicine", "clinical", "healthcare", "medical imaging", "biomedical"], [
    "M50 86C22 66 9 48 12 33C15 16 38 12 50 30C62 12 85 16 88 33C91 48 78 66 50 86Z",
    S("4,54 30,54 | 30,54 36,42 | 36,42 44,66 | 44,66 52,34 | 52,34 58,54 | 58,54 96,54"),
  ]);

  add("arm", ["robotics", "manipulation", "robot learning", "embodied", "control"], [
    S("22,90 26,81 38,78 50,81 54,90"), "M16 90H60", O(38, 71, 5.5), "M36.5 65.6L31.6 43.3", O(30, 37, 6), "M35 33.6L60.8 21.4", O(66, 19, 5),
    S("70.5,17 80,10 90,12 92,20"), S("69.5,22.5 78,30 88,30 92,24"),
  ]);

  add("car", ["autonomous driving", "driving", "vehicles", "transportation", "mobility"], [
    S("6,68 8,56 20,51 30,39 46,33 62,35 76,49 90,53 94,60 94,68"), O(28, 69, 8.5), O(72, 69, 8.5),
    S("34,50 39,41 47,38 52,38 52,50 34,50", 0), S("58,38 66,42 71,50 58,50 58,38"), "M6 68H19.5M36.5 68H63.5M80.5 68H94",
    S("2,82 30,80 60,83 98,81"),
  ]);

  add("chart", ["finance", "economics", "time series", "forecasting", "evaluation", "benchmarks", "trading"], [
    S("10,78 20,66 28,71 38,52 48,60 58,40 68,47 78,28 90,14"), "M10 10V88H94", O(90, 14, 3),
    S("10,84 30,80 50,74 70,70 92,60"),
  ]);

  add("circuit", ["systems", "hardware", "infrastructure", "distributed systems", "efficient ml", "compilers", "chips"], [
    "M12 20H40L52 32H72", O(77, 32, 4.5), "M12 38H30L44 52H88", O(92.5, 52, 2.2),
    "M12 56H24L40 72H60", O(65, 72, 4.5), "M12 74H18L32 88H84", O(88.5, 88, 2.2),
    O(8, 20, 3.5), O(8, 38, 3.5), O(8, 56, 3.5), O(8, 74, 3.5), "M58 10H84L92 18V26",
  ]);

  add("braces", ["code", "programming", "software", "program synthesis", "code generation", "open source"], [
    S("38,10 29,12 27,22 28,36 | 28,36 26,46 16,50 | 16,50 26,54 28,64 | 28,64 27,78 29,88 38,90"),
    S("62,10 71,12 73,22 72,36 | 72,36 74,46 84,50 | 84,50 74,54 72,64 | 72,64 73,78 71,88 62,90"),
    S("41,56 45,47 50,50 55,53 59,44"),
  ]);

  add("cursor", ["agents", "automation", "tool use", "hci", "interaction", "computer use", "planning"], [
    "M52 12L86 46L68 48L78 68L69 72L60 52L48 64Z",
    S("46,70 36,82 22,84 14,74 20,64 30,68 28,80 16,90 6,90"),
  ]);

  add("octo", ["agents", "multi-agent", "assistants", "autonomy", "orchestration"], [
    S("14,56 8,60 12,68 22,64 30,52 26,36 34,20 50,13 66,20 74,36 70,52 78,64 88,68 92,60 86,56"),
    S("38,57 37,70 30,82 20,84 17,76 22,73"), S("62,57 63,70 70,82 80,84 83,76 78,73"), S("50,59 50,72 45,84 50,91 56,86"),
    O(43, 38, 2), O(57, 38, 2),
  ]);

  add("lens", ["retrieval", "search", "interpretability", "analysis", "discovery", "explainability"], [
    O(42, 42, 27), "M61.5 61.5L90 90", S("26,36 30,27 39,23"),
    "M44 30Q44 44 58 44Q44 44 44 58Q44 44 30 44Q44 44 44 30Z",
  ]);

  add("key", ["security", "privacy", "cryptography", "trust", "robustness"], [
    Sp(F((t) => { const r = 13.5 + 4.5 * Math.cos(4 * t); return [30 + r * Math.cos(t), 30 + r * Math.sin(t)]; }, 0, TAU, 48).slice(0, 48), 1),
    O(30, 30, 5), "M41.5 41.5L88 88", "M70 70L79 61", "M79 79L88 70",
  ]);

  add("scales", ["fairness", "ethics", "policy", "law", "governance", "evaluation"], [
    "M50 14V84", S("32,88 40,84 50,83 60,84 68,88"), S("16,26 34,24 50,22 66,24 84,30"), O(50, 16, 3.5),
    "M16 26L7 52M16 26L25 52", S("5,52 10,60 16,62 22,60 27,52 5,52"),
    "M84 30L75 58M84 30L93 58", S("73,58 78,66 84,68 90,66 95,58 73,58"),
  ]);

  add("compass", ["alignment", "safety", "navigation", "decision making", "exploration", "reinforcement learning"], [
    O(50, 50, 39), "M66 22L56 56L34 78L44 44Z", O(50, 50, 3), "M50 11V17M89 50H83M50 89V83M11 50H17",
  ]);

  add("film", ["video", "film", "movies", "video generation", "animation", "anime"], (() => {
    const c = (u) => 50 + 15 * Math.sin(u * TAU * 0.95 + 0.4), top = F((u) => [6 + 88 * u, c(u) - 13], 0, 1, 30), bot = F((u) => [6 + 88 * u, c(u) + 13], 0, 1, 30);
    const d = Sp(top) + "L" + f(bot[30][0]) + " " + f(bot[30][1]) + Sp(bot.slice().reverse()).slice(Sp(bot.slice().reverse()).search(/C/)) + "Z";
    const out = [d];
    for (let k = 1; k < 5; k++) { const u = k / 5; out.push(L([6 + 88 * u, c(u) - 13], [6 + 88 * u, c(u) + 13])); }
    out.push(Sp(F((u) => [6 + 88 * u, c(u) - 9], 0.03, 0.97, 24)).replace(/^/, ""));
    return out;
  })());

  /* ---------- life outside work ---------- */

  add("clef", ["music", "piano", "singing", "violin", "composition", "choir"], [
    S("37,82 36,89 43,93 51,89 53,78 51,60 48,40 46,24 49,12 55,8 59,15 56,28 46,40 36,52 31,64 36,76 49,80 62,75 65,63 58,54 48,55 43,62 46,69 52,69"),
  ]);

  add("guitar", ["guitar", "music", "band", "songwriting"], [
    S("88,8 82,6 | 82,6 76,12 | 76,12 54,40 | 54,40 46,37 37,40 34,50 38,58 28,62 17,72 18,86 32,93 48,90 60,78 59,65 54,59 62,54 65,46 60,44 | 60,44 82,18 | 82,18 88,8"),
    O(41, 70, 6.5), S("27,82 33,86 40,88"), "M76 12L82 18",
  ]);

  add("mountain", ["hiking", "climbing", "mountains", "skiing", "outdoors", "trekking", "bouldering", "snowboarding"], [
    S("4,80 16,66 28,46 | 28,46 34,54 40,60 | 40,60 52,40 62,20 | 62,20 72,38 84,60 96,80"),
    S("51,42 56,47 61,40 66,46 71,38"), O(24, 22, 8), S("4,88 24,84 44,90 66,84 96,88"),
  ]);

  add("shoe", ["running", "marathon", "jogging", "trail running"], [
    S("10,64 10,50 16,42 24,48 34,47 44,36 52,28 | 52,28 58,42 72,52 86,57 93,64 91,72 | 91,72 50,74 12,73 | 12,73 10,64"),
    S("10,81 40,83 70,82 92,79"), S("40,44 46,49"), S("45,38 52,44"), S("12,60 30,62 48,58 60,46"),
  ]);

  add("racket", ["tennis", "badminton", "squash", "table tennis"], [
    S("88,92 63,66 | 63,66 68,50 62,28 46,13 28,14 16,28 19,48 33,63 51,70 63,66"),
    S("30,18 44,34 60,56"), S("20,34 36,48 50,66"), S("56,20 40,38 22,52"), S("66,38 50,54 36,64"), O(82, 22, 6),
  ]);

  add("ball", ["basketball", "football", "soccer", "volleyball", "sports"], [
    O(50, 50, 39), "M50 11C43 36 43 64 50 89", "M11 50C36 57 64 57 89 50", "M23 22C39 37 39 63 23 78", "M77 22C61 37 61 63 77 78",
  ]);

  add("bike", ["cycling", "biking", "bikepacking"], [
    O(24, 66, 18), O(76, 66, 18), "M24 66L40 36H66L50 66Z", "M40 36L50 66", "M66 36L76 66",
    S("33,30 40,29 47,31"), S("62,26 70,22 78,25 76,32"),
  ]);

  add("cup", ["tea", "coffee", "cafe"], [
    S("20,42 22,58 32,72 50,76 68,72 78,58 80,42"), EL(50, 42, 30, 5.5, 0), S("79,48 90,46 92,56 84,64 74,64"),
    S("12,82 30,88 50,90 70,88 88,82"), S("42,30 38,24 44,18 40,12 44,6"), S("56,30 52,24 58,18 54,12"),
  ]);

  add("bowl", ["cooking", "food", "baking", "cuisine"], [
    S("12,52 16,68 30,81 50,84 70,81 84,68 88,52"), "M8 52H92", "M38 90H62", "M54 50L84 12", "M63 50L93 19",
    S("30,42 26,34 32,27 28,19"), S("42,42 38,36 43,30"),
  ]);

  add("book", ["reading", "books", "education", "teaching", "literature", "writing", "philosophy", "history"], [
    S("12,76 12,26 | 12,26 30,20 44,24 50,31 | 50,31 56,24 70,20 88,26 | 88,26 88,76 | 88,76 70,70 56,74 50,81 | 50,81 44,74 30,70 12,76"),
    "M50 31V81", S("20,38 30,35 42,40"), S("20,49 30,46 42,51"), S("58,40 70,35 80,38"), S("58,51 70,46 80,49"),
  ]);

  add("pen", ["writing", "design", "drawing", "calligraphy", "poetry", "art", "painting"], [
    "M50 8L65 40L50 62L35 40Z", "M50 31V62", O(50, 28, 3),
    S("50,62 45,74 30,80 17,75 20,65 34,67 52,80 72,89 92,82"),
  ]);

  add("camera", ["photography", "photo", "imaging"], [
    "M18 36H34L39 27H61L66 36H82Q88 36 88 42V72Q88 78 82 78H18Q12 78 12 72V42Q12 36 18 36Z",
    O(50, 57, 15), O(50, 57, 7), S("14,44 5,34 8,18 22,10 38,14"), O(77, 45, 2),
  ]);

  add("surf", ["swimming", "surfing", "diving", "ocean", "scuba", "water"], [
    S("4,72 16,64 26,46 40,29 58,24 70,33 71,46 63,53 54,47 58,38"), S("30,72 44,61 58,65 72,75 96,70"),
    S("4,86 20,80 36,86 52,80 68,86 96,82"),
  ]);

  add("sail", ["sailing", "travel", "boats", "adventure"], [
    "M50 10V70", "M54 14C72 30 82 48 84 64H54Z", "M46 22C36 38 26 54 20 64H46Z",
    S("10,70 30,72 60,72 90,70 | 90,70 80,82 66,84 34,84 20,82 10,70"),
    S("4,92 20,88 36,93 52,88 68,93 96,89"),
  ]);

  add("plane", ["travel", "startup", "founder", "launch", "entrepreneurship"], [
    "M10 44L90 12L62 84L46 56Z", "M46 56L90 12", "M46 56L44 76L54 68",
    S("38,80 28,90 16,88 14,78 22,74 28,80 22,90 8,94"),
  ]);

  add("gamepad", ["games", "gaming", "video games", "game ai"], [
    S("30,34 50,36 70,34 84,40 92,62 87,76 77,73 66,61 50,59 34,61 23,73 13,76 8,62 16,40", 1),
    "M30 42V54M24 48H36", O(66, 45, 2.6), O(74, 51, 2.6),
  ]);

  add("knight", ["chess", "board games", "strategy", "go", "game theory", "reinforcement learning"], [
    S("34,76 36,62 46,50 39,47 30,52 24,45 34,31 43,22 45,10 52,19 62,25 69,40 69,58 66,76"),
    S("56,24 62,36 62,50"), O(42, 33, 1.8), "M30 76H70", S("26,90 28,82 34,78 66,78 72,82 74,90"), "M22 90H78",
  ]);

  add("cat", ["cats", "pets", "animals", "dogs"], [
    S("74,68 86,74 84,87 66,89 38,89 26,82 25,64 31,48 34,38 30,27 29,12 38,20 46,19 56,11 56,25 54,36 60,48 66,62 67,78 60,86"),
    S("38,29 42,31"), S("48,29 52,28"),
  ]);

  /* redrawn by hand: the props that read as icons get drawn outlines, corners that are not quite square,
     and circles that overshoot their start like a loop made with a pen */
  const LP = (cx, cy, r, turn, a0) => Sp(F((u) => { const a = (a0 == null ? -2 : a0) + u * TAU * (turn || 1.1), q = r * (1.03 - 0.07 * u); return [cx + q * Math.cos(a), cy + q * Math.sin(a) * 0.97]; }, 0, 1, 26));
  const redo = (id, paths) => { LIST.find((p) => p.id === id).paths = paths; };
  redo("cube", [
    S("50,10 68,19 86,29 | 86,29 88,50 87,70 | 87,70 69,82 51,91 | 51,91 32,82 14,71 | 14,71 12,50 13,30 | 13,30 31,19 50,10"),
    S("13,30 31,41 50,51 | 50,51 69,40 86,29"), S("50,51 49,71 51,91"), S("31,20 49,30 68,20"), S("22,58 23,66 30,70"),
  ]);
  redo("camera", [
    S("16,37 25,36 33,36 | 33,36 36,30 39,27 50,26 61,26 | 61,26 64,30 67,36 | 67,36 76,36 84,37 89,43 | 89,43 90,58 89,72 84,78 | 84,78 50,79 17,79 11,73 | 11,73 10,58 11,43 16,37"),
    LP(50, 57, 15.5, 1.12), Sp(F((u) => { const r = 8 - 6 * u, a = u * TAU * 1.6; return [50 + r * Math.cos(a), 57 + r * Math.sin(a)]; }, 0, 1, 26)),
    S("13,45 4,34 8,18 22,10 38,14"), LP(77, 46, 2.2, 1.2),
  ]);
  redo("circuit", [
    S("11,20 30,19 40,21 46,27 52,32 72,32"), LP(77.5, 32, 4.6, 1.15), S("11,38 24,37 32,40 39,47 46,52 66,53 88,52"), LP(92, 52, 2.2, 1.2),
    S("11,56 20,55 27,59 34,66 42,72 60,72"), LP(65.5, 72, 4.6, 1.15, 1), S("11,74 16,73 22,77 28,83 34,88 60,89 84,88"), LP(88, 88, 2.2, 1.2),
    LP(7, 20, 3.4, 1.2), LP(7, 38, 3.4, 1.2, 0), LP(7, 56, 3.4, 1.2), LP(7, 74, 3.4, 1.2, 1), S("58,10 72,9 84,10 90,15 92,26"),
  ]);
  redo("cursor", [
    S("52,12 69,28 86,46 | 86,46 77,46 68,48 | 68,48 74,58 78,68 | 78,68 74,71 69,72 | 69,72 65,62 60,52 | 60,52 54,59 48,64 | 48,64 49,38 52,12"),
    S("46,70 36,82 22,84 14,74 20,64 30,68 28,80 16,90 6,90"),
  ]);
  redo("chart", [
    S("11,78 20,66 28,71 38,52 48,60 58,40 68,47 78,28 90,14"), S("79,12 91,13 90,25"),
    S("12,8 10,40 11,88 | 11,88 50,87 94,88"), S("11,84 30,80 50,74 70,70 92,60"),
  ]);
  redo("bike", [
    LP(24, 66, 18, 1.12), LP(76, 66, 18, 1.12, 1), S("24,66 31,51 40,36 | 40,36 53,35 66,36 | 66,36 59,51 50,66 | 50,66 37,67 24,66"),
    S("40,36 46,51 50,66"), S("66,36 72,51 76,66"), S("32,30 40,29 48,31"), S("62,26 70,22 78,25 76,32"), LP(50, 66, 3, 1.2),
  ]);
  redo("heart", [
    S("50,86 30,70 14,52 11,36 18,22 32,18 44,24 50,34 | 50,34 56,24 68,18 82,22 89,36 86,52 70,70 50,86"),
    S("4,55 18,54 30,54 | 30,54 33,48 36,42 | 36,42 40,54 44,66 | 44,66 48,50 52,34 | 52,34 55,44 58,54 | 58,54 76,55 96,54"),
  ]);
  redo("compass", [
    LP(50, 50, 39, 1.1), S("66,22 61,39 56,56 | 56,56 45,67 34,78 | 34,78 39,61 44,44 | 44,44 55,33 66,22"), LP(50, 50, 3, 1.2),
    S("50,10 51,17"), S("90,50 83,51"), S("50,90 49,83"), S("10,50 17,49"),
  ]);
  redo("key", [
    Sp(F((t) => { const r = 13.5 + 4.5 * Math.cos(4 * t); return [30 + r * Math.cos(t), 30 + r * Math.sin(t)]; }, 0, TAU, 48).slice(0, 48), 1),
    LP(30, 30, 5, 1.15), S("41,42 52,52 64,63 76,75 87,87"), S("69,69 74,65 79,60"), S("78,78 83,74 88,69"),
  ]);

  /* ---------- people, companions, sky and paper (first used by the fiesta scene) ---------- */

  // a person sitting cross-legged at a laptop; the hair is one long curling line, the face stays empty
  add("figure", ["founder", "builder", "maker", "product", "self", "work"], [
    Sp(F((u) => { const B = [[36.5, 37], [33.5, 28], [35, 19], [41.5, 12], [50, 9.5], [58.5, 12], [65, 19], [66.5, 28], [63.5, 37]], q = u * (B.length - 1), i = Math.min(B.length - 2, Math.floor(q)), k = q - i, w = u * TAU * 10.5, r = 3.9 + 1.1 * Math.sin(u * 23);
      return [B[i][0] + (B[i + 1][0] - B[i][0]) * k + r * Math.cos(w), B[i][1] + (B[i + 1][1] - B[i][1]) * k + r * Math.sin(w)]; }, 0, 1, 190)),
    S("41.5,25 42.5,32 50,37 57.5,32 58.5,25"),
    S("46,38 44,42 32,46 25,56 23,67 29,74 40,71"), S("54,38 56,42 68,46 75,56 77,67 71,74 60,71"),
    S("38,57 62,57 | 62,57 65,76 | 65,76 35,76 | 35,76 38,57"), O(50, 66.5, 1.9),
    S("27,75 13,80 10,88 23,94 50,90 77,94 90,88 87,80 73,75"), S("39,92 50,85.5 61,92"),
  ]);

  add("dog", ["dog", "dogs", "puppy", "pet", "companion"], [
    S("13,42 8,53 12,65 22,72 | 22,72 26,58 34,46 42,37 46,27 | 46,27 46,9 56,21 | 56,21 61,20 67,9 70,24 | 70,24 80,29 90,33 92,38 85,43 73,44 66,49 | 66,49 68,61 67,75 66,86 75,90 60,90 58,76 | 58,76 52,80 44,79 | 44,79 46,87 53,90 31,90 21,85 18,77 22,72"),
    O(73, 31, 1.5), S("47,39 55,44 64,45"), O(56, 49.5, 2.3),
  ]);

  add("sheets", ["context", "documents", "knowledge", "layers", "files", "enterprise", "memory"], [
    S("50,15 89,29 | 89,29 50,43 | 50,43 11,29 | 11,29 50,15"), S("36,25 52,31"), S("46,22 62,28"),
    S("11,47 50,61 | 50,61 89,47"), S("11,65 50,79 | 50,79 89,65"),
  ]);

  add("moon", ["night", "small hours", "dawn", "late", "sleep"], [
    "M62 10A41 41 0 1 0 90 62A32 32 0 1 1 62 10Z", S("80,14 80,26"), S("74,20 86,20"),
  ]);

  add("sun", ["sunrise", "morning", "day", "energy", "japan"], [
    LP(50, 50, 19, 1.08),
    ...Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU, r0 = 27, r1 = i % 2 ? 36 : 44; return L([50 + r0 * Math.cos(a), 50 + r0 * Math.sin(a)], [50 + r1 * Math.cos(a), 50 + r1 * Math.sin(a)]); }),
  ]);

  add("wave", ["ocean", "sea", "wave", "pacific", "travel"], [
    S("3,80 18,76 30,64 38,46 48,30 62,20 76,21 87,30 89,42 82,49 74,45 75,36 82,34"),
    S("48,30 44,22 50,18 54,24"), S("62,20 61,12 68,10 70,17"), S("76,21 80,14 86,16 85,23"),
    S("3,92 26,88 46,78 58,62 64,48"), S("40,90 58,85 76,88 97,81"),
  ]);

  // papel picado: three cut-paper flags on a string
  add("banner", ["celebration", "festival", "mexico", "latin america", "paper", "craft"], [
    S("3,16 26,23 50,25 74,23 97,16"),
    ...[[9, 21], [38, 25], [67, 22.5]].map(([x, y]) => `M${x} ${y}V60l4 6l4 -6l4 6l4 -6l4 6l4 -6V${y + (x === 38 ? 0 : x < 38 ? 3.4 : -3.2)}`),
    ...[21, 50, 79].map((x, i) => `M${x} ${36 + (i === 1 ? 2 : 0)}l5 6l-5 6l-5 -6Z`),
  ]);

  // a gate and a plant, for the two ends of a journey
  add("torii", ["japan", "japanese culture", "kyoto", "shrine", "gate"], [
    S("8,24 28,29 50,31 72,29 92,24"), S("12,33 30,37 50,38 70,37 88,33"), "M18 48H82", S("27,37 26,60 24,90"), S("73,37 74,60 76,90"), "M50 38V48",
  ]);
  add("agave", ["mexico", "latin america", "desert", "agave", "plant"], [
    S("50,86 48,60 50,34 51,12 | 51,12 54,36 55,60 50,86"), S("50,86 40,64 30,44 22,26 | 22,26 36,42 46,62 50,86"), S("50,86 60,64 70,44 79,27 | 79,27 66,44 56,64 50,86"),
    S("50,86 34,72 18,62 6,56 | 6,56 22,68 38,80 50,86"), S("50,86 66,72 82,62 94,56 | 94,56 78,69 62,80 50,86"), S("26,90 50,87 74,90"),
  ]);

  // hand-drip coffee: a cone dripper on its glass server, a drop falling
  add("dripper", ["hand-drip coffee", "pour-over", "coffee", "light roast", "brewing"], [
    S("20,24 80,24 | 80,24 58,50 | 58,50 42,50 | 42,50 20,24"), EL(50, 24, 30, 4.5, 0), S("33,29 44,46"), S("67,29 56,46"), "M35 53H65",
    S("39,57 31,70 30,84 37,92 63,92 70,84 69,70 61,57"), S("31,77 42,80 58,78 69,77"), O(50, 66, 1.7),
    S("43,15 40,10 45,5"), S("57,15 54,10 59,5"),
  ]);

  /* a product's own mascot, drawn in the same line: QwenWork's round octopus (big head, two big eyes looking up and aside,
     a small smile, short wavy arms). parts tells a scene which path is the body (it may be filled with the brand colour),
     where the eyes are [cx, cy, r, pupil x, pupil y, pupil r] and which path is the smile. */
  add("qwenocto", ["qwenwork", "qwen", "mascot", "octopus", "agent"], [
    S("50,9 67,13 79,26 82,42 | 82,42 87,49 94,46 97,54 92,63 81,63 | 81,63 80,73 87,82 82,92 71,89 66,79 | 66,79 61,83 59,93 50,96 41,93 39,83 | 39,83 34,79 29,89 18,92 13,82 20,73 | 20,73 19,63 8,63 3,54 6,46 13,49 | 13,49 18,42 21,26 33,13 50,9"),
    O(50, 36, 8.5), O(67, 34, 8.5), O(53, 33, 3.2), O(70, 31, 3.2), S("51,50 56,54.5 63,51"),
  ]);
  LIST[LIST.length - 1].parts = { body: 0, eyes: [[50, 36, 8.5, 53, 33, 3.6], [67, 34, 8.5, 70, 31, 3.6]], smile: 5 };

  const PROPS = {};
  LIST.forEach((p) => (PROPS[p.id] = p));
  root.PROPS = PROPS;
  root.PROP_LIST = LIST;
})(typeof window !== "undefined" ? window : globalThis);
