// Whose page the review is, by the site it is opened on. The page script uses it for its title, icon and header; the
// Join worker writes the same title, icon and link-preview tags into review.html before it is sent, since a chat's
// link preview reads the HTML and never runs the script.
//   site    the personal-agent site (SITE_DOMAIN): its own name and icon, and a description for link previews
//   andbot  the hosted join, and any other host
const ANDBOT = { key: 'andbot', title: 'and.bot', word: 'and.bot', icon: '/icon-192.png' };
const siteBrand = site => ({
  key: 'site', title: site, word: site, icon: '/icons/a-network.svg', touchIcon: '/icons/a-network-180.png', site,
  description: 'Check what your agent knows about you, and fix anything that is off.',
});
export function pageBrand(host = '', site = '') {
  const h = String(host || '').toLowerCase().replace(/\.$/, ''), s = String(site || '').toLowerCase().replace(/^\.+|\.+$/g, '');
  if (s && (h === s || h.endsWith('.' + s))) return siteBrand(s);
  return ANDBOT;
}
const attr = value => String(value).replace(/[&"<>]/g, c => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]);
// review.html as sent from a host: its title and icon that site's, and on a site with a description of its own the
// link-preview tags (og:title the same as the title). The <html> element carries the site and handle domains, and in
// the personal edition the brand to show, for the page script (review.mjs)
export function brandReviewHtml(html, host, { site = '', handle = '', personal = '' } = {}) {
  const brand = pageBrand(personal || host, site);
  const data = [['site-domain', site], ['handle-domain', handle], ['personal-brand', personal]].filter(([, v]) => v).map(([k, v]) => ` data-${k}="${attr(v)}"`).join('');
  const tags = brand.description
    ? `<meta name="description" content="${attr(brand.description)}"><meta property="og:type" content="website"><meta property="og:site_name" content="${attr(brand.site)}"><meta property="og:title" content="${attr(brand.title)}"><meta property="og:description" content="${attr(brand.description)}"><meta name="twitter:card" content="summary">`
    : '';
  const touch = brand.touchIcon ? `<link rel="apple-touch-icon" href="${attr(brand.touchIcon)}">` : '';
  return String(html)
    .replace(/<html\b/, `<html${data}`)
    .replace(/<title>[^<]*<\/title>/, `<title>${attr(brand.title)}</title>${tags}`)
    .replace(/<link rel="icon" href="[^"]*">/, `<link rel="icon" href="${attr(brand.icon)}">${touch}`);
}
