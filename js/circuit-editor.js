/**
 * circuit-editor.js v1.0 — Interactive circuit editor
 * ────────────────────────────────────────────────────
 * Visual drag-and-drop circuit builder on top of circuit-draw.js.
 *
 * Dependencies:
 *   - circuit-draw.js (rendering)
 *   - circuit-router.js (live wire re-routing)
 *   - circuit-nets.js (auto-arrange) [optional]
 *
 * Usage:
 *   const editor = new CircuitEditor('container-id');
 *   // or with initial circuit:
 *   const editor = new CircuitEditor('container-id', {
 *     components: [...],
 *     connections: [...],
 *   });
 */

// ═══════════════════════════════════════════════════════════════════════
// PALETTE DEFINITIONS
// ═══════════════════════════════════════════════════════════════════════

const CE_PALETTE = [
  {
    group: 'Sources',
    items: [
      { type: 'battery',        label: 'Battery',        icon: 'bat',  defaults: { value: '9V', orient: 'vertical' } },
      { type: 'voltage_source', label: 'Voltage Source',  icon: 'vs',   defaults: { value: '5V', orient: 'vertical' } },
      { type: 'ground',         label: 'Ground',          icon: 'gnd',  defaults: {} },
    ],
  },
  {
    group: 'Passive',
    items: [
      { type: 'resistor',   label: 'Resistor',   icon: 'res', defaults: { value: '1k\u03A9' } },
      { type: 'capacitor',  label: 'Capacitor',  icon: 'cap', defaults: { value: '100\u00B5F' } },
      { type: 'inductor',   label: 'Inductor',   icon: 'ind', defaults: { value: '10mH' } },
      { type: 'pot',        label: 'Potentiometer', icon: 'pot', defaults: { value: '10k\u03A9' } },
    ],
  },
  {
    group: 'Semiconductors',
    items: [
      { type: 'led',   label: 'LED',   icon: 'led', defaults: { value: 'Red' } },
      { type: 'diode', label: 'Diode', icon: 'dio', defaults: {} },
      { type: 'npn',   label: 'NPN',   icon: 'npn', defaults: {} },
      { type: 'pnp',   label: 'PNP',   icon: 'pnp', defaults: {} },
      { type: 'nmos',  label: 'N-MOS', icon: 'nmos', defaults: {} },
      { type: 'pmos',  label: 'P-MOS', icon: 'pmos', defaults: {} },
    ],
  },
  {
    group: 'Other',
    items: [
      { type: 'switch',      label: 'Switch',      icon: 'sw',   defaults: {} },
      { type: 'fuse',        label: 'Fuse',         icon: 'fuse', defaults: { value: '1A' } },
      { type: 'motor',       label: 'Motor',        icon: 'mtr',  defaults: {} },
      { type: 'transformer', label: 'Transformer',  icon: 'xfmr', defaults: {} },
      { type: 'relay',       label: 'Relay',        icon: 'rly',  defaults: {} },
      { type: 'ic',          label: 'IC',           icon: 'ic',   defaults: { label: 'IC', w: 100, h: 60, pins: { IN: 'left', OUT: 'right' } } },
      { type: 'opamp',       label: 'Op-Amp',       icon: 'op',   defaults: {} },
      { type: 'arduino',     label: 'Arduino',      icon: 'ard',  defaults: { label: 'UNO', w: 200, h: 90 } },
    ],
  },
];

// Two-terminal types that need (x,y)→(toX,toY)
const CE_TWO_TERM = new Set([
  'resistor', 'capacitor', 'inductor', 'led', 'diode', 'switch', 'pot', 'fuse'
]);

// ═══════════════════════════════════════════════════════════════════════
// CIRCUIT EDITOR
// ═══════════════════════════════════════════════════════════════════════

class CircuitEditor {
  /**
   * @param {string} containerId — DOM element ID for the editor
   * @param {object} [initial] — initial circuit { components, connections }
   */
  constructor(containerId, initial = {}) {
    this.containerId = containerId;
    this.container = document.getElementById(containerId);
    if (!this.container) throw new Error(`CircuitEditor: #${containerId} not found`);

    // Circuit state
    this._nextId = 1;
    this.components = [];
    this.connections = [];  // [{from: 'bat.+', to: 'R1.1'}, ...]

    // Editor state
    this.selected = new Set();  // selected component IDs
    this.selectedWire = null;   // connection index or null
    this._clipboard = null;     // {components, connections} for copy/paste
    this._dragging = null;      // {id, startX, startY, origX, origY}
    this._wiring = null;        // {fromTerm, points: [[x,y],...]} or null
    this._snapEnabled = true;   // grid snapping on/off
    this._zoom = 1;             // zoom level (1 = 100%)
    this._panX = 0;             // viewport pan offset X
    this._panY = 0;             // viewport pan offset Y
    this._panning = false;      // middle-click, ctrl+drag, or space+drag panning
    this._spaceHeld = false;    // spacebar held for pan mode
    this._canvasW = 800;
    this._canvasH = 500;
    this._grid = 10;

    // Render / simulation options (Stage 2 — same controls as the playground)
    this._renderOpts = {
      showComponentLabels: true,
      showNetLabels: true,
      showValues: false,
      animateCurrent: false,
      valueColor: '#f0a44a',
    };
    this._valueOffsets = {};   // drag offsets for solved-value labels, keyed by label id
    this._valueStyles = {};    // per-label style (size/font/color) for solved-value labels
    this._probeMode = false;   // click-to-probe: pin one node V / component I at a time
    this._probes = [];         // [{ kind:'v', key:'R1.1' } | { kind:'i', key:'R1' }]

    // Undo stack
    this._undoStack = [];
    this._redoStack = [];

    // Build UI
    this._buildUI();
    this._bindEvents();

    // Store reference for inline handlers
    this.container.__editor = this;

    // Load circuit: try localStorage first, fall back to initial config
    const loaded = this._autoLoad();
    if (!loaded) {
      if (initial.components) {
        initial.components.forEach(c => {
          c.id = c.id || this._genId(c.type);
          this.components.push({ ...c });
          this._nextId = Math.max(this._nextId, parseInt(c.id.replace(/\D/g, '') || '0') + 1);
        });
      }
      if (initial.connections) {
        this._parseInitialConnections(initial.connections);
      }
    }

    this.render();
  }

  // ═══════════════════════════════════════════════════════════════════
  // UI BUILDING
  // ═══════════════════════════════════════════════════════════════════

