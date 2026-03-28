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
// TABS — method selector with localStorage persistence + URL hash
// ═══════════════════════════════════════════════════════════════════════

function initTabs() {
  document.querySelectorAll('.tab-group').forEach(group => {
    const bar = group.querySelector('.tab-bar');
    const btns = group.querySelectorAll('.tab-btn');
    const panels = group.querySelectorAll('.tab-panel');
    const accBtns = group.querySelectorAll('.accordion-btn');
    const key = 'tab_' + (group.dataset.tabGroup || 'default');

    function activate(id) {
      btns.forEach(b => b.classList.toggle('active', b.dataset.tab === id));
      panels.forEach(p => p.classList.toggle('active', p.id === id));
      accBtns.forEach(a => a.classList.toggle('active', a.dataset.tab === id));
      try { localStorage.setItem(key, id); } catch(e) {}
    }

    // Determine initial tab: URL hash > localStorage > first tab
    let initial = btns[0]?.dataset.tab;
    const hash = location.hash.replace('#', '');
    if (hash && group.querySelector('#' + hash)) {
      initial = hash;
    } else {
      try { const saved = localStorage.getItem(key); if (saved && group.querySelector('#' + saved)) initial = saved; } catch(e) {}
    }

    btns.forEach(b => b.addEventListener('click', () => {
      activate(b.dataset.tab);
      history.replaceState(null, '', '#' + b.dataset.tab);
    }));
    accBtns.forEach(a => a.addEventListener('click', () => {
      const id = a.dataset.tab;
      const panel = group.querySelector('#' + id);
      const isOpen = panel.classList.contains('active');
      // Close all first for accordion behavior
      panels.forEach(p => p.classList.remove('active'));
      accBtns.forEach(ab => ab.classList.remove('active'));
      if (!isOpen) { activate(id); }
    }));

    activate(initial);
  });
}

// ═══════════════════════════════════════════════════════════════════════
// BREADBOARD LAYOUT RENDERER
// ═══════════════════════════════════════════════════════════════════════

/**
 * Draw an SVG breadboard layout showing component placement and jumper wires.
 * @param {string} containerId — DOM container
 * @param {object} config — { cols, components, jumpers }
 *   components: [{ type, label, row, col, span?, color? }]
 *     type: 'resistor'|'led'|'diode'|'capacitor'|'transistor'|'wire'|'ic'
 *     row: 'a'-'j' or '+'/'-' for power rails
 *     col: 1-30
 *     span: number of columns the component spans (default 5)
 *   jumpers: [{ from: [row,col], to: [row,col], color }]
 */
