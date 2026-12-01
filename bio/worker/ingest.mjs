#!/usr/bin/env node
/**
 * Chunk MD source files by headings → embed via Workers AI → upload to Vectorize.
 *
 * Usage:
 *   node ingest.mjs                # full ingest
 *   node ingest.mjs --dry-run      # summarize chunks without uploading
 */
import { readFileSync } from 'fs';
import { join, basename } from 'path';
import { generateFileTexts, listSourceFiles } from './scripts/file-texts.mjs';

const SOURCES_DIR = join(import.meta.dirname, '..', 'sources');
const ACCOUNT_ID = '9703892dd87aa43afd6c5ee96cf21c44';
// Must match the [[vectorize]] index_name in wrangler.toml.
// The old 768-dim `bio-chunks` (bge-base) index is kept for rollback only.
const INDEX_NAME = 'bio-chunks-qwen';

// Encode non-ASCII chars to \\uXXXX so workerd's Rust layer never slices
// multi-byte UTF-8 strings at byte boundaries (avoids str-slice panic).
function asciiSafe(s) {
  return s.replace(/[^\x20-\x7E\n\r\t]/g, (ch) => {
    const code = ch.codePointAt(0);
    return code > 0xffff
      ? `\\u{${code.toString(16)}}`
      : `\\u${code.toString(16).padStart(4, '0')}`;
  });
}

// Workers AI embedding endpoint (qwen3-embedding-0.6b → 1024 dimensions,
// multilingual, 8192-token context). Must match EMBED_MODEL in src/index.ts.
const EMBED_URL = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/ai/run/@cf/qwen/qwen3-embedding-0.6b`;
// Vectorize upsert endpoint
const VECTORIZE_URL = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/vectorize/v2/indexes/${INDEX_NAME}/upsert`;

// Read CF API token from env
const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN || process.env.CF_API_TOKEN;
if (!CF_TOKEN && !process.argv.includes('--dry-run')) {
  console.error('Set CLOUDFLARE_API_TOKEN or CF_API_TOKEN env var');
  process.exit(1);
}

// =============================================
// 1. Chunk MD files by ## headings
// =============================================
function chunkMdFile(filePath) {
  const content = readFileSync(filePath, 'utf8');
  const fileName = basename(filePath, '.md');
  const lines = content.split('\n');

  // Extract top-level metadata from first lines
  let fileTitle = '';
  let fileCompany = '';
  let fileProject = '';

  // Parse the H1 title (# Title)
  const h1Match = content.match(/^# (.+)/m);
  if (h1Match) fileTitle = h1Match[1].trim();

  // Parse the > blockquote for company/period
  const bqMatch = content.match(/^> (.+)/m);
  if (bqMatch) fileCompany = bqMatch[1].trim();

  // Derive project tag from filename
  const parts = fileName.split('-');
  if (parts.length >= 3) {
    fileProject = parts.slice(2).join('-');
  }

  // Extract file-level links from ## Sources section
  const fileLevelLinks = [];
  {
    let inSources = false;
    const sourceLines = [];
    for (const line of lines) {
      if (/^## Sources/.test(line)) { inSources = true; continue; }
      if (inSources && /^## /.test(line)) break;
      if (inSources) sourceLines.push(line);
    }
    const mdLinkRe = /- \[([^\]]+)\]\(([^)]+)\)/g;
    let m;
    const sourceBlock = sourceLines.join('\n');
    while ((m = mdLinkRe.exec(sourceBlock)) !== null) {
      fileLevelLinks.push(`[${m[1]}](${m[2]})`);
    }
  }

  // Split on ## headings (H2) — each ## becomes its own chunk.
  // H3 sub-headings stay within the parent ## chunk.
  // No character-count-based merging — respect heading structure as-is.
  const sections = [];
  let currentHeading = fileTitle || fileName;
  let currentLines = [];

  for (const line of lines) {
    if (/^## /.test(line)) {
      // Flush previous section
      if (currentLines.length > 0) {
        const text = currentLines.join('\n').trim();
        if (text.length > 20) {
          sections.push({ heading: currentHeading, text });
        }
      }
      currentHeading = line.replace(/^##\s*/, '').trim();
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  // Flush last section
  if (currentLines.length > 0) {
    const text = currentLines.join('\n').trim();
    if (text.length > 20) {
      sections.push({ heading: currentHeading, text });
    }
  }

  // Build final chunk objects with metadata — one per ## section, no merging
  return sections.map((chunk, i) => {
    // Detect inline markdown links within this chunk's text
    const inlineLinks = [];
    const inlineLinkRe = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g;
    let im;
    while ((im = inlineLinkRe.exec(chunk.text)) !== null) {
      inlineLinks.push(`[${im[1]}](${im[2]})`);
    }

    // Chunk links = inline links from this section + file-level Sources links (deduped)
    const linkSet = new Set([...inlineLinks, ...fileLevelLinks]);
    const links = [...linkSet].join(' || ');

    return {
      id: `${fileName}--${i}`,
      text: `[${fileTitle}] ${chunk.heading}\n${chunk.text}`,
      metadata: {
        file: fileName,
        title: fileTitle,
        company: fileCompany,
        project: fileProject,
        section: chunk.heading,
        ...(links ? { links } : {}),
      },
    };
  });
}

// =============================================
// 2. Embed texts via Workers AI
// =============================================
async function embedTexts(texts) {
  const res = await fetch(EMBED_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CF_TOKEN}`,
      'Content-Type': 'application/json',
    },
    // `documents` = passage side; the worker embeds questions as `queries`,
    // which prepends Qwen's retrieval instruction.
    body: JSON.stringify({ documents: texts }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Embedding failed: ${res.status} ${err}`);
  }
  const json = await res.json();
  return json.result.data; // array of float arrays
}

// =============================================
// 3. Upsert to Vectorize
// =============================================
async function upsertVectors(vectors) {
  // Vectorize expects NDJSON format
  const ndjson = vectors.map(v => JSON.stringify({
    id: v.id,
    values: v.values,
    metadata: v.metadata,
  })).join('\n');

  const res = await fetch(VECTORIZE_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CF_TOKEN}`,
      'Content-Type': 'application/x-ndjson',
    },
    body: ndjson,
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Upsert failed: ${res.status} ${err}`);
  }
  return res.json();
}

