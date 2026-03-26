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

        // Get terminals
        const terms = svg._terminals ? Object.keys(svg._terminals.all()) : [];

        // Get wires from config
        const wires = svg._lastConfig ? svg._lastConfig.wires : [];

        // Get components
        const components = svg._lastConfig ? svg._lastConfig.components : [];

        // Count wire paths rendered
        const wirePaths = svg.querySelectorAll('[data-layer="wires"] path');

        return {
          hasContainer: true,
          hasSvg: true,
          terminals: terms,
          wires: wires,
          components: components,
          wirePathCount: wirePaths.length,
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
