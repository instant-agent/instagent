#!/usr/bin/env node
/**
 * Parse translation-zh.md → build zhData JSON → upsert into D1 (bio-logs).
 *
 * Usage:
 *   CF_API_TOKEN="xxx" node ingest-zh.mjs           # push to D1
 *   node ingest-zh.mjs --dry-run                    # preview JSON only
 */
import { readFileSync } from 'fs';
import { join } from 'path';

const MD_PATH = join(import.meta.dirname, '..', 'translation-zh.md');
const ACCOUNT_ID = '9703892dd87aa43afd6c5ee96cf21c44';
const DB_ID = '8c9a4589-dde1-4181-9502-87889921e0bf';

const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN || process.env.CF_API_TOKEN;
const dryRun = process.argv.includes('--dry-run');
const useWrangler = process.argv.includes('--wrangler') || !CF_TOKEN;

if (!CF_TOKEN && !dryRun && !useWrangler) {
  console.error('Set CLOUDFLARE_API_TOKEN or CF_API_TOKEN env var (or use --wrangler)');
  process.exit(1);
}

// =============================================
// 1. Parse translation-zh.md into zhData
// =============================================
function parseMd(content) {
  const lines = content.split('\n');
  const zhData = {
    title: '',
    subtitle: '',
    sections: [],
    subHeaders: [],
    langBtnLabel: '',
    dlBtnLabel: '',
    amaFabText: '',
    amaTitle: '',
    amaEmpty: '',
    amaPlaceholder: '',
    bullets: {},
    roles: {},
  };

  let currentSection = ''; // tracks ## heading
  let currentBulletKey = ''; // tracks ### heading (bullet/role name)
  let currentBullet = {};
  let currentRole = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === '---') continue;

    // ## section headers
    if (trimmed.startsWith('## ')) {
      // Flush any pending bullet or role
      flushBullet();
      flushRole();
      currentSection = trimmed.slice(3).trim();
      continue;
    }

    // ### item headers (bullets or roles)
    if (trimmed.startsWith('### ')) {
      flushBullet();
      flushRole();
      currentBulletKey = trimmed.slice(4).trim();
      currentBullet = {};
      currentRole = {};
      continue;
    }

    // Key-value parsing
    const kvMatch = trimmed.match(/^(\w[\w\d]*)\s*:\s*(.*)$/);
    if (!kvMatch) {
      // Handle sub-header bullet items (- xxx)
      if (currentSection === '子标题' && trimmed.startsWith('- ')) {
        zhData.subHeaders.push(trimmed.slice(2).trim());
      }
      continue;
    }

    const [, key, value] = kvMatch;

    if (currentSection === '页面标题') {
      if (key === 'title') zhData.title = value;
      else if (key === 'subtitle') zhData.subtitle = value;
    } else if (currentSection === '板块标题') {
      // Section N h2 / Section N quote
      const secMatch = key.match(/^Section\s+(\d+)$/);
      if (!secMatch) {
        // Handle "Section 1 h2" and "Section 1 quote" format
        // These have spaces in key so won't match kvMatch — handle below
      }
    } else if (currentSection === 'UI 元素') {
      if (key === 'langBtnLabel') zhData.langBtnLabel = value;
      else if (key === 'dlBtnLabel') zhData.dlBtnLabel = value;
      else if (key === 'amaFabText') zhData.amaFabText = value;
      else if (key === 'amaTitle') zhData.amaTitle = value;
      else if (key === 'amaEmpty') zhData.amaEmpty = value;
      else if (key === 'amaPlaceholder') zhData.amaPlaceholder = value;
    } else if (currentSection === '项目条目') {
      if (key === 'ticker') currentBullet.ticker = value;
      else if (key === 'desc') currentBullet.desc = value;
      else if (key === 'data') currentBullet.data = value;
    } else if (currentSection === '工作经历') {
      if (key === 'org') currentRole.org = value;
      else if (key === 'dates') currentRole.dates = value;
      else if (key === 'title') currentRole.title = value;
      else if (key === 'detail') currentRole.detail = value;
      else if (key === 'edu1') currentRole.edu1 = value;
      else if (key === 'edu2') currentRole.edu2 = value;
    }
  }

  // Flush last pending items
  flushBullet();
  flushRole();

  // Now parse sections (the "Section N h2/quote" lines need special handling
  // because they have spaces in key names)
  parseSections(content, zhData);

  return zhData;

  function flushBullet() {
    if (currentBulletKey && currentBullet.ticker != null && currentSection === '项目条目') {
      const entry = { ticker: currentBullet.ticker, desc: '— ' + (currentBullet.desc || '') };
      if (currentBullet.data) entry.data = currentBullet.data;
      zhData.bullets[currentBulletKey] = entry;
      currentBullet = {};
    }
  }

  function flushRole() {
    if (currentBulletKey && currentSection === '工作经历') {
      if (currentRole.edu1) {
        // Education entry
        zhData.roles[currentBulletKey] = {
          org: currentRole.org || '教育',
          edu: [currentRole.edu1, currentRole.edu2].filter(Boolean),
        };
      } else if (currentRole.org) {
        const entry = {
          org: currentRole.org,
          dates: currentRole.dates || '',
          title: currentRole.title || '',
          detail: currentRole.detail || '',
        };
        zhData.roles[currentBulletKey] = entry;
      }
      currentRole = {};
    }
  }
}

