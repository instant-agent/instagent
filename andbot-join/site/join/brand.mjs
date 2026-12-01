// whose page the review is, by the site it is opened on (11-30, iPhone test B7: on neu.rip the link's preview card in
// iMessage said "a network@aie.sh"). The page script uses it for its title, icon and header; the Join worker writes the
// same title, icon and link-preview tags into review.html before it is sent, since a chat's preview reads the HTML and
// never runs the script. aie.and.bot (and localhost, the page's local preview) keep AIE Shanghai's page as it was.
export const NEURIPS_TITLE = 'neu.rip · NeurIPS 2026';
const BRANDS = {
  aie: { key: 'aie', title: 'a network@aie.sh', word: 'a network@aie.sh', icon: '/join/icons/a-network-black.svg' },
  // neu.rip's own name and icon (its /icons, served by the neu.rip site itself)
  neurips: { key: 'neurips', title: NEURIPS_TITLE, word: 'neu.rip', icon: '/icons/a-network.svg', touchIcon: '/icons/a-network-180.png', site: 'neu.rip',
    description: 'Check what your NeurIPS 2026 bot knows about you, and fix anything that is off.' },
  // lab.and.bot and any other host: and.bot's own
  andbot: { key: 'andbot', title: 'and.bot', word: 'and.bot', icon: '/icon-192.png' },
};
export function pageBrand(host = '') {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  if (h === 'aie.and.bot' || h === 'localhost') return BRANDS.aie;
  if (/(^|\.)neu\.rip$/.test(h)) return BRANDS.neurips;
  return BRANDS.andbot;
}
const attr = value => String(value).replace(/[&"<>]/g, c => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]);
// review.html as sent from a host: its title and icon that site's, and on a site with a description of its own the
// link-preview tags (og:title the same as the title); AIE's is returned unchanged (aie.and.bot adds its own tags)
export function brandReviewHtml(html, host) {
  const brand = pageBrand(host);
  if (brand.key === 'aie') return html;
  const tags = brand.description
    ? `<meta name="description" content="${attr(brand.description)}"><meta property="og:type" content="website"><meta property="og:site_name" content="${attr(brand.site)}"><meta property="og:title" content="${attr(brand.title)}"><meta property="og:description" content="${attr(brand.description)}"><meta name="twitter:card" content="summary">`
    : '';
  const touch = brand.touchIcon ? `<link rel="apple-touch-icon" href="${attr(brand.touchIcon)}">` : '';
  return String(html)
    .replace(/<title>[^<]*<\/title>/, `<title>${attr(brand.title)}</title>${tags}`)
    .replace(/<link rel="icon" href="[^"]*">/, `<link rel="icon" href="${attr(brand.icon)}">${touch}`);
}