// =============================================
// Main
// =============================================
const dryRun = process.argv.includes('--dry-run');

// Read all MD files
const mdFiles = listSourceFiles(SOURCES_DIR);

console.log(`Found ${mdFiles.length} MD files in ${SOURCES_DIR}\n`);

// Chunk all files
const allChunks = [];
for (const f of mdFiles) {
  const chunks = chunkMdFile(f);
  console.log(`  ${basename(f)}: ${chunks.length} chunks`);
  allChunks.push(...chunks);
}

console.log(`\nTotal chunks: ${allChunks.length}`);

// =============================================
// Generate src/file-texts.ts for keyword search
// =============================================
generateFileTexts({ sourcesDirectory: SOURCES_DIR, outputPath: join(import.meta.dirname, 'src', 'file-texts.ts') });
console.log(`\nGenerated src/file-texts.ts (${mdFiles.length} files)\n`);

if (dryRun) {
  console.log(`\nDry run complete: ${mdFiles.length} files, ${allChunks.length} chunks. No source text logged or uploaded.`);
  process.exit(0);
}

// Embed in batches of 20 (qwen3-embedding limit: 32 texts per call)
const BATCH = 20;
const vectors = [];

for (let i = 0; i < allChunks.length; i += BATCH) {
  const batch = allChunks.slice(i, i + BATCH);
  const texts = batch.map(c => c.text);
  console.log(`\nEmbedding batch ${Math.floor(i / BATCH) + 1}/${Math.ceil(allChunks.length / BATCH)} (${texts.length} texts)...`);

  const embeddings = await embedTexts(texts);

  for (let j = 0; j < batch.length; j++) {
    // ASCII-encode text so workerd Rust layer never hits multi-byte
    // char boundaries when deserializing Vectorize metadata.
    let safeText = asciiSafe(batch[j].text);
    // Vectorize metadata limit is 10240 bytes; reserve ~1200 for other fields.
    const MAX_META_TEXT = 8500;
    if (safeText.length > MAX_META_TEXT) {
      safeText = safeText.slice(0, MAX_META_TEXT) + '...';
    }
    // ASCII-encode ALL string metadata to avoid workerd Rust str-slice panic
    const rawMeta = batch[j].metadata;
    const safeMeta = {};
    for (const [k, v] of Object.entries(rawMeta)) {
      safeMeta[k] = typeof v === 'string' ? asciiSafe(v) : v;
    }
    safeMeta.text = safeText;
    vectors.push({
      id: batch[j].id,
      values: embeddings[j],
      metadata: safeMeta,
    });
  }
}

console.log(`\nUploading ${vectors.length} vectors to Vectorize...`);
const result = await upsertVectors(vectors);
console.log('Upsert result:', JSON.stringify(result, null, 2));
console.log('\nDone!');