function parseSections(content, zhData) {
  // Match "Section N h2: xxx" and "Section N quote: xxx" lines
  const sectionMap = {};
  for (const line of content.split('\n')) {
    const h2Match = line.match(/^Section\s+(\d+)\s+h2:\s*(.+)$/);
    if (h2Match) {
      const idx = parseInt(h2Match[1]) - 1;
      if (!sectionMap[idx]) sectionMap[idx] = {};
      // Convert [tag] to <span class="tag">tag</span>
      let h2Text = h2Match[2].trim();
      h2Text = h2Text.replace(/\[([^\]]+)\]/g, '<span class="tag">$1</span>');
      sectionMap[idx].h2 = h2Text;
    }
    const quoteMatch = line.match(/^Section\s+(\d+)\s+quote:\s*(.+)$/);
    if (quoteMatch) {
      const idx = parseInt(quoteMatch[1]) - 1;
      if (!sectionMap[idx]) sectionMap[idx] = {};
      sectionMap[idx].quote = quoteMatch[2].trim();
    }
  }

  // Build sections array in order
  const maxIdx = Math.max(...Object.keys(sectionMap).map(Number), -1);
  for (let i = 0; i <= maxIdx; i++) {
    const sec = sectionMap[i] || {};
    const entry = { h2: sec.h2 || '' };
    if (sec.quote) entry.quote = sec.quote;
    zhData.sections.push(entry);
  }
}

// =============================================
// 2. Transform to match index.html zhData format
// =============================================
function transformForHtml(zhData) {
  // Add HTML formatting that matches what index.html expects
  // Roles: add <span class="role-acting"> for 兼任 titles
  for (const [key, role] of Object.entries(zhData.roles)) {
    if (role.title && role.title.includes('兼任')) {
      const parts = role.title.split(/\s*·\s*兼任[：:]\s*/);
      if (parts.length === 2) {
        role.title = parts[0] + ' <span class="role-acting">· 兼任：' + parts[1] + '</span>';
      }
    }
  }

  // AMA title: add hint span
  if (zhData.amaTitle && zhData.amaTitle.includes('·')) {
    const parts = zhData.amaTitle.split(/\s*·\s*/);
    if (parts.length === 2) {
      zhData.amaTitle = parts[0] + ' <span class="ama-hint">· ' + parts[1] + '</span>';
    }
  }

  return zhData;
}

// =============================================
// 3. Write to D1
// =============================================
async function writeToD1(zhData) {
  const D1_API = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DB_ID}/query`;

  // Create table if not exists
  await fetch(D1_API, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CF_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sql: `CREATE TABLE IF NOT EXISTS zhdata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT DEFAULT (datetime('now'))
      )`,
    }),
  });

  // Upsert the zhData JSON
  const jsonStr = JSON.stringify(zhData);
  const res = await fetch(D1_API, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CF_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sql: `INSERT OR REPLACE INTO zhdata (key, value, updated_at) VALUES (?, ?, datetime('now'))`,
      params: ['zhdata', jsonStr],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`D1 write failed: ${res.status} ${err}`);
  }

  const result = await res.json();
  if (!result.success) {
    throw new Error(`D1 error: ${JSON.stringify(result.errors)}`);
  }

  return result;
}

// =============================================
// 4. Write via wrangler CLI (uses OAuth, no API token needed)
// =============================================
async function writeViaWrangler(zhData) {
  const { execSync } = await import('child_process');
  const { writeFileSync, unlinkSync } = await import('fs');
  const { join } = await import('path');

  const jsonStr = JSON.stringify(zhData);
  const escaped = jsonStr.replace(/'/g, "''");
  const sql = `INSERT OR REPLACE INTO zhdata (key, value, updated_at) VALUES ('zhdata', '${escaped}', datetime('now'))`;
  const tmpFile = join(import.meta.dirname, '.zhdata_insert.sql');
  writeFileSync(tmpFile, sql);

  try {
    // Create table
    execSync(`npx wrangler@3.114.17 d1 execute bio-logs --command "CREATE TABLE IF NOT EXISTS zhdata (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT DEFAULT (datetime('now')))" --remote`, { stdio: 'inherit' });
    // Insert data
    execSync(`npx wrangler@3.114.17 d1 execute bio-logs --file ${tmpFile} --remote`, { stdio: 'inherit' });
  } finally {
    try { unlinkSync(tmpFile); } catch {}
  }
}

// =============================================
// Main
// =============================================
console.log(`Reading ${MD_PATH}...`);
const mdContent = readFileSync(MD_PATH, 'utf8');
let zhData = parseMd(mdContent);
zhData = transformForHtml(zhData);

console.log(`\nParsed zhData:`);
console.log(`  title: ${zhData.title}`);
console.log(`  sections: ${zhData.sections.length}`);
console.log(`  subHeaders: ${zhData.subHeaders.length}`);
console.log(`  bullets: ${Object.keys(zhData.bullets).length}`);
console.log(`  roles: ${Object.keys(zhData.roles).length}`);

if (dryRun) {
  console.log('\n--- DRY RUN: JSON preview ---\n');
  console.log(JSON.stringify(zhData, null, 2));
  process.exit(0);
}

if (useWrangler) {
  console.log('\nWriting to D1 via wrangler...');
  await writeViaWrangler(zhData);
} else {
  console.log('\nWriting to D1 via API...');
  const result = await writeToD1(zhData);
  console.log('D1 result:', JSON.stringify(result, null, 2));
}
console.log('\nDone! zhData is now in D1.');
