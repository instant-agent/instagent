import test from 'node:test';
import assert from 'node:assert/strict';
import { linkedInUrl, normalize, summarize } from '../../relink-relay/pool/social/linkedin-probe.mjs';

const a = 'https://www.linkedin.com/in/fixture-a/', b = 'https://www.linkedin.com/in/fixture-b/', c = 'https://www.linkedin.com/in/fixture-c/';

test('only LinkedIn profile addresses are sent, in one form', () => {
  assert.equal(linkedInUrl('https://linkedin.com/in/Fixture-One?trk=x'), 'https://www.linkedin.com/in/fixture-one/');
  assert.equal(linkedInUrl('https://www.linkedin.com/company/acme/'), '');
  assert.equal(linkedInUrl('not a url'), '');
});

test('the three vendors are read into one shape', () => {
  const bd = normalize.brightdata({ input: { url: a }, name: 'Fixture A', position: 'Researcher', about: 'Works on fixtures…', current_company_name: 'Lab', experience: [{ title: 'RS', company: 'Lab', description: 'd' }], education: [{}], posts: [{ title: 'p', created_at: '2026-11-01' }], avatar: 'https://img.example/a.jpg', default_avatar: false });
  assert.equal(bd.headline, 'Researcher');
  assert.equal(bd.experience[0].description, 'd');
  const ap = normalize.apify({ linkedinUrl: 'https://www.linkedin.com/in/Fixture-B', firstName: 'Fixture', lastName: 'B', headline: 'PhD student', about: 'Full about.', currentPosition: [{ companyName: 'Uni' }], experience: [{ position: 'PhD', companyName: 'Uni', description: '' }], education: [{ schoolName: 'Uni' }], photo: 'https://img.example/b.jpg' });
  assert.equal(ap.url, b);
  assert.equal(ap.name, 'Fixture B');
  assert.equal(ap.current_company, 'Uni');
  const el = normalize.enrichlayer({ __input: c, full_name: 'Fixture C', headline: 'Engineer', summary: 'About C', experiences: [{ title: 'Eng', company: 'Co', ends_at: null }], education: [], profile_pic_url: 'https://img.example/c.jpg' });
  assert.equal(el.current_company, 'Co');
  assert.equal(normalize.enrichlayer({ __input: c, __error: 'not_found' }).error, 'not_found');
  const gone = normalize.apify({ status: 404, error: 'Profile not found', originalQuery: 'https://www.linkedin.com/in/Fixture-C', liUrl: 'https://www.linkedin.com/in/fixture-c' });
  assert.equal(gone.url, c);
  assert.equal(gone.error, 'not_found');
  assert.equal(normalize.apify({ originalQuery: 'https://www.linkedin.com/in/fixture-old', linkedinUrl: 'https://www.linkedin.com/in/fixture-new', firstName: 'R' }).url, 'https://www.linkedin.com/in/fixture-old/');
});

test('the summary counts delivered, usable, full about and field fill', () => {
  const rows = [
    normalize.brightdata({ input: { url: a }, name: 'A', about: 'Short and cut…', education: [{}] }),
    normalize.apify({ linkedinUrl: b, firstName: 'B', headline: 'PhD student', about: 'Full about.', experience: [{ position: 'PhD', description: 'Works on x' }], photo: 'https://img.example/b.jpg' }),
    normalize.brightdata({ input: { url: c }, error: 'Page not found', error_code: 'dead_page' }),
  ];
  const s = summarize(rows, [a, b, c, 'https://www.linkedin.com/in/fixture-d/']);
  assert.equal(s.delivered, 2);
  assert.equal(s.usable, 2);
  assert.equal(s.fill_pct.about, 100);
  assert.equal(s.fill_pct.about_full, 50);
  assert.equal(s.fill_pct.experience_detail, 50);
  assert.deepEqual(s.errors, { dead_page: 1, missing: 1 });
});
