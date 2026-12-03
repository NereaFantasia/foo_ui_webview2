#!/usr/bin/env node
// Generate src/window/OnboardingPage.inl from the onboarding page sources.
//   node scripts/gen_onboarding_page.mjs --write
//   node scripts/gen_onboarding_page.mjs --check   # drift gate (exit 3 on mismatch)
// __FB_LANG__ stays in the output: the host replaces it at run time with the UI language.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(REPO, 'src/window/onboarding');
const OUT_INL = path.join(REPO, 'src/window/OnboardingPage.inl');
const EXIT_OK = 0;
const EXIT_ERR = 1;
const EXIT_DRIFT = 3;
const DELIMITER = 'OBHTML';
// MSVC limits the length of a single string literal; adjacent literals are concatenated.
const CHUNK_SIZE = 6000;

const read = (name) => fs.readFileSync(path.join(SRC_DIR, name), 'utf8');

function buildPageHtml() {
  return read('onboarding.html')
    .replace('__FB_ONBOARDING_CSS__', () => read('onboarding.css').trimEnd())
    .replace('__FB_ONBOARDING_JS__', () => read('onboarding.js').trimEnd());
}

function toChunks(text) {
  const chunks = [];
  for (let i = 0; i < text.length;) {
    let end = Math.min(i + CHUNK_SIZE, text.length);
    // Keep a surrogate pair inside one literal.
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end -= 1;
    chunks.push(text.slice(i, end));
    i = end;
  }
  return chunks;
}

function toInl(pageHtml) {
  const body = toChunks(pageHtml).map((c) => `LR"${DELIMITER}(${c})${DELIMITER}"`).join('\n        ');
  return `// AUTO-GENERATED — do not edit.
// Source: src/window/onboarding/{onboarding.html,onboarding.css,onboarding.js}
// Regenerate: node scripts/gen_onboarding_page.mjs --write
// Drift gate: node scripts/gen_onboarding_page.mjs --check
#pragma once
inline std::wstring BuildOnboardingHtmlFromSources() {
    return ${body};
}
`;
}

function main() {
  const args = new Set(process.argv.slice(2));
  if (!args.has('--write') && !args.has('--check')) {
    console.log('Usage: node scripts/gen_onboarding_page.mjs --write|--check');
    process.exit(args.has('--help') ? EXIT_OK : EXIT_ERR);
  }
  const page = buildPageHtml();
  for (const placeholder of ['__FB_ONBOARDING_CSS__', '__FB_ONBOARDING_JS__']) {
    if (page.includes(placeholder)) {
      console.error(`generated page still contains ${placeholder}`);
      process.exit(EXIT_ERR);
    }
  }
  if (page.split('__FB_LANG__').length !== 2) {
    console.error('onboarding.html must contain __FB_LANG__ exactly once');
    process.exit(EXIT_ERR);
  }
  if (page.includes(`)${DELIMITER}"`)) {
    console.error(`page sources contain the raw string terminator )${DELIMITER}"`);
    process.exit(EXIT_ERR);
  }
  const next = toInl(page);
  if (args.has('--check')) {
    const cur = fs.existsSync(OUT_INL) ? fs.readFileSync(OUT_INL, 'utf8') : null;
    if (cur !== next) {
      console.error('[drift] OnboardingPage.inl is out of date; run --write');
      process.exit(EXIT_DRIFT);
    }
    console.log('[ok] OnboardingPage.inl up to date');
    process.exit(EXIT_OK);
  }
  fs.writeFileSync(OUT_INL, next, 'utf8');
  console.log('[write]', path.relative(REPO, OUT_INL), `(${next.length} bytes)`);
}

main();
