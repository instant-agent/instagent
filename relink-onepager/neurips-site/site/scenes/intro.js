// The owner’s scene opens in full and settles into the personal page header.
(function () {
  function sceneLocal(look, lang, name) {
    // the scene in the viewer's own language when it has that language throughout, else English (one language per rendering)
    var t = function (o) { return o && typeof o === "object" && o[lang]; };
    var all = lang && lang !== "en" && (look.words || []).every(function (w) { return t(w.t); }) && (look.tags || []).every(function (x) { return t(x.t); }) && (look.asks || []).every(function (a) { return t(a.t); }) && (!look.affiliation || t(look.affiliation.t)) && (!look.line || t(look.line_t));
    var s = {}; for (var k in look) s[k] = look[k];
    // a name written in two scripts ("衣鹏 Yi Peng") is shown in one: the Latin part in English, the Chinese part only when the
    // whole scene is in Chinese (11-30, the user on their own page: "为什么peng的会那么拉" — it read "Ask about 衣鹏 Yi Peng")
    var hanN = (String(name || "").match(/[\u3400-\u9fff]+/g) || []).join(""), latN = String(name || "").replace(/[\u3400-\u9fff·・（）()]+/g, " ").replace(/\s+/g, " ").trim();
    s.lang = all ? lang : "en"; s.name = hanN && latN ? (all && /^(zh|ja)$/.test(lang) ? hanN : latN) : name;
    if (!all) return s;
    s.words = (look.words || []).map(function (w) { var x = {}; for (var k in w) x[k] = w[k]; x.text = w.t[lang]; return x; });
    if (look.tags) s.tags = look.tags.map(function (g) { var x = {}; for (var k in g) x[k] = g[k]; x.text = g.t[lang]; return x; });
    if (look.asks) s.asks = look.asks.map(function (a) { var x = {}; for (var k in a) x[k] = a[k]; x.label = a.t[lang].label; x.q = a.t[lang].q; return x; });
    if (look.affiliation) { var af = {}; for (var k2 in look.affiliation) af[k2] = look.affiliation[k2]; af.institution = look.affiliation.t[lang].institution || ""; af.role = look.affiliation.t[lang].role || ""; s.affiliation = af; }
    if (look.line) s.line = look.line_t[lang];
    if (t(look.name_t)) s.name = look.name_t[lang];
    return s;
  }
  window.nrSceneLocal = sceneLocal;
  var el = document.getElementById("scene-data"), d = null;
  try { d = el ? JSON.parse(el.textContent) : null; } catch (e) { d = null; }
  if (!d || !d.name || !d.look || !window.Scenes) return;
  // the film's replay button (index.html, 11-30, the user: "动画的右下角可以放一个重播按钮，让整体从全屏第一幕动画开始重播"): the whole
  // entry again, from the full screen
  window.nrSceneReplay = function () { if (!document.getElementById("scene-intro")) play(true); };
  var key = "scene-intro:" + d.handle, last = 0;
  try { last = +localStorage.getItem(key) || 0; } catch (e) { last = 0; }
  if (!(last && Date.now() - last < 6 * 36e5)) play(false);
  function play(again) {
  // act 1 is theirs and quick (11-30, the user: "他本人的动画要更快一点吧，3、4 秒内"): the scene draws in at twice its pace, holds,
  // and hands off in 0.8 s; 1.8 s held the first time (and on a replay), 1.1 s later, so about 2.6 s and 1.9 s in all
  // (11-30, the user: "第一次进入缩短全屏停留的时间，改为 1.8s，所有情况的过渡改为 0.8s")
  var hold = last && !again ? 1100 : 1800, PACE = 2, HAND = 800;
  if (!again) try { localStorage.setItem(key, String(Date.now())); } catch (e) { /* every visit then */ }
  var calm = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  // the viewer's own language when the scene has it throughout, else English: only the text changes (visit.html sceneLocal)
  var LANG = String(navigator.language || "en").toLowerCase().split("-")[0];
  var spec = sceneLocal(d.look, LANG, d.name);
  spec.handle = d.handle;
  var T = Scenes.themeOf(spec), ink = T.light ? T.fg : "#fff";
  var o = document.createElement("div");
  o.id = "scene-intro";
  o.setAttribute("role", "presentation");
  o.dataset.ui = "scene_intro";
  o.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer;color:" + ink;
  var ground = document.createElement("div");
  ground.style.cssText = "position:absolute;inset:0;background:" + T.bg;
  var ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 400 400"); svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:relative;width:min(100vw,440px);flex:1;min-height:0;transform-origin:50% 50%";
  var who = document.createElement("div");
  who.style.cssText = "position:relative;z-index:1;padding:0 24px max(48px,env(safe-area-inset-bottom));text-align:center;opacity:0;transition:opacity .9s .5s";
  var h = document.createElement("div");
  h.textContent = spec.name;
  h.style.cssText = "font:600 24px/1.05 'Iowan Old Style',Palatino,'Times New Roman',serif;letter-spacing:2.5px;text-transform:uppercase;overflow-wrap:anywhere";
  who.appendChild(h);
  var place = (spec.lang !== "en" && spec.affiliation ? [spec.affiliation.institution, spec.affiliation.role] : [d.affiliation, d.role]).filter(Boolean).join(" · ");
  if (place) { var r = document.createElement("div"); r.textContent = place; r.style.cssText = "margin-top:5px;font:13.5px/1.45 -apple-system,'Helvetica Neue',Helvetica,Arial,sans-serif;opacity:.72"; who.appendChild(r); }
  // the name where the composition leaves room, as on their page (scenes/visit.html NAMEPOS; 11-30, the user: "底部或者上面随你吧")
  var np = { bloom: "tc", form: "tc", orbit: "tc", spiro: "tc", boil: "tl", branch: "tl", horizon: "tl", metro: "tl", planet: "tl", radar: "tl", ripple: "tl", script: "tl", stars: "tl", thread: "tl", mobile: "bl", poster: "bl", print: "bl", line: "bl", fiesta: "bl", press: "tl" }[spec.template];
  // on a computer the name is centred, right under a picture sized to the middle of the screen, never down at the bottom
  // edge (11-30, the user: "PC 端的时候，那个名字还是得居中一下吧，水平也靠近中间一点，不要太靠底部了")
  var wide = innerWidth >= 700;
  if (wide) { var side = "min(66vh,560px)"; svg.style.flex = "none"; svg.style.width = side; svg.style.height = side; who.style.padding = "22px 24px 0"; }
  else if (np === "tl" || np === "tc") { who.style.order = "-1"; who.style.padding = "max(34px,env(safe-area-inset-top)) 26px 0"; }
  if (!wide && (np === "tl" || np === "bl")) { who.style.textAlign = "left"; who.style.alignSelf = "stretch"; }
  o.appendChild(ground); o.appendChild(svg); o.appendChild(who);
  var put = function () {
    (document.body || document.documentElement).appendChild(o);
    var b = svg.getBoundingClientRect(), a = b.width && b.height ? b.width / b.height : 1;
    svg.setAttribute("viewBox", a < 1 ? "0 " + (200 - 200 / a).toFixed(1) + " 400 " + (400 / a).toFixed(1) : (200 - 200 * a).toFixed(1) + " 0 " + (400 * a).toFixed(1) + " 400");
    try { Scenes.renderScene(svg, spec, { mode: "page" }); } catch (e) { return done(); }
    // the engine draws with the page's animations: each runs at PACE while act 1 is up
    var quick = function () { if (gone) return; try { svg.getAnimations({ subtree: true }).forEach(function (a) { if (a.playbackRate !== PACE) a.playbackRate = PACE; }); } catch (e) { /* its own pace */ } requestAnimationFrame(quick); };
    if (svg.getAnimations) quick();
    requestAnimationFrame(function () { who.style.opacity = "1"; });
    setTimeout(done, hold);
  };
  var gone = false;
  function done() {
    if (gone) return; gone = true;
    var end = function () { if (o.parentNode) o.parentNode.removeChild(o); };
    if (calm || !o.animate) { o.style.transition = "opacity " + HAND + "ms"; o.style.opacity = "0"; return setTimeout(end, HAND + 20); }
    intoHeader(end);
  }
  function intoHeader(end) {
    var top = document.querySelector("header.top") || document.querySelector("header"), s = svg.getBoundingClientRect();
    var tr = top ? top.getBoundingClientRect() : { left: 0, width: innerWidth, top: 0, height: 56 };
    var dx = tr.left + tr.width / 2 - (s.left + s.width / 2), dy = tr.top + tr.height / 2 - (s.top + s.height / 2), sc = Math.max(0.08, Math.min(0.2, (tr.height || 56) / (s.height || 400)));
    var ease = "cubic-bezier(.6,0,.2,1)", dur = HAND - 40;
    svg.animate([{ transform: "none", opacity: 1 }, { transform: "translate(" + dx + "px," + dy + "px) scale(" + sc + ")", opacity: 0.9, offset: 0.8 }, { transform: "translate(" + dx + "px," + dy + "px) scale(" + sc + ")", opacity: 0 }], { duration: dur, easing: ease, fill: "forwards" });
    who.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-12px)" }], { duration: 320, easing: "ease-in", fill: "forwards" });
    ground.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur * 0.8, delay: 100, easing: "ease-out", fill: "forwards" });
    var feed = document.getElementById("feed");
    if (feed && feed.animate) feed.animate([{ opacity: 0, transform: "translateY(28px)" }, { opacity: 1, transform: "none" }], { duration: 560, delay: 200, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
    setTimeout(end, dur + 40);
  }
  o.addEventListener("click", done);
  if (document.body) put(); else document.addEventListener("DOMContentLoaded", put);
  }
})();