function drawBreadboard(containerId, config) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const cols = config.cols || 30;
  const holeR = 3, holeGap = 12, padL = 45, padT = 30;
  const railH = 24, gapH = 16;
  const rows = ['a','b','c','d','e','f','g','h','i','j'];
  const topRails = ['+', '-'];
  const botRails = ['+2', '-2'];

  // Calculate positions
  function pos(row, col) {
    const x = padL + (col - 1) * holeGap;
    let y;
    if (row === '+') y = padT;
    else if (row === '-') y = padT + railH;
    else if (row === '+2') y = padT + railH * 2 + rows.length * holeGap + gapH * 2;
    else if (row === '-2') y = padT + railH * 2 + rows.length * holeGap + gapH * 2 + railH;
    else {
      const ri = rows.indexOf(row);
      const baseY = padT + railH * 2 + gapH;
      y = baseY + ri * holeGap;
      // Gap between e and f (center channel)
      if (ri >= 5) y += gapH;
    }
    return { x, y };
  }

  const W = padL + cols * holeGap + 20;
  const H = padT + railH * 4 + rows.length * holeGap + gapH * 3 + 20;

  let svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;font-family:sans-serif">`;

  // Board background
  svg += `<rect x="0" y="0" width="${W}" height="${H}" rx="6" fill="#f5f0e8" stroke="#ccc"/>`;

  // Power rails (top)
  const railY1 = padT - 4;
  svg += `<rect x="${padL - 8}" y="${railY1}" width="${cols * holeGap + 8}" height="${railH * 2 + 8}" rx="3" fill="#e8e4dc" stroke="#d0c8b8"/>`;
  svg += `<line x1="${padL - 4}" y1="${padT}" x2="${padL + (cols - 1) * holeGap + 4}" y2="${padT}" stroke="#e74c3c" stroke-width="1.5"/>`;
  svg += `<line x1="${padL - 4}" y1="${padT + railH}" x2="${padL + (cols - 1) * holeGap + 4}" y2="${padT + railH}" stroke="#3498db" stroke-width="1.5"/>`;
  svg += `<text x="${padL - 14}" y="${padT + 4}" font-size="10" fill="#e74c3c" font-weight="700" text-anchor="middle">+</text>`;
  svg += `<text x="${padL - 14}" y="${padT + railH + 4}" font-size="10" fill="#3498db" font-weight="700" text-anchor="middle">&minus;</text>`;

  // Main area holes
  const mainY = padT + railH * 2 + gapH;
  for (let ri = 0; ri < rows.length; ri++) {
    const y = mainY + ri * holeGap + (ri >= 5 ? gapH : 0);
    // Row label
    svg += `<text x="${padL - 14}" y="${y + 4}" font-size="8" fill="#999" text-anchor="middle">${rows[ri]}</text>`;
    for (let c = 1; c <= cols; c++) {
      const x = padL + (c - 1) * holeGap;
      svg += `<circle cx="${x}" cy="${y}" r="${holeR}" fill="#333" opacity="0.15"/>`;
    }
  }

  // Center channel label
  const chanY = mainY + 5 * holeGap + gapH / 2;
  svg += `<text x="${padL + cols * holeGap / 2}" y="${chanY + 3}" font-size="7" fill="#bbb" text-anchor="middle">center channel</text>`;

  // Power rail holes
  for (const rail of ['+', '-']) {
    for (let c = 1; c <= cols; c++) {
      const p = pos(rail, c);
      svg += `<circle cx="${p.x}" cy="${p.y}" r="${holeR}" fill="#333" opacity="0.12"/>`;
    }
  }

  // Column numbers (every 5)
  for (let c = 1; c <= cols; c += 5) {
    const x = padL + (c - 1) * holeGap;
    svg += `<text x="${x}" y="${mainY - 8}" font-size="7" fill="#aaa" text-anchor="middle">${c}</text>`;
  }

  // Draw components
  const compColors = {
    resistor: '#d4a574', led: '#e74c3c', diode: '#2c3e50', capacitor: '#3498db',
    transistor: '#2c3e50', wire: '#555', ic: '#333',
  };

  (config.components || []).forEach(comp => {
    const span = comp.span || 5;
    const p1 = pos(comp.row, comp.col);
    const p2 = pos(comp.row, comp.col + span);
    const color = comp.color || compColors[comp.type] || '#666';
    const mx = (p1.x + p2.x) / 2, my = p1.y;

    if (comp.type === 'resistor') {
      // Body rectangle
      const bw = Math.abs(p2.x - p1.x) - 12, bh = 8;
      svg += `<line x1="${p1.x}" y1="${my}" x2="${mx - bw/2}" y2="${my}" stroke="#888" stroke-width="1.5"/>`;
      svg += `<rect x="${mx - bw/2}" y="${my - bh/2}" width="${bw}" height="${bh}" rx="1.5" fill="${color}" stroke="#a08050"/>`;
      svg += `<line x1="${mx + bw/2}" y1="${my}" x2="${p2.x}" y2="${my}" stroke="#888" stroke-width="1.5"/>`;
      // Highlight pin holes
      svg += `<circle cx="${p1.x}" cy="${p1.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
      svg += `<circle cx="${p2.x}" cy="${p2.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
    } else if (comp.type === 'led') {
      svg += `<line x1="${p1.x}" y1="${my}" x2="${p2.x}" y2="${my}" stroke="#aaa" stroke-width="1.5"/>`;
      svg += `<circle cx="${mx}" cy="${my}" r="5" fill="${color}" opacity="0.8"/>`;
      svg += `<circle cx="${p1.x}" cy="${p1.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
      svg += `<circle cx="${p2.x}" cy="${p2.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
    } else if (comp.type === 'diode') {
      svg += `<line x1="${p1.x}" y1="${my}" x2="${p2.x}" y2="${my}" stroke="#333" stroke-width="2"/>`;
      svg += `<line x1="${p2.x - 2}" y1="${my - 4}" x2="${p2.x - 2}" y2="${my + 4}" stroke="#ccc" stroke-width="2"/>`;
      svg += `<circle cx="${p1.x}" cy="${p1.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
      svg += `<circle cx="${p2.x}" cy="${p2.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
    } else if (comp.type === 'transistor') {
      // 3 pins across center channel (e, b, c in consecutive columns)
      const pe = pos(comp.row, comp.col);
      const pb = pos(comp.row, comp.col + 1);
      const pc = pos(comp.row, comp.col + 2);
      svg += `<rect x="${pe.x - 4}" y="${pe.y - 6}" width="${(pc.x - pe.x) + 8}" height="12" rx="2" fill="#2c3e50"/>`;
      svg += `<text x="${pb.x}" y="${pe.y - 9}" font-size="7" fill="#666" text-anchor="middle">${comp.label || 'Q'}</text>`;
      svg += `<text x="${pe.x}" y="${pe.y + 16}" font-size="6" fill="#999" text-anchor="middle">E</text>`;
      svg += `<text x="${pb.x}" y="${pe.y + 16}" font-size="6" fill="#999" text-anchor="middle">B</text>`;
      svg += `<text x="${pc.x}" y="${pe.y + 16}" font-size="6" fill="#999" text-anchor="middle">C</text>`;
      svg += `<circle cx="${pe.x}" cy="${pe.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
      svg += `<circle cx="${pb.x}" cy="${pb.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
      svg += `<circle cx="${pc.x}" cy="${pc.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
    } else if (comp.type === 'capacitor') {
      svg += `<line x1="${p1.x}" y1="${my}" x2="${mx - 3}" y2="${my}" stroke="#aaa" stroke-width="1.5"/>`;
      svg += `<line x1="${mx - 3}" y1="${my - 5}" x2="${mx - 3}" y2="${my + 5}" stroke="${color}" stroke-width="2"/>`;
      svg += `<line x1="${mx + 3}" y1="${my - 5}" x2="${mx + 3}" y2="${my + 5}" stroke="${color}" stroke-width="2"/>`;
      svg += `<line x1="${mx + 3}" y1="${my}" x2="${p2.x}" y2="${my}" stroke="#aaa" stroke-width="1.5"/>`;
      svg += `<circle cx="${p1.x}" cy="${p1.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
      svg += `<circle cx="${p2.x}" cy="${p2.y}" r="${holeR}" fill="#f80" opacity="0.5"/>`;
    }

    // Label
    if (comp.label && comp.type !== 'transistor') {
      svg += `<text x="${mx}" y="${my - 8}" font-size="7" fill="#666" text-anchor="middle">${comp.label}</text>`;
    }
  });

  // Draw jumper wires
  (config.jumpers || []).forEach(j => {
    const p1 = pos(j.from[0], j.from[1]);
    const p2 = pos(j.to[0], j.to[1]);
    const color = j.color || '#e74c3c';
    // Curved jumper
    const dy = Math.abs(p2.y - p1.y);
    const lift = Math.min(dy * 0.3, 15);
    const my = Math.min(p1.y, p2.y) - lift - 5;
    svg += `<path d="M${p1.x},${p1.y} C${p1.x},${my} ${p2.x},${my} ${p2.x},${p2.y}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" opacity="0.8"/>`;
    // Pin dots
    svg += `<circle cx="${p1.x}" cy="${p1.y}" r="2.5" fill="${color}"/>`;
    svg += `<circle cx="${p2.x}" cy="${p2.y}" r="2.5" fill="${color}"/>`;
    // Label
    if (j.label) {
      const lx = (p1.x + p2.x) / 2;
      svg += `<text x="${lx}" y="${my - 3}" font-size="6" fill="${color}" text-anchor="middle">${j.label}</text>`;
    }
  });

  svg += '</svg>';
  container.innerHTML = svg;
}

