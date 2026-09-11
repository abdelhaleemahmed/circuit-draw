#!/usr/bin/env node
/**
 * render-figures.js — batch-render circuit-draw circuits to standalone SVG.
 * ---------------------------------------------------------------------------
 * Reads a registry file that defines `window.CIRCUITS` (the same circuits.js a
 * hub uses for its "live editor" links) and writes one self-contained SVG per
 * entry into an output directory. Headless (Playwright) — no manual browser, no
 * writer server. Each SVG has:
 *   • CSS-var colours BAKED to real values, so the file renders standalone
 *     (an unbaked var(--text) would compute to stroke:none = invisible wires),
 *   • current-value labels drawn amber and repositioned per the entry's optional
 *     `figureLabels` hints (keyed by the SVG's data-label-id), so nothing
 *     overlaps.
 *
 * Registry entry shape (extra fields beyond what the live editor needs):
 *   window.CIRCUITS['<id>'] = {
 *     title, book,
 *     config: { ...drawCircuit config... },          // required
 *     figureFile: 'sim-foo.svg',                      // optional; default 'sim-<id>.svg'
 *     figureLabels: {                                 // optional label nudges
 *       'v:bat': { x: 60, y: 40 },                    // by data-label-id
 *       'v:R1':  { x: 200, y: 100, anchor: 'middle' },
 *     },
 *   };
 *
 * This file lives in THREE places (kept identical): the circuit-draw repo root
 * (its home, with Playwright installed) and each hub's scripts/ dir. It finds
 * the library files under `--lib` in either layout — the repo's `js/` + `css/`
 * subdirs, or a hub's flat vendored `vendor/circuit-draw/`.
 *
 * Usage:
 *   # from the circuit-draw repo (lib + playwright are local):
 *   node render-figures.js --registry <circuits.js> --out <dir> [--only <id>]
 *
 *   # from a hub scripts/ dir (point --lib at the vendored copy; registry
 *   # defaults to <lib>/circuits.js). Playwright must be resolvable — install it
 *   # here (npm i playwright) or set CIRCUIT_DRAW_HOME to the circuit-draw repo:
 *   CIRCUIT_DRAW_HOME=/path/to/circuit-draw \
 *     node scripts/render-figures.js --lib vendor/circuit-draw --out <book>/_static/graphics
 */
'use strict';
const fs = require('fs');
const path = require('path');

const CURRENT_COLOR = '#d97706'; // amber — current-value labels, distinct from the blue resistor

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : def;
}

// Playwright lives with the circuit-draw repo. Resolve it locally, else from a
// CIRCUIT_DRAW_HOME repo, else explain how to get it.
function loadChromium() {
  try { return require('playwright').chromium; } catch (e) { /* fall through */ }
  const home = process.env.CIRCUIT_DRAW_HOME;
  if (home) {
    try { return require(path.join(home, 'node_modules', 'playwright')).chromium; } catch (e) { /* fall through */ }
  }
  console.error(
    'playwright not found. Either run this from the circuit-draw repo (Playwright is\n' +
    'installed there), or `npm i playwright` in this location, or set CIRCUIT_DRAW_HOME\n' +
    'to the circuit-draw repo that has it (e.g. CIRCUIT_DRAW_HOME="D:\\...\\circuit-draw").');
  process.exit(2);
}

// Find a library file under lib, tolerating both layouts:
//   repo:    <lib>/js/<name>   and <lib>/css/<name>
//   vendored:<lib>/<name>            (flat)
function resolveLibFile(lib, name, subdir) {
  const flat = path.join(lib, name);
  if (fs.existsSync(flat)) return flat;
  const nested = path.join(lib, subdir, name);
  if (fs.existsSync(nested)) return nested;
  console.error('missing library file:', name, '(looked in', lib, 'and', path.join(lib, subdir) + ')');
  process.exit(2);
}

