Labels & Annotations
====================

.. code-block:: javascript

   labels: [
     { x: 200, y: 30, text: 'Vout = 5V', color: '#c0392b', size: 13 },
     { at: 'R1.2', text: 'I = 25mA', color: '#e67e22' },  // position at terminal
   ],
   annotations: [
     { x: 150, y: 80, text: 'current limiter' },  // muted color, smaller
   ]

Labels and annotations are **collision-aware** — they auto-nudge to avoid overlapping components and other labels.

Label properties
----------------

.. list-table::
   :header-rows: 1

   * - Property
     - Default
     - Description
   * - x, y
     - —
     - Position (or use ``at`` for terminal reference)
   * - at
     - —
     - Terminal reference for position: ``'R1.2'``
   * - text
     - —
     - Label text content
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
     - 'bold', '600', etc.