// ═══════════════════════════════════════════════════════════════════════
// INTERACTIVE LOAD LINE / I-V SIMULATOR
// ═══════════════════════════════════════════════════════════════════════

/**
 * Create an interactive output characteristics chart with load line and Q-point.
 * @param {string} containerId — DOM container for the simulator
 * @param {object} defaults — { vcc, rc, hfe, ibSteps }
 */
function createSimulator(containerId, defaults) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const cfg = Object.assign({ vcc: 12, rc: 2200, hfe: 200, ibSteps: [0.005, 0.01, 0.015, 0.02, 0.03, 0.05] }, defaults);

  // Build HTML
  container.innerHTML = `
    <div class="sim-controls">
      <div class="sim-slider">
        <label>V<sub>CC</sub>: <span class="sim-value" id="${containerId}-vcc-val">${cfg.vcc}V</span></label>
        <input type="range" id="${containerId}-vcc" min="3" max="20" step="0.5" value="${cfg.vcc}">
      </div>
      <div class="sim-slider">
        <label>R<sub>C</sub>: <span class="sim-value" id="${containerId}-rc-val">${cfg.rc}&Omega;</span></label>
        <input type="range" id="${containerId}-rc" min="100" max="10000" step="100" value="${cfg.rc}">
      </div>
      <div class="sim-slider">
        <label>I<sub>B</sub>: <span class="sim-value" id="${containerId}-ib-val">0.015 mA</span></label>
        <input type="range" id="${containerId}-ib" min="0.005" max="0.20" step="0.005" value="0.015">
      </div>
    </div>
    <div id="${containerId}-chart"></div>
    <div class="sim-readouts">
      <div class="sim-readout">Q-point: V<sub>CE</sub> = <strong id="${containerId}-qvce">-</strong></div>
      <div class="sim-readout">Q-point: I<sub>C</sub> = <strong id="${containerId}-qic">-</strong></div>
      <div class="sim-readout">Region: <strong id="${containerId}-region">-</strong></div>
      <div class="sim-readout">P<sub>D</sub> = <strong id="${containerId}-pd">-</strong></div>
    </div>
  `;

  const slVcc = document.getElementById(containerId + '-vcc');
  const slRc  = document.getElementById(containerId + '-rc');
  const slIb  = document.getElementById(containerId + '-ib');

  function generateIbCurve(ib_mA, hfe, vMax) {
    const pts = [];
    for (let v = 0; v <= vMax; v += vMax / 60) {
      const ic = v < 0.3
        ? ib_mA * hfe * (v / 0.3)
        : ib_mA * hfe * (1 + v * 0.02);
      pts.push([v, ic]);
    }
    return pts;
  }

  function render() {
    const vcc = parseFloat(slVcc.value);
    const rc  = parseFloat(slRc.value);
    const ib  = parseFloat(slIb.value);

    document.getElementById(containerId + '-vcc-val').innerHTML = vcc + 'V';
    document.getElementById(containerId + '-rc-val').innerHTML = rc + '&Omega;';
    document.getElementById(containerId + '-ib-val').textContent = ib.toFixed(2) + ' mA';

    const ic_max = vcc / rc * 1000; // mA
    const yMax = Math.max(ic_max * 1.2, 10);
    const xMax = Math.max(vcc * 1.2, 5);

    // IB curves (family)
    const colors = ['#bdc3c7', '#95a5a6', '#7f8c8d', '#bdc3c7', '#95a5a6'];
    const series = cfg.ibSteps.map((ibStep, i) => ({
      label: (ibStep === ib) ? '' : '',
      color: colors[i % colors.length],
      points: generateIbCurve(ibStep, cfg.hfe, xMax),
    }));

    // Active IB curve (highlighted)
    series.push({
      label: 'IB=' + ib.toFixed(2) + 'mA',
      color: '#e74c3c',
      points: generateIbCurve(ib, cfg.hfe, xMax),
    });

    // Load line
    const loadLine = [];
    for (let v = 0; v <= vcc; v += vcc / 40) {
      loadLine.push([v, (vcc - v) / rc * 1000]);
    }
    series.push({ label: 'Load line', color: '#2c3e50', points: loadLine });

    // Find Q-point: intersection of load line and active IB curve
    const ibCurve = generateIbCurve(ib, cfg.hfe, xMax);
    let qVce = vcc / 2, qIc = ic_max / 2; // default
    for (let i = 1; i < ibCurve.length; i++) {
      const v = ibCurve[i][0];
      if (v > vcc) break;
      const icCurve = ibCurve[i][1];
      const icLoad = (vcc - v) / rc * 1000;
      if (icCurve >= icLoad) {
        // Interpolate
        const v0 = ibCurve[i-1][0], ic0 = ibCurve[i-1][1], il0 = (vcc - v0) / rc * 1000;
        const t = (il0 - ic0) / ((icCurve - ic0) - (icLoad - il0));
        qVce = v0 + t * (v - v0);
        qIc = il0 + t * (icLoad - il0);
        break;
      }
    }

    // Determine region
    let region = 'Active';
    if (qVce < 0.3) region = 'Saturation';
    else if (qIc < 0.01) region = 'Cutoff';

    const pd = (qVce * qIc).toFixed(1); // mW (VCE in V, IC in mA → V×mA = mW)

    // Draw
    drawChart(containerId + '-chart', {
      width: 520, height: 320,
      xLabel: 'VCE (V)', yLabel: 'IC (mA)',
      xMax: xMax, yMax: yMax,
      series: series,
      markers: [
        { x: qVce, y: qIc, label: 'Q (' + qVce.toFixed(1) + 'V, ' + qIc.toFixed(1) + 'mA)', color: '#8e44ad' },
      ],
    });

    // Update readouts
    document.getElementById(containerId + '-qvce').textContent = qVce.toFixed(2) + 'V';
    document.getElementById(containerId + '-qic').textContent = qIc.toFixed(2) + 'mA';
    document.getElementById(containerId + '-region').textContent = region;
    document.getElementById(containerId + '-region').style.color =
      region === 'Active' ? '#27ae60' : region === 'Saturation' ? '#e67e22' : '#e74c3c';
    document.getElementById(containerId + '-pd').textContent = pd + 'mW';
  }

  slVcc.addEventListener('input', render);
  slRc.addEventListener('input', render);
  slIb.addEventListener('input', render);
  render();
}