(async () => {
  const lib = path.resolve(arg('lib', __dirname));
  const outDir = arg('out');
  const only = arg('only', null);
  let registry = arg('registry');
  if (!registry) {
    const guess = path.join(lib, 'circuits.js');
    if (fs.existsSync(guess)) registry = guess;
  }
  if (!registry || !outDir) {
    console.error('usage: node render-figures.js [--lib <dir>] --registry <circuits.js> --out <dir> [--only <id>]');
    console.error('       (--registry defaults to <lib>/circuits.js when present)');
    process.exit(2);
  }

  const jsFiles = ['circuit-draw.js', 'circuit-router.js', 'circuit-nets.js', 'circuit-solve.js']
    .map(f => resolveLibFile(lib, f, 'js'));
  const embedCss = resolveLibFile(lib, 'embed.css', 'css');
  registry = path.resolve(registry);
  if (!fs.existsSync(registry)) { console.error('missing registry:', registry); process.exit(2); }
  fs.mkdirSync(outDir, { recursive: true });

  const chromium = loadChromium();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<!doctype html><html><head></head><body></body></html>');
  await page.addStyleTag({ path: embedCss });
  for (const f of jsFiles) await page.addScriptTag({ path: f });
  await page.addScriptTag({ path: registry });

  const ids = await page.evaluate(
    (only) => Object.keys(window.CIRCUITS || {}).filter(id => !only || id === only),
    only,
  );
  if (!ids.length) { console.error('no circuits' + (only ? ' matching id ' + only : ' in registry')); await browser.close(); process.exit(1); }

  let count = 0;
  for (const id of ids) {
    const { svg, file } = await page.evaluate(({ id, current }) => {
      const entry = window.CIRCUITS[id];
      const cfg = entry.config;
      const host = document.createElement('div');
      host.className = 'circuit-draw-embed';
      host.id = '__render';
      host.style.setProperty('--accent', current); // amber current labels; wires stay --text
      document.body.innerHTML = '';
      document.body.appendChild(host);
      drawCircuit('__render', Object.assign({}, cfg, { showValues: true }));
      const svgEl = host.querySelector('svg');

      // reposition value labels per entry.figureLabels (keyed by data-label-id)
      const moves = entry.figureLabels || {};
      svgEl.querySelectorAll('text[data-label-id]').forEach(el => {
        const m = moves[el.getAttribute('data-label-id')];
        if (!m) return;
        if (m.x != null) el.setAttribute('x', m.x);
        if (m.y != null) el.setAttribute('y', m.y);
        if (m.anchor) el.setAttribute('text-anchor', m.anchor);
      });

      // bake CSS-var colours -> computed values so the file renders standalone
      const orig = svgEl.querySelectorAll('*');
      const clone = svgEl.cloneNode(true);
      const cl = clone.querySelectorAll('*');
      for (let i = 0; i < orig.length; i++) {
        ['stroke', 'fill'].forEach(p => {
          const a = cl[i].getAttribute(p);
          if (a && a.includes('var(')) {
            const r = getComputedStyle(orig[i])[p];
            if (r) cl[i].setAttribute(p, r);
          }
        });
      }
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const vb = svgEl.getAttribute('viewBox').split(/\s+/);
      clone.setAttribute('width', vb[2]);
      clone.setAttribute('height', vb[3]);
      let out = new XMLSerializer().serializeToString(clone);
      out = out.replace(/__render-/g, id + '-'); // tidy the a11y title/desc ids
      return { svg: out, file: entry.figureFile || ('sim-' + id + '.svg') };
    }, { id, current: CURRENT_COLOR });

    const dest = path.join(outDir, file);
    fs.writeFileSync(dest, svg + '\n', 'utf8');
    console.log('wrote', path.relative(process.cwd(), dest), '(' + svg.length + ' bytes)');
    count++;
  }
  await browser.close();
  console.log('done:', count, 'figure(s)');
})().catch(e => { console.error(e); process.exit(1); });
