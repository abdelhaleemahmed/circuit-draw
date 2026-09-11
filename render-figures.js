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
 * Usage:
 *   node render-figures.js --registry <path/to/circuits.js> --out <dir> [--only <id>]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const CURRENT_COLOR = '#d97706'; // amber — current-value labels, distinct from the blue resistor

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : def;
}

(async () => {
  const registry = arg('registry');
  const outDir = arg('out');
  const only = arg('only', null);
  if (!registry || !outDir) {
    console.error('usage: node render-figures.js --registry <circuits.js> --out <dir> [--only <id>]');
    process.exit(2);
  }
  const here = __dirname;
  const jsFiles = ['circuit-draw.js', 'circuit-router.js', 'circuit-nets.js', 'circuit-solve.js']
    .map(f => path.join(here, 'js', f));
  const embedCss = path.join(here, 'css', 'embed.css');
  for (const f of [...jsFiles, embedCss, path.resolve(registry)]) {
    if (!fs.existsSync(f)) { console.error('missing:', f); process.exit(2); }
  }
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<!doctype html><html><head></head><body></body></html>');
  await page.addStyleTag({ path: embedCss });
  for (const f of jsFiles) await page.addScriptTag({ path: f });
  await page.addScriptTag({ path: path.resolve(registry) });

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
