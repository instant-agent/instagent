#!/usr/bin/env node
/**
 * Pre-warm Redis cache for all expandable bullet/role items.
 * Calls the bio-proxy worker /ask endpoint for each ticker,
 * which triggers: API call → Redis write → return JSON.
 *
 * Usage: node prewarm.mjs [--dry-run]
 */

const API_URL = 'https://bio-proxy.luckily-app.workers.dev/ask';
// Cache writes need the worker's CACHE_ADMIN_KEY (visitors can only read).
import { readFileSync as _readKey } from 'fs';
import { homedir as _home } from 'os';
const CACHE_ADMIN_KEY = process.env.CACHE_ADMIN_KEY ||
  (() => { try { return _readKey(_home() + '/.andbot/cache-admin-key', 'utf8').trim(); } catch { return ''; } })();

// All data-expand tickers from index.html
const TICKERS = [
  // Main bullets
  'Creator Ramp',
  'Industry Pros',
  'Seed MVP',
  'Dense Context',
  'Multimodal Sense',
  'Integrated Works',
  'Personalized LLM',
  'Toxic Alignment',
  'Human Taste',
  'Cost-Performance',
  'Code Splash',
  'Sharpen GTM',
  'Top-Down Pitch',
  'Kind Funnel',
  'Characterized Channel',
  // Role expansions
  'MYZY.AI',
  'Alibaba Group — Intelligent Connectivity',
  'Alibaba Cloud',
  'FinxOS',
  'Wallstreetcn.com',
  '21st Century Business Herald',
  'Education',
  // Side hustles
  'Go-Viral Research',
  'Go-Global Studies',
  'C9 Hackathon',
  'Solo Accelerator',
  'AI Messaging',
];

// Must match the KNOWLEDGE_BASE in index.html exactly
// We read it from index.html to stay in sync
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf-8');

// Extract KNOWLEDGE_BASE from the HTML
const kbStart = html.indexOf("const KNOWLEDGE_BASE = `");
const kbContentStart = kbStart + "const KNOWLEDGE_BASE = `".length;
// Find the closing backtick + semicolon
let depth = 0;
let kbEnd = kbContentStart;
while (kbEnd < html.length) {
  if (html[kbEnd] === '`' && html[kbEnd - 1] !== '\\') break;
  kbEnd++;
}
const KNOWLEDGE_BASE = html.slice(kbContentStart, kbEnd);

function buildExpandPrompt(ticker) {
  return {
    role: 'system',
    content: `You are Yi Peng's resume assistant embedded in his interactive bio page.

TASK: The user clicked "${ticker}". Give the full story behind this item.

STYLE:
- Third person ("Yi Peng..."). Direct, no filler.
- Reply in Chinese if the user writes Chinese.
- Bold **key terms, numbers, names** for scannability.
- Use a two-level bullet structure when there are multiple facets:
  1. Top-level point (the what)
     (a) Supporting detail or metric (the how/result)
     (b) Additional context if relevant
- Open with 1-2 sentences of direct context, then the bullet structure, then a closing line with the outcome or significance.
- Aim for 200-300 words. Be thorough — the user clicked because they want real detail.
- Only state facts from the reference material. Never fabricate.
- If no detail found, say "No additional detail available for this item."

REFERENCE MATERIAL:
"""
${KNOWLEDGE_BASE}
"""`
  };
}

const dryRun = process.argv.includes('--dry-run');

async function prewarmOne(ticker) {
  const sysMsg = buildExpandPrompt(ticker);
  const userMsg = { role: 'user', content: 'Expand on: ' + ticker + '. Give more detail about what Yi Peng did, the outcomes, and context.' };
  const payload = {
    messages: [sysMsg, userMsg],
    max_tokens: 800,
    cache_key: ticker,
  };

  if (dryRun) {
    console.log(`[DRY RUN] Would call API for: ${ticker} (cache_key: ${ticker.toLowerCase().replace(/\s+/g, '-')})`);
    return;
  }

  const start = Date.now();
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-key': CACHE_ADMIN_KEY },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);

  if (json.cached) {
    console.log(`  ✓ [${elapsed}s] ${ticker} — already cached`);
  } else if (json.text) {
    const preview = json.text.slice(0, 80).replace(/\n/g, ' ');
    console.log(`  ✓ [${elapsed}s] ${ticker} — generated & cached (${json.text.length} chars): ${preview}...`);
  } else {
    console.log(`  ✗ [${elapsed}s] ${ticker} — ERROR:`, JSON.stringify(json));
  }
}

async function main() {
  console.log(`\nPre-warming ${TICKERS.length} expand responses...\n`);

  let cached = 0, generated = 0, failed = 0;

  for (const ticker of TICKERS) {
    try {
      await prewarmOne(ticker);
      // Small delay between calls to avoid rate limiting
      if (!dryRun) await new Promise(r => setTimeout(r, 500));
    } catch (e) {
      console.log(`  ✗ ${ticker} — FETCH ERROR: ${e.message}`);
      failed++;
    }
  }

  if (!dryRun) console.log(`\nDone. ${TICKERS.length} tickers processed.`);
}

main();
