Wiring Guide
============

Correct wire syntax
-------------------

.. code-block:: javascript

   // CORRECT — terminal names only, router handles the path
   wires: [
     ['bat.+', 'R1.1'],
     ['R1.2', 'D1.1'],
     ['D1.2', 'bat.-'],
   ]

Wrong wire syntax (do NOT use)
------------------------------

.. code-block:: javascript

   // WRONG — hardcoded pixel coordinates
   wires: [
     ['bat.+', [50, 80], 'R1.1'],                          // pixel waypoint
     ['R1.2', [300, 80], [300, 180], [50, 180], 'bat.-'],  // manual routing
   ]

**Why this matters:**

* Terminal positions are computed at render time — they vary with component size, strokeWidth, and orientation
* Hardcoded pixel coordinates will NOT match actual terminal positions, creating visible gaps
* The A\* router avoids obstacles automatically — manual waypoints don't
* If you move a component, terminal-name wires re-route automatically; pixel waypoints break

When pixel coordinates are acceptable (rare)
--------------------------------------------

* Only if the A\* router produces a visually bad path for a specific wire
* Add ONE intermediate ``[x, y]`` as a routing hint: ``['bat.+', [200, 50], 'R1.1']``
* Always try terminal-only wires first

Best approach - use autoCircuit
-------------------------------

.. code-block:: javascript

   // Handles BOTH placement and routing automatically
   autoCircuit('my-circuit', {
     components: [
       { id: 'bat', type: 'battery', value: '9V' },
       { id: 'R1', type: 'resistor', label: 'R1', value: '330Ω' },
     ],
     connections: ['bat.+ → R1 → bat.-'],
   });

Additional wiring rules
-----------------------

* **Keep wires orthogonal** — the router produces Manhattan (90°) paths automatically
* **Place junctions** where 3+ wires meet at the same point
* **Include circuit-router.js** script tag — without it, wires render as straight lines between terminals

Junction placement rules
------------------------

.. list-table::
   :header-rows: 1

   * - Scenario
     - Junction needed?
   * - 3+ wires meet (T-junction or cross)
     - Yes ✓
   * - Wire turns a corner (2 segments)
     - No ✗
   * - Wire connects to component terminal
     - No ✗ (terminal is the connection)
   * - Two wires cross without connecting
     - No ✗ (but avoid crossings)

Net labels (connect by name)
----------------------------

For power rails and buses, drawing a wire to every pin is noisy. A **net label** joins
terminals that share a **name** — no wire between them — and draws a small labelled stub at
each:

.. code-block:: js

   netLabels: [
     { at: 'bat.+', net: 'VCC', dir: 'up' },
     { at: 'U1.VCC', net: 'VCC', dir: 'up' },   // same net as bat.+, no wire drawn
     { at: 'bat.-', net: 'GND', dir: 'down' },
     { at: 'U1.GND', net: 'GND', dir: 'down' },
   ]

Terminals with the same ``net`` are one electrical net (for junctions and validation);
``dir`` (``up`` / ``down`` / ``left`` / ``right``) orients the stub. Internally
:js:func:`expandNetLabels` turns the labels into the connecting edges.
