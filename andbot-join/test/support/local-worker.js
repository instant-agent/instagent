// Local workerd harness: real Draft/R2/KV; external services are isolated fixtures.
// This entry point is never referenced by the production Wrangler configuration.
import worker, { Draft } from '../../worker.js';
import { IdentityRegistry } from '../../../relink-relay/live/identity.js';
import { handleIdentityRequest, webPrincipal } from '../../../relink-relay/live/identity-web.js';
import relay, { PersonAgent } from '../../../relink-relay/live/index.js';
import chatHTML from '../../../relink-onepager/chat-site/site/index.html';
import homeGuidanceJS from '../../../relink-onepager/chat-site/site/home-guidance.mjs';
import manifest from '../../../relink-onepager/chat-site/site/manifest.webmanifest';
import icon192 from '../../../relink-onepager/chat-site/site/icon-192.png';
import icon512 from '../../../relink-onepager/chat-site/site/icon-512.png';
import appleIcon from '../../../relink-onepager/chat-site/site/apple-touch-icon.png';
import bindingHTML from '../../../relink-onepager/chat-site/site/bind/index.html';
import bindingCSS from '../../../relink-onepager/chat-site/site/bind/bind.css';
import bindingJS from '../../../relink-onepager/chat-site/site/bind/bind.js';

export { IdentityRegistry };

const bindingAssets = new Map([
  ['/', [chatHTML, 'text/html']],
  ['/home-guidance.mjs', [homeGuidanceJS, 'text/javascript']],
  ['/manifest.webmanifest', [manifest, 'application/manifest+json']],
  ['/icon-192.png', [icon192, 'image/png']],
  ['/icon-512.png', [icon512, 'image/png']],
  ['/apple-touch-icon.png', [appleIcon, 'image/png']],
  ['/bind/', [bindingHTML, 'text/html']],
  ['/bind/bind.css', [bindingCSS, 'text/css']],
  ['/bind/bind.js', [bindingJS, 'text/javascript']],
]);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const json = (value, status = 200) => Response.json(value, { status });
const faults = new Map();
function consumeFault(kind) {
  const left = faults.get(kind) || 0;
  if (!left) return false;
  faults.set(kind, left - 1);
  return true;
}

