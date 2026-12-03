// The sites whose profile pages people often submit: which address is a person's own profile, and each site's name.
// A plain fetch of such a page usually returns a login wall, so the owner is asked to paste the text or upload an
// export or a screenshot instead (worker.js read).

const num = (s, min = 3, max = 20) => new RegExp(`^\\d{${min},${max}}$`).test(s || "");
const word = (s, max = 40) => new RegExp(`^[\\w.-]{2,${max}}$`).test(s || "");

export const SITES = {
  linkedin: { name: "LinkedIn", hosts: ["linkedin.com"],
    profile: (u, seg) => (seg[0] === "in" && seg[1] ? `https://www.linkedin.com/in/${seg[1]}/` : null) },
  instagram: { name: "Instagram", hosts: ["instagram.com"],
    profile: (u, seg) => (seg.length === 1 && /^[\w.]{1,30}$/.test(seg[0]) ? `https://www.instagram.com/${seg[0]}/` : null) },
  x: { name: "X", hosts: ["x.com", "twitter.com"],
    profile: (u, seg) => (seg.length === 1 && /^\w{1,30}$/.test(seg[0]) ? `https://x.com/${seg[0]}` : null) },
  xiaohongshu: { name: "小红书", hosts: ["xiaohongshu.com", "rednote.com"],
    profile: (u, seg) => {
      if (!(seg[0] === "user" && seg[1] === "profile" && /^\w{8,40}$/.test(seg[2] || ""))) return null;
      const t = u.searchParams.get("xsec_token");
      return `https://www.xiaohongshu.com/user/profile/${seg[2]}` + (t && /^[\w=+/-]{8,200}$/.test(t) ? `?xsec_token=${encodeURIComponent(t)}&xsec_source=${encodeURIComponent(u.searchParams.get("xsec_source") || "pc_share")}` : "");
    } },

  xiaoyuzhou: { name: "小宇宙", hosts: ["xiaoyuzhoufm.com"],
    profile: (u, seg) => (/^(podcast|episode|user)$/.test(seg[0] || "") && /^[a-f0-9]{24}$/.test(seg[1] || "") ? `https://www.xiaoyuzhoufm.com/${seg[0]}/${seg[1]}` : null) },
  feishu: { name: "飞书文档", hosts: ["feishu.cn", "larksuite.com", "feishu.net"],
    profile: (u, seg) => (["wiki", "docx", "docs"].includes(seg[0]) && /^[A-Za-z0-9]{10,40}$/.test(seg[1] || "") ? `https://${u.hostname.toLowerCase()}/${seg[0]}/${seg[1]}` : null) },

  weibo: { name: "微博", hosts: ["weibo.com", "weibo.cn", "m.weibo.cn"],
    profile: (u, seg) => {
      if ((seg[0] === "u" || seg[0] === "profile") && num(seg[1], 5, 12)) return `https://weibo.com/u/${seg[1]}`;
      if (seg.length === 1 && num(seg[0], 5, 12)) return `https://weibo.com/u/${seg[0]}`;
      if (seg.length === 1 && word(seg[0], 30) && !/^(login|signup|hot|p|ajax|n|search|home|set|message|newlogin)$/i.test(seg[0])) return `https://weibo.com/${seg[0]}`;
      return null;
    } },
  zhihu: { name: "知乎", hosts: ["zhihu.com"],
    profile: (u, seg) => (seg[0] === "people" && word(seg[1]) ? `https://www.zhihu.com/people/${seg[1]}` : null) },
  douban: { name: "豆瓣", hosts: ["douban.com"],
    profile: (u, seg) => (seg[0] === "people" && word(seg[1]) ? `https://www.douban.com/people/${seg[1]}/` : null) },
  bilibili: { name: "B站", hosts: ["space.bilibili.com"],
    profile: (u, seg) => (num(seg[0], 1, 16) ? `https://space.bilibili.com/${seg[0]}` : null) },
  douyin: { name: "抖音", hosts: ["douyin.com"],
    profile: (u, seg) => (seg[0] === "user" && /^[\w-]{6,90}$/.test(seg[1] || "") ? `https://www.douyin.com/user/${seg[1]}` : null) },
  tiktok: { name: "TikTok", hosts: ["tiktok.com"],
    profile: (u, seg) => (/^@[\w.]{2,30}$/.test(seg[0] || "") ? `https://www.tiktok.com/${seg[0]}` : null) },
  jike: { name: "即刻", hosts: ["okjike.com", "web.okjike.com", "m.okjike.com"],
    profile: (u, seg) => ((seg[0] === "u" || seg[0] === "users") && /^[\w-]{4,60}$/.test(seg[1] || "") ? `https://web.okjike.com/u/${seg[1]}` : null) },
  juejin: { name: "掘金", hosts: ["juejin.cn"],
    profile: (u, seg) => (seg[0] === "user" && num(seg[1], 3, 20) ? `https://juejin.cn/user/${seg[1]}` : null) },
  sspai: { name: "少数派", hosts: ["sspai.com"],
    profile: (u, seg) => (seg[0] === "u" && word(seg[1]) ? `https://sspai.com/u/${seg[1]}/updates` : null) },
  scholar: { name: "Google Scholar", hosts: ["scholar.google.com", "scholar.google.com.hk", "scholar.google.cn", "scholar.google.co.uk", "scholar.google.de", "scholar.google.co.jp"],
    profile: (u, seg) => (seg[0] === "citations" && /^[\w-]{12}$/.test(u.searchParams.get("user") || "") ? `https://scholar.google.com/citations?user=${u.searchParams.get("user")}&hl=en&pagesize=100` : null) },
  xueqiu: { name: "雪球", hosts: ["xueqiu.com"],
    profile: (u, seg) => (seg[0] === "u" && num(seg[1], 3, 20) ? `https://xueqiu.com/u/${seg[1]}` : null) }
};

// a profile address on a listed site -> {site, url} (the canonical address that is opened), else null
export function profileOf(raw) {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw), host = u.hostname.replace(/^(www|m|mobile)\./, "").toLowerCase();
    const seg = u.pathname.split("/").filter(Boolean);
    for (const [site, s] of Object.entries(SITES)) {
      if (!s.hosts.some((h) => host === h || host.endsWith("." + h) || u.hostname.toLowerCase() === h)) continue;
      const url = s.profile(u, seg);
      return url ? { site, url } : null;
    }
  } catch (e) { /* not a link */ }
  return null;
}
// which listed site a host belongs to (for the "not your profile" hints)
export function siteOfHost(host) {
  host = String(host || "").replace(/^(www|m|mobile)\./, "").toLowerCase();
  return Object.keys(SITES).find((k) => SITES[k].hosts.some((h) => host === h || host.endsWith("." + h))) || null;
}
// short links that are followed with a plain fetch to see where they land
export const SHORT = /(^|\.)(xhslink\.com|v\.douyin\.com|vm\.tiktok\.com|vt\.tiktok\.com|t\.cn|b23\.tv|xyzfm\.link|spoti\.fi|spotify\.link)$/i;
// a site's name in an English note (note-lang.js); the sites named in English already keep their name
const SITE_EN = { xiaohongshu: "Xiaohongshu", xiaoyuzhou: "Xiaoyuzhou", feishu: "Feishu Docs", weibo: "Weibo", zhihu: "Zhihu", douban: "Douban", bilibili: "Bilibili", douyin: "Douyin", jike: "Jike", juejin: "Juejin", sspai: "SSPAI", xueqiu: "Xueqiu" };
export const siteNameEn = (site) => SITE_EN[site] || (SITES[site] && SITES[site].name) || site || "";

