/**
 * Headless browser test runner using Playwright.
 * Opens test HTML pages, captures console output, reports results.
 *
 * Run: node test/test-browser.js
 * Options:
 *   node test/test-browser.js --page test-router.html
 *   node test/test-browser.js --page test-circuits.html
 *   node test/test-browser.js   (runs all test pages)
 */

const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const TEST_DIR = path.join(__dirname);
const ALL_PAGES = ['test-router.html', 'test-circuits.html'];

// Parse --page argument
const pageArg = process.argv.find((a, i) => process.argv[i - 1] === '--page');
const pages = pageArg ? [pageArg] : ALL_PAGES;

(async () => {
  const browser = await chromium.launch({ headless: true });
  let totalWarnings = 0;
  let totalErrors = 0;
  let allOk = true;

  for (const pageName of pages) {
    const filePath = path.join(TEST_DIR, pageName);
    if (!fs.existsSync(filePath)) {
      console.log(`\x1b[33mSKIP\x1b[0m ${pageName} (file not found)`);
      continue;
    }

    const fileUrl = 'file:///' + filePath.replace(/\\/g, '/');
    console.log(`\n\x1b[1m${'═'.repeat(60)}\x1b[0m`);
    console.log(`\x1b[1m  Testing: ${pageName}\x1b[0m`);
    console.log(`\x1b[1m${'═'.repeat(60)}\x1b[0m`);

    const context = await browser.newContext();
    const page = await context.newPage();

    const warnings = [];
    const errors = [];
    const logs = [];

    // Capture all console output
    page.on('console', msg => {
      const type = msg.type();
      const text = msg.text();

      if (type === 'error') {
        errors.push(text);
        console.log(`  \x1b[31mERROR\x1b[0m ${text}`);
      } else if (type === 'warning') {
        warnings.push(text);
        console.log(`  \x1b[33mWARN\x1b[0m  ${text}`);
      } else if (type === 'info') {
        logs.push(text);
        console.log(`  \x1b[36mINFO\x1b[0m  ${text}`);
      }
      // Skip 'log' type to reduce noise — only show warnings/errors
    });

    // Capture page errors (uncaught exceptions)
    page.on('pageerror', err => {
      errors.push(err.message);
      console.log(`  \x1b[31mPAGE ERROR\x1b[0m ${err.message}`);
    });

    try {
      await page.goto(fileUrl, { waitUntil: 'networkidle', timeout: 15000 });

      // Wait a moment for any async rendering
      await page.waitForTimeout(500);

      // Extract validation warnings from the rendered page
      // circuit-draw.js renders validation issues as text in SVG debug layers
      const validationIssues = await page.evaluate(() => {
        const issues = [];
        // Check all SVG text elements in debug layers for validation messages
        document.querySelectorAll('[data-layer="debug"] text').forEach(el => {
          const text = el.textContent.trim();
          if (text.startsWith('\u26A0') || text.startsWith('!')) {
            issues.push(text);
          }
        });
        // Also check for validation overlay divs/panels
        document.querySelectorAll('.validation-issue, .circuit-warning').forEach(el => {
          issues.push(el.textContent.trim());
        });
        return issues;
      });

      if (validationIssues.length > 0) {
        console.log(`\n  \x1b[33mValidation issues found in rendered SVGs:\x1b[0m`);
        validationIssues.forEach(issue => {
          warnings.push(issue);
          console.log(`    \x1b[33m\u26A0\x1b[0m ${issue}`);
        });
      }

      // For test-router.html: extract unit test results from the summary element
      if (pageName === 'test-router.html') {
        const summary = await page.evaluate(() => {
          const el = document.getElementById('summary');
          return el ? el.textContent.trim() : null;
        });
        if (summary) {
          console.log(`\n  \x1b[1mUnit test summary:\x1b[0m ${summary}`);
        }

        // Extract stats from each visual test
        const stats = await page.evaluate(() => {
          const results = [];
          document.querySelectorAll('.stats').forEach(el => {
            if (el.textContent.trim()) {
              results.push(el.textContent.trim());
            }
          });
          return results;
        });
        if (stats.length > 0) {
          console.log(`\n  \x1b[1mVisual/Integration test stats:\x1b[0m`);
          stats.forEach(s => {
            const hasFailure = s.includes('FAILED') || s.includes('FAIL');
            const icon = hasFailure ? '\x1b[31m\u2717\x1b[0m' : '\x1b[32m\u2713\x1b[0m';
            console.log(`    ${icon} ${s}`);
          });
        }
      }

    } catch (err) {
      errors.push(`Page load failed: ${err.message}`);
      console.log(`  \x1b[31mPage load failed:\x1b[0m ${err.message}`);
    }

    await context.close();

    totalWarnings += warnings.length;
    totalErrors += errors.length;
    if (errors.length > 0) allOk = false;

    // Page summary
    console.log(`\n  \x1b[1mPage result:\x1b[0m ${errors.length} errors, ${warnings.length} warnings`);
  }

  await browser.close();

  // Final summary
  console.log(`\n${'═'.repeat(60)}`);
  if (allOk && totalWarnings === 0) {
    console.log(`\x1b[32m  ALL CLEAN: 0 errors, 0 warnings\x1b[0m`);
  } else if (allOk) {
    console.log(`\x1b[33m  ${totalWarnings} warnings, 0 errors\x1b[0m`);
  } else {
    console.log(`\x1b[31m  ${totalErrors} errors, ${totalWarnings} warnings\x1b[0m`);
  }
  console.log(`${'═'.repeat(60)}\n`);

  process.exit(totalErrors > 0 ? 1 : 0);
})();