function fixtureEnv(env) {
  return {
    ...env,
    FILES: {
      async put(...args) { if (consumeFault('slow-upload')) await delay(1800); return env.FILES.put(...args); },
      get: (...args) => env.FILES.get(...args),
      head: (...args) => env.FILES.head(...args),
      list: (...args) => env.FILES.list(...args),
      delete: (...args) => env.FILES.delete(...args)
    },
    RELAY: {
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === '/identity/session') return handleIdentityRequest(request, env);
        // who owns a chat contact (contact-owner.js): here the build's owner binding, as the relay reads it for a
        // contact its registry has no handle for
        if (path === '/admin/owner' && request.method === 'GET') {
          const contact = String(new URL(request.url).searchParams.get('contact') || '').toLowerCase();
          return json({ contact, handle: (await env.RL.get(`owner:${contact}`)) || null });
        }
        await delay(400);
        const sources = path.match(/^\/admin\/sources\/(fixture-crawl-(?:live|new))$/);
        if (sources) {
          if (request.method === 'GET') return json({ crawl_merge: 1 });
          await env.RL.put(`local:crawl:${sources[1]}`, JSON.stringify(await request.json()));
          return json({ added: 1 });
        }
        if (path.startsWith('/admin/catalog/') && consumeFault('build')) return json({ error: 'local_catalog_failure' }, 503);
        const match = path.match(/^\/admin\/agent\/([^/]+)$/);
        if (match && request.method === 'PUT') {
          const doc = await request.json();
          if (env.PROVENANCE_RELAY) {
            const { draft, ...profile } = doc;
            const result = await env.PROVENANCE_RELAY.fetch(new Request(`https://relay/__local/ingest/${match[1]}`, {
              method: 'PUT', headers: { 'x-relay-key': env.OPS_KEY, 'content-type': 'application/json' }, body: JSON.stringify(profile),
            }));
            if (!result.ok) return result;
          }
          await env.RL.put(`local:agent:${match[1]}`, JSON.stringify(doc));
          const count = Number(await env.RL.get(`local:ingest-count:${match[1]}`)) || 0;
          await env.RL.put(`local:ingest-count:${match[1]}`, String(count + 1));
          const dir = (await env.RL.get('dir', 'json')) || [];
          if (!dir.some((p) => p.handle === match[1])) {
            dir.push({ handle: match[1], name: doc.name });
            await env.RL.put('dir', JSON.stringify(dir));
          }
          if (consumeFault('ingest-response')) throw new Error('Local fixture: import completed but its response was lost');
          const chunks = doc.sources.length;
          return json({ ok: true, handle: match[1], chunks, embedded: chunks });
        }
        const provenance = path.match(/^\/admin\/agent\/([^/]+)\/build-provenance$/);
        if (provenance && request.method === 'GET') {
          if (consumeFault('lookup-missing')) return json({ error: 'build_provenance_missing' }, 404);
          if (consumeFault('lookup-old-relay')) return json({ error: 'not found' }, 404);
          if (env.PROVENANCE_RELAY) return env.PROVENANCE_RELAY.fetch(request);
          const doc = await env.RL.get(`local:agent:${provenance[1]}`, 'json');
          return doc ? json({ handle: doc.handle, optIn: doc.verification?.opt_in, operationId: doc.verification?.operationId }) : json({ error: 'build_provenance_missing' }, 404);
        }
        if (request.method === 'POST' && /^\/admin\/(?:node\/[^/]+\/members|(?:catalog|style|pcard|personal|generic|photo|avatar|redigest)\/[^/]+|notify)$/.test(path)) return json({ ok: true, items: [{ title: '本地目录示例' }] });
        return json({ error: 'not_found' }, 404);
      }
    },
    BIO_LLM: { async chat() { return { ok: false, error: 'Local mode does not call a model' }; } },
    AI: {
      toMarkdown(input) {
        // Only a synthetic upload uses this adapter. Draft still runs the normal conversion and storage path.
        if (!input) return { supported: async () => [{ extension: '.fixture' }] };
        if (input.name === 'material.fixture') {
          return input.blob.text().then(text => ({ data: '# Fixture\n## Metadata\nLocal test\n## Contents\n' + text }));
        }
        throw new Error('本地联调不调用云端文档解析，请使用文字或 Markdown/TXT 文件');
      },
    },
  };
}

export class LocalProvenancePerson extends PersonAgent {
  constructor(ctx, env) {
    super(ctx, { ...env, AI: { run: async (_model, { documents }) => ({ data: documents.map(() => [1, 0]) }) } });
  }
}

export class LocalDraft extends Draft {
  constructor(ctx, env) { super(ctx, fixtureEnv(env)); }

  async readerResult(iid, result) {
    if (result.skip && consumeFault('reader-skip-before-save')) throw new Error('Local fixture: draft unavailable');
    const saved = await super.readerResult(iid, result);
    if (result.skip && consumeFault('reader-skip-after-save')) throw new Error('Local fixture: lost draft acknowledgement');
    return saved;
  }

  async finishUpload(...args) {
    const result = await super.finishUpload(...args);
    if (consumeFault('finish-response')) throw new Error('Local fixture: upload committed but its RPC response was lost');
    return result;
  }

  async localRawFile(iid) {
    const items = await this.ctx.storage.get('items') || [];
    const item = items.find((value) => value.iid === iid);
    const object = item?.key && await this.env.FILES.get(item.key);
    return object ? object.text() : null;
  }

