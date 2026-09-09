Labels
======

circuit-draw draws several kinds of label, and every one can be shown or hidden, recolored,
restyled, and repositioned — individually.

The kinds of label
------------------

* **Component labels** — a part's name (``R1``) and value (``330Ω``), from ``component.label``
  and ``component.value``.
* **Net labels** — a named connection point such as ``VCC`` or ``GND`` (see :doc:`wiring`).
* **Solved-value labels** — the current and voltage the solver prints when ``showValues`` is
  on (see :doc:`simulating`).
* **Free annotations** — arbitrary text you place with ``labels`` / ``annotations``.

All labels are **collision-aware**: they auto-nudge to avoid overlapping components and each
other. Every label is also tagged with a ``data-label-id`` in the SVG, which is how the
editor lets you grab one.

Showing and hiding
------------------

Each category toggles independently::

    drawCircuit('demo', {
      ...,
      showComponentLabels: true,   // R1, 330Ω     (default true)
      showNetLabels: true,         // VCC, GND      (default true)
      showValues: true,            // solved V / I  (default false)
    });

Color
-----

Solved values and net labels take a color from the config; component labels follow the
theme::

    valueColor: '#f0a44a',      // the solved V / I labels
    netLabelColor: '#e6ebf5',   // the net-label stubs and names

Per-label size, font, color and position
-----------------------------------------

Any single label can override its size, font, color and position — the rest keep their
defaults. Component labels carry the override on the component; net labels on the net label;
solved values in a config map keyed by label id (``v:<id>`` for a component current,
``v:net:<terminal>`` for a node voltage)::

    components: [
      { id: 'R1', type: 'resistor', value: '330Ω',
        labelOffset: { dx: 0, dy: -20 },                 // move the name up
        labelStyle:  { size: 16, color: '#c0392b', font: 'Georgia, serif' },
        valueOffset: { dx: 40, dy: 0 } },                // move the value right
    ],
    netLabels: [ { at: 'R2.1', net: 'VCC', dir: 'up',
                   labelOffset: { dx: -6, dy: 0 }, labelStyle: { size: 13 } } ],
    valueOffsets: { 'v:R1': { dx: 0, dy: -30 } },
    valueStyles:  { 'v:R1': { size: 14, color: '#0a7d2c' } },

Offsets are added *after* the automatic placement, so a label follows its part when the part
moves and keeps your nudge. In a style override only the keys you set win.

Editing labels in the editor
----------------------------

In **editor.html** the labels are interactive:

* **Drag** a label to reposition it — the offset above is stored for you (undoable, and
  saved with the circuit).
* **Click** a label to open a small popover for its **Size**, **Font** (Default / Sans /
  Serif / Mono / Condensed) and **Color**, with **Reset**.

Free annotations
----------------

For loose text that is not tied to a component, use ``labels`` (readable weight) or
``annotations`` (muted, smaller)::

    labels: [
      { x: 200, y: 30, text: 'Vout = 5V', color: '#c0392b', size: 13 },
      { at: 'R1.2', text: 'I = 25mA', color: '#e67e22' },   // anchored to a terminal
    ],
    annotations: [
      { x: 150, y: 80, text: 'current limiter' },
    ]

.. list-table:: Free-annotation properties
   :header-rows: 1

   * - Property
     - Default
     - Description
   * - x, y
     - —
     - Position (or use ``at`` for a terminal reference)
   * - at
     - —
     - Terminal reference for position, e.g. ``'R1.2'``
   * - text
     - —
     - The text content
   * - color
     - var(--text)
     - Text color
   * - size
     - 12
     - Font size in px
   * - anchor
     - 'middle'
     - 'start', 'middle', 'end'
   * - weight
     - 'normal'
     - 'bold', '600', …
