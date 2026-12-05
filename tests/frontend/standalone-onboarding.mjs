// Runs against the local standalone Workers and a fresh Chrome profile.
// PLAYWRIGHT_MODULE may point at a separately installed playwright-core.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const origin = new URL(process.env.STANDALONE_ORIGIN || 'http://localhost:8884');
assert.ok(['localhost', '127.0.0.1'].includes(origin.hostname));
const handle = 'orchid' + randomBytes(4).toString('hex');
const chrome = await chromium.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: process.env.DEBUG_PORT ? ['--remote-debugging-port=' + Number(process.env.DEBUG_PORT)] : [] });
const page = await chrome.newPage();
page.setDefaultTimeout(120000);
const escapedHosts = new Set();
page.on('console', msg => {
  if (msg.type() === 'error' && /^step (who|mode|context|knock) /.test(msg.text())) console.warn(msg.text().split('\n')[0]);
});
await page.route(/^https?:/, route => {
  const host = new URL(route.request().url()).hostname;
  if (host === origin.hostname || host.endsWith('.localhost')) return route.continue();
  escapedHosts.add(host);
  return route.abort();
});
async function step(label, run) {
  process.stdout.write(label + '… ');
  await run();
  console.log('ok');
}
try {
  await step('Open the original home and start registration', async () => {
    await page.goto(origin.href);
    await page.locator('[data-personal-nav][href="/join/"]').click();
    await page.locator('#name').fill('Fictional Orchid Researcher');
  });
  await step('Import text and a Markdown file', async () => {
    await page.locator('#text').fill('I study fictional alpine orchids. My demonstration project uses violet paper markers to count flowers.');
    await page.locator('#add-text').click();
    await page.locator('#in-files').setInputFiles({ name: 'fictional-notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Field notes\nThe fictional project label is Paper Orchid. Its field guide uses green measuring tapes.') });
    await page.locator('#next-btn').click();
  });
  await step('Confirm the draft and bind this browser', async () => {
    await page.locator('#handle').fill(handle);
    await page.locator('#confirm-btn').click();
    await page.locator('#confirm-web').click();
    await page.waitForFunction(async handle => {
      const result = await fetch('/api/identity/session', { method: 'GET' });
      return result.ok && (await result.json()).principal?.handle === handle;
    }, handle, { polling: 1000, timeout: 360000 });
    if (process.env.OWNER_FIXTURE) {
      const cdp = await page.context().newCDPSession(page);
      const { cookies } = await cdp.send('Network.getCookies', { urls: [origin.href] });
      const cookie = cookies.find(x => x.name === '__Host-andbot_session');
      assert.ok(cookie);
      await writeFile(process.env.OWNER_FIXTURE, JSON.stringify({ handle, cookie: cookie.name + '=' + cookie.value }), { mode: 0o600, flag: 'wx' });
      await cdp.detach();
    }
  });
  await step('Open owner settings and verify the session after reloading', async () => {
    // Join restores the browser credential before navigating back on its own.
    await page.waitForURL(origin.href);
    await page.locator('.home-connectors > summary').click();
    await page.locator('[data-personal-nav][href="/context"]').click();
    const settings = page.frameLocator('iframe[src^="/context"]');
    const institution = settings.locator('[data-setting-input="institution"]');
    await institution.fill('Fictional Alpine Lab');
    const saved = page.waitForResponse(res => new URL(res.url()).pathname === '/api/self' &&
      res.request().postData()?.includes('Fictional Alpine Lab') && res.ok());
    await institution.blur();
    await saved;
    await page.reload();
    await page.locator('[data-personal-nav][href="/context"]').click();
    await settings.locator('input[data-setting-input="institution"]').waitFor();
    await page.waitForFunction(() => document.querySelector('iframe[src^="/context"]')?.contentDocument?.querySelector('[data-setting-input="institution"]')?.value === 'Fictional Alpine Lab');
    const me = await page.evaluate(async () => (await (await fetch('/me')).json()).person?.handle);
    assert.equal(me, handle);
  });
  if (process.env.READER_HANDLE) await step('Grant and revoke a material from its owner settings', async () => {
    const settings = page.frameLocator('iframe[src^="/context"]');
    await settings.locator('button[data-step="1"]').click();
    const field = settings.locator('[data-grant-handle]');
    await field.fill(process.env.READER_HANDLE);
    await settings.locator('[data-grant-material]').click();
    const revoke = settings.locator('[data-revoke-material][data-reader="' + process.env.READER_HANDLE + '"]');
    await revoke.waitFor();
    await page.reload();
    await page.locator('[data-personal-nav][href="/context"]').click();
    await settings.locator('button[data-step="1"]').click();
    await revoke.click();
    await settings.locator('.grant-box [role=status]').filter({ hasText: /Access revoked|已撤销/ }).waitFor();
    assert.equal(await revoke.count(), 0);
  });
  await step('Chat and reopen the same conversation', async () => {
    await page.goto(origin.href);
    await page.locator('[data-personal-nav][href="/context"]').waitFor();
    await page.locator('#q').fill('What colour are the paper markers in my demonstration project?');
    await page.locator('#send').click();
    const answer = page.locator('#feed .msg.in').filter({ hasText: /violet|purple|紫/i }).last();
    await answer.waitFor();
    await page.reload();
    await answer.waitFor();
  });
  await step('Open the personal address as its owner and as a visitor', async () => {
    const personal = new URL(origin.href);
    personal.hostname = handle + '.localhost';
    const ownerLink = '[data-personal-nav][href="/context"]';
    await page.goto(personal.href, { waitUntil: 'commit' });
    await page.locator(ownerLink).waitFor();
    assert.equal(page.url(), personal.href);
    assert.equal(await page.evaluate(async () => (await (await fetch('/me')).json()).person.handle), handle);
    await page.goto(personal.href + '?view=visitor');
    assert.equal(await page.evaluate(async () => (await (await fetch('/me?view=visitor')).json()).visitor), true);
    assert.equal(await page.locator(ownerLink).count(), 0);
    const visitor = await chrome.newPage();
    try {
      await visitor.goto(personal.href, { waitUntil: 'commit' });
      await visitor.waitForFunction(() => !location.hash && document.readyState === 'complete' && !!document.querySelector('#f'));
      assert.equal(await visitor.evaluate(async () => (await (await fetch('/me')).json()).visitor), true);
      assert.equal(await visitor.locator(ownerLink).count(), 0);
    } finally { await visitor.close(); }
  });
  assert.deepEqual([...escapedHosts], []);
  console.log('Browser ownership verified for fictional account @' + handle);
} catch (error) {
  const status = await page.evaluate(() => ({
    path: location.pathname,
    visible: ['add-text', 'next-btn', 'handle', 'confirm-btn', 'confirm-web', 'retry-build'].filter(id => document.getElementById(id)?.getBoundingClientRect().width > 0),
    feedback: document.querySelector('#feedback-text')?.textContent?.slice(0, 180),
    buildSteps: [...document.querySelectorAll('#build .step')].map(el => el.className),
  })).catch(() => ({}));
  console.error(status);
  throw new Error(error.name + ': browser step failed');
} finally {
  await chrome.close();
}