  async read(item) {
    await delay(1100);
    if (item.kind === 'link') {
      if (item.url === 'https://waiting.example.test/exhausted') {
        const wait = { site: 'x', url: item.url };
        const meta = await this.ctx.storage.get('meta');
        await this.env.DRAFT.get(this.env.DRAFT.idFromName('_reader')).enqueue({ ...wait, draft: meta.id, iid: item.iid, version: item.version || 1, tries: 2 });
        return { wait };
      }
      if (item.url === 'https://waiting.example.test/legacy-linkedin') {
        const wait = { site: 'linkedin', url: 'https://www.linkedin.com/company/fixture-garden/' };
        const meta = await this.ctx.storage.get('meta');
        await this.env.DRAFT.get(this.env.DRAFT.idFromName('_reader')).enqueue({ ...wait, draft: meta.id, iid: item.iid, version: item.version || 1 });
        return { wait };
      }
      if (String(item.url).includes('waiting.example.test')) {
        return { wait: { site: 'local-demo', url: item.url } };
      }
      return { text: `本地联调链接材料：${item.url}\n此内容为本地读取替身返回，未抓取真实网页。`, title: '本地链接读取示例', note: '本地替身，不代表真实网页抓取结果' };
    }
    if (item.kind === 'file' && item.path !== 'material.fixture' && !/\.(txt|md|markdown|csv|json|yaml|yml|tex|bib|rst|org)$/i.test(item.path || '')) {
      return { skip: '本地模式仅读取文本文件；PDF、Office 和图片解析需要真实云端服务' };
    }
    return super.read(item);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (env.PROVENANCE_ONLY === '1') {
      const match = url.pathname.match(/^\/__local\/ingest\/([a-z][a-z0-9-]{2,23})$/);
      if (match && request.method === 'PUT' && request.headers.get('x-relay-key') === env.OPS_KEY) {
        const person = env.PERSON.get(env.PERSON.idFromName(match[1]));
        const result = await person.ingest(await request.json());
        return json(result, result.ok === false ? 503 : 200);
      }
      return relay.fetch(request, env, ctx);
    }
    if (url.hostname === 'prod.join.example.test') return worker.fetch(request, { ...fixtureEnv(env), LOG_ENV: 'production', CRAWL_PLATFORMS: 'linkedin,x' }, ctx);
    if (['andbot-join-staging.luckily-app.workers.dev', 'www.neu.rip'].includes(url.hostname)) return worker.fetch(request, fixtureEnv(env), ctx);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return new Response('Local development only', { status: 403 });
    const local = fixtureEnv(env);
    if (url.pathname === '/bind') return Response.redirect(new URL('/bind/', url), 302);
    if (bindingAssets.has(url.pathname)) {
      if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', { status: 405 });
      const [body, type] = bindingAssets.get(url.pathname);
      const response = new Response(request.method === 'HEAD' ? null : body, { headers: { 'content-type': type + (type.startsWith('image/') ? '' : '; charset=utf-8'), 'cache-control': 'no-store' } });
      return response;
    }
    if (url.pathname.startsWith('/api/identity/')) {
      url.pathname = url.pathname.slice(4);
      return handleIdentityRequest(new Request(url, request), {
        ...local,
        JOIN_CLAIM_KEY: local.CLAIM_KEY,
        JOIN: { fetch(proofRequest) { return worker.fetch(proofRequest, local); } },
      });
    }
    if (url.pathname === '/api/chat') {
      const principal = await webPrincipal(request, local);
      url.pathname = '/chat';
      // Keep the real relay auth, rate limits and NDJSON transport. Only the
      // generation step is a local fixture; no model or IM service is called.
      const contact = {
        async setLang() {}, async joinNode() {},
        async inbound(_contact, text, _replyTo, onPart, _files, _im, onStatus) {
          if (onStatus) await onStatus('正在处理本地预览问题…');
          await delay(350);
          const answer = `这是本地聊天预览，未调用真实 AI 模型。\n\n已收到：${text}${principal?.handle ? `\n\n当前浏览器已绑定 @${principal.handle}，可以在“我的 bot 与资料”中查看已录入的内容。` : '\n\n可以从“我的 bot 与资料”开始录入，或在“绑定入口”关联已有 bot。'}`;
          const paragraphs = answer.split(/\n{2,}/);
          if (onPart) for (const paragraph of paragraphs) await onPart(paragraph);
          return { reply: answer, parts: paragraphs.length, to: 'local-preview', message_id: 'local-preview' };
        },
      };
      return relay.fetch(new Request(url, request), { ...local, CONTACT: { idFromName: name => name, get: () => contact } }, ctx);
    }
    if (url.pathname.startsWith('/d/') || url.pathname.startsWith('/md/') || url.pathname.startsWith('/doc/')) {
      return relay.fetch(request, local, ctx);
    }
    if (url.pathname === '/__local/fault' && request.method === 'POST') {
      const { kind, times } = await request.json();
      if (!['poll', 'upload', 'build', 'slow-upload', 'ingest-response', 'lookup-missing', 'lookup-old-relay', 'finish-response', 'reader-skip-before-save', 'reader-skip-after-save'].includes(kind)) return json({ error: 'bad_fault' }, 400);
      faults.set(kind, Math.max(1, Number(times) || 1)); return json({ ok: true });
    }
    if (url.pathname === '/__local/claim' && request.method === 'POST') {
      const { code } = await request.json();
      // Each local confirmation represents its own valid synthetic entry. Sharing
      // one contact across demos would correctly conflict with exact ownership.
      const contact = 'web-local' + String(code || '').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 11);
      return worker.fetch(new Request(new URL('/join/api/claim', url), { method: 'POST', headers: { 'content-type': 'application/json', 'x-claim-key': 'local-fixture-only' }, body: JSON.stringify({ code, contact, channel: 'local' }) }), local);
    }
    if (['/__local/file', '/__local/files'].includes(url.pathname)) {
      if (request.headers.get('x-reader-key') !== 'local-fixture-only') return json({ error: 'forbidden' }, 403);
      const draft = url.searchParams.get('draft');
      if (!/^[a-f0-9]{16}$/.test(draft || '')) return json({ error: 'bad_draft' }, 400);
      if (url.pathname === '/__local/file') return json({ text: await env.DRAFT.get(env.DRAFT.idFromName(draft)).localRawFile(url.searchParams.get('iid')) });
      const listed = await env.FILES.list({ prefix: `drafts/${draft}/` });
      return json({ objects: listed.objects.map(({ key }) => key) });
    }
    if (url.pathname === '/__local/crawl') {
      const kind = url.searchParams.get('kind') === 'new' ? 'new' : 'live';
      return json(await env.RL.get(`local:crawl:fixture-crawl-${kind}`, 'json'));
    }
    if (url.pathname === '/__local/agent') {
      if (request.headers.get('x-reader-key') !== 'local-fixture-only') return json({ error: 'forbidden' }, 403);
      const handle = url.searchParams.get('handle');
      return json({ ingestCount: Number(await env.RL.get(`local:ingest-count:${handle}`)) || 0 });
    }
    if (url.pathname.startsWith('/api/code/')) return json({ node: 'local-demo', name: 'Local event', name_cn: '本地示例活动' });
    if (url.pathname === '/api/optin') return json({ phone: '+15550100000', body: url.searchParams.get('code') ? `Local verification ${url.searchParams.get('code')}` : 'Local preview message' });
    if (/^\/join\/api\/draft\/[a-f0-9]{16}$/.test(url.pathname) && request.method === 'GET' && consumeFault('poll')) return json({ error: 'local_temporary_failure', message: '本地模拟的一次连接中断' }, 503);
    if (url.pathname.endsWith('/file') && request.method === 'PUT' && consumeFault('upload')) {
      // Fail at the storage boundary after reading the upload, so the real Draft records the failed attempt.
      local.FILES.put = async (_key, body) => {
        await body.pipeTo(new WritableStream());
        throw new Error('Local fixture: object write failed');
      };
    }
    const response = await worker.fetch(request, local, ctx);
    return response;
  }
};