// ═══════════════════════════════════════════════════════════════════════
// PROGRESS TRACKER — shows completion across all lessons
// ═══════════════════════════════════════════════════════════════════════

const LESSONS = [
  { n: 1, file: '01-diodes.html', title: 'Diodes' },
  { n: 2, file: '02-transistors.html', title: 'Transistors' },
  { n: 3, file: '03-biasing.html', title: 'Biasing' },
  { n: 4, file: '04-led.html', title: 'LED Basics' },
  { n: 5, file: '05-switch.html', title: 'Switch' },
  { n: 6, file: '06-curves.html', title: 'Curves' },
  { n: 7, file: '07-biasing-lab.html', title: 'Bias Lab' },
  { n: 8, file: '08-amplifier.html', title: 'Amplifier' },
  { n: 9, file: '09-problems.html', title: 'Problems' },
  { n: 10, file: '10-troubleshooting.html', title: 'Debug' },
  { n: 11, file: '11-project.html', title: 'Project' },
];

function initProgress() {
  // Detect current lesson from filename
  const currentFile = location.pathname.split('/').pop();
  const currentLesson = LESSONS.find(l => l.file === currentFile);

  // Build progress bar HTML
  const bar = document.createElement('div');
  bar.className = 'progress-strip';
  let done = 0;
  let html = '<a href="index.html" class="progress-home" title="Tutorial Index">&#9776;</a>';
  LESSONS.forEach(l => {
    const isDone = localStorage.getItem('lesson_' + l.n + '_done') === '1';
    if (isDone) done++;
    const isCurrent = currentLesson && l.n === currentLesson.n;
    const cls = isCurrent ? 'current' : isDone ? 'done' : '';
    html += `<a href="${l.file}" class="progress-dot ${cls}" title="${l.n}. ${l.title}">${l.n}</a>`;
  });
  html += `<span class="progress-label">${done}/${LESSONS.length}</span>`;

  // Mark complete button for current lesson
  if (currentLesson) {
    const isDone = localStorage.getItem('lesson_' + currentLesson.n + '_done') === '1';
    html += `<button class="progress-mark ${isDone ? 'marked' : ''}" id="mark-done-btn">${isDone ? '\u2713 Done' : 'Mark Done'}</button>`;
  }

  // Search box
  html += `<div class="search-wrap">
    <span class="search-icon">\u{1F50D}</span>
    <input type="text" class="search-input" id="search-input" placeholder="Search tutorials..." autocomplete="off">
    <div class="search-results" id="search-results"></div>
  </div>`;

  bar.innerHTML = html;
  document.body.insertBefore(bar, document.body.firstChild);

  // Mark done handler
  if (currentLesson) {
    document.getElementById('mark-done-btn').addEventListener('click', function() {
      const key = 'lesson_' + currentLesson.n + '_done';
      const isDone = localStorage.getItem(key) === '1';
      if (isDone) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, '1');
      }
      initProgress(); // rebuild
    });
  }

  // Init search
  initSearch();
}

