// The person card E3 as one picture for chat apps (11-29, the user: "先把各个im的图片渲染按照我们最新方案把图片视觉改好吧",
// then "现在还是老的"): iMessage, WhatsApp, Feishu, DingTalk and WeChat got the old points card while the NeurIPS page draws
// E3 (photo or their octopus, badges, @handle, name and place, the line about them, the points). This page draws the
// same card from the same data (cardsData), one per person, for card-render to shoot as /d/<id>/c<i>.jpg.
// Sizes and the two other pictures follow the IM layout design (NeurIPS 2026/design/im.zip, IM渠道版式 v3 11-28): the
// full card 360 pt wide (shot at 3x, 1080 px), picture area 230 high, up to six; the sheet 720 × 480, four people with
// numbers, for WeChat and DingTalk; the Mutual card (two halves, the × between them).
// The drawing below is the page's own (relink-onepager/neurips-site/site/index.html, pcArt and its parts), copied as it
// is; GLYPH_SPRITE is the page's #glyphs. Change them there and copy here.
/* eslint-disable */
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var PCPAL = ['#2F6FC0', '#146ebe', '#9b7bb8', '#2f9e98', '#b0731c', '#c0392b', '#5a8f29', '#68448B', '#B4537A', '#3f7f8f'];
  var pcHex = function(h){ h = String(h).replace('#', ''); return [0, 2, 4].map(function(i){ return parseInt(h.substr(i, 2), 16); }); };
  var pcMix = function(a, b, t){ var x = pcHex(a), y = pcHex(b); return 'rgb(' + x.map(function(v, i){ return Math.round(v * (1 - t) + y[i] * t); }).join(',') + ')'; };
  function pcRand(t){ var h = 7; for (var k = 0; k < t.length; k++) h = (h * 31 + t.charCodeAt(k)) >>> 0; return function(){ h = (h * 1103515245 + 12345) >>> 0; return (h >>> 8) / 16777216; }; }
  function pcAcc(p){ var t = Array.isArray(p.theme) && p.theme[0]; if (t && /^#[0-9a-f]{6}$/i.test(t)) return t; var r = pcRand(String(p.handle || p.name || '')); return PCPAL[Math.floor(r() * PCPAL.length)]; }
  function pcVars(p){ var a = pcAcc(p); return '--nc1:' + pcMix(a, '#0b0b10', .82) + ';--nc2:' + pcMix(a, '#0b0b10', .38) + ';--lc1:' + pcMix(a, '#ffffff', .93) + ';--lc2:' + pcMix(a, '#ffffff', .8) + ';--nca:' + a; }
  function pcIni(n){ return String(n || '?').split(/\s+/).filter(Boolean).map(function(w){ return w.charAt(0); }).join('').slice(0, 2).toUpperCase(); }
  var PCSH = { work: 'hex', stack: 'hex', skill: 'hex', seek: 'dot', taste: 'bub', interest: 'bub' };
  var PCG = { work: 'briefcase', stack: 'code', skill: 'bulb', seek: 'search', taste: 'heart', interest: 'heart' };
  var pcGl = function(b){ return /^[a-z0-9-]{2,20}$/.test(b.g || '') ? b.g : PCG[b.k] || 'globe'; };
  // no photo: the octopus, drawn for them (11-28, the user: "放个无照片但也不呆板的卡通头像", then "以核心章鱼形象做拓展").
  // The same one every time: head, arms, eyes and mouth come from their handle, the colour is their card's. A badge that
  // carries its own glyph (b.g) shows on the figure itself: worn on the head or the face (PCWEAR), else held in an arm, up
  // to four; a badge without one adds nothing. Their initials stand large and faint behind ("首字母还是可以做个背景元素")
  var PCWEAR = { mountain: 'h:peak', cap: 'h:board', bulb: 'h:bulb', code: 'h:twin', chip: 'h:twin', agent: 'h:twin', leaf: 'h:sprout', mic: 'h:phones', note: 'h:phones', gamepad: 'h:phones', bear: 'h:ears', paw: 'h:ears', capricorn: 'h:horns', shield: 'h:visor', flask: 'h:bubbles', glasses: 'f:glasses', search: 'f:glasses', eye: 'f:glasses', pen: 'f:glasses', heart: 'f:hearts' };
  var PCARM = ['M-.62.5C-.8.9-1.1 1.05-1.38 1.02', 'M-.62.5C-.85.95-1.3 1.12-1.44.82C-1.5.62-1.28.56-1.22.74', 'M-.62.5C-.95.86-1.36.78-1.46.36', 'M-.62.5C-.72.86-.98 1.1-1.2 1.32'];
  var PCLEG = ['M-.26.66C-.26 1.05-.42 1.35-.64 1.52', 'M-.26.66C-.32 1.1-.1 1.3-.3 1.58', 'M-.26.66C-.2 1-.56 1.16-.5 1.54', 'M-.26.66C-.3 1.06-.5 1.2-.78 1.24'];
  var PCEYES = [
    function(k){ return '<circle cx="-.34" cy="-.12" r=".1" fill="' + k + '"/><circle cx=".34" cy="-.12" r=".1" fill="' + k + '"/>'; },
    function(k){ return '<ellipse cx="-.32" cy="-.14" rx=".085" ry=".16" fill="' + k + '"/><ellipse cx=".32" cy="-.14" rx=".085" ry=".16" fill="' + k + '"/>'; },
    function(k){ return '<path d="M-.48-.08q.14-.2.28 0M.2-.08q.14-.2.28 0" fill="none" stroke="' + k + '" stroke-width=".08" stroke-linecap="round"/>'; },
    function(k){ return '<circle cx="-.34" cy="-.12" r=".1" fill="' + k + '"/><path d="M.2-.1q.14-.18.28 0" fill="none" stroke="' + k + '" stroke-width=".08" stroke-linecap="round"/>'; },
    function(k, d){ return '<circle cx="-.34" cy="-.14" r=".21" fill="#fff"/><circle cx=".34" cy="-.14" r=".21" fill="#fff"/><circle cx="' + (-.34 + d).toFixed(2) + '" cy="-.11" r=".1" fill="' + k + '"/><circle cx="' + (.34 + d).toFixed(2) + '" cy="-.11" r=".1" fill="' + k + '"/>'; },
    function(k){ return '<path d="M-.48-.14q.14.16.28 0M.2-.14q.14.16.28 0" fill="none" stroke="' + k + '" stroke-width=".08" stroke-linecap="round"/>'; }
  ];
  var PCSPEC = function(k){ return '<circle cx="-.34" cy="-.12" r=".23" fill="rgba(255,255,255,.6)" stroke="' + k + '" stroke-width=".065"/><circle cx=".34" cy="-.12" r=".23" fill="rgba(255,255,255,.6)" stroke="' + k + '" stroke-width=".065"/><path d="M-.11-.14h.22" stroke="' + k + '" stroke-width=".065"/><circle cx="-.34" cy="-.1" r=".07" fill="' + k + '"/><circle cx=".34" cy="-.1" r=".07" fill="' + k + '"/>'; };
  var PCMOUTH = [
    function(){ return ''; },
    function(k){ return '<path d="M-.2.24q.2.22.4 0" fill="none" stroke="' + k + '" stroke-width=".08" stroke-linecap="round"/>'; },
    function(k){ return '<circle cy=".32" r=".08" fill="' + k + '"/>'; },
    function(k){ return '<path d="M-.22.24q.11.16.22 0q.11.16.22 0" fill="none" stroke="' + k + '" stroke-width=".075" stroke-linecap="round" stroke-linejoin="round"/>'; },
    function(k){ return '<path d="M-.16.32q.2.1.34-.1" fill="none" stroke="' + k + '" stroke-width=".08" stroke-linecap="round"/>'; }
  ];
  // what is worn: [under the head, over it]
  function pcWear(w, f, m, k){
    if (w === 'peak') return ['', '<path d="M-.56-.8L0-1.62.56-.8Q0-.98-.56-.8Z" fill="' + m + '" stroke="' + m + '" stroke-width=".06" stroke-linejoin="round"/><path d="M-.19-1.34L0-1.62.19-1.34.08-1.27 0-1.36-.08-1.27Z" fill="#fff"/>'];
    if (w === 'board') return ['', '<path d="M-.5-.94V-.74Q0-.6.5-.74V-.94Z" fill="' + k + '"/><path d="M-.8-1.04L0-1.3.8-1.04 0-.8Z" fill="' + k + '" stroke="' + k + '" stroke-width=".05" stroke-linejoin="round"/><path d="M.8-1.04V-.62" stroke="' + m + '" stroke-width=".06" stroke-linecap="round"/><circle cx=".8" cy="-.58" r=".075" fill="' + m + '"/>'];
    if (w === 'bulb') return ['<path d="M0-.95V-1.2" stroke="' + f + '" stroke-width=".09" stroke-linecap="round"/><circle cy="-1.4" r=".36" fill="#ffe08a" opacity=".22"/><circle cy="-1.4" r=".18" fill="#ffe08a"/>', ''];
    if (w === 'twin') return ['<path d="M-.3-.94-.5-1.34M.3-.94.5-1.34" stroke="' + f + '" stroke-width=".08" stroke-linecap="round"/><circle cx="-.52" cy="-1.38" r=".1" fill="' + f + '"/><circle cx=".52" cy="-1.38" r=".1" fill="' + f + '"/>', ''];
    if (w === 'sprout') return ['<path d="M0-.95V-1.2" stroke="' + f + '" stroke-width=".08" stroke-linecap="round"/><ellipse cx="-.17" cy="-1.3" rx=".2" ry=".1" transform="rotate(24 -.17 -1.3)" fill="' + f + '"/><ellipse cx=".17" cy="-1.3" rx=".2" ry=".1" transform="rotate(-24 .17 -1.3)" fill="' + f + '"/>', ''];
    if (w === 'ears') return ['<circle cx="-.66" cy="-.74" r=".32" fill="' + f + '"/><circle cx=".66" cy="-.74" r=".32" fill="' + f + '"/><circle cx="-.66" cy="-.74" r=".15" fill="' + k + '" opacity=".28"/><circle cx=".66" cy="-.74" r=".15" fill="' + k + '" opacity=".28"/>', ''];
    if (w === 'horns') return ['<path d="M-.42-.84Q-.86-1.1-.6-1.56Q-.5-1.2-.14-.98ZM.42-.84Q.86-1.1.6-1.56Q.5-1.2.14-.98Z" fill="' + m + '"/>', ''];
    if (w === 'phones') return ['', '<path d="M-.98-.1A.98 1.04 0 0 1 .98-.1" fill="none" stroke="' + k + '" stroke-width=".1"/><rect x="-1.18" y="-.34" width=".32" height=".6" rx=".14" fill="' + k + '"/><rect x=".86" y="-.34" width=".32" height=".6" rx=".14" fill="' + k + '"/>'];
    if (w === 'visor') return ['', '<path d="M-.86-.5A.9.62 0 0 1 .86-.5Q0-.36-.86-.5Z" fill="' + m + '"/><path d="M-.3-.86Q0-.96.3-.86" fill="none" stroke="#fff" stroke-width=".06" stroke-linecap="round" opacity=".7"/>'];
    if (w === 'bubbles') return ['<circle cx=".5" cy="-1.2" r=".12" fill="' + f + '" opacity=".8"/><circle cx=".76" cy="-1.46" r=".08" fill="' + f + '" opacity=".6"/><circle cx=".4" cy="-1.5" r=".055" fill="' + f + '" opacity=".5"/>', ''];
    return ['', ''];
  }
  function pcArt(p, small, lt){
    var bs = p.badges || [], acc = pcAcc(p), R = pcRand('octo:' + String(p.handle || p.name || '')), pick = function(a){ return a[Math.floor(R() * a.length)]; };
    var LT = !!lt, fill = LT ? pcMix(acc, '#ffffff', .4) : pcMix(acc, '#ffffff', .8), mid = LT ? pcMix(acc, '#ffffff', .72) : pcMix(acc, '#ffffff', .42), ink = pcMix(acc, '#0b0b10', LT ? .76 : .66);
    var w = (.94 + R() * .14).toFixed(2), hh = (.98 + R() * .2).toFixed(2), eyes = pick(PCEYES), mouth = pick(PCMOUTH), look = (R() - .5) * .14, blush = R() < .5, tilt = ((R() - .5) * 8).toFixed(1);
    var limbs = [pick(PCARM), pick(PCARM), pick(PCLEG), pick(PCLEG)], slot = {}, held = [];
    // life interests take their place first (the head, the raised arms); the relay sends badges work first
    var LIFE = { interest: 1, taste: 1 };
    bs.filter(function(b){ return LIFE[b.k]; }).concat(bs.filter(function(b){ return !LIFE[b.k]; })).forEach(function(b){ if (!/^[a-z0-9-]{2,20}$/.test(b.g || '')) return; var x = PCWEAR[b.g]; if (x && !slot[x.charAt(0)]) slot[x.charAt(0)] = x.slice(2); else if (held.length < 4) held.push(b.g); });
    // the arms that hold something lift to it: right, left, then the lower pair
    var HOLD = ['M-.66.42C-1.02.76-1.5.62-1.5.14', 'M-.3.66C-.45 1.12-1.05 1.2-1.36.96'], AT = [[1.5, -.2], [-1.5, -.2], [1.52, .66], [-1.52, .66]];
    if (held[0]) limbs[1] = HOLD[0]; if (held[1]) limbs[0] = HOLD[0]; if (held[2]) limbs[3] = HOLD[1]; if (held[3]) limbs[2] = HOLD[1];
    var hd = slot.h ? pcWear(slot.h, fill, mid, ink) : ['', ''];
    if (slot.f === 'glasses') eyes = PCSPEC;
    var cheeks = slot.f === 'hearts' ? [-.6, .6].map(function(x){ return '<path transform="translate(' + x + ' .14) scale(.9)" d="M0 .14C-.26-.04-.14-.24 0-.1C.14-.24.26-.04 0 .14Z" fill="#ff8fa3"/>'; }).join('') : blush ? '<circle cx="-.6" cy=".16" r=".11" fill="' + acc + '" opacity=".3"/><circle cx=".6" cy=".16" r=".11" fill="' + acc + '" opacity=".3"/>' : '';
    var limb = function(d, flip){ return '<path d="' + d + '"' + (flip ? ' transform="scale(-1 1)"' : '') + ' fill="none" stroke="' + fill + '" stroke-width=".27" stroke-linecap="round"/>'; };
    var fig = function(cx, cy, r){
      return '<g transform="translate(' + cx + ' ' + cy + ') rotate(' + tilt + ') scale(' + r + ')">' + limb(limbs[0]) + limb(limbs[1], 1) + limb(limbs[2]) + limb(limbs[3], 1) + hd[0]
        + '<path d="M-.67.62C-.86.44-' + w + '.22-' + w + '-.05A' + w + ' ' + hh + ' 0 0 1 ' + w + '-.05C' + w + '.22.86.44.67.62Q0 .86-.67.62Z" fill="' + fill + '"/>' + cheeks + eyes(ink, look) + mouth(ink) + hd[1]
        + (small ? '' : held.map(function(g, n){ return '<use href="#g-' + g + '" x="' + (AT[n][0] - .34) + '" y="' + (AT[n][1] - .34) + '" width=".68" height=".68" class="gl" stroke="' + (LT ? pcMix(acc, '#0b0b10', .3) : '#fff') + '" stroke-width="2"/>'; }).join('')) + '</g>';
    };
    if (small) return '<svg class="pcart" viewBox="0 0 72 72">' + fig(36, 33, 17) + '</svg>';
    return '<svg class="pcart" viewBox="0 0 360 330" preserveAspectRatio="xMidYMid slice"><text x="180" y="168" text-anchor="middle" font-size="150" font-weight="700" letter-spacing="-2" fill="' + (LT ? 'rgba(0,0,0,.045)' : 'rgba(255,255,255,.07)') + '" font-family="Georgia,serif">' + esc(pcIni(p.name)) + '</text><ellipse cx="180" cy="228" rx="64" ry="7" fill="rgba(0,0,0,' + (LT ? '.08' : '.2') + ')"/>' + fig(180, 112, 62) + '</svg>';
  }

function pcLine(p){ return String(p.verdict || (p.points || [])[0] || '').trim(); }
function pcPts(p){ var pts = p.points || []; return (p.verdict ? pts : pts.slice(1)).slice(0, 4); }
const glyph = (id) => '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#g-' + esc(id) + '"/></svg>';
export const GLYPH_SPRITE = "<symbol id=\"g-download\" viewBox=\"0 0 24 24\"><path d=\"M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14\"/></symbol><symbol id=\"g-capricorn\" viewBox=\"0 0 24 24\"><path d=\"M3 6c2 0 3 2 3.5 4L9 19M9 19c.5-6 2-12 4.5-12S16 10 15.5 14c-.3 2.5 1 4.5 3 4.5a2.3 2.3 0 0 0 0-4.6c-2 0-3.5 2-4.5 5.1\"/></symbol><symbol id=\"g-video\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"6\" width=\"13\" height=\"12\" rx=\"2\"/><path d=\"M16 10l5-3v10l-5-3\"/><circle class=\"a\" cx=\"9.500\" cy=\"12\" r=\"2\"/></symbol><symbol id=\"g-eye\" viewBox=\"0 0 24 24\"><path d=\"M2 12s3.600-6 10-6 10 6 10 6-3.600 6-10 6S2 12 2 12z\"/><circle class=\"a\" cx=\"12\" cy=\"12\" r=\"3\"/></symbol><symbol id=\"g-glasses\" viewBox=\"0 0 24 24\"><circle class=\"a\" cx=\"17\" cy=\"14\" r=\"3.500\"/><circle cx=\"7\" cy=\"14\" r=\"3.500\"/><circle cx=\"17\" cy=\"14\" r=\"3.500\"/><path d=\"M10.500 14h3M3.600 13L5 7M20.400 13L19 7\"/></symbol><symbol id=\"g-medal\" viewBox=\"0 0 24 24\"><path d=\"M8.500 3l3.500 7 3.500-7\"/><circle class=\"a\" cx=\"12\" cy=\"15\" r=\"5\"/><circle cx=\"12\" cy=\"15\" r=\"5\"/></symbol><symbol id=\"g-car\" viewBox=\"0 0 24 24\"><path d=\"M3 16v-3l2-5h14l2 5v3M3 16h18\"/><circle class=\"a\" cx=\"7\" cy=\"17\" r=\"1.900\"/><circle class=\"a\" cx=\"17\" cy=\"17\" r=\"1.900\"/></symbol><symbol id=\"g-gauge\" viewBox=\"0 0 24 24\"><path d=\"M4 17a8 8 0 1 1 16 0\"/><path class=\"as\" d=\"M12 17l4-5\"/><circle class=\"d\" cx=\"12\" cy=\"17\" r=\"1.400\"/></symbol><symbol id=\"g-link\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M12 8.600a4.200 4.200 0 0 1 0 6.800 4.200 4.200 0 0 1 0-6.800z\"/><circle cx=\"8.500\" cy=\"12\" r=\"5\"/><circle cx=\"15.500\" cy=\"12\" r=\"5\"/></symbol><symbol id=\"g-briefcase\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"8\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18\"/><rect class=\"a\" x=\"10.500\" y=\"11.500\" width=\"3\" height=\"3\" rx=\".6\"/></symbol><symbol id=\"g-bear\" viewBox=\"0 0 24 24\"><circle cx=\"7\" cy=\"7\" r=\"2.200\"/><circle cx=\"17\" cy=\"7\" r=\"2.200\"/><circle cx=\"12\" cy=\"13\" r=\"6.500\"/><ellipse class=\"a\" cx=\"12\" cy=\"15.300\" rx=\"2.300\" ry=\"1.700\"/><circle class=\"d\" cx=\"9.700\" cy=\"11.600\" r=\".9\"/><circle class=\"d\" cx=\"14.300\" cy=\"11.600\" r=\".9\"/></symbol><symbol id=\"g-mic\" viewBox=\"0 0 24 24\"><rect class=\"a\" x=\"9\" y=\"3\" width=\"6\" height=\"11\" rx=\"3\"/><rect x=\"9\" y=\"3\" width=\"6\" height=\"11\" rx=\"3\"/><path d=\"M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6\"/></symbol><symbol id=\"g-bow\" viewBox=\"0 0 24 24\"><path d=\"M12 12L5 7v10zM12 12l7-5v10zM10.600 14l-2 6M13.400 14l2 6\"/><circle class=\"a\" cx=\"12\" cy=\"12\" r=\"2\"/></symbol><symbol id=\"g-mountain\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M9 8l-2.200 4h4.500z\"/><path d=\"M3 19l6-11 4 7 2.500-3.500L21 19z\"/></symbol><symbol id=\"g-coffee\" viewBox=\"0 0 24 24\"><path d=\"M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z\"/><path d=\"M16 10h2a2.500 2.500 0 0 1 0 5h-2\"/><path class=\"as\" d=\"M8 3v3M12 3v3\"/></symbol><symbol id=\"g-skate\" viewBox=\"0 0 24 24\"><path d=\"M3 11c2.500 2.600 15.500 2.600 18 0\"/><circle class=\"a\" cx=\"7.500\" cy=\"16.500\" r=\"1.900\"/><circle class=\"a\" cx=\"16.500\" cy=\"16.500\" r=\"1.900\"/></symbol><symbol id=\"g-code\" viewBox=\"0 0 24 24\"><path d=\"M8 8l-4 4 4 4M16 8l4 4-4 4\"/><path class=\"as\" d=\"M13.500 6l-3 12\"/></symbol><symbol id=\"g-search\" viewBox=\"0 0 24 24\"><circle cx=\"11\" cy=\"11\" r=\"6\"/><path d=\"M20 20l-4.500-4.500\"/><circle class=\"a\" cx=\"11\" cy=\"11\" r=\"2\"/></symbol><symbol id=\"g-chart\" viewBox=\"0 0 24 24\"><path d=\"M4 20V5M4 20h16\"/><rect x=\"7\" y=\"13\" width=\"3\" height=\"7\"/><rect class=\"a\" x=\"12\" y=\"9\" width=\"3\" height=\"11\"/><rect x=\"17\" y=\"11\" width=\"3\" height=\"9\"/></symbol><symbol id=\"g-book\" viewBox=\"0 0 24 24\"><path d=\"M12 5.500C10.500 4.500 8 4 4 4v14c4 0 6.500.500 8 1.500 1.500-1 4-1.500 8-1.500V4c-4 0-6.500.500-8 1.500zM12 5.500v14\"/><path class=\"as\" d=\"M15 9h2.500M15 12h2.500\"/></symbol><symbol id=\"g-flask\" viewBox=\"0 0 24 24\"><path d=\"M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.800 3h10.400a2 2 0 0 0 1.800-3l-5-9V3\"/><path class=\"a\" d=\"M7.600 16h8.800l1.200 2.300a.6.600 0 0 1-.5.900H6.900a.6.600 0 0 1-.5-.9z\"/></symbol><symbol id=\"g-chip\" viewBox=\"0 0 24 24\"><rect x=\"6\" y=\"6\" width=\"12\" height=\"12\" rx=\"2\"/><rect class=\"a\" x=\"10\" y=\"10\" width=\"4\" height=\"4\" rx=\".6\"/><path d=\"M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3\"/></symbol><symbol id=\"g-globe\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3c3.200 3 3.200 15 0 18M12 3c-3.200 3-3.200 15 0 18\"/><circle class=\"a\" cx=\"16.500\" cy=\"8\" r=\"1.700\"/></symbol><symbol id=\"g-package\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M12 3l8 4.500-8 4.500-8-4.500z\"/><path d=\"M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9\"/></symbol><symbol id=\"g-bulb\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M12 3a6 6 0 0 0-4 10.500c.700.700 1 1.500 1 2.500h6c0-1 .300-1.800 1-2.500A6 6 0 0 0 12 3z\"/><path d=\"M12 3a6 6 0 0 0-4 10.500c.700.700 1 1.500 1 2.500h6c0-1 .300-1.800 1-2.500A6 6 0 0 0 12 3zM9.500 19h5M10.500 21.500h3\"/></symbol><symbol id=\"g-screen\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M8 21h8M12 17v4\"/><path class=\"a\" d=\"M10 8.300v5.400l4.700-2.700z\"/></symbol><symbol id=\"g-agent\" viewBox=\"0 0 24 24\"><rect x=\"5\" y=\"8\" width=\"14\" height=\"11\" rx=\"3\"/><path d=\"M12 5v3M9.500 16.500h5\"/><circle class=\"a\" cx=\"12\" cy=\"3.800\" r=\"1.600\"/><circle class=\"d\" cx=\"9.500\" cy=\"12.500\" r=\"1.100\"/><circle class=\"d\" cx=\"14.500\" cy=\"12.500\" r=\"1.100\"/></symbol><symbol id=\"g-chat\" viewBox=\"0 0 24 24\"><path d=\"M4 5h16v11H10l-5 4v-4H4z\"/><circle class=\"a\" cx=\"9\" cy=\"10.500\" r=\"1.100\"/><circle class=\"a\" cx=\"12\" cy=\"10.500\" r=\"1.100\"/><circle class=\"a\" cx=\"15\" cy=\"10.500\" r=\"1.100\"/></symbol><symbol id=\"g-image\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><circle class=\"a\" cx=\"8.500\" cy=\"10\" r=\"1.800\"/><path d=\"M4 17l5-5 4 4 3-3 4 4\"/></symbol><symbol id=\"g-cube\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M12 12l8-4.500v9L12 21z\"/><path d=\"M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12L4 7.500M12 12v9\"/></symbol><symbol id=\"g-gamepad\" viewBox=\"0 0 24 24\"><rect x=\"2.500\" y=\"8\" width=\"19\" height=\"9\" rx=\"4.500\"/><path d=\"M7 11v3M5.500 12.500h3\"/><circle class=\"a\" cx=\"15.500\" cy=\"11.500\" r=\"1.200\"/><circle class=\"a\" cx=\"18\" cy=\"13.500\" r=\"1.200\"/></symbol><symbol id=\"g-shield\" viewBox=\"0 0 24 24\"><path d=\"M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z\"/><path class=\"as\" d=\"M9 12l2 2 4-4\"/></symbol><symbol id=\"g-heart\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M12 20s-7-4.400-7-9.600A4 4 0 0 1 12 8a4 4 0 0 1 7 2.400C19 15.600 12 20 12 20z\"/><path d=\"M12 20s-7-4.400-7-9.600A4 4 0 0 1 12 8a4 4 0 0 1 7 2.400C19 15.600 12 20 12 20z\"/></symbol><symbol id=\"g-leaf\" viewBox=\"0 0 24 24\"><path d=\"M5 19c0-8 5-13 14-14 0 9-5 14-13 14\"/><path class=\"as\" d=\"M5 19c3-5 6-8 10-10\"/></symbol><symbol id=\"g-coin\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"8.500\"/><path class=\"as\" d=\"M12 7.500v9M14.500 9.700c-.6-.8-1.500-1.200-2.500-1.200-1.400 0-2.500.8-2.500 1.900 0 2.600 5 1.200 5 3.800 0 1.100-1.100 1.900-2.500 1.900-1.100 0-2-.4-2.600-1.200\"/></symbol><symbol id=\"g-rocket\" viewBox=\"0 0 24 24\"><path d=\"M12 3c3 2 4.500 5 4.500 9l-2 3h-5l-2-3c0-4 1.500-7 4.500-9zM9.500 15l-2.500 3M14.500 15l2.500 3\"/><circle class=\"a\" cx=\"12\" cy=\"10\" r=\"1.800\"/><path class=\"as\" d=\"M12 17.500v3.500\"/></symbol><symbol id=\"g-cap\" viewBox=\"0 0 24 24\"><path d=\"M2 9l10-5 10 5-10 5z\"/><path d=\"M6 11.500V16c1.500 1.500 3.500 2.200 6 2.200s4.500-.7 6-2.200v-4.500\"/><path class=\"as\" d=\"M22 9v6\"/></symbol><symbol id=\"g-pen\" viewBox=\"0 0 24 24\"><path d=\"M4 20l1-4L16 5l3 3L8 19z\"/><path class=\"as\" d=\"M13.500 7.500l3 3\"/></symbol><symbol id=\"g-camera\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"7\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M8 7l1.500-3h5L16 7\"/><circle class=\"a\" cx=\"12\" cy=\"13\" r=\"3.200\"/><circle cx=\"12\" cy=\"13\" r=\"3.200\"/></symbol><symbol id=\"g-bowl\" viewBox=\"0 0 24 24\"><path d=\"M3 12h18a9 9 0 0 1-18 0z\"/><path class=\"as\" d=\"M8 4c-1 1.500 1 2.500 0 4M12 4c-1 1.500 1 2.500 0 4M16 4c-1 1.500 1 2.500 0 4\"/></symbol><symbol id=\"g-plane\" viewBox=\"0 0 24 24\"><path d=\"M3 12l18-8-6 17-3-7z\"/><path class=\"as\" d=\"M12 14l9-10\"/></symbol><symbol id=\"g-paw\" viewBox=\"0 0 24 24\"><ellipse class=\"a\" cx=\"12\" cy=\"16\" rx=\"4\" ry=\"3.200\"/><ellipse cx=\"12\" cy=\"16\" rx=\"4\" ry=\"3.200\"/><circle cx=\"6\" cy=\"11\" r=\"1.700\"/><circle cx=\"9.500\" cy=\"7\" r=\"1.700\"/><circle cx=\"14.500\" cy=\"7\" r=\"1.700\"/><circle cx=\"18\" cy=\"11\" r=\"1.700\"/></symbol><symbol id=\"g-note\" viewBox=\"0 0 24 24\"><path d=\"M9 18V5l10-2v13\"/><circle class=\"a\" cx=\"6.500\" cy=\"18\" r=\"2.500\"/><circle class=\"a\" cx=\"16.500\" cy=\"16\" r=\"2.500\"/></symbol><symbol id=\"g-clock\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 7.5V12l3 2\"/></symbol><symbol id=\"g-plus\" viewBox=\"0 0 24 24\"><path d=\"M12 5v14M5 12h14\"/></symbol><symbol id=\"g-pin\" viewBox=\"0 0 24 24\"><path d=\"M12 21s-6.500-5.700-6.500-11A6.500 6.500 0 0 1 18.500 10c0 5.300-6.500 11-6.500 11z\"/><circle class=\"a\" cx=\"12\" cy=\"10\" r=\"2.300\"/></symbol><symbol id=\"g-knot\" viewBox=\"0 0 24 24\"><path d=\"M12 3.500l7.400 4.250v8.500L12 20.500l-7.400-4.250v-8.500z\"/><path d=\"M12 3.500l3.700 14.900M19.400 16.250L4.600 12M4.600 7.750l11.100-2.150\"/></symbol><symbol id=\"g-people\" viewBox=\"0 0 24 24\"><circle cx=\"9\" cy=\"8\" r=\"3.200\"/><path d=\"M3 19c0-3.300 2.700-5.500 6-5.500s6 2.200 6 5.500\"/><circle class=\"a\" cx=\"17.200\" cy=\"9\" r=\"2.300\"/><path d=\"M17 13.700c2.400.3 4 2.100 4 4.800\"/></symbol><symbol id=\"g-layers\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M12 3l9 4.500-9 4.500-9-4.500z\"/><path d=\"M12 3l9 4.500-9 4.500-9-4.500zM3 12l9 4.500 9-4.500M3 16.500l9 4.500 9-4.500\"/></symbol><symbol id=\"g-shoe\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M3 17h18a3 3 0 0 0-3-2.500L13 13l-4-5-3.500 3L3 9.500z\"/><path d=\"M3 17V9.500L5.500 11 9 8l4 5 5 1.500a3 3 0 0 1 3 2.500zM3 20h18M10.300 10.800 9 12M12.200 13.200l-1.300 1.200\"/></symbol><symbol id=\"g-racket\" viewBox=\"0 0 24 24\"><ellipse class=\"a\" cx=\"14.500\" cy=\"9\" rx=\"4.800\" ry=\"6.300\" transform=\"rotate(38 14.500 9)\"/><ellipse cx=\"14.500\" cy=\"9\" rx=\"4.800\" ry=\"6.300\" transform=\"rotate(38 14.500 9)\"/><path d=\"M10.800 13.800 4 21M11.500 6.800l5.800 4.600M13.800 4.800l-3 9\"/></symbol><symbol id=\"g-dice\" viewBox=\"0 0 24 24\"><rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"3.500\"/><circle class=\"a\" cx=\"12\" cy=\"12\" r=\"1.600\"/><path d=\"M8.300 8.300h.01M15.700 8.300h.01M8.300 15.700h.01M15.700 15.700h.01\"/></symbol><symbol id=\"g-film\" viewBox=\"0 0 24 24\"><circle cx=\"11.500\" cy=\"11.500\" r=\"8.500\"/><circle class=\"a\" cx=\"11.500\" cy=\"11.500\" r=\"2\"/><path d=\"M11.500 6.300h.01M11.500 16.700h.01M6.300 11.500h.01M16.700 11.500h.01M11.500 20c4 0 6 .500 9.500.500\"/></symbol><symbol id=\"g-football\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path class=\"a\" d=\"M12 8.200l3.600 2.600-1.400 4.200H9.800l-1.400-4.200z\"/><path d=\"M12 8.200l3.600 2.600-1.400 4.200H9.800l-1.400-4.200zM12 8.200V3.200M15.600 10.800l4.700-1.500M14.200 15l2.900 4M9.800 15l-2.900 4M8.400 10.800 3.700 9.300\"/></symbol><symbol id=\"g-bike\" viewBox=\"0 0 24 24\"><circle cx=\"6\" cy=\"16\" r=\"3.500\"/><circle cx=\"18\" cy=\"16\" r=\"3.500\"/><circle class=\"a\" cx=\"18\" cy=\"16\" r=\"1.300\"/><path d=\"M6 16l4-7h5l3 7M10 9l4 7M9 6.500h2.500M15 9l-1-2.500h2\"/></symbol><symbol id=\"g-guitar\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M12.800 11.200c-1.200-1.200-3-.900-3.900.300-.600.900-1.700.900-2.700 1.300a4 4 0 1 0 5 5c.400-1 .400-2.100 1.300-2.700 1.200-.900 1.500-2.700.300-3.900z\"/><path d=\"M12.800 11.200c-1.200-1.200-3-.900-3.900.300-.600.900-1.700.900-2.700 1.300a4 4 0 1 0 5 5c.400-1 .400-2.100 1.300-2.700 1.200-.900 1.500-2.700.300-3.900zM12.500 11.500 20 4M18.500 2.500l3 3\"/></symbol><symbol id=\"g-chess\" viewBox=\"0 0 24 24\"><circle class=\"a\" cx=\"12\" cy=\"6.500\" r=\"3\"/><circle cx=\"12\" cy=\"6.500\" r=\"3\"/><path d=\"M9.500 9.800h5M10.800 9.800c0 4-2.600 5.200-3.300 8.200h9c-.700-3-3.300-4.200-3.300-8.200M6 21h12v-3H6z\"/></symbol><symbol id=\"g-ski\" viewBox=\"0 0 24 24\"><path d=\"M5 21 17.500 4.500a1.500 1.500 0 0 1 2.300.300M19 21 6.500 4.500a1.500 1.500 0 0 0-2.300.300\"/><circle class=\"a\" cx=\"12\" cy=\"11.800\" r=\"1.700\"/></symbol><symbol id=\"g-climb\" viewBox=\"0 0 24 24\"><path d=\"M9.500 3H14a5 5 0 0 1 5 5v6a7 7 0 0 1-7 7 5 5 0 0 1-5-5V5.500A2.500 2.500 0 0 1 9.500 3z\"/><path class=\"as\" d=\"M11 7.500V15\"/></symbol><symbol id=\"g-piano\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path class=\"a\" d=\"M7.500 5h3v8h-3zM13.500 5h3v8h-3z\"/><path d=\"M9 13v6M15 13v6M7.500 5v8h3V5M13.500 5v8h3V5\"/></symbol><symbol id=\"g-dance\" viewBox=\"0 0 24 24\"><circle class=\"a\" cx=\"13\" cy=\"4.500\" r=\"1.900\"/><path d=\"M13 8l-1 5.500 4 2.500v5M12 13.500 8.500 20M12.800 9 8 7.200 5.500 9.700M13.200 8.800l4 2.400 2.500-3\"/></symbol><symbol id=\"g-basketball\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3v18M5.600 5.600c3.200 3.200 3.200 9.600 0 12.800M18.400 5.600c-3.200 3.200-3.200 9.600 0 12.800\"/></symbol><symbol id=\"g-dumbbell\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M6.500 6h3v12h-3zM14.500 6h3v12h-3z\"/><path d=\"M9.500 12h5M6.500 6h3v12h-3zM14.500 6h3v12h-3zM4 9v6M20 9v6\"/></symbol><symbol id=\"g-wave\" viewBox=\"0 0 24 24\"><path d=\"M2 10c2.500-3.500 5-3.500 7.500 0s5 3.500 7.500 0c1.500-2 3.300-2.600 5-1.500\"/><path class=\"as\" d=\"M2 16.500c2.500-3.500 5-3.500 7.500 0s5 3.500 7.500 0c1.500-2 3.300-2.600 5-1.500\"/></symbol><symbol id=\"g-swim\" viewBox=\"0 0 24 24\"><circle class=\"a\" cx=\"17\" cy=\"7\" r=\"1.900\"/><path d=\"M4.500 12.500 9.500 9l4 3.500 3-1M2 17.500c2-2 4-2 6 0s4 2 6 0 4-2 6 0c.700.700 1.300 1 2 1\"/></symbol><symbol id=\"g-brush\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M9 14.500c-2.500.300-3 2-3.500 3.500-.300 1-1.200 1.800-2.500 2 3.500 1.200 7.800.500 8.500-3z\"/><path d=\"M20.500 3.500 11 13M9 14.500c-2.500.300-3 2-3.500 3.500-.300 1-1.200 1.800-2.500 2 3.500 1.200 7.800.500 8.500-3M9.500 12l2.500 2.500\"/></symbol><symbol id=\"g-paddle\" viewBox=\"0 0 24 24\"><circle cx=\"10\" cy=\"9.500\" r=\"6.500\"/><path d=\"M8.900 15.900Q11.500 11 16.400 8.400\"/><path d=\"M13.300 16.200l2.700-2.700 3.600 4.100-2.700 2.700z\"/><circle class=\"a\" cx=\"20\" cy=\"5\" r=\"1.600\"/></symbol><symbol id=\"g-brick\" viewBox=\"0 0 24 24\"><path class=\"a\" d=\"M6.500 6h4v3h-4zM13.500 6h4v3h-4z\"/><rect x=\"3\" y=\"9\" width=\"18\" height=\"10\" rx=\"1.500\"/><path d=\"M6.500 9V6h4v3M13.500 9V6h4v3\"/></symbol>";

// one card: photo (a data: URL, inlined by the route) or their octopus, up to four badges, then the words
export function e3Card(p, photo, i = 0, scenes = false) {
  if (p.hidden) photo = "";
  const bs = (p.badges || []).slice(0, 4);
  // their own scene as the picture (12-01, the user: cards show the person's scene, never the octopus; a hidden figure
  // "统一都做了版式"): drawn by the page's engine (inlined, SCENES below); a hidden one gets the hidden render, no photo
  if (scenes && p.look) {
    const av = !p.hidden && photo ? '<img class="pcav" src="' + esc(photo) + '" alt="">' : '';
    return '<section class="card pcc" style="' + pcVars(p) + '"><div class="pcph pcsc"><svg data-sc="' + i + '" viewBox="-113 0 626 400" preserveAspectRatio="xMidYMid meet"></svg>' + av
      + '<div class="pcbd">' + (p.hidden ? '' : bs.map((b) => '<span class="' + (PCSH[b.k] || 'hex') + '"><i>' + glyph(pcGl(b)) + '</i>' + esc(String(b.label || '').slice(0, 18)) + '</span>').join('')) + '</div></div>'
      + '<div class="pcbx"><div class="pch"><b>' + esc(p.name || (p.hidden ? '' : '@' + p.handle)) + '</b>' + (p.aff ? '<span class="pcn"> · ' + esc(p.aff) + '</span>' : '') + '</div>'
      + (pcLine(p) ? '<div class="pcvd">' + esc(pcLine(p)) + '</div>' : '') + (pcPts(p).length ? '<ul class="pcpts">' + pcPts(p).map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') + '</div></section>';
  }
  // (the picture area is 230 high, not the page's 330: the figure keeps its head, the badges sit over its feet)
  return '<section class="card pcc" style="' + pcVars(p) + '"><div class="pcph">' + pcArt(p, false, true).replace('xMidYMid slice', 'xMidYMin slice') + (photo ? '<img src="' + esc(photo) + '" alt="">' : '')
    + '<div class="pcbd">' + bs.map((b) => '<span class="' + (PCSH[b.k] || 'hex') + '"><i>' + glyph(pcGl(b)) + '</i>' + esc(String(b.label || '').slice(0, 18)) + '</span>').join('') + '</div></div>'
    // name · place on one line, as the page's open card (11-29, the user: "界面上还是放真名吧；handle 可以在文字当中提一下")
    + '<div class="pcbx"><div class="pch"><b>' + esc(p.name || (p.hidden ? '' : '@' + p.handle)) + '</b>' + (p.aff ? '<span class="pcn"> · ' + esc(p.aff) + '</span>' : '') + '</div>'
    + (pcLine(p) ? '<div class="pcvd">' + esc(pcLine(p)) + '</div>' : '') + (pcPts(p).length ? '<ul class="pcpts">' + pcPts(p).map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') + '</div></section>';
}
// one cell of the sheet: number, photo column (their photo, else their octopus), @handle, name · place, the line, three points
function e3Cell(p, n, photo, i = 0, scenes = false) {
  const pic = !p.hidden && photo ? '<img src="' + esc(photo) + '" alt="">' : scenes && p.look ? '<svg class="pcnode" data-sc="' + i + '" data-mode="node" viewBox="0 0 400 400"></svg>' : pcArt(p, true, true);
  return '<div class="c" style="' + pcVars(p) + '"><i>' + n + '</i><div class="pho">' + pic + '</div>'
    + '<div class="tx"><b>' + esc(p.name || (p.hidden ? '' : '@' + p.handle)) + '</b><small>' + esc(p.aff || '') + '</small>' + (pcLine(p) ? '<div class="vd">' + esc(pcLine(p)) + '</div>' : '')
    + (pcPts(p).length ? '<ul>' + pcPts(p).slice(0, 3).map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') + '</div></div>';
}
const BASE = `html,body{margin:0;background:#0b0b0d;color:#fff;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",system-ui,sans-serif;-webkit-font-smoothing:antialiased}`;
const CARD_CSS = `html,body{background:#f3f3f5;color:#111}
.deck{display:flex;gap:12px;padding:12px;overflow-x:auto}
/* card-render sets every .card to 400×866 inline (the old cards): here the picture is 360 wide and as high as the card */
.pcc{flex:0 0 360px;width:360px!important;height:auto!important;min-height:0!important;padding-top:0!important;box-sizing:border-box;border-radius:16px;overflow:hidden;color:#111;background:linear-gradient(160deg,var(--lc1),var(--lc2));display:flex;flex-direction:column}
.pcph{height:230px;flex:none;position:relative;background-color:transparent;overflow:hidden}
.pcph:after{content:"";position:absolute;left:0;right:0;bottom:0;height:60%;background:linear-gradient(180deg,transparent,var(--lc1))}
.pcph>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 30%;display:block}
.pcart{position:absolute;inset:0;width:100%;height:100%;display:block}.pcart .gl{fill:none;stroke-linecap:round;stroke-linejoin:round}
.pcbd{position:absolute;left:14px;right:14px;bottom:12px;z-index:1;display:flex;flex-wrap:wrap;gap:6px}
.pcbd span{display:flex;align-items:center;gap:6px;height:30px;box-sizing:border-box;padding:3px 10px 3px 3px;border-radius:999px;background:rgba(255,255,255,.8);color:#111;font-size:12px;font-weight:500;max-width:100%}
.pcbd i{width:24px;height:24px;display:grid;place-items:center;background:var(--nca);color:#fff;flex:none}
.pcbd svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pcbd .hex i{clip-path:polygon(50% 0,93% 25%,93% 75%,50% 100%,7% 75%,7% 25%)}.pcbd .dot i{border-radius:50%}.pcbd .bub i{border-radius:9px 9px 9px 2px}
.pcsc:after{display:none}.pcsc>svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.pcsc>img.pcav{position:absolute;inset:auto;left:14px;top:14px;width:52px;height:52px;border-radius:50%;object-fit:cover;box-shadow:0 0 0 2px #fff;z-index:1}
.W .pho .pcnode{position:absolute;inset:0;width:100%;height:100%}
.pcbx{padding:14px 16px 28px}
.pch{font-size:15px;line-height:1.35}.pch b{font-weight:700}
.pcn{font-size:13px;color:rgba(0,0,0,.55)}
.pcvd{font-size:19px;line-height:1.3;font-weight:700;letter-spacing:-.01em;margin-top:8px}
.pcpts{list-style:none;margin:14px 0 0;padding:0;display:flex;flex-direction:column;gap:10px}
.pcpts li{position:relative;padding-left:14px;font-size:14.5px;line-height:1.45;color:rgba(0,0,0,.78)}
.pcpts li:before{content:"";position:absolute;left:0;top:.62em;width:5px;height:5px;border-radius:50%;background:rgba(0,0,0,.35)}
.deck.W{width:720px;height:480px;box-sizing:border-box;padding:10px;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:10px;overflow:hidden}
.W .c{border-radius:14px;color:#111;background:linear-gradient(160deg,var(--lc1),var(--lc2));position:relative;overflow:hidden;display:grid;grid-template-columns:112px minmax(0,1fr);min-height:0}
.W .c>i{position:absolute;left:8px;top:8px;z-index:2;width:26px;height:26px;border-radius:50%;background:var(--nca);color:#fff;font:700 14px/26px Inter,sans-serif;text-align:center;font-style:normal}
.W .pho{position:relative;overflow:hidden;background:var(--lc2)}
.W .pho img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 30%}
.W .pho .pcart{position:absolute;left:0;top:50%;width:112px;height:112px;transform:translateY(-50%)}
.W .tx{padding:12px 14px 10px;min-width:0;overflow:hidden}
.W .tx b{display:block;font-size:17px;font-weight:700;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.W .tx small{display:block;font-size:11px;color:rgba(0,0,0,.55);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.W .vd{font-size:14px;font-weight:700;line-height:1.28;margin-top:8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.W ul{list-style:none;margin:7px 0 0;padding:0;display:flex;flex-direction:column;gap:3px}
.W li{position:relative;padding-left:10px;font-size:10.5px;line-height:1.36;color:rgba(0,0,0,.75)}
.W li:before{content:"";position:absolute;left:0;top:.6em;width:4px;height:4px;border-radius:50%;background:rgba(0,0,0,.35)}`;
// a point that does not fit its cell goes whole, the last first; never cut mid-word (the design: "放不下时去掉第 3 条，不截字")
const FIT = `<script>document.querySelectorAll(".W .tx").forEach(function(t){var l;while(t.scrollHeight>t.clientHeight+1&&(l=t.querySelectorAll("li")).length)l[l.length-1].remove()})</script>`;
export const E3_CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

// the scenes of a deck (12-01): the site's engine and props inlined (the page's CSP allows inline scripts only), each look
// drawn still into its svg; hidden = the hidden render (no words); a full look in the reader's language
function sceneScript(d, scenes) {
  const looks = (d.people || []).map((p) => p && p.look ? { look: p.look, hidden: !!p.hidden } : null);
  const data = JSON.stringify(looks).replace(/</g, "\\u003c");
  return `<script>${scenes.props}</script><script>${scenes.engine}</script><script>(function(){var L=${data},lang=${JSON.stringify(d.zh ? "zh" : "en")};
document.querySelectorAll("svg[data-sc]").forEach(function(svg){var x=L[+svg.getAttribute("data-sc")];if(!x||!window.Scenes)return;try{
var sp=x.hidden?Scenes.hidden(x.look):(Scenes.localize?Scenes.localize(x.look,lang)||x.look:x.look);
svg.parentNode.style.background=Scenes.themeOf(sp).bg;Scenes.renderScene(svg,sp,{mode:svg.getAttribute("data-mode")||"card",still:true});}catch(e){}});})();</script>`;
}
// the deck's page: d.people (E3 data), photos[i] a data: URL or ""; only = one card (card-render's ?card=i);
// sheet = from: four from there as the 720 × 480 sheet (WeChat, DingTalk; card-render sheet)
export function e3DeckPage(d, { photos = [], only = -1, sheet = -1, toHant, scenes = null } = {}) {
  const sc = !!(scenes && scenes.engine && (d.people || []).some((p) => p && p.look));
  const ppl = (d.people || []).map((p, i) => [p, i]).filter(([, i]) => sheet >= 0 ? i >= sheet && i < sheet + 4 : only < 0 || i === only);
  const body = sheet >= 0 ? `<main class="deck W">${ppl.map(([p, i], k) => e3Cell(p, k + 1, photos[i] || "", i, sc)).join("")}</main>${FIT}`
    : `<main class="deck">${ppl.map(([p, i]) => e3Card(p, photos[i] || "", i, sc)).join("")}</main>`;
  const html = `<!doctype html><html lang="${d.zh ? "zh" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>neu.rip</title><style>
${BASE}
${CARD_CSS}
</style></head><body><svg id="glyphs" width="0" height="0" style="position:absolute" aria-hidden="true">${GLYPH_SPRITE}</svg>${body}${sc ? sceneScript(d, scenes) : ""}</body></html>`;
  return d.hant && toHant ? toHant(html) : html;
}

// The Mutual card (the design's MC): sent to each of the two when they connect; two halves (their photos, else their
// octopus), the × between, "Mutual", the title and line written for the two, both @handles. k = deck.conn
export function e3MutualPage(k, av = {}, toHant) {
  const me = k.me || {}, o = k.other || {}, half = (p, a) => '<div class="f">' + (a ? '<img src="' + esc(a) + '" alt="">' : pcArt(p, true)) + '</div>';
  const col = (p) => { const a = pcAcc(p); return pcMix(a, '#0b0b10', .38); };
  const html = `<!doctype html><html lang="${k.zh ? "zh" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Mutual</title><style>
${BASE}
.deck{padding:12px;display:flex}
.card.MC{width:360px!important;height:auto!important;min-height:0!important;padding-top:0!important;border-radius:16px;overflow:hidden;background:linear-gradient(120deg,var(--a),var(--b))}
.MC .two{display:grid;grid-template-columns:1fr 1fr;height:190px;position:relative}
.MC .f{position:relative;overflow:hidden;background:rgba(10,10,14,.18)}.MC .f img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 30%}
.MC .f .pcart{position:absolute;left:50%;top:50%;width:150px;height:150px;transform:translate(-50%,-50%)}
.MC .x{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:38px;height:38px;border-radius:50%;background:#0b0b0d;display:grid;place-items:center;font:600 18px/1 Inter,sans-serif}
.MC .bx{padding:14px 16px 16px;background:rgba(10,10,14,.38)}
.MC .k{display:inline-block;font:600 11px/18px Inter,sans-serif;letter-spacing:.04em;text-transform:uppercase;background:rgba(255,255,255,.16);border-radius:999px;padding:0 9px}
.MC .t{font-size:20px;font-weight:700;line-height:1.25;letter-spacing:-.01em;margin-top:10px}
.MC .s{font-size:13.5px;line-height:1.4;color:rgba(255,255,255,.78);margin-top:6px}
.MC .hs{display:flex;justify-content:space-between;margin-top:12px;font-size:13px}
</style></head><body><main class="deck"><section class="card MC" style="--a:${col(me)};--b:${col(o)}"><div class="two">${half(me, av.me)}${half(o, av.other)}<span class="x">×</span></div>
<div class="bx"><span class="k">Mutual</span><div class="t">${esc(k.title || "")}</div>${k.sub ? `<div class="s">${esc(k.sub)}</div>` : ""}<div class="hs"><b>${me.handle ? "@" + esc(me.handle) : esc(me.name || "")}</b><b>${o.handle ? "@" + esc(o.handle) : esc(o.name || "")}</b></div></div></section></main></body></html>`;
  return k.zh === "hant" && toHant ? toHant(html) : html;
}

// What a Knock button sends: the words, as if typed, so the agent's own knock takes it (the design: DingTalk's buttons
// "点了 = 发那几个字"; Feishu's the same through the card callback, k "pk")
export const knockSaid = (h, zh) => `${zh ? "敲门" : "Knock"} @${h}`;
const mdLine = (t) => String(t || "").replace(/[*_`~\[\]<>]/g, " ").replace(/\s+/g, " ").trim();
// Feishu: one native card, everyone written out (the design: "飞书不用图：在一张卡里用原生元素把同样的信息写全（头像、
// @handle、姓名 · 单位、标题句、要点、Knock）"); avatar keys by handle, uploaded by the caller; up to six
export function feishuPeopleCard(ppl, head, zh, avatars = {}) {
  const els = [];
  ppl.slice(0, 6).forEach((p, i) => {
    if (i) els.push({ tag: "hr" });
    const who = { tag: "markdown", content: `**${mdLine(p.name || "@" + p.handle)}**${p.aff ? ` <font color='grey'>· ${mdLine(p.aff)}</font>` : ""}` };
    els.push(avatars[p.handle] ? { tag: "column_set", flex_mode: "none", horizontal_spacing: "default", columns: [
      { tag: "column", width: "auto", vertical_align: "center", elements: [{ tag: "img", img_key: avatars[p.handle], alt: { tag: "plain_text", content: "" }, mode: "tiny" }] },
      { tag: "column", width: "weighted", weight: 1, vertical_align: "center", elements: [who] }] } : who);
    const line = pcLine(p), pts = pcPts(p).slice(0, 3);
    if (line || pts.length) els.push({ tag: "markdown", content: [line && `**${mdLine(line)}**`, ...pts.map((t) => `- ${mdLine(t)}`)].filter(Boolean).join("\n") });
    els.push({ tag: "action", actions: [{ tag: "button", type: "primary", text: { tag: "plain_text", content: zh ? "敲门" : "Knock" }, value: { k: "pk", h: String(p.handle).slice(0, 80), zh: zh ? 1 : 0 } }] });
  });
  return { config: { wide_screen_mode: true, enable_forward: true }, header: { template: "blue", title: { tag: "plain_text", content: String(head || "").slice(0, 80) } }, elements: els };
}
// DingTalk: one ActionCard, the sheet of four on top, a Knock button for each (numbered as on the sheet), More when
// there are more (the design: "ActionCard：4 人横图 + 每人一个按钮"); buttons at most five
export function dingtalkPeopleCard(ppl, head, zh, sheetUrl, more, go) {
  const four = ppl.slice(0, 4);
  const btns = four.map((p, i) => ({ title: `${zh ? "敲门" : "Knock"} ${i + 1} ${String(p.name || p.handle).slice(0, 20)}`, actionURL: go(knockSaid(p.handle, zh)) }));
  if (more) btns.push({ title: zh ? "更多" : "More", actionURL: go(zh ? "更多" : "More") });
  return { title: String(head || "").slice(0, 30) || "neu.rip", btnOrientation: "0", text: [sheetUrl ? `![](${sheetUrl})` : "", `**${mdLine(head)}**`].filter(Boolean).join("\n\n"), btns };
}
