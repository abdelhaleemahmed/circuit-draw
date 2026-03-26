/**
 * tutorial.js — Shared tutorial functionality
 * Solution toggles, quiz engine, chart helper, datasheet cards
 */

// ═══════════════════════════════════════════════════════════════════════
// SOLUTION TOGGLES
// ═══════════════════════════════════════════════════════════════════════

function initSolutions() {
  document.querySelectorAll('.solution').forEach(sol => {
    const btn = sol.querySelector('.solution-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      sol.classList.toggle('open');
      btn.textContent = sol.classList.contains('open') ? 'Hide Solution' : 'Show Solution';
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════
// QUIZ ENGINE
// ═══════════════════════════════════════════════════════════════════════

/**
 * Initialize a quiz from a questions array.
 * @param {string} containerId
 * @param {Array<{question, options, correct, explanation}>} questions
 */
function initQuiz(containerId, questions) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const answers = {};
  let submitted = false;

  // Render questions
  let html = '';
  questions.forEach((q, qi) => {
    html += `<div class="quiz-question" data-q="${qi}">`;
    html += `<h4>Q${qi + 1}. ${q.question}</h4>`;
    q.options.forEach((opt, oi) => {
      html += `<label class="quiz-option" data-q="${qi}" data-o="${oi}">${opt}</label>`;
    });
    html += `<div class="quiz-explanation" style="display:none;margin-top:8px;font-size:0.85rem;color:var(--muted)"></div>`;
    html += `</div>`;
  });
  html += `<button class="calc-link" id="${containerId}-submit" style="margin-top:1rem;font-size:1rem;padding:10px 24px;">Submit Quiz</button>`;
  html += `<div id="${containerId}-score"></div>`;
  container.innerHTML = html;

  // Option click
  container.querySelectorAll('.quiz-option').forEach(opt => {
    opt.addEventListener('click', () => {
      if (submitted) return;
      const qi = parseInt(opt.dataset.q);
      const oi = parseInt(opt.dataset.o);
      answers[qi] = oi;
      // Highlight selected
      container.querySelectorAll(`.quiz-option[data-q="${qi}"]`).forEach(o => o.classList.remove('selected'));
      opt.classList.add('selected');
    });
  });

  // Submit
  document.getElementById(`${containerId}-submit`).addEventListener('click', () => {
    if (submitted) return;
    submitted = true;

    let score = 0;
    questions.forEach((q, qi) => {
      const userAnswer = answers[qi];
      const correct = q.correct;
      container.querySelectorAll(`.quiz-option[data-q="${qi}"]`).forEach((o, oi) => {
        if (oi === correct) o.classList.add('correct');
        if (oi === userAnswer && oi !== correct) o.classList.add('incorrect');
      });
      if (userAnswer === correct) score++;
      // Show explanation
      const expEl = container.querySelector(`.quiz-question[data-q="${qi}"] .quiz-explanation`);
      if (expEl && q.explanation) {
        expEl.textContent = q.explanation;
        expEl.style.display = 'block';
      }
    });

    const pct = Math.round(score / questions.length * 100);
    const scoreEl = document.getElementById(`${containerId}-score`);
    scoreEl.className = 'quiz-score ' + (pct >= 70 ? 'pass' : 'fail');
    scoreEl.textContent = `Score: ${score}/${questions.length} (${pct}%)`;
  });
}

// ═══════════════════════════════════════════════════════════════════════
// CHART HELPER — Simple SVG line charts for I-V curves
// ═══════════════════════════════════════════════════════════════════════

/**
 * Draw a simple XY chart with labeled axes and data series.
 * @param {string} containerId
 * @param {object} config — { width, height, xLabel, yLabel, xMax, yMax, series: [{label, color, points: [[x,y],...]}] }
 */
function drawChart(containerId, config) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const w = config.width || 400, h = config.height || 300;
  const pad = { top: 20, right: 20, bottom: 40, left: 50 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;
  const xMax = config.xMax || 10, yMax = config.yMax || 10;

  let svg = `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px">`;

  // Grid
  for (let i = 0; i <= 5; i++) {
    const gx = pad.left + (pw / 5) * i;
    const gy = pad.top + (ph / 5) * i;
    svg += `<line x1="${gx}" y1="${pad.top}" x2="${gx}" y2="${pad.top + ph}" stroke="var(--border)" stroke-width="0.5"/>`;
    svg += `<line x1="${pad.left}" y1="${gy}" x2="${pad.left + pw}" y2="${gy}" stroke="var(--border)" stroke-width="0.5"/>`;
    // X labels
    const xVal = (xMax / 5 * i).toFixed(1);
    svg += `<text x="${gx}" y="${h - pad.bottom + 16}" text-anchor="middle" font-size="9" fill="var(--muted)">${xVal}</text>`;
    // Y labels
    const yVal = (yMax / 5 * (5 - i)).toFixed(1);
    svg += `<text x="${pad.left - 8}" y="${gy + 3}" text-anchor="end" font-size="9" fill="var(--muted)">${yVal}</text>`;
  }

  // Axes
  svg += `<line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + ph}" stroke="var(--text)" stroke-width="1.5"/>`;
  svg += `<line x1="${pad.left}" y1="${pad.top + ph}" x2="${pad.left + pw}" y2="${pad.top + ph}" stroke="var(--text)" stroke-width="1.5"/>`;

  // Axis labels
  if (config.xLabel) {
    svg += `<text x="${pad.left + pw / 2}" y="${h - 4}" text-anchor="middle" font-size="11" fill="var(--text)">${config.xLabel}</text>`;
  }
  if (config.yLabel) {
    svg += `<text x="14" y="${pad.top + ph / 2}" text-anchor="middle" font-size="11" fill="var(--text)" transform="rotate(-90, 14, ${pad.top + ph / 2})">${config.yLabel}</text>`;
  }

  // Data series
  (config.series || []).forEach(s => {
    if (!s.points || s.points.length < 2) return;
    const d = s.points.map((p, i) => {
      const sx = pad.left + (p[0] / xMax) * pw;
      const sy = pad.top + ph - (p[1] / yMax) * ph;
      return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
    }).join(' ');
    svg += `<path d="${d}" fill="none" stroke="${s.color || 'var(--accent)'}" stroke-width="2"/>`;

    // Series label at last point
    const last = s.points[s.points.length - 1];
    const lx = pad.left + (last[0] / xMax) * pw;
    const ly = pad.top + ph - (last[1] / yMax) * ph;
    if (s.label) {
      svg += `<text x="${lx + 4}" y="${ly - 4}" font-size="9" fill="${s.color || 'var(--accent)'}">${s.label}</text>`;
    }
  });

  // Markers (optional points like Q-point)
  (config.markers || []).forEach(m => {
    const mx = pad.left + (m.x / xMax) * pw;
    const my = pad.top + ph - (m.y / yMax) * ph;
    svg += `<circle cx="${mx}" cy="${my}" r="4" fill="${m.color || '#e74c3c'}"/>`;
    if (m.label) {
      svg += `<text x="${mx + 6}" y="${my - 6}" font-size="9" font-weight="600" fill="${m.color || '#e74c3c'}">${m.label}</text>`;
    }
  });

  svg += `</svg>`;
  container.innerHTML = svg;
}

// ═══════════════════════════════════════════════════════════════════════
// DATASHEET CARD RENDERER
// ═══════════════════════════════════════════════════════════════════════

/**
 * Render a datasheet spec card from a JSON spec object.
 * @param {string} containerId
 * @param {object} specs — { name, type, package, params: [{name, symbol, min, typ, max, unit}] }
 */
function renderDatasheet(containerId, specs) {
  const container = document.getElementById(containerId);
  if (!container) return;

  let html = `<div class="datasheet-card">`;
  html += `<h4>${specs.name} — ${specs.type || ''}</h4>`;
  if (specs.package) html += `<p style="font-size:0.8rem;color:var(--muted);margin:0 0 0.5rem">${specs.package}</p>`;
  html += `<table><tr><th>Parameter</th><th>Symbol</th><th>Min</th><th>Typ</th><th>Max</th><th>Unit</th></tr>`;
  (specs.params || []).forEach(p => {
    html += `<tr><td>${p.name}</td><td>${p.symbol || ''}</td><td>${p.min ?? ''}</td><td>${p.typ ?? ''}</td><td>${p.max ?? ''}</td><td>${p.unit || ''}</td></tr>`;
  });
  html += `</table></div>`;
  container.innerHTML = html;
}

// ═══════════════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  initSolutions();
});
