import { activityOf, phaseOf } from './state.mjs';

export function readingMessageOf(state, zh = true) {
  const a = activityOf(state);
  if (!a.total || !['collecting', 'processing', 'ready'].includes(phaseOf(state))) return null;
  const reserved = state?.activity?.queued === undefined ? (state.items || []).filter(item => item.status === 'reserved').length : 0;
  const queued = a.queued + a.uploading + reserved;
  const running = phaseOf(state) === 'processing' || a.reading + queued + a.waiting > 0;
  if (!running && !a.done && !a.failed) return null;
  const key = [state?.meta?.id || '', a.total, a.reading, queued, a.waiting, a.done, a.failed, running].join(':');
  return {
    key, persistent: running || a.failed > 0, tone: a.failed ? 'error' : running ? 'processing' : 'success',
    text: running ? (zh
      ? `后端串行读取 · 正在处理 ${a.reading} 项 · 排队 ${queued} 项 · 等待补读 ${a.waiting} 项 · 失败 ${a.failed} 项`
      : `Server reads serially · ${a.reading} active · ${queued} queued · ${a.waiting} waiting · ${a.failed} failed`)
      : a.failed ? (zh ? `读取结束，${a.failed} 项失败，请在材料卡片中重试或处理。` : `Reading finished with ${a.failed} failed items. Resolve them in your material card.`)
        : (zh ? `材料读取完成 · 已读 ${a.done} 项` : `Material reading complete · ${a.done} read`),
  };
}

// Profile URLs only: a reference to an article, repository or login page is not an account.
const PLATFORMS = [
  ['github', 'GitHub', ['github.com'], /^\/(?!about(?:\/|$)|login(?:\/|$)|signup(?:\/|$)|explore(?:\/|$)|topics(?:\/|$)|orgs(?:\/|$)|settings(?:\/|$))([\w-]+)\/?$/i],
  ['xiaohongshu', '小红书', ['xiaohongshu.com'], /^\/user\/profile\/[\w-]+\/?$/i],
  ['x', 'X', ['x.com', 'twitter.com'], /^\/(?!home\/?$|explore\/?$|search\/?$|login\/?$|settings\/?$|i\/?$)[\w]+\/?$/i],
  ['linkedin', 'LinkedIn', ['linkedin.com'], /^\/(?:in|pub)\/[^/]+\/?$/i],
  ['instagram', 'Instagram', ['instagram.com'], /^\/(?!accounts\/?$|explore\/?$|reels\/?$|direct\/?$)[\w.]+\/?$/i],
  ['youtube', 'YouTube', ['youtube.com'], /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)\/?$/i],
  ['bilibili', 'B站', ['space.bilibili.com'], /^\/\d+\/?$/],
  ['zhihu', '知乎', ['zhihu.com'], /^\/(?:people|org)\/[^/]+\/?$/i],
  ['sinaweibo', '微博', ['weibo.com'], /^\/(?:u\/\d+|[\w-]+)\/?$/i],
  ['douyin', '抖音', ['douyin.com'], /^\/user\/[^/]+\/?$/i],
  ['douban', '豆瓣', ['douban.com'], /^\/people\/[^/]+\/?$/i],
  ['juejin', '掘金', ['juejin.cn'], /^\/user\/[^/]+\/?$/i],
];

export function linkedAccountsOf(state) {
  if (!['completed', 'completed_with_warnings'].includes(phaseOf(state))) return [];
  const build = state.meta?.build;
  if (build?.steps?.ingest && build.steps.ingest !== 'done') return [];
  const accounts = new Map();
  for (const item of state.items || []) {
    if (item.status !== 'done' || item.removed || item.role === 'about' || item.kind !== 'link') continue;
    if (Array.isArray(build?.sourceItems) && !build.sourceItems.some(source => source.iid === item.iid && source.version === (item.version || 1))) continue;
    let url;
    try { url = new URL(item.url); } catch { continue; }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const platform = PLATFORMS.find(([, , hosts, profile]) => hosts.includes(host) && profile.test(url.pathname));
    if (!platform) continue;
    const [id, label] = platform;
    url.protocol = 'https:'; url.search = ''; url.hash = '';
    const key = id + ':' + url.pathname.replace(/\/$/, '').toLowerCase();
    if (!accounts.has(key)) accounts.set(key, { id, label, url: url.href });
  }
  return [...accounts.values()];
}
