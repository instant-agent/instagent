// What is read on each site, inside the logged-in page (moved out of reader-cf.js 11-01 so the local Tabbit reader runs
// the very same functions: Cloudflare page.evaluate(EXTRACT[site]), Tabbit `(${EXTRACT[site]})()`). Each function is
// self-contained (no imports, no outer names) because it is sent to the page as source.
//
// Besides the profile text, each returns `works`: the person's own recent works as {url, date, title, text, repost,
// pinned}; date is whatever the page gives (ISO, unix time, "10-05", "3天前") or empty, never made up here. The
// reader folds them into the stored text with quality.js withWorks (links of about 6 months, full text of 60 days).

export const EXTRACT = {
  // 抖音 (11-01): the profile from the page's own data (RENDER_DATA), the user whose secUid is the one in the address
  // (the data also holds the reading account, which is never used), else the header as shown; the works from the post
  // list (links and captions), dated from the same data where it has them. Never the site's menus.
  douyin: async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(2500);
    const sec = decodeURIComponent(location.pathname.split("/")[2] || "");
    const g = (o, ...ks) => { for (const k of ks) if (o && o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k]; return undefined; };
    const users = [], posts = new Map();
    const walk = (o, d) => {
      if (!o || typeof o !== "object" || d > 14) return;
      if (Array.isArray(o)) { for (const x of o) walk(x, d + 1); return; }
      if (g(o, "nickname") && g(o, "secUid", "sec_uid")) users.push(o);
      const aid = g(o, "awemeId", "aweme_id");
      if (aid && (g(o, "createTime", "create_time") || typeof o.desc === "string")) {
        const a = o.authorInfo || o.author || {};
        if (!posts.has(String(aid))) posts.set(String(aid), { date: g(o, "createTime", "create_time") || "", desc: o.desc || "", author: g(a, "secUid", "sec_uid") || "" });
      }
      for (const k of Object.keys(o)) walk(o[k], d + 1);
    };
    try { walk(JSON.parse(decodeURIComponent(document.getElementById("RENDER_DATA").textContent)), 0); } catch (e) { /* the header below */ }
    const u = users.find((x) => g(x, "secUid", "sec_uid") === sec && (g(x, "followerCount", "follower_count") !== undefined || g(x, "signature", "desc") !== undefined)) || users.find((x) => g(x, "secUid", "sec_uid") === sec) || null;
    let head = [];
    if (u) {
      const uid = g(u, "uniqueId", "unique_id", "shortId", "short_id");
      head = [g(u, "nickname") && "名字：" + g(u, "nickname") + (uid ? `（抖音号 ${uid}）` : ""), g(u, "customVerify", "custom_verify", "enterpriseVerifyReason", "enterprise_verify_reason") && "认证：" + g(u, "customVerify", "custom_verify", "enterpriseVerifyReason", "enterprise_verify_reason"),
        g(u, "desc", "signature") && "简介：" + g(u, "desc", "signature"), g(u, "ipLocation", "ip_location"), g(u, "followerCount", "follower_count") !== undefined && "粉丝：" + g(u, "followerCount", "follower_count"),
        g(u, "awemeCount", "aweme_count") !== undefined && "作品数：" + g(u, "awemeCount", "aweme_count")].filter(Boolean);
    }
    if (!head.length) {
      // the profile header as the page shows it: name, 抖音号, IP, bio, counts (the reading account's menus are outside it)
      const box = document.querySelector('[data-e2e="user-info"]');
      const name = ((box && box.querySelector("h1")) || document.querySelector("h1") || {}).innerText || "";
      const lines = ((box && box.innerText) || "").split("\n").map((l) => l.trim()).filter((l) => l && l !== name.trim());
      const desc = (document.querySelector('[data-e2e="user-info-desc"]') || {}).innerText || "";
      head = [name.trim() && "名字：" + name.trim(), ...lines.filter((l) => l !== desc.trim()).slice(0, 8), desc.trim() && "简介：" + desc.trim()].filter(Boolean);
    }
    // the list says "服务异常，重新刷新": its own 刷新 once (the reader also keeps the list's JSON as it arrives)
    const list = document.querySelector('[data-e2e="user-post-list"]');
    if (list && /服务异常/.test(list.innerText || "")) {
      const again = Array.from(list.querySelectorAll("span, div")).find((e) => (e.innerText || "").trim() === "刷新");
      if (again) { again.click(); await wait(3500); }
    }
    const works = [], seen = new Set();
    for (let i = 0; i < 5; i++) {
      document.querySelectorAll('[data-e2e="user-post-list"] li').forEach((li) => {
        const a = li.querySelector('a[href*="/video/"], a[href*="/note/"]');
        if (!a) return;
        let m; try { m = new URL(a.getAttribute("href"), location.href).pathname.match(/\/(video|note)\/(\d{8,25})/); } catch (e) { m = null; }
        if (!m || seen.has(m[2])) return;
        seen.add(m[2]);
        const im = li.querySelector("img[alt]"), p = posts.get(m[2]) || {};
        const cap = ((im && im.getAttribute("alt")) || (li.querySelector("p") || {}).innerText || "").replace(/\s+/g, " ").trim();
        works.push({ url: `https://www.douyin.com/${m[1]}/${m[2]}`, date: p.date || "", text: p.desc || cap, pinned: /置顶/.test(li.innerText || "") });
      });
      window.scrollBy(0, 1400); await wait(1200);
    }
    // the works JSON asked from inside the page (11-01: the page's own request often fails with "服务异常"; the same
    // call from here answers), newest first, up to three pages or six months
    if (sec) {
      const since = Date.now() / 1000 - 183 * 86400;
      let cursor = 0;
      for (let pg = 0; pg < 3; pg++) {
        let j = null;
        try { const r = await fetch(`/aweme/v1/web/aweme/post/?device_platform=webapp&aid=6383&channel=channel_pc_web&sec_user_id=${encodeURIComponent(sec)}&max_cursor=${cursor}&count=18&publish_video_strategy_type=2&pc_client_type=1&version_code=290100&version_name=29.1.0`, { credentials: "include" }); j = await r.json(); } catch (e) { j = null; }
        const list = (j && j.aweme_list) || [];
        for (const a of list) {
          if (!a || !a.aweme_id) continue;
          if (a.author && a.author.sec_uid && a.author.sec_uid !== sec) continue;
          // one the page drew already: it gets the post time and the full caption
          if (seen.has(String(a.aweme_id))) { const w = works.find((x) => x.url.endsWith("/" + a.aweme_id)); if (w) { w.date = w.date || a.create_time || ""; w.text = a.desc || w.text; } continue; }
          seen.add(String(a.aweme_id));
          works.push({ url: `https://www.douyin.com/${a.aweme_type === 68 ? "note" : "video"}/${a.aweme_id}`, date: a.create_time || "", text: a.desc || "", pinned: !!a.is_top });
        }
        const oldest = Math.min(...list.filter((a) => !(a && a.is_top)).map((a) => a.create_time || Infinity));
        if (!j || !j.has_more || !list.length || oldest < since) break;
        cursor = j.max_cursor; await wait(1500);
      }
    }
    // the list did not render: the page's own data, only the works whose author is this person
    if (!works.length) for (const [id, p] of posts) if (p.author && p.author === sec) works.push({ url: `https://www.douyin.com/video/${id}`, date: p.date, text: p.desc });
    return { text: head.join("\n") || document.title, title: (u && g(u, "nickname")) || document.title, works };
  },
  // TikTok (11-01): the profile from the page's own rehydration data; the videos (links and captions) when the grid
  // renders. Only the person's own videos: /@<handle>/video/<id>
  tiktok: async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(2500);
    let u = {}, st = {};
    try { const d = JSON.parse(document.getElementById("__UNIVERSAL_DATA_FOR_REHYDRATION__").textContent); const ui = d.__DEFAULT_SCOPE__["webapp.user-detail"].userInfo; u = ui.user || {}; st = ui.stats || {}; } catch (e) { /* the page text below */ }
    const handle = (u.uniqueId || (location.pathname.split("/")[1] || "").replace(/^@/, "")).toLowerCase();
    const works = [], seen = new Set();
    for (let i = 0; i < 4; i++) {
      document.querySelectorAll('a[href*="/video/"], a[href*="/photo/"]').forEach((a) => {
        let p; try { p = new URL(a.getAttribute("href"), location.href).pathname; } catch (e) { return; }
        const m = p.match(/^\/@([\w.]+)\/(video|photo)\/(\d{8,25})/);
        if (!m || m[1].toLowerCase() !== handle || seen.has(m[3])) return;
        seen.add(m[3]);
        const item = a.closest('[data-e2e="user-post-item"]') || a;
        const im = item.querySelector("img[alt]"), desc = item.parentElement && item.parentElement.querySelector('[data-e2e="user-post-item-desc"]');
        works.push({ url: `https://www.tiktok.com/@${m[1]}/${m[2]}/${m[3]}`, text: ((desc && desc.innerText) || (im && im.getAttribute("alt")) || "").replace(/\s+/g, " ").trim(), pinned: /pinned|置顶/i.test(item.innerText || "") });
      });
      window.scrollBy(0, 1400); await wait(1200);
    }
    // the grid often never draws in this browser, but the page asked for its works list anyway (11-01): the same
    // request again, as the page made it, gives each video's id, caption and post time; next pages by its cursor
    const own = performance.getEntriesByType("resource").map((e) => e.name).find((x) => /\/api\/post\/item_list\//.test(x));
    if (own) {
      const since = Date.now() / 1000 - 183 * 86400;
      let next = new URL(own);
      for (let pg = 0; pg < 3; pg++) {
        let j = null;
        try { j = await (await fetch(next.href, { credentials: "include" })).json(); } catch (e) { j = null; }
        const list = (j && j.itemList) || [];
        for (const it of list) {
          const who = ((it.author && it.author.uniqueId) || handle).toLowerCase();
          if (!it.id || who !== handle) continue;
          const url = `https://www.tiktok.com/@${who}/video/${it.id}`;
          if (seen.has(String(it.id))) { const w = works.find((x) => x.url.endsWith("/" + it.id)); if (w) { w.date = w.date || it.createTime || ""; w.text = it.desc || w.text; } continue; }
          seen.add(String(it.id));
          works.push({ url, date: it.createTime || "", text: it.desc || "", pinned: !!it.isPinnedItem });
        }
        const oldest = Math.min(...list.filter((x) => !x.isPinnedItem).map((x) => Number(x.createTime) || Infinity));
        if (!j || !j.hasMore || !list.length || oldest < since || !j.cursor) break;
        next.searchParams.set("cursor", j.cursor); await wait(1500);
      }
    }
    const head = [u.nickname && "名字：" + u.nickname + (u.uniqueId ? `（@${u.uniqueId}）` : ""), u.signature && "简介：" + u.signature, u.bioLink && u.bioLink.link && "链接：" + u.bioLink.link,
      st.followerCount != null && "粉丝：" + st.followerCount, st.videoCount != null && "视频数：" + st.videoCount].filter(Boolean);
    return { text: head.join("\n") || (document.querySelector("main") || document.body).innerText.slice(0, 4000), title: document.title, works };
  },
  // 微博 (11-01): the page itself is the reading account's home chrome (its groups, "已关注"); the profile and the
  // person's own posts come from weibo.com's own JSON, read in the logged-in page, up to 3 pages or about 6 months.
  // Reposts are counted, not kept; a long post of the last 60 days is read in full.
  weibo: async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const j = async (u) => { try { const r = await fetch(u, { credentials: "include", headers: { accept: "application/json", "x-requested-with": "XMLHttpRequest" } }); return await r.json(); } catch (e) { return null; } };
    const seg = location.pathname.split("/").filter(Boolean);
    const info = await j(seg[0] === "u" ? `/ajax/profile/info?uid=${seg[1]}` : `/ajax/profile/info?custom=${encodeURIComponent(seg[0] || "")}`);
    const u = (info && info.data && info.data.user) || {}, id = u.idstr || (seg[0] === "u" ? seg[1] : "");
    if (!id) return { text: "", title: document.title };
    const det = ((await j(`/ajax/profile/detail?uid=${id}`)) || {}).data || {};
    const SIX = 183 * 86400e3, SIXTY = 60 * 86400e3, now = Date.now();
    let list = [], since = "";
    for (let page = 1; page <= 3; page++) {
      const d = ((await j(`/ajax/statuses/mymblog?uid=${id}&page=${page}&feature=0${since ? "&since_id=" + since : ""}`)) || {}).data || {};
      const got = d.list || [];
      list = list.concat(got);
      since = d.since_id || "";
      const last = got.filter((p) => p && !(p.isTop || p.is_top || (p.title && /置顶/.test(p.title.text || "")))).pop();
      if (!got.length || !last || now - Date.parse(last.created_at) > SIX) break;
      await wait(800);
    }
    const own = list.filter((p) => p && !p.retweeted_status && p.text_raw), rt = list.length - own.length;
    let long = 0;
    const works = [];
    for (const p of own) {
      let text = String(p.text_raw);
      if (p.isLongText && p.mblogid && now - Date.parse(p.created_at) <= SIXTY && long < 12) {
        long++;
        const lt = ((await j(`/ajax/statuses/longtext?id=${p.mblogid}`)) || {}).data || {};
        if (lt.longTextContent) text = String(lt.longTextContent);
        await wait(400);
      }
      works.push({ url: p.mblogid ? `https://weibo.com/${id}/${p.mblogid}` : "", date: p.created_at || "", text, pinned: !!(p.isTop || p.is_top) });
    }
    const career = det.career ? [det.career.company, det.career.sub_title].filter(Boolean).join(" ") : "";
    const edu = det.education ? [det.education.school].filter(Boolean).join(" ") : "";
    const head = [u.screen_name && "名字：" + u.screen_name, u.verified_reason && "认证：" + u.verified_reason, (det.description || u.description) && "简介：" + (det.description || u.description),
      career && "工作：" + career, edu && "教育：" + edu, u.location && "地点：" + u.location, u.followers_count_str && "粉丝：" + u.followers_count_str].filter(Boolean);
    return { text: [...head, rt > 0 ? `（最近的微博里另有 ${rt} 条是转发，没收）` : ""].filter(Boolean).join("\n").trim(), title: document.title, works };
  },
  linkedin: async () => {
    for (let i = 0; i < 6; i++) { window.scrollBy(0, 1200); await new Promise((r) => setTimeout(r, 700)); }
    document.querySelectorAll("button.inline-show-more-text__button").forEach((b) => { try { b.click(); } catch (e) { /* ignore */ } });
    await new Promise((r) => setTimeout(r, 600));
    return { text: (document.querySelector("main") || document.body).innerText, title: document.title };
  },
  // Instagram: the header (not "Followed by …", which is the reading account's own friends), and the posts of the grid
  // (links and alt text; the alt text often names the day)
  instagram: async () => {
    await new Promise((r) => setTimeout(r, 1500));
    for (let i = 0; i < 2; i++) { window.scrollBy(0, 1200); await new Promise((r) => setTimeout(r, 900)); }
    const head = document.querySelector("header");
    const own = ((head && head.innerText) || "").split("\n").filter((l) => !/Followed by|关注了|等人关注|共同关注/i.test(l)).join("\n");
    const works = [], seen = new Set();
    document.querySelectorAll('main a[href*="/p/"], main a[href*="/reel/"]').forEach((a) => {
      let m; try { m = new URL(a.getAttribute("href"), location.href).pathname.match(/\/(p|reel)\/([\w-]{5,40})/); } catch (e) { m = null; }
      if (!m || seen.has(m[2])) return;
      seen.add(m[2]);
      const im = a.querySelector("img[alt]"), t = a.querySelector("time[datetime]");
      works.push({ url: `https://www.instagram.com/${m[1]}/${m[2]}/`, date: (t && t.getAttribute("datetime")) || "", text: ((im && im.getAttribute("alt")) || "").trim(), pinned: !!a.querySelector('svg[aria-label*="inned"]') });
    });
    const alts = works.length ? [] : Array.from(document.querySelectorAll("main img[alt]")).map((i) => i.alt).filter((a) => a && a.length > 20).slice(0, 40);
    return { text: [own, "", ...alts.map((a) => "- " + a)].join("\n").trim(), title: document.title, works };
  },
  // X: the bio and the person's own posts (permalink, time); a repost (someone else's permalink, or "reposted") is left out
  x: async () => {
    const handle = (location.pathname.split("/")[1] || "").toLowerCase();
    const seen = new Set(), out = [], works = [];
    for (let i = 0; i < 8; i++) {
      document.querySelectorAll('article[data-testid="tweet"]').forEach((a) => {
        const t = a.innerText.trim();
        if (t && !seen.has(t)) { seen.add(t); out.push(t.replace(/\s+/g, " ")); }
        const time = a.querySelector('a[href*="/status/"] time[datetime]'), link = time && time.closest("a");
        if (!link) return;
        let p; try { p = new URL(link.getAttribute("href"), location.href).pathname.match(/^\/(\w{1,30})\/status\/(\d+)/); } catch (e) { p = null; }
        if (!p || seen.has("s:" + p[2])) return;
        seen.add("s:" + p[2]);
        const social = ((a.querySelector('[data-testid="socialContext"]') || {}).innerText || "").trim();
        const body = ((a.querySelector('[data-testid="tweetText"]') || {}).innerText || "").trim();
        works.push({ url: `https://x.com/${p[1]}/status/${p[2]}`, date: time.getAttribute("datetime"), text: body, repost: p[1].toLowerCase() !== handle || /reposted|retweeted|转帖|转推/i.test(social), pinned: /pinned|置顶/i.test(social) });
      });
      window.scrollBy(0, 1500); await new Promise((r) => setTimeout(r, 900));
    }
    const bio = document.querySelector('[data-testid="UserDescription"]');
    // the page's own post list only when the posts could not be told apart (the layout changed)
    return { text: [(bio && bio.innerText) || "", "", !works.length && out.length ? "## 帖子 Posts" : "", ...(works.length ? [] : out.map((t) => "- " + t))].join("\n").trim(), title: document.title, works };
  },
  // 小红书: the profile page only: name, bio, tags, and the notes (links with their xsec_token when the page gives one,
  // and titles); no note is opened
  xiaohongshu: async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(1500);
    for (let i = 0; i < 3; i++) { window.scrollBy(0, 1200); await wait(900); }
    const q = (sel) => { const e = document.querySelector(sel); return e ? e.innerText.trim() : ""; };
    // the page state, when it is there (values may be wrapped as Vue refs)
    const un = (v) => (v && typeof v === "object" && ("_rawValue" in v || "_value" in v) ? (v._rawValue !== undefined ? v._rawValue : v._value) : v);
    let st = null; try { st = window.__INITIAL_STATE__ && window.__INITIAL_STATE__.user; } catch (e) { st = null; }
    const pd = st ? un(st.userPageData) : null, basic = (pd && pd.basicInfo) || {};
    const tags = ((pd && pd.tags) || []).map((t) => t && t.name).filter(Boolean);
    const notes = new Map();
    const add = (id, title, token) => { if (!/^[0-9a-f]{24}$/i.test(id || "")) return; const n = notes.get(id) || {}; notes.set(id, { title: n.title || title || "", token: n.token || token || "" }); };
    document.querySelectorAll("section.note-item").forEach((n) => {
      const t = n.querySelector(".title"), title = t ? t.innerText.trim() : "";
      n.querySelectorAll("a[href]").forEach((a) => {
        let u; try { u = new URL(a.getAttribute("href"), location.href); } catch (e) { return; }
        const m = u.pathname.match(/\/(?:explore|discovery\/item|user\/profile\/\w+)\/([0-9a-f]{24})/i);
        if (m) add(m[1], title, u.searchParams.get("xsec_token") || "");
      });
    });
    if (st) {
      const ns = un(st.notes);
      (Array.isArray(ns) ? ns.flat() : []).forEach((n) => { const c = n && (n.noteCard || n.note_card); if (!c) return; add(n.id || c.noteId || c.note_id, c.displayTitle || c.display_title, n.xsecToken || n.xsec_token || c.xsecToken || c.xsec_token); });
    }
    const works = [...notes].map(([id, n]) => ({ url: `https://www.xiaohongshu.com/explore/${id}` + (n.token ? `?xsec_token=${encodeURIComponent(n.token)}&xsec_source=pc_user` : ""), title: n.title, date: "" }));
    const titles = [];
    if (!works.length) document.querySelectorAll("section.note-item .title").forEach((t) => { const s = t.innerText.trim(); if (s && !titles.includes(s)) titles.push(s); });
    const name = basic.nickname || q(".user-name"), desc = basic.desc || q(".user-desc"), tagText = tags.length ? tags.join(" · ") : q(".user-tags");
    const head = [name && "名字：" + name, q(".user-redId"), desc && "简介：" + desc, tagText && "标签：" + tagText, q(".user-interactions")].filter(Boolean);
    return { text: [...head, "", titles.length ? "## 笔记 Notes（标题）" : "", ...titles.slice(0, 40).map((t) => "- " + t)].join("\n").trim(), title: document.title, works };
  }
};