// ═══════════════════════════════════════════════════════════════════════
// SEARCH — client-side full-text search across all tutorial pages
// ═══════════════════════════════════════════════════════════════════════

function initSearch() {
  const input = document.getElementById('search-input');
  const resultsEl = document.getElementById('search-results');
  if (!input || !resultsEl) return;

  // Check if SEARCH_INDEX is loaded (from search-index.js)
  if (typeof SEARCH_INDEX === 'undefined') return;

  let debounceTimer = null;

  input.addEventListener('input', function() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => doSearch(input.value.trim()), 150);
  });

  input.addEventListener('focus', function() {
    if (input.value.trim().length >= 2) doSearch(input.value.trim());
  });

  // Close results when clicking outside
  document.addEventListener('click', function(e) {
    if (!e.target.closest('.search-wrap')) {
      resultsEl.classList.remove('open');
    }
  });

  // Keyboard: Escape closes, Enter goes to first result
  input.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
      resultsEl.classList.remove('open');
      input.blur();
    } else if (e.key === 'Enter') {
      const first = resultsEl.querySelector('.search-result');
      if (first) window.location.href = first.href;
    }
  });

  function doSearch(query) {
    if (query.length < 2) {
      resultsEl.classList.remove('open');
      resultsEl.innerHTML = '';
      return;
    }

    const terms = query.toLowerCase().split(/\s+/).filter(t => t.length >= 2);
    if (terms.length === 0) { resultsEl.classList.remove('open'); return; }

    // Score each index entry
    const scored = [];
    for (const entry of SEARCH_INDEX) {
      const textLow = (entry.heading + ' ' + entry.text).toLowerCase();
      let score = 0;
      let matched = true;
      for (const term of terms) {
        const idx = textLow.indexOf(term);
        if (idx < 0) { matched = false; break; }
        // Boost for heading match
        if (entry.heading.toLowerCase().includes(term)) score += 10;
        else score += 1;
        // Boost for early match
        if (idx < 50) score += 3;
      }
      if (matched && score > 0) {
        scored.push({ entry, score });
      }
    }

    // Sort by score descending, limit to 8 results
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, 8);

    if (top.length === 0) {
      resultsEl.innerHTML = '<div class="search-empty">No results for "' + escHtml(query) + '"</div>';
      resultsEl.classList.add('open');
      return;
    }

    let html = '';
    for (const { entry } of top) {
      // Build snippet with highlighted terms
      let snippet = entry.text.substring(0, 150);
      // Find best snippet around first term occurrence
      const textLow = entry.text.toLowerCase();
      for (const term of terms) {
        const idx = textLow.indexOf(term);
        if (idx > 40) {
          const start = Math.max(0, idx - 40);
          snippet = '...' + entry.text.substring(start, start + 150);
          break;
        }
      }
      // Highlight terms in snippet
      for (const term of terms) {
        const re = new RegExp('(' + escRegex(term) + ')', 'gi');
        snippet = snippet.replace(re, '<mark>$1</mark>');
      }

      html += `<a href="${entry.page}" class="search-result">
        <div class="search-result-page">${escHtml(entry.pageTitle)}</div>
        <div class="search-result-heading">${escHtml(entry.heading)}</div>
        <div class="search-result-snippet">${snippet}...</div>
      </a>`;
    }

    resultsEl.innerHTML = html;
    resultsEl.classList.add('open');
  }
}

function escHtml(s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// ═══════════════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  initSolutions();
  initTabs();
  initProgress();
});
