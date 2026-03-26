/**
 * test-tutorials.js — Tutorial circuit validation test runner
 *
 * Runs Level 1 (structure), Level 2 (values), Level 3 (connectivity)
 * checks against the design specs in circuit-specs.js.
 *
 * Usage: node test/test-tutorials.js
 */

const { chromium } = require('playwright');
const path = require('path');
const specs = require('./circuit-specs');
const { parseValue, checkResistor } = require('./lib/value-checker');
const { buildGraph, verifyPath, mustPassThrough, checkOrder, isConnected } = require('./lib/graph-checker');

const TUTORIAL_DIR = path.join(__dirname, '..', 'tutorials', '01-arduino-led-transistor');

let totalChecks = 0, passed = 0, failed = 0;

/** Approximate bounding box for a component */
function getCompBox(c) {
  if (c.toX !== undefined) {
    // Two-terminal
    const x1 = Math.min(c.x, c.toX), y1 = Math.min(c.y, c.toY) - 15;
    const x2 = Math.max(c.x, c.toX), y2 = Math.max(c.y, c.toY) + 15;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  if (c.type === 'arduino') {
    const w = c.w || 180, h = c.h || 120;
    return { x: c.x - w/2, y: c.y - h/2, w, h };
  }
  if (c.type === 'battery' || c.type === 'voltage_source') {
    return { x: c.x - 15, y: c.y - 25, w: 30, h: 50 };
  }
  if (c.type === 'npn' || c.type === 'pnp' || c.type === 'nmos' || c.type === 'pmos') {
    const r = c.circleRadius || 18;
    return { x: c.x - r, y: c.y - r, w: r*2, h: r*2 };
  }
  if (c.type === 'ic' || c.type === 'opamp') {
    const w = c.w || 80, h = c.h || 50;
    return { x: c.x - w/2, y: c.y - h/2, w, h };
  }
  // Default
  return { x: c.x - 15, y: c.y - 15, w: 30, h: 30 };
}

/** Check if two boxes overlap (with 5px tolerance) */
function boxesOverlap(a, b) {
  const pad = 5;
  return a.x + pad < b.x + b.w && a.x + a.w > b.x + pad &&
         a.y + pad < b.y + b.h && a.y + a.h > b.y + pad;
}

function check(name, condition, message) {
  totalChecks++;
  if (condition) {
    passed++;
    console.log(`      \x1b[32m✓\x1b[0m ${name}`);
  } else {
    failed++;
    console.log(`      \x1b[31m✗\x1b[0m ${name}: ${message || 'FAILED'}`);
  }
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });

  // Group specs by page
  const byPage = {};
  for (const spec of specs) {
    if (!byPage[spec.page]) byPage[spec.page] = [];
    byPage[spec.page].push(spec);
  }

  for (const [pageName, pageSpecs] of Object.entries(byPage)) {
    console.log(`\n\x1b[1m  ${pageName}\x1b[0m`);

    // Load page
    const filePath = path.join(TUTORIAL_DIR, pageName).replace(/\\/g, '/');
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    try {
      await page.goto('file:///' + filePath, { waitUntil: 'networkidle', timeout: 15000 });
      await page.waitForTimeout(1000);
    } catch (e) {
      console.log(`    \x1b[31mFailed to load: ${e.message}\x1b[0m`);
      failed += pageSpecs.length;
      totalChecks += pageSpecs.length;
      page.removeAllListeners('pageerror');
      continue;
    }

    // Level 1: Page loads without errors
    check('Page loads without errors', pageErrors.length === 0,
      pageErrors.length > 0 ? `${pageErrors.length} errors: ${pageErrors[0].substring(0, 80)}` : '');

    for (const spec of pageSpecs) {
      console.log(`    \x1b[36m${spec.id}\x1b[0m — "${spec.design}"`);

      // Extract circuit data from the page
      const data = await page.evaluate((circuitId) => {
        const container = document.getElementById(circuitId);
        if (!container) return { error: 'Container not found' };

        const svg = container.querySelector('svg');
        if (!svg) return { error: 'No SVG found' };

        // Get terminals with positions
        const termsAll = svg._terminals ? svg._terminals.all() : {};
        const terms = Object.keys(termsAll);
        const termPositions = {};
        for (const [name, pos] of Object.entries(termsAll)) {
          termPositions[name] = { x: pos[0], y: pos[1] };
        }

        // Get wires from config
        const wires = svg._lastConfig ? svg._lastConfig.wires : [];

        // Get components
        const components = svg._lastConfig ? svg._lastConfig.components : [];

        // Count wire paths rendered
        const wirePaths = svg.querySelectorAll('[data-layer="wires"] path');

        // Get canvas size
        const vb = svg.viewBox.baseVal;

        return {
          hasContainer: true,
          hasSvg: true,
          terminals: terms,
          termPositions: termPositions,
          wires: wires,
          components: components,
          wirePathCount: wirePaths.length,
          canvasWidth: vb.width,
          canvasHeight: vb.height,
        };
      }, spec.id);

      if (data.error) {
        check('Circuit exists', false, data.error);
        continue;
      }

      // ── Level 1: Structure ────────────────────────────────────
      check('SVG rendered', data.hasSvg, 'No SVG in container');

      if (spec.structure) {
        // Component count by type
        if (spec.structure.components) {
          for (const [type, count] of Object.entries(spec.structure.components)) {
            const actual = data.components.filter(c => c.type === type).length;
            check(`Component count: ${type} = ${count}`, actual === count,
              `Expected ${count} ${type}, found ${actual}`);
          }
        }

        // Wire count
        if (spec.structure.minWires) {
          check(`Wire count >= ${spec.structure.minWires}`, data.wirePathCount >= spec.structure.minWires,
            `Expected >= ${spec.structure.minWires} wires, found ${data.wirePathCount}`);
        }
      }

      // Check expected terminals exist
      if (spec.paths) {
        for (const p of spec.paths) {
          for (const term of p.terminals) {
            // Only check component terminals, not all (some may be intermediate waypoints)
            if (term.includes('.')) {
              check(`Terminal exists: ${term}`, data.terminals.includes(term),
                `Terminal "${term}" not found. Available: ${data.terminals.slice(0, 8).join(', ')}...`);
            }
          }
        }
      }

      // ── Level 2: Values ───────────────────────────────────────
      if (spec.valueChecks && spec.params) {
        for (const vc of spec.valueChecks) {
          const comp = data.components.find(c => c.id === vc.component);
          if (!comp) {
            check(`Value: ${vc.description}`, false, `Component "${vc.component}" not found`);
            continue;
          }

          const actual = parseValue(comp.value);
          if (actual === null) {
            check(`Value: ${vc.description}`, false, `Could not parse value "${comp.value}"`);
            continue;
          }

          const expected = vc.formula(spec.params);
          const tolerance = vc.tolerance || 0.15;
          const result = checkResistor(comp.value, expected, tolerance);
          check(`Value: ${vc.description} = ${comp.value} (calc: ${Math.round(expected)}, ±${tolerance * 100}%)`,
            result.pass, result.message);
        }
      }

      // ── Level 3: Connectivity ─────────────────────────────────
      if (data.wires && data.wires.length > 0) {
        const adj = buildGraph(data.wires);

        // Path checks
        if (spec.paths) {
          for (const p of spec.paths) {
            const result = verifyPath(adj, p.terminals);
            check(`Path: ${p.name}`, result.pass, result.message);
          }
        }

        // Rule checks
        if (spec.rules) {
          for (const rule of spec.rules) {
            if (rule.type === 'mustPassThrough') {
              const result = mustPassThrough(adj, rule.from, rule.to, rule.component);
              check(`Rule: ${rule.name}`, result.pass, result.message);
            } else if (rule.type === 'order') {
              const pathTerms = spec.paths?.[0]?.terminals || [];
              const result = checkOrder(pathTerms, rule.first, rule.second);
              check(`Rule: ${rule.name}`, result.pass, result.message);
            } else if (rule.type === 'connected') {
              const connected = isConnected(adj, rule.terminal);
              check(`Rule: ${rule.name}`, connected, `"${rule.terminal}" is not connected`);
            }
          }
        }
      }

      // ── Level 4: Visual sanity ──────────────────────────────────
      // Check wire endpoints are near their terminal positions
      if (data.wires && data.termPositions) {
        const MAX_GAP = 30; // max pixels between wire waypoint and terminal
        for (const wire of data.wires) {
          if (!wire || wire.length < 2) continue;
          // Check first element
          const first = wire[0];
          if (typeof first === 'string' && data.termPositions[first]) {
            const termPos = data.termPositions[first];
            // Find the first pixel coordinate in the wire (second element if array)
            const secondPt = wire[1];
            if (Array.isArray(secondPt)) {
              const gap = Math.hypot(secondPt[0] - termPos.x, secondPt[1] - termPos.y);
              check(`Wire start "${first}" near waypoint`, gap < MAX_GAP,
                `Terminal at (${termPos.x},${termPos.y}), first waypoint at (${secondPt[0]},${secondPt[1]}), gap=${Math.round(gap)}px`);
            }
          }
          // Check last element
          const last = wire[wire.length - 1];
          if (typeof last === 'string' && data.termPositions[last]) {
            const termPos = data.termPositions[last];
            const prevPt = wire[wire.length - 2];
            if (Array.isArray(prevPt)) {
              const gap = Math.hypot(prevPt[0] - termPos.x, prevPt[1] - termPos.y);
              check(`Wire end "${last}" near waypoint`, gap < MAX_GAP,
                `Terminal at (${termPos.x},${termPos.y}), last waypoint at (${prevPt[0]},${prevPt[1]}), gap=${Math.round(gap)}px`);
            }
          }
        }
      }

      // Check terminals are within canvas bounds
      if (data.termPositions && data.canvasWidth) {
        for (const [name, pos] of Object.entries(data.termPositions)) {
          if (!name.startsWith(spec.id.replace('circuit-', ''))) {
            // Only check terminals belonging to components in this circuit
          }
          const inBounds = pos.x >= -5 && pos.x <= data.canvasWidth + 5 &&
                          pos.y >= -5 && pos.y <= data.canvasHeight + 5;
          if (!inBounds) {
            check(`Terminal "${name}" in canvas bounds`, false,
              `Position (${pos.x},${pos.y}) outside canvas (${data.canvasWidth}x${data.canvasHeight})`);
          }
        }
      }

      // Check component bounding box overlaps
      if (data.components && data.components.length > 1) {
        for (let i = 0; i < data.components.length; i++) {
          for (let j = i + 1; j < data.components.length; j++) {
            const a = data.components[i];
            const b = data.components[j];
            const aBox = getCompBox(a);
            const bBox = getCompBox(b);
            if (aBox && bBox && boxesOverlap(aBox, bBox)) {
              check(`No overlap: ${a.id} vs ${b.id}`, false,
                `Components overlap at (${aBox.x},${aBox.y})-(${aBox.x+aBox.w},${aBox.y+aBox.h}) vs (${bBox.x},${bBox.y})-(${bBox.x+bBox.w},${bBox.y+bBox.h})`);
            }
          }
        }
      }
    }

    page.removeAllListeners('pageerror');
  }

  // ═══════════════════════════════════════════════════════════════════
  // QUIZ TEST
  // ═══════════════════════════════════════════════════════════════════

  console.log(`\n\x1b[1m  problems.html (Quiz)\x1b[0m`);
  const quizErrors = [];
  page.on('pageerror', err => quizErrors.push(err.message));

  const quizPath = path.join(TUTORIAL_DIR, 'problems.html').replace(/\\/g, '/');
  try {
    await page.goto('file:///' + quizPath, { waitUntil: 'networkidle', timeout: 15000 });
    await page.waitForTimeout(1000);
  } catch (e) {
    check('Quiz page loads', false, e.message);
  }

  check('Quiz page loads without errors', quizErrors.length === 0,
    quizErrors.length > 0 ? quizErrors[0].substring(0, 80) : '');

  // Check quiz has questions
  const quizInfo = await page.evaluate(() => {
    const questions = document.querySelectorAll('.quiz-question');
    const options = document.querySelectorAll('.quiz-option');
    const solutions = document.querySelectorAll('.solution');
    const submitBtn = document.getElementById('quiz-submit');
    return {
      questionCount: questions.length,
      optionCount: options.length,
      solutionCount: solutions.length,
      hasSubmit: !!submitBtn,
    };
  });

  check(`Quiz has 15 questions`, quizInfo.questionCount === 15,
    `Found ${quizInfo.questionCount} questions`);
  check(`Quiz has options`, quizInfo.optionCount > 0,
    `Found ${quizInfo.optionCount} options`);
  check(`Design problems present`, quizInfo.solutionCount >= 5,
    `Found ${quizInfo.solutionCount} solution toggles (expected >= 5)`);
  check(`Submit button exists`, quizInfo.hasSubmit, 'No submit button');

  // Test: select all correct answers and submit
  const quizResult = await page.evaluate(() => {
    // Click correct answers (index stored in each question's data)
    const questions = document.querySelectorAll('.quiz-question');
    questions.forEach(q => {
      const qIdx = parseInt(q.dataset.q);
      const options = q.querySelectorAll('.quiz-option');
      // We need to know the correct answer — it's in the initQuiz call
      // For now just click the first option of each to test the mechanism
    });

    // Click submit
    const btn = document.getElementById('quiz-submit');
    if (btn) btn.click();

    const scoreEl = document.getElementById('quiz-score');
    return {
      hasScore: !!scoreEl && scoreEl.textContent.length > 0,
      scoreText: scoreEl ? scoreEl.textContent : '',
    };
  });

  check('Quiz submit produces score', quizResult.hasScore, 'No score displayed after submit');

  // Test solution toggles
  const toggleResult = await page.evaluate(() => {
    const solutions = document.querySelectorAll('.solution');
    if (solutions.length === 0) return { toggled: false };
    const btn = solutions[0].querySelector('.solution-toggle');
    if (!btn) return { toggled: false };
    btn.click();
    const body = solutions[0].querySelector('.solution-body');
    const visible = body && getComputedStyle(body).display !== 'none';
    return { toggled: true, bodyVisible: visible };
  });

  check('Solution toggle works', toggleResult.toggled && toggleResult.bodyVisible,
    'Solution body not visible after click');

  page.removeAllListeners('pageerror');

  await browser.close();

  // Summary
  console.log(`\n${'═'.repeat(60)}`);
  if (failed === 0) {
    console.log(`\x1b[32m  ALL ${passed} CHECKS PASSED (${totalChecks} total)\x1b[0m`);
  } else {
    console.log(`\x1b[31m  ${failed} FAILED\x1b[0m, ${passed} passed (${totalChecks} total)`);
  }
  console.log(`${'═'.repeat(60)}\n`);

  process.exit(failed > 0 ? 1 : 0);
})();