  _buildUI() {
    this.container.innerHTML = '';
    this.container.classList.add('ce-editor');

    // Palette
    this._paletteEl = document.createElement('div');
    this._paletteEl.className = 'ce-palette';
    this._buildPalette();
    this.container.appendChild(this._paletteEl);

    // Canvas
    this._canvasEl = document.createElement('div');
    this._canvasEl.className = 'ce-canvas';
    this._svgContainerId = this.containerId + '-svg';
    this._canvasEl.innerHTML = `<div id="${this._svgContainerId}"></div>`;
    this.container.appendChild(this._canvasEl);

    // Resize handle between canvas and right panel
    this._resizeHandle = document.createElement('div');
    this._resizeHandle.className = 'ce-resize-handle';
    this.container.appendChild(this._resizeHandle);

    // Right panel — tabs: Properties / Code
    this._rightEl = document.createElement('div');
    this._rightEl.className = 'ce-right';
    this._rightEl.innerHTML = `
      <div class="ce-right-tabs">
        <button class="ce-tab active" data-tab="props">Properties</button>
        <button class="ce-tab" data-tab="code">Code</button>
      </div>
      <div class="ce-right-body">
        <div class="ce-tab-panel active" data-panel="props"></div>
        <div class="ce-tab-panel" data-panel="code">
          <textarea class="ce-code-edit" spellcheck="false"></textarea>
          <div class="ce-code-actions">
            <button class="ce-btn ce-btn-primary" data-action="apply-code">Apply</button>
            <button class="ce-btn" data-action="reset-code">Reset</button>
            <span class="ce-code-status"></span>
          </div>
        </div>
      </div>
    `;
    this._propsEl = this._rightEl.querySelector('[data-panel="props"]');
    this._propsEl.innerHTML = '<div class="ce-props-empty">Select a component</div>';
    this._codeEl = this._rightEl.querySelector('.ce-code-edit');
    this._codeStatusEl = this._rightEl.querySelector('.ce-code-status');
    this.container.appendChild(this._rightEl);

    // Code panel action buttons (Apply / Reset)
    this._rightEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'apply-code') this._applyCode();
      else if (btn.dataset.action === 'reset-code') {
        this._codeManuallyEdited = false;
        this._updateCodeView();
      }
    });

    // Track manual code edits
    this._codeManuallyEdited = false;
    this._codeEl.addEventListener('input', () => {
      this._codeManuallyEdited = true;
      if (this._codeStatusEl) {
        this._codeStatusEl.textContent = 'Modified — click Apply';
        this._codeStatusEl.style.color = 'var(--muted)';
      }
    });

    // Tab switching
    this._rightEl.querySelectorAll('.ce-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        this._rightEl.querySelectorAll('.ce-tab').forEach(t => t.classList.remove('active'));
        this._rightEl.querySelectorAll('.ce-tab-panel').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        this._rightEl.querySelector(`[data-panel="${tab.dataset.tab}"]`).classList.add('active');
      });
    });

    // Toolbar
    this._toolbarEl = document.createElement('div');
    this._toolbarEl.className = 'ce-toolbar';
    this._toolbarEl.innerHTML = `
      <button class="ce-btn" data-action="undo" title="Undo (Ctrl+Z)">Undo</button>
      <button class="ce-btn" data-action="redo" title="Redo (Ctrl+Y)">Redo</button>
      <span class="ce-toolbar-sep"></span>
      <button class="ce-btn" data-action="rotate" title="Rotate 90° (R)">Rotate</button>
      <button class="ce-btn" data-action="flip" title="Flip (F)">Flip</button>
      <button class="ce-btn" data-action="delete" title="Delete selected">Delete</button>
      <button class="ce-btn" data-action="auto-arrange" title="Auto-arrange">Auto-arrange</button>
      <button class="ce-btn ce-btn-toggle active" data-action="snap-grid" title="Snap to grid (hold Alt to free-position)">Snap</button>
      <button class="ce-btn" data-action="zoom-fit" title="Fit to view (reset zoom)">Fit</button>
      <span class="ce-toolbar-sep"></span>
      <button class="ce-btn ce-btn-primary" data-action="run-sim" title="Solve the DC operating point">▶ Run</button>
      <button class="ce-btn ce-btn-toggle" data-action="toggle-values" title="Show solved V / I on the schematic">Values</button>
      <button class="ce-btn ce-btn-toggle" data-action="probe" title="Probe: click a terminal for its voltage, a component for its current">Probe</button>
      <button class="ce-btn ce-btn-toggle active" data-action="toggle-labels" title="Show component labels">Labels</button>
      <button class="ce-btn ce-btn-toggle" data-action="toggle-anim" title="Animate current flow">Flow</button>
      <input class="ce-btn" type="color" data-action="value-color" value="#f0a44a" title="Solved-value label color" style="width:34px;padding:2px">
      <span class="ce-toolbar-sep"></span>
      <button class="ce-btn" data-action="save-file" title="Save circuit to JSON file">Save</button>
      <button class="ce-btn" data-action="load-file" title="Load circuit from JSON file">Load</button>
      <span class="ce-toolbar-sep"></span>
      <button class="ce-btn ce-btn-primary" data-action="get-code">Copy Code</button>
      <button class="ce-btn" data-action="download-svg">SVG</button>
      <button class="ce-btn" data-action="download-png">PNG</button>
      <button class="ce-btn" data-action="dark-mode" title="Toggle dark mode">Dark</button>
      <button class="ce-btn" data-action="help" title="Keyboard shortcuts (?)">?</button>
      <span class="ce-toolbar-status" id="${this.containerId}-status"></span>
    `;
    this.container.appendChild(this._toolbarEl);

    // Hidden file input for Load
    this._fileInput = document.createElement('input');
    this._fileInput.type = 'file';
    this._fileInput.accept = '.json';
    this._fileInput.style.display = 'none';
    this._fileInput.addEventListener('change', e => this._loadFromFile(e));
    this.container.appendChild(this._fileInput);
  }

  _buildPalette() {
    this._paletteEl.innerHTML = '';

    // Search box
    const search = document.createElement('input');
    search.type = 'text';
    search.placeholder = 'Search components...';
    search.className = 'ce-palette-search';
    search.addEventListener('input', () => this._filterPalette(search.value));
    this._paletteEl.appendChild(search);

    CE_PALETTE.forEach(group => {
      const h = document.createElement('h3');
      h.textContent = group.group;
      h.dataset.group = group.group;
      this._paletteEl.appendChild(h);

      group.items.forEach(item => {
        const div = document.createElement('div');
        div.className = 'ce-palette-item';
        div.dataset.type = item.type;
        div.dataset.searchText = (item.label + ' ' + item.type).toLowerCase();
        div.innerHTML = `<span class="ce-palette-icon">${this._paletteIcon(item.icon)}</span>${item.label}`;
        div.addEventListener('click', () => this._addComponent(item));
        this._paletteEl.appendChild(div);
      });
    });
  }

  _filterPalette(query) {
    const q = query.toLowerCase().trim();
    this._paletteEl.querySelectorAll('.ce-palette-item').forEach(el => {
      el.style.display = !q || el.dataset.searchText.includes(q) ? '' : 'none';
    });
    // Hide empty group headers
    this._paletteEl.querySelectorAll('h3[data-group]').forEach(h => {
      let next = h.nextElementSibling;
      let hasVisible = false;
      while (next && !next.matches('h3')) {
        if (next.style.display !== 'none') hasVisible = true;
        next = next.nextElementSibling;
      }
      h.style.display = hasVisible ? '' : 'none';
    });
  }

  _paletteIcon(icon) {
    // Simple SVG icons for each component type
    const s = {
      bat: '<svg viewBox="0 0 28 20"><line x1="8" y1="4" x2="8" y2="16" stroke="currentColor" stroke-width="2"/><line x1="12" y1="7" x2="12" y2="13" stroke="currentColor" stroke-width="2"/><line x1="16" y1="4" x2="16" y2="16" stroke="currentColor" stroke-width="2"/><line x1="20" y1="7" x2="20" y2="13" stroke="currentColor" stroke-width="2"/><line x1="2" y1="10" x2="8" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="20" y1="10" x2="26" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>',
      vs:  '<svg viewBox="0 0 28 20"><circle cx="14" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="14" y="12" text-anchor="middle" font-size="8" fill="currentColor">V</text></svg>',
      gnd: '<svg viewBox="0 0 28 20"><line x1="14" y1="4" x2="14" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="7" y1="10" x2="21" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="9" y1="13" x2="19" y2="13" stroke="currentColor" stroke-width="1.5"/><line x1="11" y1="16" x2="17" y2="16" stroke="currentColor" stroke-width="1.5"/></svg>',
      res: '<svg viewBox="0 0 28 20"><path d="M2,10 L6,10 L8,4 L10,16 L12,4 L14,16 L16,4 L18,16 L20,4 L22,10 L26,10" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
      cap: '<svg viewBox="0 0 28 20"><line x1="2" y1="10" x2="12" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="4" x2="12" y2="16" stroke="currentColor" stroke-width="1.5"/><line x1="16" y1="4" x2="16" y2="16" stroke="currentColor" stroke-width="1.5"/><line x1="16" y1="10" x2="26" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>',
      ind: '<svg viewBox="0 0 28 20"><path d="M2,10 L6,10 A3,3 0 0,1 12,10 A3,3 0 0,1 18,10 A3,3 0 0,1 24,10 L26,10" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
      pot: '<svg viewBox="0 0 28 20"><path d="M2,12 L6,12 L8,6 L10,18 L12,6 L14,18 L16,6 L18,12 L22,12" fill="none" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="2" x2="12" y2="6" stroke="currentColor" stroke-width="1" marker-end="none"/></svg>',
      led: '<svg viewBox="0 0 28 20"><polygon points="8,4 8,16 18,10" fill="none" stroke="#e74c3c" stroke-width="1.5"/><line x1="18" y1="4" x2="18" y2="16" stroke="#e74c3c" stroke-width="1.5"/><line x1="2" y1="10" x2="8" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="18" y1="10" x2="26" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>',
      dio: '<svg viewBox="0 0 28 20"><polygon points="8,4 8,16 18,10" fill="none" stroke="currentColor" stroke-width="1.5"/><line x1="18" y1="4" x2="18" y2="16" stroke="currentColor" stroke-width="1.5"/><line x1="2" y1="10" x2="8" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="18" y1="10" x2="26" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>',
      sw:  '<svg viewBox="0 0 28 20"><circle cx="8" cy="12" r="2" fill="currentColor"/><circle cx="20" cy="12" r="2" fill="currentColor"/><line x1="8" y1="12" x2="20" y2="5" stroke="currentColor" stroke-width="1.5"/><line x1="2" y1="12" x2="8" y2="12" stroke="currentColor" stroke-width="1.5"/><line x1="20" y1="12" x2="26" y2="12" stroke="currentColor" stroke-width="1.5"/></svg>',
      ic:  '<svg viewBox="0 0 28 20"><rect x="6" y="3" width="16" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="14" y="13" text-anchor="middle" font-size="7" fill="currentColor">IC</text></svg>',
      npn: '<svg viewBox="0 0 28 20"><circle cx="16" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1"/><line x1="2" y1="10" x2="8" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="6" x2="12" y2="14" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="7" x2="20" y2="3" stroke="currentColor" stroke-width="1.2"/><line x1="12" y1="13" x2="20" y2="17" stroke="currentColor" stroke-width="1.2"/></svg>',
      pnp: '<svg viewBox="0 0 28 20"><circle cx="16" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1"/><line x1="2" y1="10" x2="8" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="6" x2="12" y2="14" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="7" x2="20" y2="3" stroke="currentColor" stroke-width="1.2"/><line x1="12" y1="13" x2="20" y2="17" stroke="currentColor" stroke-width="1.2"/></svg>',
      nmos: '<svg viewBox="0 0 28 20"><circle cx="16" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1"/><line x1="2" y1="10" x2="10" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="5" x2="12" y2="15" stroke="currentColor" stroke-width="1.5"/><line x1="14" y1="5" x2="14" y2="8" stroke="currentColor" stroke-width="1.2"/><line x1="14" y1="9" x2="14" y2="11" stroke="currentColor" stroke-width="1.2"/><line x1="14" y1="12" x2="14" y2="15" stroke="currentColor" stroke-width="1.2"/></svg>',
      pmos: '<svg viewBox="0 0 28 20"><circle cx="16" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1"/><line x1="2" y1="10" x2="10" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="5" x2="12" y2="15" stroke="currentColor" stroke-width="1.5"/><line x1="14" y1="5" x2="14" y2="8" stroke="currentColor" stroke-width="1.2"/><line x1="14" y1="9" x2="14" y2="11" stroke="currentColor" stroke-width="1.2"/><line x1="14" y1="12" x2="14" y2="15" stroke="currentColor" stroke-width="1.2"/></svg>',
      fuse: '<svg viewBox="0 0 28 20"><line x1="2" y1="10" x2="8" y2="10" stroke="currentColor" stroke-width="1.5"/><rect x="8" y="6" width="12" height="8" rx="1" fill="none" stroke="currentColor" stroke-width="1.5"/><line x1="20" y1="10" x2="26" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>',
      mtr: '<svg viewBox="0 0 28 20"><circle cx="14" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="14" y="13" text-anchor="middle" font-size="10" font-weight="bold" fill="currentColor">M</text></svg>',
      xfmr: '<svg viewBox="0 0 28 20"><path d="M8,4 A3,3 0 0,0 8,10 A3,3 0 0,0 8,16" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M20,4 A3,3 0 0,1 20,10 A3,3 0 0,1 20,16" fill="none" stroke="currentColor" stroke-width="1.3"/><line x1="13" y1="3" x2="13" y2="17" stroke="currentColor" stroke-width="1"/><line x1="15" y1="3" x2="15" y2="17" stroke="currentColor" stroke-width="1"/></svg>',
      rly: '<svg viewBox="0 0 28 20"><rect x="3" y="4" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="9" y="13" text-anchor="middle" font-size="7" fill="currentColor">RLY</text><line x1="18" y1="14" x2="24" y2="6" stroke="currentColor" stroke-width="1.5"/><circle cx="18" cy="14" r="1.5" fill="currentColor"/></svg>',
      op:  '<svg viewBox="0 0 28 20"><polygon points="4,2 4,18 24,10" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
      ard: '<svg viewBox="0 0 28 20"><rect x="3" y="3" width="22" height="14" rx="2" fill="#e8f4f5" stroke="#00979D" stroke-width="1.2"/><text x="14" y="12" text-anchor="middle" font-size="6" font-weight="bold" fill="#00979D">UNO</text></svg>',
    };
    return s[icon] || '<svg viewBox="0 0 28 20"><rect x="4" y="4" width="20" height="12" fill="none" stroke="currentColor" stroke-width="1"/></svg>';
  }

  // ═══════════════════════════════════════════════════════════════════
  // EVENT BINDING
  // ═══════════════════════════════════════════════════════════════════

  _bindEvents() {
    // Canvas mouse events
    this._canvasEl.addEventListener('mousedown', e => this._onMouseDown(e));
    this._canvasEl.addEventListener('mousemove', e => this._onMouseMove(e));
    this._canvasEl.addEventListener('mouseup', e => this._onMouseUp(e));

    // Mouse wheel zoom
    this._canvasEl.addEventListener('wheel', e => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      const newZoom = Math.max(0.2, Math.min(5, this._zoom * delta));

      // Zoom toward cursor position
      const pt = this._svgPoint(e);
      this._panX += pt.x * (1 - 1 / delta) * (this._zoom / newZoom);
      this._panY += pt.y * (1 - 1 / delta) * (this._zoom / newZoom);
      this._zoom = newZoom;
      this._applyViewBox();
    }, { passive: false });

    // Spacebar for pan mode
    document.addEventListener('keydown', e => {
      if (e.code === 'Space' && !this._wiring && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
        e.preventDefault();
        this._spaceHeld = true;
        this._canvasEl.style.cursor = 'grab';
      }
    });
    document.addEventListener('keyup', e => {
      if (e.code === 'Space') {
        this._spaceHeld = false;
        if (!this._panning) this._canvasEl.style.cursor = 'default';
      }
    });

    // Pan: middle-click, ctrl+drag, or space+drag
    this._canvasEl.addEventListener('mousedown', e => {
      if (e.button === 1 || (e.button === 0 && e.ctrlKey && !this._wiring) || (e.button === 0 && this._spaceHeld)) {
        e.preventDefault();
        this._panning = { startX: e.clientX, startY: e.clientY, origPanX: this._panX, origPanY: this._panY };
        this._canvasEl.style.cursor = 'move';
      }
    });
    document.addEventListener('mousemove', e => {
      if (this._panning) {
        const svgEl = this._canvasEl.querySelector('svg');
        if (!svgEl) return;
        const rect = svgEl.getBoundingClientRect();
        const vb = svgEl.viewBox.baseVal;
        const scaleX = vb.width / rect.width;
        const scaleY = vb.height / rect.height;
        this._panX = this._panning.origPanX - (e.clientX - this._panning.startX) * scaleX;
        this._panY = this._panning.origPanY - (e.clientY - this._panning.startY) * scaleY;
        this._applyViewBox();
      }
    });
    document.addEventListener('mouseup', e => {
      if (this._panning) {
        this._panning = false;
        this._canvasEl.style.cursor = 'default';
      }
    });

    // Keyboard
    document.addEventListener('keydown', e => this._onKeyDown(e));

    // Resize handle for right panel
    this._resizeHandle.addEventListener('mousedown', e => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = this._rightEl.offsetWidth;
      let pendingW = null;

      this.container.classList.add('resizing');

      const applyResize = () => {
        if (pendingW !== null) {
          this.container.style.gridTemplateColumns = `180px 1fr 8px ${pendingW}px`;
          pendingW = null;
        }
      };

      const onMove = ev => {
        const dx = startX - ev.clientX;
        pendingW = Math.max(150, Math.min(500, startW + dx));
        requestAnimationFrame(applyResize);
      };

      const onUp = () => {
        this.container.classList.remove('resizing');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    // Toolbar buttons
    this._toolbarEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'undo') this.undo();
      else if (action === 'redo') this.redo();
      else if (action === 'rotate') this.rotateSelected();
      else if (action === 'flip') this.flipSelected();
      else if (action === 'delete') this.deleteSelected();
      else if (action === 'auto-arrange') this.autoArrange();
      else if (action === 'get-code') this.getCode();
      else if (action === 'download-svg') this.downloadSVG();
      else if (action === 'download-png') this.downloadPNG();
      else if (action === 'snap-grid') this._toggleSnap(btn);
      else if (action === 'zoom-fit') this.zoomFit();
      else if (action === 'dark-mode') this._toggleDarkMode(btn);
      else if (action === 'help') this._toggleHelp();
      else if (action === 'save-file') this.saveToFile();
      else if (action === 'load-file') this._fileInput.click();
      else if (action === 'run-sim') this._runSim();
      else if (action === 'toggle-values') { this.setRenderOption('showValues', !this._renderOpts.showValues); btn.classList.toggle('active', this._renderOpts.showValues); }
      else if (action === 'toggle-labels') { this.setRenderOption('showComponentLabels', !this._renderOpts.showComponentLabels); btn.classList.toggle('active', this._renderOpts.showComponentLabels); }
      else if (action === 'toggle-anim') { this.setRenderOption('animateCurrent', !this._renderOpts.animateCurrent); btn.classList.toggle('active', this._renderOpts.animateCurrent); }
      else if (action === 'probe') { this._probeMode = !this._probeMode; btn.classList.toggle('active', this._probeMode); this.render(); }
    });

    // Value-label color picker fires 'input', not 'click'.
    this._toolbarEl.addEventListener('input', e => {
      const c = e.target.closest('[data-action="value-color"]');
      if (c) this.setRenderOption('valueColor', c.value);
    });
  }

  // Run the DC solve and report a one-line result in the toolbar status.
  _runSim() {
    const sol = this.runSimulation();
    const vbtn = this._toolbarEl.querySelector('[data-action="toggle-values"]');
    if (vbtn) vbtn.classList.add('active');   // runSimulation turns showValues on
    const st = document.getElementById(`${this.containerId}-status`);
    if (!st) return;
    if (!sol || !sol.ok) {
      st.textContent = 'Sim: ' + ((sol && sol.issues && sol.issues[0] && sol.issues[0].msg) || 'could not solve');
      return;
    }
    let supply = null;
    for (const c of this.components)
      if (/battery|source/.test(c.type) && sol.current[c.id] != null) { supply = Math.abs(sol.current[c.id]); break; }
    const warns = (sol.issues || []).filter(i => i.level === 'warn').length;
    st.textContent = 'Solved ✓' + (supply != null ? ` · supply ${(supply * 1000).toFixed(1)} mA` : '')
      + (warns ? ` · ${warns} warning` : '');
  }

  // ═══════════════════════════════════════════════════════════════════
  // SVG COORDINATE HELPERS
  // ═══════════════════════════════════════════════════════════════════

  _svgPoint(e) {
    const svgEl = this._canvasEl.querySelector('svg');
    if (!svgEl) return { x: 0, y: 0 };

    // Use SVG's built-in coordinate transform for accurate conversion
    const pt = svgEl.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svgEl.getScreenCTM();
    if (ctm) {
      const svgPt = pt.matrixTransform(ctm.inverse());
      return { x: svgPt.x, y: svgPt.y };
    }

    // Fallback: manual calculation
    const rect = svgEl.getBoundingClientRect();
    const vb = svgEl.viewBox.baseVal;
    const scaleX = vb.width / rect.width;
    const scaleY = vb.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX + vb.x,
      y: (e.clientY - rect.top) * scaleY + vb.y,
    };
  }

  _snap(v, forceOff) {
    if (!this._snapEnabled || forceOff) return Math.round(v);
    return Math.round(v / this._grid) * this._grid;
  }

  // ═══════════════════════════════════════════════════════════════════
  // MOUSE HANDLERS
  // ═══════════════════════════════════════════════════════════════════

  _onMouseDown(e) {
    if (e.button !== 0) return;
    // Ctrl+click and Space+click are reserved for panning
    if ((e.ctrlKey || this._spaceHeld) && !this._wiring) return;
    const pt = this._svgPoint(e);

    // Check if clicking a terminal dot
    const termEl = e.target.closest('.ce-terminal-dot');
    if (termEl) {
      const term = termEl.dataset.term;
      const svg = this._canvasEl.querySelector('svg');
      const terms = svg && svg._terminals ? svg._terminals.all() : {};
      const termPx = terms[term];

      // If already wiring, complete the connection with waypoints
      if (this._wiring && term !== this._wiring.fromTerm) {
        // Collect waypoints (skip the first point which is the start terminal position)
        const waypoints = this._wiring.points.length > 1
          ? this._wiring.points.slice(1)
          : null;
        this._addConnection(this._wiring.fromTerm, term, waypoints);
        this._wiring = null;
        this._canvasEl.classList.remove('wiring');
        this._clearWirePreview();
        this.render();
        return;
      }

      // Start new wiring — pin the terminal position as first point
      this._wiring = {
        fromTerm: term,
        points: termPx ? [[termPx[0], termPx[1]]] : [[pt.x, pt.y]],
      };
      this._canvasEl.classList.add('wiring');
      this._setStatus('Wire mode — click to pin corners, click a terminal to connect, ESC to cancel');
      return;
    }

    // If wiring, click on empty space pins a waypoint
    if (this._wiring) {
      const sx = this._snap(pt.x);
      const sy = this._snap(pt.y);
      this._wiring.points.push([sx, sy]);
      this._setStatus(`Waypoint pinned (${this._wiring.points.length - 1} corners) — click terminal to finish`);
      return;
    }

    // Check if clicking a component FIRST (components are on top of wires)
    const compId = this._hitTest(pt.x, pt.y);
    if (compId) {
      this._select(compId, e.shiftKey);
      const comp = this.components.find(c => c.id === compId);
      if (comp) {
        this._dragging = {
          id: compId,
          startX: pt.x,
          startY: pt.y,
          origX: comp.x,
          origY: comp.y,
          origToX: comp.toX,
          origToY: comp.toY,
        };
        this._canvasEl.classList.add('dragging');
        this._canvasEl.style.cursor = 'grabbing';
      }
      return;
    }

    // Check if clicking a wire (after components, so components take priority)
    const wireEl = e.target.closest('.ce-wire-hit');
    if (wireEl) {
      const idx = parseInt(wireEl.dataset.wireIdx);
      const conn = this.connections[idx];
      if (!conn) { this._selectWire(idx); return; }

      const svg = this._canvasEl.querySelector('svg');
      const terms = svg && svg._terminals ? svg._terminals.all() : {};
      const fp = terms[conn.from];
      const tp = terms[conn.to];
      if (!fp || !tp) { this._selectWire(idx); return; }

      // Synthesize waypoints if none exist
      if (!conn.waypoints || conn.waypoints.length === 0) {
        if (fp[0] !== tp[0] && fp[1] !== tp[1]) {
          conn.waypoints = [[tp[0], fp[1]]];
        } else {
          conn.waypoints = [[(fp[0] + tp[0]) / 2, (fp[1] + tp[1]) / 2]];
        }
      }

      const allPts = [fp, ...conn.waypoints, tp];
      const seg = this._findNearestSegment(pt.x, pt.y, allPts);

      this._selectWire(idx);
      this._dragging = {
        type: 'wire',
        connIdx: idx,
        startX: pt.x,
        startY: pt.y,
        segIdx: seg.idx,
        segDir: seg.dir,
        origWaypoints: conn.waypoints.map(wp => [...wp]),
        allPtsOrig: allPts.map(p => [...p]),
      };
      this._canvasEl.classList.add('dragging');
      this._canvasEl.style.cursor = seg.dir === 'h' ? 'ns-resize' : 'ew-resize';
      return;
    }

    // Clicked on empty space — deselect
    this._select(null);
  }

  _onMouseMove(e) {
    const pt = this._svgPoint(e);

    // Dragging a component
    if (this._dragging && this._dragging.type !== 'wire') {
      const dx = pt.x - this._dragging.startX;
      const dy = pt.y - this._dragging.startY;
      const comp = this.components.find(c => c.id === this._dragging.id);
      if (!comp) return;

      comp.x = this._snap(this._dragging.origX + dx);
      comp.y = this._snap(this._dragging.origY + dy);
      if (comp.toX !== undefined) {
        comp.toX = this._snap(this._dragging.origToX + dx);
        comp.toY = this._snap(this._dragging.origToY + dy);
      }

      // Clear cached waypoints so A* re-routes live
      this._clearWaypointsForComponent(comp.id);
      this._renderThrottled();
      return;
    }

    // Dragging a wire segment — move perpendicular to segment direction
    if (this._dragging && this._dragging.type === 'wire') {
      const dx = pt.x - this._dragging.startX;
      const dy = pt.y - this._dragging.startY;
      const conn = this.connections[this._dragging.connIdx];
      if (!conn || !this._dragging.origWaypoints) return;

      const origAll = this._dragging.allPtsOrig;
      const segIdx = this._dragging.segIdx;
      const segDir = this._dragging.segDir;
      const last = origAll.length - 1;

      // Build new waypoints list (excluding terminal endpoints)
      // Start from original waypoints
      const wps = this._dragging.origWaypoints.map(wp => [...wp]);

      // Segment endpoints in the full point list:
      // segIdx=0 means first terminal to first waypoint
      // segIdx=last-1 means last waypoint to last terminal
      // Otherwise it's between two waypoints

      // wpIdx: index into waypoints array (0-based, offset by 1 from allPts)
      // segIdx in allPts → waypoint indices are segIdx-1 and segIdx

      if (segDir === 'h') {
        // Horizontal → shift Y
        const shift = dy;

        if (segIdx === 0) {
          // Segment from terminal[0] to wp[0]
          // Terminal is fixed — insert bridge waypoint
          wps[0][1] = origAll[1][1] + shift;
          // Add bridge: from terminal position, go to shifted Y
          wps.unshift([origAll[0][0], origAll[1][1] + shift]);
        } else if (segIdx === last - 1) {
          // Segment from wp[last] to terminal[end]
          const wpIdx = segIdx - 1;
          wps[wpIdx][1] = origAll[segIdx][1] + shift;
          // Add bridge: at terminal X, shifted Y
          wps.push([origAll[last][0], origAll[segIdx][1] + shift]);
        } else {
          // Between two waypoints
          wps[segIdx - 1][1] = origAll[segIdx][1] + shift;
          wps[segIdx][1] = origAll[segIdx + 1][1] + shift;
        }
      } else {
        // Vertical → shift X
        const shift = dx;

        if (segIdx === 0) {
          wps[0][0] = origAll[1][0] + shift;
          wps.unshift([origAll[1][0] + shift, origAll[0][1]]);
        } else if (segIdx === last - 1) {
          const wpIdx = segIdx - 1;
          wps[wpIdx][0] = origAll[segIdx][0] + shift;
          wps.push([origAll[segIdx][0] + shift, origAll[last][1]]);
        } else {
          wps[segIdx - 1][0] = origAll[segIdx][0] + shift;
          wps[segIdx][0] = origAll[segIdx + 1][0] + shift;
        }
      }

      conn.waypoints = wps;
      this._renderThrottled();
      return;
    }

    // Wiring preview
    if (this._wiring) {
      this._renderWirePreview(pt.x, pt.y);
      return;
    }

    // Hover cursor: show grab when over a component, crosshair over terminal
    const termEl = e.target.closest('.ce-terminal-dot');
    if (termEl) {
      this._canvasEl.style.cursor = 'crosshair';
      return;
    }

    const wireEl = e.target.closest('.ce-wire-hit');
    if (wireEl) {
      // Show directional cursor based on segment orientation
      const wIdx = parseInt(wireEl.dataset.wireIdx);
      const conn = this.connections[wIdx];
      if (conn) {
        const svg = this._canvasEl.querySelector('svg');
        const terms = svg && svg._terminals ? svg._terminals.all() : {};
        const fp = terms[conn.from];
        const tp = terms[conn.to];
        if (fp && tp) {
          const allPts = [fp, ...(conn.waypoints || []), tp];
          const seg = this._findNearestSegment(pt.x, pt.y, allPts);
          this._canvasEl.style.cursor = seg.dir === 'h' ? 'ns-resize' : 'ew-resize';
          return;
        }
      }
      this._canvasEl.style.cursor = 'grab';
      return;
    }

    const hoverId = this._hitTest(pt.x, pt.y);
    this._canvasEl.style.cursor = hoverId ? 'grab' : 'default';
  }

  _onMouseUp(e) {
    const pt = this._svgPoint(e);

    // Finish drag
    if (this._dragging) {
      if (this._dragging.type === 'wire') {
        const conn = this.connections[this._dragging.connIdx];
        if (conn && conn.waypoints) {
          // Snap to grid on release
          conn.waypoints = conn.waypoints.map(wp => [
            this._snap(wp[0]),
            this._snap(wp[1]),
          ]);
          this._pushUndo({
            type: 'wire-move',
            connIdx: this._dragging.connIdx,
            oldWaypoints: this._dragging.origWaypoints,
            newWaypoints: conn.waypoints.map(wp => [...wp]),
          });
        }
        this._dragging = null;
        this._canvasEl.classList.remove('dragging');
        this._canvasEl.style.cursor = 'default';
        this.render();
        return;
      }

      const comp = this.components.find(c => c.id === this._dragging.id);
      if (comp) {
        // Record undo
        this._pushUndo({
          type: 'move',
          id: this._dragging.id,
          fromX: this._dragging.origX, fromY: this._dragging.origY,
          fromToX: this._dragging.origToX, fromToY: this._dragging.origToY,
          toX: comp.x, toY: comp.y,
          toToX: comp.toX, toToY: comp.toY,
        });

        // Clear cached waypoints on wires connected to this component
        this._clearWaypointsForComponent(comp.id);
      }
      this._dragging = null;
      this._canvasEl.classList.remove('dragging');
      this._canvasEl.style.cursor = 'default';
      this.render();
      return;
    }

  }

  _onKeyDown(e) {
    // Only handle if editor is focused (or no other input focused)
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      this.deleteSelected();
      e.preventDefault();
    }
    if (e.key === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
      this.undo();
      e.preventDefault();
    }
    if ((e.key === 'y' && (e.ctrlKey || e.metaKey)) ||
        (e.key === 'z' && (e.ctrlKey || e.metaKey) && e.shiftKey)) {
      this.redo();
      e.preventDefault();
    }
    if (e.key === 'Escape' && this._wiring) {
      this._wiring = null;
      this._canvasEl.classList.remove('wiring');
      this._clearWirePreview();
      this.render();
    }
    if (e.key === 'r' && !e.ctrlKey && !e.metaKey && this.selected.size > 0) {
      this.rotateSelected();
      e.preventDefault();
    }
    if (e.key === 'f' && !e.ctrlKey && !e.metaKey && this.selected.size > 0) {
      this.flipSelected();
      e.preventDefault();
    }
    if (e.key === 'c' && (e.ctrlKey || e.metaKey) && this.selected.size > 0) {
      this.copySelected();
      e.preventDefault();
    }
    if (e.key === 'v' && (e.ctrlKey || e.metaKey) && this._clipboard) {
      this.paste();
      e.preventDefault();
    }
    if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
      this._toggleHelp();
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // HIT TESTING
  // ═══════════════════════════════════════════════════════════════════

  _hitTest(px, py) {
    // Check components in reverse order (top-most first)
    for (let i = this.components.length - 1; i >= 0; i--) {
      const c = this.components[i];
      const bounds = this._compBounds(c);
      if (bounds && px >= bounds.x && px <= bounds.x + bounds.w &&
          py >= bounds.y && py <= bounds.y + bounds.h) {
        return c.id;
      }
    }
    return null;
  }

  _compBounds(c) {
    // Generous hit areas for easy selection
    const PAD = 12;
    if (CE_TWO_TERM.has(c.type)) {
      const x1 = Math.min(c.x, c.toX || c.x) - PAD;
      const y1 = Math.min(c.y, c.toY || c.y) - 25;
      const x2 = Math.max(c.x, c.toX || c.x) + PAD;
      const y2 = Math.max(c.y, c.toY || c.y) + 25;
      return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }
    if (c.type === 'battery' || c.type === 'voltage_source') {
      return { x: c.x - 25, y: c.y - 30, w: 50, h: 60 };
    }
    if (c.type === 'arduino') {
      const w = (c.w || 180) + PAD * 2, h = (c.h || 120) + PAD * 2;
      return { x: c.x - w / 2, y: c.y - h / 2, w, h };
    }
    if (c.type === 'ic') {
      const w = (c.w || 80) + PAD * 2, h = (c.h || 50) + PAD * 2;
      return { x: c.x - w / 2, y: c.y - h / 2, w, h };
    }
    if (c.type === 'opamp') {
      const w = (c.w || 60) + PAD * 2, h = (c.h || 50) + PAD * 2;
      return { x: c.x - w / 2, y: c.y - h / 2, w, h };
    }
    if (c.type === 'ground') {
      return { x: c.x - 15, y: c.y - 10, w: 30, h: 35 };
    }
    return { x: c.x - 20, y: c.y - 20, w: 40, h: 40 };
  }

  // ═══════════════════════════════════════════════════════════════════
  // ZOOM / PAN
  // ═══════════════════════════════════════════════════════════════════

  _applyViewBox() {
    const svg = this._canvasEl.querySelector('svg');
    if (!svg) return;
    const vw = this._canvasW / this._zoom;
    const vh = this._canvasH / this._zoom;
    svg.setAttribute('viewBox', `${this._panX} ${this._panY} ${vw} ${vh}`);
  }

  zoomFit() {
    this._zoom = 1;
    this._panX = 0;
    this._panY = 0;
    this.render();
    this._setStatus('Zoom: 100%');
  }

  // ═══════════════════════════════════════════════════════════════════
  // WIRE WAYPOINT MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Find which segment of a point list is nearest to (px, py).
   * Returns { idx, dir } where idx is the segment index and
   * dir is 'h' (horizontal) or 'v' (vertical).
   */
  _findNearestSegment(px, py, pts) {
    let bestDist = Infinity;
    let bestIdx = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const dist = this._pointToSegmentDist(px, py, x1, y1, x2, y2);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    const [x1, y1] = pts[bestIdx];
    const [x2, y2] = pts[bestIdx + 1];
    const dir = Math.abs(x2 - x1) >= Math.abs(y2 - y1) ? 'h' : 'v';

    return { idx: bestIdx, dir };
  }

  /** Distance from point (px,py) to line segment (x1,y1)-(x2,y2) */
  _pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  /** Clear cached waypoints on all connections involving a component */
  _clearWaypointsForComponent(compId) {
    this.connections.forEach(conn => {
      if (conn.from.startsWith(compId + '.') || conn.to.startsWith(compId + '.')) {
        delete conn.waypoints;
      }
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // AUTO-FIT CANVAS
  // ═══════════════════════════════════════════════════════════════════

  _autoFitCanvas() {
    if (this.components.length === 0) {
      this._canvasW = 600;
      this._canvasH = 400;
      return;
    }

    const PAD = 80;
    let maxX = 0, maxY = 0;

    this.components.forEach(c => {
      const b = this._compBounds(c);
      if (b) {
        maxX = Math.max(maxX, b.x + b.w);
        maxY = Math.max(maxY, b.y + b.h);
      }
    });

    // Add padding for return wires and labels
    this._canvasW = Math.max(600, Math.ceil((maxX + PAD) / 10) * 10);
    this._canvasH = Math.max(400, Math.ceil((maxY + PAD + 60) / 10) * 10);
  }

  // ═══════════════════════════════════════════════════════════════════
  // COMPONENT MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════

  _genId(type) {
    const prefix = {
      battery: 'bat', voltage_source: 'VS', ground: 'GND',
      resistor: 'R', capacitor: 'C', inductor: 'L',
      led: 'LED', diode: 'D', switch: 'SW', pot: 'POT',
      ic: 'U', opamp: 'OP',
    };
    const p = prefix[type] || 'X';
    const id = p + this._nextId;
    this._nextId++;
    return id;
  }

  _addComponent(paletteItem) {
    const id = this._genId(paletteItem.type);
    const cx = this._canvasW / 2;
    const cy = this._canvasH / 2;

    const comp = {
      id,
      type: paletteItem.type,
      label: id,
      ...paletteItem.defaults,
    };

    if (CE_TWO_TERM.has(paletteItem.type)) {
      comp.x = this._snap(cx - 60);
      comp.y = this._snap(cy);
      comp.toX = this._snap(cx + 60);
      comp.toY = this._snap(cy);
    } else {
      comp.x = this._snap(cx);
      comp.y = this._snap(cy);
    }

    this.components.push(comp);
    this._pushUndo({ type: 'add', comp: { ...comp } });
    this._select(id);
    this.render();
  }

  _addConnection(fromTerm, toTerm, waypoints) {
    // Avoid duplicate connections
    const exists = this.connections.some(
      c => (c.from === fromTerm && c.to === toTerm) ||
           (c.from === toTerm && c.to === fromTerm)
    );
    if (exists) return;

    const conn = { from: fromTerm, to: toTerm };
    if (waypoints && waypoints.length > 0) {
      conn.waypoints = waypoints;
    }
    this.connections.push(conn);
    this._pushUndo({ type: 'connect', from: fromTerm, to: toTerm, waypoints: conn.waypoints });
    this._setStatus(`Connected ${fromTerm} to ${toTerm}` + (waypoints ? ` (${waypoints.length} waypoints)` : ''));
  }

  deleteSelected() {
    // Delete selected wire
    if (this.selectedWire !== null) {
      this.deleteSelectedWire();
      return;
    }

    if (this.selected.size === 0) return;

    // Delete all selected components
    const deletedComps = [];
    const deletedConns = [];
    for (const id of this.selected) {
      const comp = this.components.find(c => c.id === id);
      if (!comp) continue;
      deletedComps.push({ ...comp });
      const conns = this.connections.filter(
        c => c.from.startsWith(id + '.') || c.to.startsWith(id + '.')
      );
      deletedConns.push(...conns);
      this.connections = this.connections.filter(
        c => !c.from.startsWith(id + '.') && !c.to.startsWith(id + '.')
      );
      this.components = this.components.filter(c => c.id !== id);
    }

    this._pushUndo({ type: 'delete-multi', comps: deletedComps, connections: deletedConns });
    this._select(null);
    this.render();
  }

  // ═══════════════════════════════════════════════════════════════════
  // ROTATE + FLIP
  // ═══════════════════════════════════════════════════════════════════

  rotateSelected() {
    if (this.selected.size === 0) return;
    for (const id of this.selected) {
      const comp = this.components.find(c => c.id === id);
      if (!comp) continue;
      if (CE_TWO_TERM.has(comp.type)) {
        const cx = (comp.x + comp.toX) / 2, cy = (comp.y + comp.toY) / 2;
        const dx = comp.toX - comp.x, dy = comp.toY - comp.y;
        comp.x = this._snap(cx - dy / 2); comp.y = this._snap(cy + dx / 2);
        comp.toX = this._snap(cx + dy / 2); comp.toY = this._snap(cy - dx / 2);
      } else {
        comp.orient = comp.orient === 'horizontal' ? 'vertical' : 'horizontal';
      }
      this._clearWaypointsForComponent(id);
    }
    this._pushUndo({ type: 'rotate', ids: [...this.selected] });
    this.render();
    this._setStatus('Rotated ' + this.selected.size + ' component(s)');
  }

  flipSelected() {
    if (this.selected.size === 0) return;
    for (const id of this.selected) {
      const comp = this.components.find(c => c.id === id);
      if (!comp) continue;
      if (CE_TWO_TERM.has(comp.type)) {
        const t = comp.x; comp.x = comp.toX; comp.toX = t;
        const t2 = comp.y; comp.y = comp.toY; comp.toY = t2;
      } else {
        comp.orient = comp.orient === 'horizontal' ? 'vertical' : 'horizontal';
      }
      this._clearWaypointsForComponent(id);
    }
    this._pushUndo({ type: 'flip', ids: [...this.selected] });
    this.render();
    this._setStatus('Flipped ' + this.selected.size + ' component(s)');
  }

  // ═══════════════════════════════════════════════════════════════════
  // COPY / PASTE
  // ═══════════════════════════════════════════════════════════════════

  copySelected() {
    if (this.selected.size === 0) return;
    const ids = this.selected;
    const comps = this.components.filter(c => ids.has(c.id)).map(c => ({ ...c }));
    const conns = this.connections.filter(c => {
      const fId = c.from.split('.')[0], tId = c.to.split('.')[0];
      return ids.has(fId) && ids.has(tId);
    }).map(c => ({ from: c.from, to: c.to }));
    this._clipboard = { components: comps, connections: conns };
    this._setStatus('Copied ' + comps.length + ' component(s)');
  }

  paste() {
    if (!this._clipboard) return;
    const offset = 30; // paste offset
    const idMap = {}; // old id → new id

    // Clone components with new IDs and offset positions
    const newComps = this._clipboard.components.map(c => {
      const newId = this._genId(c.type);
      idMap[c.id] = newId;
      const nc = { ...c, id: newId, label: newId };
      nc.x = (nc.x || 0) + offset;
      nc.y = (nc.y || 0) + offset;
      if (nc.toX !== undefined) { nc.toX += offset; nc.toY += offset; }
      return nc;
    });

    // Clone connections with remapped IDs
    const newConns = this._clipboard.connections.map(c => {
      const fParts = c.from.split('.');
      const tParts = c.to.split('.');
      return {
        from: (idMap[fParts[0]] || fParts[0]) + '.' + fParts[1],
        to: (idMap[tParts[0]] || tParts[0]) + '.' + tParts[1],
      };
    });

    newComps.forEach(c => this.components.push(c));
    newConns.forEach(c => this.connections.push(c));

    this._pushUndo({ type: 'paste', comps: newComps.map(c => ({ ...c })), connections: newConns });

    // Select the pasted components
    this.selected.clear();
    newComps.forEach(c => this.selected.add(c.id));

    this.render();
    this._setStatus('Pasted ' + newComps.length + ' component(s)');
  }

  // ═══════════════════════════════════════════════════════════════════
  // SELECTION + PROPERTIES
  // ═══════════════════════════════════════════════════════════════════

  _select(id, addToSelection) {
    this.selectedWire = null;
    if (id === null) {
      this.selected.clear();
    } else if (addToSelection) {
      if (this.selected.has(id)) this.selected.delete(id);
      else this.selected.add(id);
    } else {
      this.selected.clear();
      this.selected.add(id);
    }
    this._updateProps();
    this.render();
  }

  _selectWire(idx) {
    if (idx < 0 || idx >= this.connections.length) return;
    this.selected.clear();
    this.selectedWire = idx;
    const conn = this.connections[idx];
    this._propsEl.innerHTML = `
      <h3>Wire</h3>
      <div class="ce-prop-row">
        <label>From</label>
        <input type="text" value="${conn.from}" disabled>
      </div>
      <div class="ce-prop-row">
        <label>To</label>
        <input type="text" value="${conn.to}" disabled>
      </div>
      <div style="margin-top:12px;">
        <button class="ce-btn" onclick="document.getElementById('${this.containerId}').__editor.deleteSelectedWire()">Delete wire</button>
      </div>
    `;
    this.render();
  }

  deleteSelectedWire() {
    if (this.selectedWire === null) return;
    const conn = this.connections[this.selectedWire];
    if (!conn) return;
    this.connections.splice(this.selectedWire, 1);
    this._pushUndo({ type: 'disconnect', from: conn.from, to: conn.to, waypoints: conn.waypoints, idx: this.selectedWire });
    this.selectedWire = null;
    this._updateProps();
    this.render();
    this._setStatus('Wire deleted');
  }

  _updateProps() {
    if (this.selected.size === 0) {
      this._propsEl.innerHTML = '<div class="ce-props-empty">Select a component</div>';
      return;
    }

    if (this.selected.size > 1) {
      this._propsEl.innerHTML = `<div class="ce-props-empty">${this.selected.size} components selected<br><small>R=rotate, F=flip, Del=delete<br>Ctrl+C=copy, Ctrl+V=paste</small></div>`;
      return;
    }

    const comp = this.components.find(c => this.selected.has(c.id));
    if (!comp) return;

    let html = `<h3>Properties</h3>`;

    // Common fields
    html += this._propField('ID', 'id', comp.id);
    html += `<div class="ce-prop-row"><label>Type</label><input type="text" value="${comp.type}" disabled></div>`;
    html += this._propField('Label', 'label', comp.label || '');
    html += this._propField('Value', 'value', comp.value || '');

    // Type-specific fields
    if (comp.type === 'battery' || comp.type === 'voltage_source' || comp.type === 'ground') {
      html += this._propSelect('Orientation', 'orient', comp.orient || 'vertical', ['vertical', 'horizontal']);
    }

    // Rotation for point components (arbitrary angle)
    if (!CE_TWO_TERM.has(comp.type)) {
      html += this._propField('Rotation', 'rotation', comp.rotation || 0, 'number');
    }

    // Two-terminal: length control
    if (CE_TWO_TERM.has(comp.type) && comp.toX !== undefined) {
      const len = Math.round(Math.hypot(comp.toX - comp.x, comp.toY - comp.y));
      html += this._propField('Length', '_length', len, 'number');
    }

    // Stroke width (all components)
    html += this._propField('Stroke', 'strokeWidth', comp.strokeWidth || 2, 'number');

    // Type-specific style controls
    if (comp.type === 'resistor') {
      html += this._propField('Peaks', 'peaks', comp.peaks || 6, 'number');
      html += this._propField('Amplitude', 'amplitude', comp.amplitude || 8, 'number');
      html += this._propSelect('Style', 'bodyStyle', comp.bodyStyle || 'american', ['american', 'european']);
      html += this._propCheck('Variable', 'variable', !!comp.variable);
    }

    if (comp.type === 'capacitor') {
      html += this._propField('Plate Height', 'plateHeight', comp.plateHeight || 16, 'number');
      html += this._propField('Gap', 'gap', comp.gap || 6, 'number');
      html += this._propCheck('Polarized', 'polarized', !!comp.polarized);
    }

    if (comp.type === 'inductor') {
      html += this._propField('Bumps', 'bumps', comp.bumps || 4, 'number');
    }

    if (comp.type === 'diode') {
      html += this._propField('Triangle H', 'triangleHeight', comp.triangleHeight || 10, 'number');
      html += this._propSelect('Variant', 'variant', comp.variant || 'standard', ['standard', 'zener', 'schottky']);
      html += this._propField('Fill Color', 'fillColor', comp.fillColor || '', 'color');
    }

    if (comp.type === 'led') {
      html += this._propField('Triangle H', 'triangleHeight', comp.triangleHeight || 10, 'number');
      html += this._propField('Arrow Size', 'arrowSize', comp.arrowSize || 8, 'number');
      html += this._propField('Fill Color', 'fillColor', comp.fillColor || '', 'color');
    }

    if (comp.type === 'npn' || comp.type === 'pnp') {
      html += this._propCheck('Darlington', 'variant', comp.variant === 'darlington');
    }

    // Show Pins toggle (all components)
    html += this._propCheck('Show Pins', 'showPins', !!comp.showPins);

    if (comp.type === 'led' || comp.type === 'diode' || comp.type === 'resistor' ||
        comp.type === 'capacitor' || comp.type === 'inductor') {
      html += this._propField('Color', 'color', comp.color || '', 'color');
    }

    if (comp.type === 'npn' || comp.type === 'pnp' || comp.type === 'nmos' || comp.type === 'pmos') {
      html += this._propField('Circle Radius', 'circleRadius', comp.circleRadius || 18, 'number');
      html += this._propField('Pin Length', 'pinLength', comp.pinLength || 15, 'number');
    }

    if (comp.type === 'ic' || comp.type === 'opamp') {
      html += this._propField('Width', 'w', comp.w || '', 'number');
      html += this._propField('Height', 'h', comp.h || '', 'number');
      html += this._propField('Color', 'color', comp.color || '', 'color');
    }

    if (comp.type === 'ic') {
      html += this._propField('Sub-label', 'sublabel', comp.sublabel || '');
    }

    if (comp.type === 'opamp') {
      html += this._propCheck('Show Power Pins', 'showPower', !!comp.showPower);
    }

    // Position info
    html += `<div class="ce-prop-row" style="margin-top:12px;border-top:1px solid var(--border);padding-top:8px;">
      <label>Position</label>
      <span style="font-size:0.75rem;color:var(--muted)">x: ${Math.round(comp.x)}, y: ${Math.round(comp.y)}`;
    if (comp.toX !== undefined) html += ` → ${Math.round(comp.toX)}, ${Math.round(comp.toY)}`;
    html += `</span></div>`;

    this._propsEl.innerHTML = html;

    // Bind input/select changes — 'input' for real-time, 'change' for selects
    this._propsEl.querySelectorAll('[data-prop]').forEach(el => {
      const handler = () => {
        const prop = el.dataset.prop;
        const oldVal = comp[prop];
        let newVal = el.value;

        // Type conversion for numeric/boolean fields
        if (el.type === 'number' && newVal !== '') newVal = parseFloat(newVal);
        if (el.type === 'checkbox') {
          // Special: variant checkbox sets string value, not boolean
          if (prop === 'variant') {
            newVal = el.checked ? 'darlington' : undefined;
          } else {
            newVal = el.checked;
          }
        }

        // Special: _length adjusts toX/toY
        if (prop === '_length' && CE_TWO_TERM.has(comp.type) && comp.toX !== undefined) {
          const oldLen = Math.hypot(comp.toX - comp.x, comp.toY - comp.y);
          const newLen = parseFloat(el.value) || oldLen;
          if (oldLen > 0) {
            const dx = comp.toX - comp.x, dy = comp.toY - comp.y;
            const scale = newLen / oldLen;
            comp.toX = Math.round(comp.x + dx * scale);
            comp.toY = Math.round(comp.y + dy * scale);
          }
          this._clearWaypointsForComponent(comp.id);
          this._pushUndo({ type: 'edit', id: comp.id, prop: '_length', oldVal: Math.round(oldLen), newVal: Math.round(newLen) });
          this.render();
          return;
        }

        // Color input: empty means remove custom color
        if (el.dataset.inputtype === 'color' && newVal === '') { delete comp[prop]; }
        else { comp[prop] = newVal; }

        this._clearWaypointsForComponent(comp.id);
        this._pushUndo({ type: 'edit', id: comp.id, prop, oldVal, newVal });
        this.render();
      };
      if (el.tagName === 'SELECT') {
        el.addEventListener('change', handler);
      } else if (el.type === 'checkbox') {
        el.addEventListener('change', handler);
      } else {
        el.addEventListener('input', handler);
      }
    });
  }

  _propField(label, prop, value, type) {
    const inputType = type === 'number' ? 'number' : type === 'color' ? 'text' : 'text';
    const extra = type === 'color' ? ` data-inputtype="color" placeholder="#2980b9"` : '';
    return `<div class="ce-prop-row"><label>${label}</label><input type="${inputType}" data-prop="${prop}" value="${value}"${extra}></div>`;
  }

  _propSelect(label, prop, value, options) {
    const opts = options.map(o => `<option value="${o}"${o === value ? ' selected' : ''}>${o}</option>`).join('');
    return `<div class="ce-prop-row"><label>${label}</label><select data-prop="${prop}">${opts}</select></div>`;
  }

  _propCheck(label, prop, checked) {
    return `<div class="ce-prop-row"><label style="display:inline;cursor:pointer"><input type="checkbox" data-prop="${prop}"${checked ? ' checked' : ''} style="width:auto;margin-right:6px"> ${label}</label></div>`;
  }

  // ═══════════════════════════════════════════════════════════════════
  // UNDO / REDO
  // ═══════════════════════════════════════════════════════════════════

  _pushUndo(cmd) {
    this._undoStack.push(cmd);
    this._redoStack = []; // clear redo on new action
  }

  undo() {
    if (this._undoStack.length === 0) return;
    const cmd = this._undoStack.pop();
    this._redoStack.push(cmd);
    this._reverseCommand(cmd);
    this.render();
  }

  redo() {
    if (this._redoStack.length === 0) return;
    const cmd = this._redoStack.pop();
    this._undoStack.push(cmd);
    this._applyCommand(cmd);
    this.render();
  }

  _reverseCommand(cmd) {
    if (cmd.type === 'label-move') {
      this._setLabelOffset(cmd.labelId, -cmd.ddx, -cmd.ddy);
    } else if (cmd.type === 'label-style') {
      const t = this._labelTarget(cmd.labelId);
      if (t) t.set(cmd.oldStyle ? { ...cmd.oldStyle } : null);
    } else if (cmd.type === 'add') {
      this.components = this.components.filter(c => c.id !== cmd.comp.id);
    } else if (cmd.type === 'delete') {
      this.components.push({ ...cmd.comp });
      cmd.connections.forEach(c => this.connections.push({ ...c }));
    } else if (cmd.type === 'move') {
      const comp = this.components.find(c => c.id === cmd.id);
      if (comp) {
        comp.x = cmd.fromX; comp.y = cmd.fromY;
        if (cmd.fromToX !== undefined) { comp.toX = cmd.fromToX; comp.toY = cmd.fromToY; }
      }
    } else if (cmd.type === 'connect') {
      this.connections = this.connections.filter(
        c => !(c.from === cmd.from && c.to === cmd.to)
      );
    } else if (cmd.type === 'disconnect') {
      const conn = { from: cmd.from, to: cmd.to };
      if (cmd.waypoints) conn.waypoints = cmd.waypoints;
      this.connections.splice(cmd.idx, 0, conn);
    } else if (cmd.type === 'wire-move') {
      const conn = this.connections[cmd.connIdx];
      if (conn) conn.waypoints = cmd.oldWaypoints ? cmd.oldWaypoints.map(wp => [...wp]) : undefined;
    } else if (cmd.type === 'delete-multi') {
      cmd.comps.forEach(c => this.components.push({ ...c }));
      cmd.connections.forEach(c => this.connections.push({ ...c }));
    } else if (cmd.type === 'paste') {
      cmd.comps.forEach(pc => {
        this.components = this.components.filter(c => c.id !== pc.id);
      });
      cmd.connections.forEach(pc => {
        this.connections = this.connections.filter(c => !(c.from === pc.from && c.to === pc.to));
      });
    } else if (cmd.type === 'rotate' || cmd.type === 'flip') {
      const ids = cmd.ids || [cmd.id];
      for (const id of ids) {
        const comp = this.components.find(c => c.id === id);
        if (!comp) continue;
        if (cmd.type === 'rotate') {
          if (CE_TWO_TERM.has(comp.type)) {
            const cx = (comp.x + comp.toX) / 2, cy = (comp.y + comp.toY) / 2;
            const dx = comp.toX - comp.x, dy = comp.toY - comp.y;
            comp.x = Math.round(cx + dy / 2); comp.y = Math.round(cy - dx / 2);
            comp.toX = Math.round(cx - dy / 2); comp.toY = Math.round(cy + dx / 2);
          } else {
            comp.orient = comp.orient === 'horizontal' ? 'vertical' : 'horizontal';
          }
        } else {
          if (CE_TWO_TERM.has(comp.type)) {
            const t = comp.x; comp.x = comp.toX; comp.toX = t;
            const t2 = comp.y; comp.y = comp.toY; comp.toY = t2;
          } else {
            comp.orient = comp.orient === 'horizontal' ? 'vertical' : 'horizontal';
          }
        }
        this._clearWaypointsForComponent(id);
      }
    } else if (cmd.type === 'edit') {
      const comp = this.components.find(c => c.id === cmd.id);
      if (comp) comp[cmd.prop] = cmd.oldVal;
    }
  }

  _applyCommand(cmd) {
    if (cmd.type === 'add') {
      this.components.push({ ...cmd.comp });
    } else if (cmd.type === 'delete') {
      this.components = this.components.filter(c => c.id !== cmd.comp.id);
      cmd.connections.forEach(rc => {
        this.connections = this.connections.filter(
          c => !(c.from === rc.from && c.to === rc.to)
        );
      });
    } else if (cmd.type === 'move') {
      const comp = this.components.find(c => c.id === cmd.id);
      if (comp) {
        comp.x = cmd.toX; comp.y = cmd.toY;
        if (cmd.toToX !== undefined) { comp.toX = cmd.toToX; comp.toY = cmd.toToY; }
      }
    } else if (cmd.type === 'connect') {
      const conn = { from: cmd.from, to: cmd.to };
      if (cmd.waypoints) conn.waypoints = cmd.waypoints;
      this.connections.push(conn);
    } else if (cmd.type === 'disconnect') {
      this.connections = this.connections.filter(
        c => !(c.from === cmd.from && c.to === cmd.to)
      );
    } else if (cmd.type === 'wire-move') {
      const conn = this.connections[cmd.connIdx];
      if (conn) conn.waypoints = cmd.newWaypoints ? cmd.newWaypoints.map(wp => [...wp]) : undefined;
    } else if (cmd.type === 'delete-multi') {
      cmd.comps.forEach(c => {
        this.components = this.components.filter(x => x.id !== c.id);
      });
      cmd.connections.forEach(c => {
        this.connections = this.connections.filter(x => !(x.from === c.from && x.to === c.to));
      });
    } else if (cmd.type === 'paste') {
      cmd.comps.forEach(c => this.components.push({ ...c }));
      cmd.connections.forEach(c => this.connections.push({ ...c }));
    } else if (cmd.type === 'rotate' || cmd.type === 'flip') {
      const ids = cmd.ids || [cmd.id];
      for (const id of ids) {
        const comp = this.components.find(c => c.id === id);
        if (!comp) continue;
        if (cmd.type === 'rotate') {
          if (CE_TWO_TERM.has(comp.type)) {
            const cx = (comp.x + comp.toX) / 2, cy = (comp.y + comp.toY) / 2;
            const dx = comp.toX - comp.x, dy = comp.toY - comp.y;
            comp.x = Math.round(cx - dy / 2); comp.y = Math.round(cy + dx / 2);
            comp.toX = Math.round(cx + dy / 2); comp.toY = Math.round(cy - dx / 2);
          } else {
            comp.orient = comp.orient === 'horizontal' ? 'vertical' : 'horizontal';
          }
        } else {
          if (CE_TWO_TERM.has(comp.type)) {
            const t = comp.x; comp.x = comp.toX; comp.toX = t;
            const t2 = comp.y; comp.y = comp.toY; comp.toY = t2;
          } else {
            comp.orient = comp.orient === 'horizontal' ? 'vertical' : 'horizontal';
          }
        }
        this._clearWaypointsForComponent(id);
      }
    } else if (cmd.type === 'edit') {
      const comp = this.components.find(c => c.id === cmd.id);
      if (comp) comp[cmd.prop] = cmd.newVal;
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // RENDERING
  // ═══════════════════════════════════════════════════════════════════

  render() {
    // Auto-fit viewBox to component positions
    this._autoFitCanvas();

    // Build drawCircuit config
    const config = {
      width: this._canvasW,
      height: this._canvasH,
      grid: this._grid,
      showGrid: true,
      skipNearMiss: true,
      showValidation: false,
      components: this.components.map(c => ({ ...c })),
      wires: [],
      junctions: [],
      // Stage 2: label visibility + solved-value overlay, driven by the toolbar controls.
      showComponentLabels: this._renderOpts.showComponentLabels,
      showNetLabels: this._renderOpts.showNetLabels,
      showValues: this._renderOpts.showValues,
      animateCurrent: this._renderOpts.animateCurrent,
      valueColor: this._renderOpts.valueColor,
      valueOffsets: this._valueOffsets,
      valueStyles: this._valueStyles,
    };

    // Route wires via A*
    // _wireToConnIdx maps SVG wire path index → this.connections index
    this._wireToConnIdx = [];

    if (this.connections.length > 0 && typeof CircuitRouter !== 'undefined') {
      // Probe render: components only, no wires/routing/validation
      const probeConfig = { ...config, probeOnly: true };
      const probeSvg = drawCircuit(this._svgContainerId, probeConfig);
      if (probeSvg && probeSvg._terminals) {
        const terms = probeSvg._terminals.all();
        const router = new CircuitRouter(this._canvasW, this._canvasH, {
          cellSize: this._grid,
          componentPadding: 4,
        });

        // Add obstacles from body bounds
        config.components.forEach(comp => {
          if (typeof getComponentBodyBounds === 'function') {
            const bounds = getComponentBodyBounds(comp);
            if (bounds) router.addObstacle(bounds, 0);
          }
        });

        // Build wires: use cached waypoints if available, A* router otherwise
        const netIdToConnIdx = {};

        this.connections.forEach((conn, idx) => {
          const fp = terms[conn.from];
          const tp = terms[conn.to];
          if (!fp || !tp) return;

          if (conn.waypoints) {
            // Cached/hand-drawn waypoints — use directly
            config.wires.push([conn.from, ...conn.waypoints, conn.to]);
            this._wireToConnIdx.push(idx);
          } else {
            // No cached path — route via A*
            const netId = `${conn.from}->${conn.to}`;
            router.addNet(netId, { x: fp[0], y: fp[1] }, { x: tp[0], y: tp[1] });
            netIdToConnIdx[netId] = idx;
          }
        });

        const results = router.route();
        results.forEach(r => {
          if (!r.success || !r.pixelPath) return;
          const parts = r.id.split('->');
          const connIdx = netIdToConnIdx[r.id];

          // Cache A* waypoints on the connection (intermediate points only)
          const waypoints = [];
          for (let i = 1; i < r.pixelPath.length - 1; i++) waypoints.push(r.pixelPath[i]);
          if (connIdx !== undefined && connIdx >= 0) {
            this.connections[connIdx].waypoints = waypoints.length > 0 ? waypoints : undefined;
          }

          const wire = [parts[0], ...waypoints, parts[1]];
          config.wires.push(wire);
          this._wireToConnIdx.push(connIdx ?? -1);
        });

        // Junctions
        const termCount = {};
        this.connections.forEach(c => {
          termCount[c.from] = (termCount[c.from] || 0) + 1;
          termCount[c.to] = (termCount[c.to] || 0) + 1;
        });
        Object.entries(termCount).forEach(([term, count]) => {
          if (count > 1 && terms[term]) config.junctions.push(terms[term]);
        });
      }
    }

    // Render
    const svg = drawCircuit(this._svgContainerId, config);
    if (!svg) return;

    // Align SVG content to top-left for accurate mouse coordinates
    svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');

    // Apply zoom/pan
    if (this._zoom !== 1 || this._panX !== 0 || this._panY !== 0) {
      this._applyViewBox();
    }

    // Add interactive overlays
    this._addWireHitAreas(svg);
    this._addTerminalDots(svg);
    this._addSelectionHighlight(svg);
    this._addWireSelectionHighlight(svg);
    this._addLabelHandles(svg);
    this._renderProbes(svg);

    this._setStatus(`${this.components.length} components, ${this.connections.length} connections`);

    // Update live code view and auto-save
    this._updateCodeView();
    this._autoSave();
  }

  /** Set a label or simulation render option (see this._renderOpts) and redraw. */
  setRenderOption(key, value) {
    if (key in this._renderOpts) { this._renderOpts[key] = value; this.render(); }
  }

  /** Solve the circuit's DC operating point, show the solved values, and return the result. */
  runSimulation() {
    if (typeof solveDC !== 'function') return { ok: false, issues: [{ level: 'warn', msg: 'circuit-solve.js not loaded' }] };
    const edges = this.connections.map(c => ({ from: c.from, to: c.to }));
    const sol = solveDC(this.components.map(c => ({ ...c })), edges, {});
    this._renderOpts.showValues = true;
    this.render();
    return sol;
  }

  _renderThrottled() {
    if (this._renderRAF) return;
    this._renderRAF = requestAnimationFrame(() => {
      this._renderRAF = null;
      this.render();
    });
  }

  _addTerminalDots(svg) {
    if (!svg._terminals) return;
    const terms = svg._terminals.all();
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('data-layer', 'editor-terminals');

    for (const [name, [x, y]] of Object.entries(terms)) {
      // Invisible large hit area for easy clicking
      const hitArea = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      hitArea.setAttribute('cx', x);
      hitArea.setAttribute('cy', y);
      hitArea.setAttribute('r', 12);
      hitArea.setAttribute('fill', 'transparent');
      hitArea.classList.add('ce-terminal-dot');
      hitArea.dataset.term = name;
      g.appendChild(hitArea);

      // Visible dot
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', x);
      circle.setAttribute('cy', y);
      circle.setAttribute('r', 4);
      circle.setAttribute('fill', 'transparent');
      circle.setAttribute('stroke', 'var(--accent)');
      circle.setAttribute('stroke-width', '1.5');
      circle.setAttribute('opacity', '0.5');
      circle.setAttribute('pointer-events', 'none');

      // Highlight connected terminals
      const isConnected = this.connections.some(c => c.from === name || c.to === name);
      if (isConnected) {
        circle.setAttribute('fill', 'var(--accent)');
        circle.setAttribute('opacity', '0.7');
      }

      g.appendChild(circle);
    }
    svg.appendChild(g);
  }

  /**
   * Make every label (component name/value, net label, solved V/I) interactive: DRAG to
   * reposition (stores a pixel offset that follows the part), or CLICK to open a small
   * popover for its size / font / color. Each label carries a data-label-id from drawCircuit.
   */
  _addLabelHandles(svg) {
    // Raise the label groups above the terminal/wire overlays so they can be grabbed.
    ['labels', 'net-labels', 'values'].forEach((name) => {
      const gLayer = svg.querySelector(`[data-layer="${name}"]`);
      if (gLayer) svg.appendChild(gLayer);
    });
    svg.querySelectorAll('[data-label-id]').forEach((txt) => {
      txt.style.cursor = 'move';
      txt.style.pointerEvents = 'auto';
      txt.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const labelId = txt.getAttribute('data-label-id');
        const start = this._svgPoint(e);
        let moved = false;
        const onMove = (ev) => {
          const p = this._svgPoint(ev);
          if (Math.abs(p.x - start.x) > 2 || Math.abs(p.y - start.y) > 2) moved = true;
          txt.setAttribute('transform', `translate(${p.x - start.x},${p.y - start.y})`);
        };
        const onUp = (ev) => {
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
          const p = this._svgPoint(ev);
          const ddx = Math.round(p.x - start.x), ddy = Math.round(p.y - start.y);
          if (moved && (ddx || ddy)) {
            this._pushUndo({ type: 'label-move', labelId, ddx, ddy });
            this._setLabelOffset(labelId, ddx, ddy);
            this.render();
          } else {
            txt.removeAttribute('transform');           // it was a click, not a drag
            this._openLabelStyle(labelId, txt);
          }
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      });
    });
  }

  /**
   * Click-to-probe: in probe mode, terminals and components become clickable targets that
   * pin a single node voltage or component current. Pinned probes draw as labels and
   * survive re-renders; click a probed spot again to remove it.
   */
  _renderProbes(svg) {
    const NS = 'http://www.w3.org/2000/svg';
    const terms = svg._terminals ? svg._terminals.all() : {};
    let sol = null;
    if ((this._probes.length || this._probeMode) && typeof solveDC === 'function') {
      try { sol = solveDC(this.components.map((c) => ({ ...c })), this.connections.map((c) => ({ from: c.from, to: c.to })), {}); }
      catch (e) { sol = null; }
    }
    const fmtV = (v) => (Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3)) + 'V';
    const fmtI = (i) => { const a = Math.abs(i); return a >= 1e-3 ? (i * 1e3).toFixed(a >= 1e-2 ? 0 : 1) + 'mA' : (i * 1e6).toFixed(0) + 'µA'; };
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('data-layer', 'editor-probes');

    // Pinned probe labels
    (this._probes || []).forEach((pr) => {
      let x, y, text;
      if (pr.kind === 'v' && terms[pr.key]) {
        [x, y] = terms[pr.key];
        text = sol && sol.ok && sol.terminalV[pr.key] != null ? fmtV(sol.terminalV[pr.key]) : '?';
      } else if (pr.kind === 'i') {
        const comp = this.components.find((c) => c.id === pr.key);
        if (!comp || typeof getComponentBodyBounds !== 'function') return;
        const b = getComponentBodyBounds(comp); if (!b) return;
        x = b.x + b.w / 2; y = b.y + b.h / 2;
        text = sol && sol.ok && sol.current[pr.key] != null ? fmtI(Math.abs(sol.current[pr.key])) : '?';
      } else return;
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', x); t.setAttribute('y', y - 8); t.setAttribute('text-anchor', 'middle');
      t.setAttribute('font-size', '11'); t.setAttribute('font-weight', 'bold'); t.setAttribute('fill', 'var(--accent, #2e90fa)');
      t.textContent = (pr.kind === 'i' ? 'I ' : 'V ') + text;
      g.appendChild(t);
    });

    // Clickable targets while probing
    if (this._probeMode) {
      Object.entries(terms).forEach(([name, [x, y]]) => {
        const dot = document.createElementNS(NS, 'circle');
        dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('r', 8);
        dot.setAttribute('fill', 'var(--accent, #2e90fa)'); dot.setAttribute('opacity', '0.15');
        dot.style.cursor = 'pointer';
        dot.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); this._toggleProbe('v', name); });
        g.appendChild(dot);
      });
      if (typeof getComponentBodyBounds === 'function') this.components.forEach((c) => {
        const b = getComponentBodyBounds(c); if (!b) return;
        const rect = document.createElementNS(NS, 'rect');
        rect.setAttribute('x', b.x); rect.setAttribute('y', b.y); rect.setAttribute('width', b.w); rect.setAttribute('height', b.h);
        rect.setAttribute('fill', 'transparent'); rect.style.cursor = 'pointer';
        rect.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); this._toggleProbe('i', c.id); });
        g.appendChild(rect);
      });
    }
    svg.appendChild(g);
  }

  /** Add or remove a probe (voltage at a terminal, current through a component). */
  _toggleProbe(kind, key) {
    const i = this._probes.findIndex((p) => p.kind === kind && p.key === key);
    if (i >= 0) this._probes.splice(i, 1); else this._probes.push({ kind, key });
    this.render();
  }

  /** Resolve where a label's style/offset lives, by its data-label-id. */
  _labelTarget(labelId) {
    if (labelId.startsWith('c:')) {
      const parts = labelId.split(':'); const kind = parts.pop(); const id = parts.slice(1).join(':');
      const comp = this.components.find((c) => c.id === id);
      if (!comp) return null;
      const key = kind === 'value' ? 'valueStyle' : 'labelStyle';
      return { get: () => comp[key], set: (v) => { if (v) comp[key] = v; else delete comp[key]; } };
    }
    if (labelId.startsWith('v:')) {
      return { get: () => this._valueStyles[labelId], set: (v) => { if (v) this._valueStyles[labelId] = v; else delete this._valueStyles[labelId]; } };
    }
    if (labelId.startsWith('n:')) {
      const nl = (this.netLabels || []).find((x) => x.at === labelId.slice(2));
      if (!nl) return null;
      return { get: () => nl.labelStyle, set: (v) => { if (v) nl.labelStyle = v; else delete nl.labelStyle; } };
    }
    return null;
  }

  /** Apply a style patch ({size, font, color}) to a label, undoably, and redraw. */
  _setLabelStyle(labelId, patch) {
    const t = this._labelTarget(labelId); if (!t) return;
    const old = t.get(); const oldCopy = old ? { ...old } : null;
    const next = Object.assign({}, old, patch);
    Object.keys(next).forEach((k) => { if (next[k] == null || next[k] === '') delete next[k]; });
    this._pushUndo({ type: 'label-style', labelId, oldStyle: oldCopy });
    t.set(Object.keys(next).length ? next : null);
    this.render();
  }

  /** A small popover to set a single label's size / font / color; click elsewhere closes it. */
  _openLabelStyle(labelId, txtEl) {
    this._closeLabelStyle();
    const FONTS = [
      ['Default', ''], ['Sans', 'system-ui, sans-serif'], ['Serif', 'Georgia, serif'],
      ['Mono', 'ui-monospace, Consolas, monospace'], ['Condensed', '"Arial Narrow", sans-serif'],
    ];
    const curSize = Math.round(parseFloat(txtEl.getAttribute('font-size')) || 12);
    const curFill = txtEl.getAttribute('fill') || '';
    const curFont = txtEl.getAttribute('font-family') || '';
    const colorHex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(curFill) ? curFill : '#333333';
    const pop = document.createElement('div');
    pop.className = 'ce-label-style-pop';
    pop.innerHTML =
      `<div class="lsp-row"><span>Size</span><input type="number" min="6" max="60" step="1" data-f="size" value="${curSize}"></div>` +
      `<div class="lsp-row"><span>Font</span><select data-f="font">` +
        FONTS.map(([n, v]) => `<option value="${v}"${v === curFont ? ' selected' : ''}>${n}</option>`).join('') +
      `</select></div>` +
      `<div class="lsp-row"><span>Color</span><input type="color" data-f="color" value="${colorHex}"></div>` +
      `<div class="lsp-row lsp-actions"><button data-act="reset">Reset</button><button data-act="close">Done</button></div>`;
    const r = txtEl.getBoundingClientRect();
    const host = this.container.getBoundingClientRect();
    pop.style.cssText = `position:absolute;z-index:50;left:${r.left - host.left + 10}px;top:${r.top - host.top + 20}px;`;
    this.container.appendChild(pop);
    this._labelPop = pop;

    pop.addEventListener('mousedown', (e) => e.stopPropagation());
    pop.querySelectorAll('[data-f]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const f = inp.dataset.f;
        this._setLabelStyle(labelId, { [f]: f === 'size' ? Number(inp.value) : inp.value });
      });
    });
    pop.querySelector('[data-act="reset"]').addEventListener('click', () => { this._setLabelStyle(labelId, { size: null, font: null, color: null }); this._closeLabelStyle(); });
    pop.querySelector('[data-act="close"]').addEventListener('click', () => this._closeLabelStyle());
    setTimeout(() => document.addEventListener('mousedown', this._closeLabelStyleBound = () => this._closeLabelStyle(), { once: true }), 0);
  }

  _closeLabelStyle() {
    if (this._labelPop) { this._labelPop.remove(); this._labelPop = null; }
    if (this._closeLabelStyleBound) { document.removeEventListener('mousedown', this._closeLabelStyleBound); this._closeLabelStyleBound = null; }
  }

  /** Add a drag delta to a label's stored offset, dispatched by its data-label-id. */
  _setLabelOffset(labelId, ddx, ddy) {
    const bump = (obj, key) => {
      const cur = obj[key] || { dx: 0, dy: 0 };
      obj[key] = { dx: (cur.dx || 0) + ddx, dy: (cur.dy || 0) + ddy };
    };
    if (labelId.startsWith('c:')) {
      const parts = labelId.split(':');            // c:<id>:<name|value>
      const kind = parts.pop();
      const id = parts.slice(1).join(':');
      const comp = this.components.find((c) => c.id === id);
      if (comp) bump(comp, kind === 'value' ? 'valueOffset' : 'labelOffset');
    } else if (labelId.startsWith('v:')) {
      bump(this._valueOffsets, labelId);
    } else if (labelId.startsWith('n:')) {
      const at = labelId.slice(2);
      const nl = (this.netLabels || []).find((x) => x.at === at);
      if (nl) bump(nl, 'labelOffset');
    }
  }

  _addSelectionHighlight(svg) {
    if (this.selected.size === 0) return;
    for (const id of this.selected) {
      const comp = this.components.find(c => c.id === id);
      if (!comp) continue;
      const bounds = this._compBounds(comp);
      if (!bounds) continue;

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', bounds.x - 4);
      rect.setAttribute('y', bounds.y - 4);
      rect.setAttribute('width', bounds.w + 8);
      rect.setAttribute('height', bounds.h + 8);
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'var(--accent)');
      rect.setAttribute('stroke-width', '2');
      rect.setAttribute('stroke-dasharray', '4 2');
      rect.setAttribute('rx', '4');
      rect.setAttribute('opacity', '0.7');
      svg.appendChild(rect);
    }
  }

  _addWireHitAreas(svg) {
    // Add invisible thick paths over each wire for easy click selection
    const wirePaths = svg.querySelectorAll('[data-layer="wires"] path');
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('data-layer', 'editor-wire-hits');

    wirePaths.forEach((wirePath, svgIdx) => {
      const d = wirePath.getAttribute('d');
      if (!d) return;
      // Map SVG path index to actual connection index
      const connIdx = this._wireToConnIdx[svgIdx] ?? -1;
      if (connIdx < 0) return;

      const hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      hit.setAttribute('d', d);
      hit.setAttribute('stroke', 'transparent');
      hit.setAttribute('stroke-width', '14');
      hit.setAttribute('fill', 'none');
      hit.setAttribute('stroke-linecap', 'round');
      hit.setAttribute('stroke-linejoin', 'round');
      hit.classList.add('ce-wire-hit');
      hit.dataset.wireIdx = connIdx;
      g.appendChild(hit);
    });

    svg.appendChild(g);
  }

  _addWireSelectionHighlight(svg) {
    if (this.selectedWire === null) return;
    // Find which SVG path index corresponds to the selected connection
    const svgIdx = this._wireToConnIdx.indexOf(this.selectedWire);
    if (svgIdx < 0) return;
    const wirePaths = svg.querySelectorAll('[data-layer="wires"] path');
    const target = wirePaths[svgIdx];
    if (!target) return;

    const d = target.getAttribute('d');
    if (!d) return;

    const highlight = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    highlight.setAttribute('d', d);
    highlight.setAttribute('stroke', 'var(--accent)');
    highlight.setAttribute('stroke-width', '4');
    highlight.setAttribute('fill', 'none');
    highlight.setAttribute('stroke-linecap', 'round');
    highlight.setAttribute('stroke-linejoin', 'round');
    highlight.setAttribute('opacity', '0.6');
    highlight.setAttribute('stroke-dasharray', '6 3');
    svg.appendChild(highlight);
  }

  _renderWirePreview(mx, my) {
    const svg = this._canvasEl.querySelector('svg');
    if (!svg) return;

    this._clearWirePreview();

    const pts = this._wiring.points;
    if (!pts || pts.length === 0) return;

    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.id = 'ce-wire-preview-line';
    g.setAttribute('pointer-events', 'none');

    // Build path: all pinned points + current mouse position
    const allPts = [...pts, [mx, my]];
    const d = allPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0]},${p[1]}`).join(' ');

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.classList.add('ce-wire-preview');
    g.appendChild(path);

    // Draw dots at each pinned waypoint
    for (let i = 1; i < pts.length; i++) {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', pts[i][0]);
      dot.setAttribute('cy', pts[i][1]);
      dot.setAttribute('r', 3);
      dot.setAttribute('fill', 'var(--accent)');
      dot.setAttribute('opacity', '0.8');
      g.appendChild(dot);
    }

    svg.appendChild(g);
  }

  _clearWirePreview() {
    const el = this._canvasEl.querySelector('#ce-wire-preview-line');
    if (el) el.remove();
  }

  // ═══════════════════════════════════════════════════════════════════
  // INITIAL CONNECTION PARSING
  // ═══════════════════════════════════════════════════════════════════

  _parseInitialConnections(connStrings) {
    const compMap = {};
    this.components.forEach(c => { compMap[c.id] = c; });

    connStrings.forEach(s => {
      const parts = s.split(/\s*(?:\u2192|->)\s*/).map(t => t.trim()).filter(Boolean);
      for (let i = 0; i < parts.length - 1; i++) {
        const from = this._resolveRef(parts[i], compMap, 'src');
        const to = this._resolveRef(parts[i + 1], compMap, 'dst');
        this.connections.push({ from, to });
      }
    });
  }

  _resolveRef(ref, compMap, role) {
    if (ref.includes('.')) return ref;
    const c = compMap[ref];
    if (!c) return ref;
    if (c.type === 'battery' || c.type === 'voltage_source')
      return ref + (role === 'src' ? '.+' : '.-');
    if (c.type === 'ground') return ref + '.gnd';
    if (CE_TWO_TERM.has(c.type)) return ref + (role === 'src' ? '.2' : '.1');
    return ref;
  }

  // ═══════════════════════════════════════════════════════════════════
  // EXPORT
  // ═══════════════════════════════════════════════════════════════════

  getCode() {
    const { lines } = this._generateCodeLines();
    const code = lines.join('\n');
    navigator.clipboard.writeText(code).then(() => {
      this._setStatus('Code copied to clipboard!');
    }).catch(() => {
      prompt('Copy this code:', code);
    });
  }

  downloadSVG() {
    const svg = this._canvasEl.querySelector('svg');
    if (!svg) return;

    // Clone SVG and resolve CSS variables so it works standalone
    const clone = svg.cloneNode(true);
    const style = getComputedStyle(document.body);
    const cssVars = {
      '--text':   style.getPropertyValue('--text').trim()   || '#333',
      '--muted':  style.getPropertyValue('--muted').trim()  || '#888',
      '--panel':  style.getPropertyValue('--panel').trim()   || '#fff',
      '--bg':     style.getPropertyValue('--bg').trim()      || '#f5f5f5',
      '--accent': style.getPropertyValue('--accent').trim()  || '#2980b9',
      '--border': style.getPropertyValue('--border').trim()  || '#ddd',
    };

    // Replace var(--xxx) in all attributes
    clone.querySelectorAll('*').forEach(el => {
      for (const attr of el.attributes) {
        let val = attr.value;
        for (const [varName, resolved] of Object.entries(cssVars)) {
          val = val.replace(new RegExp('var\\(' + varName.replace(/[-]/g, '\\$&') + '\\)', 'g'), resolved);
        }
        if (val !== attr.value) el.setAttribute(attr.name, val);
      }
    });

    // Remove editor-only layers (terminal dots, selection)
    clone.querySelectorAll('[data-layer="editor-terminals"]').forEach(el => el.remove());

    // Add white background rect
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('width', '100%');
    bg.setAttribute('height', '100%');
    bg.setAttribute('fill', 'white');
    clone.insertBefore(bg, clone.firstChild);

    const svgData = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([svgData], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'circuit.svg';
    a.click();
    URL.revokeObjectURL(url);
    this._setStatus('SVG downloaded');
  }

  downloadPNG() {
    const svg = this._canvasEl.querySelector('svg');
    if (!svg) return;

    // Clone and resolve CSS variables (same as SVG export)
    const clone = svg.cloneNode(true);
    const style = getComputedStyle(document.body);
    const cssVars = {
      '--text':   style.getPropertyValue('--text').trim()   || '#333',
      '--muted':  style.getPropertyValue('--muted').trim()  || '#888',
      '--panel':  style.getPropertyValue('--panel').trim()   || '#fff',
      '--bg':     style.getPropertyValue('--bg').trim()      || '#f5f5f5',
      '--accent': style.getPropertyValue('--accent').trim()  || '#2980b9',
      '--border': style.getPropertyValue('--border').trim()  || '#ddd',
    };
    clone.querySelectorAll('*').forEach(el => {
      for (const attr of el.attributes) {
        let val = attr.value;
        for (const [varName, resolved] of Object.entries(cssVars)) {
          val = val.replace(new RegExp('var\\(' + varName.replace(/[-]/g, '\\$&') + '\\)', 'g'), resolved);
        }
        if (val !== attr.value) el.setAttribute(attr.name, val);
      }
    });
    clone.querySelectorAll('[data-layer="editor-terminals"], [data-layer="editor-wire-hits"]').forEach(el => el.remove());

    // Set explicit dimensions
    const vb = svg.viewBox.baseVal;
    clone.setAttribute('width', vb.width);
    clone.setAttribute('height', vb.height);

    const svgData = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = 2; // 2x for crisp output
      canvas.width = vb.width * scale;
      canvas.height = vb.height * scale;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      canvas.toBlob(pngBlob => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(pngBlob);
        a.download = 'circuit.png';
        a.click();
        URL.revokeObjectURL(a.href);
        this._setStatus('PNG downloaded (2x)');
      }, 'image/png');
    };
    img.src = url;
  }

  autoArrange() {
    if (typeof NetLayout === 'undefined' || this.components.length === 0) return;

    // Build connection strings from connections
    const connStrs = this.connections.map(c => `${c.from} \u2192 ${c.to}`);
    const nl = new NetLayout(this.components, connStrs);
    nl.compute();
    const { positions } = nl.toZonePositions();

    // Apply positions
    this.components.forEach(comp => {
      const p = positions[comp.id];
      if (!p) return;
      comp.x = p.x;
      comp.y = p.y;
      if (p.toX !== undefined) { comp.toX = p.toX; comp.toY = p.toY; }
      if (p.orient) comp.orient = p.orient;
    });

    this._canvasW = Math.max(this._canvasW, ...Object.values(positions).map(p => (p.toX || p.x || 0) + 100));
    this._canvasH = Math.max(this._canvasH, ...Object.values(positions).map(p => (p.toY || p.y || 0) + 100));

    this._setStatus('Auto-arranged');
    this.render();
  }

  // ═══════════════════════════════════════════════════════════════════
  // PERSISTENCE — localStorage + JSON file
  // ═══════════════════════════════════════════════════════════════════

  _storageKey() { return 'circuit-editor-' + this.containerId; }

  _autoSave() {
    try {
      const data = { components: this.components, connections: this.connections };
      localStorage.setItem(this._storageKey(), JSON.stringify(data));
    } catch (e) { /* quota exceeded or private mode — ignore */ }
  }

  _autoLoad() {
    try {
      const raw = localStorage.getItem(this._storageKey());
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data.components || !Array.isArray(data.components)) return false;
      this.components = data.components;
      this.connections = data.connections || [];
      // Update _nextId
      this.components.forEach(c => {
        const num = parseInt((c.id || '').replace(/\D/g, '') || '0');
        if (num >= this._nextId) this._nextId = num + 1;
      });
      return true;
    } catch (e) { return false; }
  }

  saveToFile() {
    const data = { components: this.components, connections: this.connections };
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'circuit.json';
    a.click();
    URL.revokeObjectURL(url);
    this._setStatus('Circuit saved to file');
  }

  _loadFromFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!data.components) throw new Error('Invalid circuit file');
        this.components = data.components;
        this.connections = data.connections || [];
        this.components.forEach(c => {
          const num = parseInt((c.id || '').replace(/\D/g, '') || '0');
          if (num >= this._nextId) this._nextId = num + 1;
        });
        this.selected.clear();
        this.selectedWire = null;
        this._undoStack = [];
        this._redoStack = [];
        this.render();
        this._setStatus('Circuit loaded from ' + file.name);
      } catch (err) {
        this._setStatus('Error loading file: ' + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // reset so same file can be loaded again
  }

  // ═══════════════════════════════════════════════════════════════════
  // LIVE CODE VIEW
  // ═══════════════════════════════════════════════════════════════════

  _generateCodeLines() {
    if (this.components.length === 0) return { lines: ['// Add components to see code'], compLineIdx: {} };

    const lines = [];
    const compLineIdx = {}; // component id → line index

    lines.push(`drawCircuit('my-circuit', {`);
    lines.push(`  components: [`);
    this.components.forEach((c, i) => {
      const props = Object.entries(c)
        .filter(([k, v]) => v !== undefined && v !== null && v !== '' && k !== 'waypoints')
        .map(([k, v]) => `${k}: ${typeof v === 'string' ? `'${v}'` : JSON.stringify(v)}`)
        .join(', ');
      const comma = i < this.components.length - 1 ? ',' : '';
      compLineIdx[c.id] = lines.length;
      lines.push(`    { ${props} }${comma}`);
    });
    lines.push(`  ],`);

    if (this.connections.length > 0) {
      lines.push(`  connections: [`);
      this.connections.forEach((c, i) => {
        const comma = i < this.connections.length - 1 ? ',' : '';
        lines.push(`    '${c.from} \u2192 ${c.to}'${comma}`);
      });
      lines.push(`  ],`);
    }

    lines.push(`});`);
    return { lines, compLineIdx };
  }

  _updateCodeView() {
    if (!this._codeEl) return;

    const { lines, compLineIdx } = this._generateCodeLines();
    const code = lines.join('\n');

    // Only update if user hasn't manually edited (avoid overwriting their changes)
    if (!this._codeManuallyEdited) {
      this._codeEl.value = code;
    }

    // Highlight selected component's line by selecting it in the textarea
    const firstSelected = this.selected.size === 1 ? [...this.selected][0] : null;
    if (firstSelected && compLineIdx[firstSelected] !== undefined) {
      const idx = compLineIdx[firstSelected];
      const before = lines.slice(0, idx).join('\n').length + 1;
      const lineLen = lines[idx].length;
      this._codeEl.setSelectionRange(before, before + lineLen);
      // Scroll to selection
      this._codeEl.blur(); // prevent cursor jumping while working on canvas
    }

    if (this._codeStatusEl) this._codeStatusEl.textContent = '';
  }

  _applyCode() {
    const code = this._codeEl.value;
    try {
      // Extract the config object from drawCircuit('...', { ... })
      const match = code.match(/\{\s*\n?\s*components\s*:/s);
      if (!match) throw new Error('Could not find components in code');

      // Find the config object boundaries
      const startIdx = code.indexOf('{', code.indexOf('components') - 20);
      // Find matching closing brace
      let depth = 0, endIdx = -1;
      for (let i = startIdx; i < code.length; i++) {
        if (code[i] === '{') depth++;
        else if (code[i] === '}') { depth--; if (depth === 0) { endIdx = i; break; } }
      }
      if (endIdx < 0) throw new Error('Unmatched braces in code');

      const configStr = code.substring(startIdx, endIdx + 1);

      // Parse using Function (safer than eval — no access to scope)
      const config = new Function('return ' + configStr)();

      if (!config.components || !Array.isArray(config.components)) {
        throw new Error('components must be an array');
      }

      // Apply
      this.components = config.components;
      this.connections = [];

      // Parse connections if present
      if (config.connections && Array.isArray(config.connections)) {
        const compMap = {};
        this.components.forEach(c => { compMap[c.id] = c; });
        config.connections.forEach(s => {
          const parts = s.split(/\s*(?:\u2192|→|->)\s*/).map(t => t.trim()).filter(Boolean);
          for (let i = 0; i < parts.length - 1; i++) {
            this.connections.push({
              from: this._resolveRef(parts[i], compMap, 'src'),
              to: this._resolveRef(parts[i + 1], compMap, 'dst'),
            });
          }
        });
      }

      // Update nextId
      this.components.forEach(c => {
        const num = parseInt((c.id || '').replace(/\D/g, '') || '0');
        if (num >= this._nextId) this._nextId = num + 1;
      });

      this.selected.clear();
      this.selectedWire = null;
      this._codeManuallyEdited = false;
      this._undoStack = [];
      this._redoStack = [];
      this.render();

      if (this._codeStatusEl) {
        this._codeStatusEl.textContent = 'Applied!';
        this._codeStatusEl.style.color = 'var(--accent)';
      }
      this._setStatus('Code applied — ' + this.components.length + ' components');

    } catch (err) {
      if (this._codeStatusEl) {
        this._codeStatusEl.textContent = err.message;
        this._codeStatusEl.style.color = '#e74c3c';
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // SNAP TOGGLE
  // ═══════════════════════════════════════════════════════════════════

  _toggleSnap(btn) {
    this._snapEnabled = !this._snapEnabled;
    if (btn) btn.classList.toggle('active', this._snapEnabled);
    this._setStatus('Snap to grid: ' + (this._snapEnabled ? 'ON' : 'OFF'));
  }

  // ═══════════════════════════════════════════════════════════════════
  // DARK MODE
  // ═══════════════════════════════════════════════════════════════════

  _toggleDarkMode(btn) {
    document.body.classList.toggle('dark');
    const isDark = document.body.classList.contains('dark');
    if (btn) btn.textContent = isDark ? 'Light' : 'Dark';
    this._setStatus('Theme: ' + (isDark ? 'dark' : 'light'));
  }

  // ═══════════════════════════════════════════════════════════════════
  // KEYBOARD SHORTCUTS HELP
  // ═══════════════════════════════════════════════════════════════════

  _toggleHelp() {
    let overlay = this.container.querySelector('.ce-help-overlay');
    if (overlay) { overlay.remove(); return; }

    overlay = document.createElement('div');
    overlay.className = 'ce-help-overlay';
    overlay.innerHTML = `
      <div class="ce-help-box">
        <h3>Keyboard Shortcuts</h3>
        <table>
          <tr><td><kbd>R</kbd></td><td>Rotate selected</td></tr>
          <tr><td><kbd>F</kbd></td><td>Flip selected</td></tr>
          <tr><td><kbd>Del</kbd></td><td>Delete selected</td></tr>
          <tr><td><kbd>Ctrl+Z</kbd></td><td>Undo</td></tr>
          <tr><td><kbd>Ctrl+Y</kbd></td><td>Redo</td></tr>
          <tr><td><kbd>Ctrl+C</kbd></td><td>Copy selected</td></tr>
          <tr><td><kbd>Ctrl+V</kbd></td><td>Paste</td></tr>
          <tr><td><kbd>Shift+Click</kbd></td><td>Multi-select</td></tr>
          <tr><td><kbd>Scroll</kbd></td><td>Zoom in/out</td></tr>
          <tr><td><kbd>Middle drag</kbd></td><td>Pan canvas</td></tr>
          <tr><td><kbd>Esc</kbd></td><td>Cancel wire / deselect</td></tr>
          <tr><td><kbd>?</kbd></td><td>Toggle this help</td></tr>
        </table>
        <button class="ce-btn" onclick="this.closest('.ce-help-overlay').remove()">Close</button>
      </div>
    `;
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    this.container.appendChild(overlay);
  }

  // ═══════════════════════════════════════════════════════════════════
  // STATUS
  // ═══════════════════════════════════════════════════════════════════

  _setStatus(text) {
    const el = document.getElementById(this.containerId + '-status');
    if (el) el.textContent = text;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// INLINE EDIT MODE
// ═══════════════════════════════════════════════════════════════════════
// Adds a pencil button to any rendered circuit diagram.
// Click it to enter edit mode in-place.

/**
 * Enable inline editing on all circuit diagrams in the page.
 * Call after all drawCircuit/autoCircuit calls are done.
 *
 * Usage: CircuitEditor.enableInline();
 */
CircuitEditor.enableInline = function() {
  // Find all containers that have a rendered circuit SVG
  document.querySelectorAll('svg').forEach(svg => {
    const container = svg.parentElement;
    if (!container || !container.id) return;
    if (container.querySelector('.ce-inline-btn')) return; // already added
    if (container.closest('.ce-editor')) return; // skip standalone editors

    // Check if this SVG was rendered by circuit-draw (has data-layer)
    if (!svg.querySelector('[data-layer]')) return;

    // Store the SVG's circuit data for inline editing
    if (svg._terminals && svg._collisions) {
      container._circuitSvg = svg;
    }

    // Add pencil button
    container.style.position = 'relative';
    const btn = document.createElement('button');
    btn.className = 'ce-inline-btn';
    btn.title = 'Edit this circuit';
    btn.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M11.5 1.5l3 3-9 9H2.5v-3l9-9z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    btn.addEventListener('click', () => {
      CircuitEditor._startInline(container, svg);
    });
    container.appendChild(btn);
  });
};

/**
 * Start inline editing on a specific container.
 * Opens a full-screen overlay with the editor, preserving the original diagram.
 */
CircuitEditor._startInline = function(container, svg) {
  const containerId = container.id;

  // Extract circuit from the rendered SVG's config (source of truth from page code)
  const storageKey = 'circuit-editor-' + containerId;
  let initial = {};
  let svgInitial = {};

  if (svg._lastConfig) {
    const cfg = svg._lastConfig;
    // Prefer original connection strings (from autoCircuit) over wire extraction
    let connections;
    if (cfg._connectionStrings && cfg._connectionStrings.length > 0) {
      connections = cfg._connectionStrings;
    } else {
      connections = (cfg.wires || []).map(w => {
        const from = typeof w[0] === 'string' ? w[0] : null;
        const to = typeof w[w.length - 1] === 'string' ? w[w.length - 1] : null;
        if (from && to) return from + ' \u2192 ' + to;
        return null;
      }).filter(Boolean);
    }
    svgInitial = {
      components: cfg.components || [],
      connections: connections,
    };
  }

  // Try localStorage — but only use it if it has at least as many components
  // as the SVG config. Otherwise the page code has been updated and
  // localStorage has stale data.
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.components && parsed.components.length >= (svgInitial.components || []).length) {
        initial = parsed;
      }
    }
  } catch (e) {}

  // Fall back to SVG config if localStorage didn't have valid data
  if (!initial.components || initial.components.length === 0) {
    initial = svgInitial;
  }

  // Create overlay
  const overlay = document.createElement('div');
  overlay.className = 'ce-inline-overlay';
  overlay.innerHTML = `
    <div class="ce-inline-header">
      <span class="ce-inline-title">Editing: ${containerId}</span>
      <button class="ce-btn ce-btn-primary ce-inline-done">Done</button>
    </div>
    <div class="ce-inline-editor-wrap" id="${containerId}-inline-editor"></div>
  `;
  document.body.appendChild(overlay);

  // Prevent body scroll
  document.body.style.overflow = 'hidden';

  // Create editor inside the overlay
  const editorWrap = overlay.querySelector('.ce-inline-editor-wrap');
  const editor = new CircuitEditor(containerId + '-inline-editor', initial);

  // Done button — exit inline mode
  overlay.querySelector('.ce-inline-done').addEventListener('click', () => {
    // Save state under the ORIGINAL container's key
    try {
      const data = { components: editor.components, connections: editor.connections };
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch (e) {}

    // Remove overlay
    overlay.remove();
    document.body.style.overflow = '';

    // Re-render the original diagram using exact positions + A* routing
    // (same logic as the editor's render, but without interactive overlays)
    if (editor.components.length > 0) {
      // Auto-fit canvas to components
      let maxX = 0, maxY = 0;
      editor.components.forEach(c => {
        maxX = Math.max(maxX, c.toX || c.x || 0, c.x || 0);
        maxY = Math.max(maxY, c.toY || c.y || 0, c.y || 0);
      });
      const w = Math.ceil((maxX + 80) / 10) * 10;
      const h = Math.ceil((maxY + 80) / 10) * 10;

      const config = {
        width: Math.max(400, w), height: Math.max(200, h), grid: 10,
        skipNearMiss: true, showValidation: false,
        components: editor.components.map(c => ({ ...c })),
        wires: [], junctions: [],
      };

      // Route wires via A*
      if (editor.connections.length > 0 && typeof CircuitRouter !== 'undefined') {
        const probeSvg = drawCircuit(containerId, { ...config, probeOnly: true });
        if (probeSvg && probeSvg._terminals) {
          const terms = probeSvg._terminals.all();
          const router = new CircuitRouter(config.width, config.height, { componentPadding: 4 });
          config.components.forEach(comp => {
            if (typeof getComponentBodyBounds === 'function') {
              const b = getComponentBodyBounds(comp);
              if (b) router.addObstacle(b, 0);
            }
          });
          editor.connections.forEach(conn => {
            const fp = terms[conn.from], tp = terms[conn.to];
            if (fp && tp) {
              router.addNet(`${conn.from}->${conn.to}`,
                { x: fp[0], y: fp[1] }, { x: tp[0], y: tp[1] });
            }
          });
          router.route().forEach(r => {
            if (!r.success) return;
            const parts = r.id.split('->');
            const wire = [parts[0]];
            for (let i = 1; i < r.pixelPath.length - 1; i++) wire.push(r.pixelPath[i]);
            wire.push(parts[1]);
            config.wires.push(wire);
          });
          // Junctions
          const tc = {};
          editor.connections.forEach(c => {
            tc[c.from] = (tc[c.from] || 0) + 1;
            tc[c.to] = (tc[c.to] || 0) + 1;
          });
          Object.entries(tc).forEach(([t, n]) => {
            if (n > 1 && terms[t]) config.junctions.push(terms[t]);
          });
        }
      }
      drawCircuit(containerId, config);
    }

    // Re-add inline edit buttons
    CircuitEditor.enableInline();
  });

  // Close on Escape — but not if the editor is in wiring mode
  const editorRef = document.getElementById(containerId + '-inline-editor').__editor;
  const onKey = e => {
    if (e.key === 'Escape') {
      // If editor is wiring, let the editor handle ESC (cancel wire)
      if (editorRef && editorRef._wiring) return;
      overlay.querySelector('.ce-inline-done').click();
      document.removeEventListener('keydown', onKey);
    }
  };
  document.addEventListener('keydown', onKey);
};

// ═══════════════════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════════════════

if (typeof window !== 'undefined') {
  window.CircuitEditor = CircuitEditor;
}
