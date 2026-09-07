/**
 * test-visual-node.js — golden-SVG visual-regression tests (O10)
 * Renders the fixtures in test/visual-fixtures.js in a headless browser and compares each
 * serialized SVG against a committed golden in test/golden/. A mismatch flags an
 * unintended rendering change; run with --update to re-bless the goldens after an
 * intentional change.
 *
 *   node test/test-visual-node.js            # check against goldens
 *   node test/test-visual-node.js --update   # regenerate goldens
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const TEST_DIR = __dirname;
const GOLDEN_DIR = path.join(TEST_DIR, 'golden');
const UPDATE = process.argv.includes('--update');

const norm = (s) => String(s).replace(/\r\n/g, '\n');

function firstDiff(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : n;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const url = 'file:///' + path.join(TEST_DIR, 'fixtures.html').replace(/\\/g, '/');
  await page.goto(url);
  const rendered = await page.evaluate(() => window.renderAllFixtures());
  await browser.close();
  for (const k of Object.keys(rendered)) rendered[k] = norm(rendered[k]);  // eol-agnostic

  if (!fs.existsSync(GOLDEN_DIR)) fs.mkdirSync(GOLDEN_DIR, { recursive: true });

  let passed = 0, failed = 0;
  const names = Object.keys(rendered);
  console.log(`\n\x1b[1mVisual regression: ${names.length} fixtures\x1b[0m`);

  for (const name of names) {
    const got = rendered[name];
    const gfile = path.join(GOLDEN_DIR, name + '.svg');

    if (got.startsWith('ERROR:') || got === 'NO_SVG') {
      failed++; console.log(`  \x1b[31m✗\x1b[0m ${name}: fixture did not render (${got.slice(0, 60)})`);
      continue;
    }
    if (UPDATE) {
      fs.writeFileSync(gfile, got, 'utf8');
      passed++; console.log(`  \x1b[33m⟳\x1b[0m ${name}: golden written (${got.length} bytes)`);
      continue;
    }
    if (!fs.existsSync(gfile)) {
      failed++; console.log(`  \x1b[31m✗\x1b[0m ${name}: no golden (run with --update)`);
      continue;
    }
    const want = norm(fs.readFileSync(gfile, 'utf8'));
    if (got === want) {
      passed++; console.log(`  \x1b[32m✓\x1b[0m ${name}`);
    } else {
      failed++;
      const at = firstDiff(got, want);
      console.log(`  \x1b[31m✗\x1b[0m ${name}: SVG changed at char ${at}`);
      console.log(`      got:  …${got.slice(Math.max(0, at - 20), at + 40)}…`);
      console.log(`      want: …${want.slice(Math.max(0, at - 20), at + 40)}…`);
    }
  }

  console.log('\n' + '═'.repeat(55));
  if (UPDATE) { console.log(`\x1b[33m  ${passed} goldens written\x1b[0m`); process.exit(0); }
  if (failed === 0) console.log(`\x1b[32m  ALL ${passed} GOLDENS MATCH\x1b[0m`);
  else { console.log(`\x1b[31m  ${failed} FAILED, ${passed} passed\x1b[0m`); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