// works read after the generic reader on sites that otherwise use it (the profile itself stays with sites.js `pick`)
export const WORKS = {
  // B站 (11-01): the uploads from the site's own list, asked from inside the space page (the page's grid gives no dates,
  // and its first link in a card is the cover, whose text is the play counts): id, title, description, publish time,
  // newest first, up to three pages or six months. The cards on the page only when the list does not answer; cards
  // inside favourites or collections of others are not theirs
  bilibili: async () => {
    const works = [], seen = new Set();
    const add = (w) => { const m = String(w.url).match(/BV[0-9A-Za-z]{10}/); if (!m || seen.has(m[0])) return; seen.add(m[0]); works.push(w); };
    const mid = (location.pathname.match(/^\/(\d{1,16})(?:\/|$)/) || [])[1];
    if (mid) {
      for (let pn = 1; pn <= 3; pn++) {
        let j = null;
        try { j = await (await fetch(`https://api.bilibili.com/x/series/recArchivesByKeywords?mid=${mid}&keywords=&ps=30&pn=${pn}`, { credentials: "include" })).json(); } catch (e) { j = null; }
        const list = (j && j.code === 0 && j.data && Array.isArray(j.data.archives)) ? j.data.archives : [];
        list.forEach((v) => { if (v && v.bvid) add({ url: `https://www.bilibili.com/video/${v.bvid}`, title: String(v.title || "").trim(), text: v.desc && v.desc.trim() !== "-" ? v.desc.trim() : "", date: v.pubdate || v.ctime || "" }); });
        const last = list[list.length - 1];
        if (list.length < 30 || !last || Date.now() / 1000 - Number(last.pubdate || 0) > 183 * 86400) break;
        await new Promise((r) => setTimeout(r, 800));
      }
    }
    if (works.length) return works.slice(0, 90);
    const stats = /^[\d.万亿:\s]*$/;
    document.querySelectorAll('a[href*="/video/BV"]').forEach((a) => {
      let m; try { m = new URL(a.getAttribute("href"), location.href).pathname.match(/\/video\/(BV[0-9A-Za-z]{10})/); } catch (e) { m = null; }
      if (!m || seen.has(m[1])) return;
      if (a.closest('[class*="fav"], [class*="collect"], [class*="like"], [class*="coin"], [class*="follow"]')) return;
      const card = a.closest('.bili-video-card, .small-item, .video-card, .list-item, .upload-video-card, li') || a.parentElement;
      const head = card && card.querySelector('.bili-video-card__title, [class*="video-card__title"], .title, [class*="__title"]');
      const own = a.matches('.bili-cover-card, [class*="cover"]') ? "" : a.innerText;
      const t = [a.getAttribute("title"), head && head.getAttribute("title"), head && head.innerText, own].map((x) => String(x || "").replace(/\s+/g, " ").trim()).find((x) => x && !stats.test(x)) || "";
      if (!t) return;
      const d = card && card.querySelector('.time, [class*="subtitle"], [class*="date"], .meta .time, [class*="pubdate"]');
      const day = ((d && d.innerText) || "").match(/(?:\d{4}年)?\d{1,2}月\d{1,2}日|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2}|\d+\s*(?:分钟|小时|天)前|昨天|前天|刚刚/);
      add({ url: `https://www.bilibili.com/video/${m[1]}`, title: t, date: day ? day[0] : "" });
    });
    return works.slice(0, 60);
  }
};
