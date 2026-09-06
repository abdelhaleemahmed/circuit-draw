Wiring, junctions & validation
==============================

Always wire by terminal name
----------------------------

**Use terminal names in wires. Never hardcode pixel waypoints.** The A\* router
(:js:func:`aStarRoute`, :js:func:`routeAllNets`) computes the Manhattan path automatically —
you specify only *what* connects to *what*.

.. code-block:: js

   wires: [
     ['bat.+', 'R1.1'],   // router finds the path
     ['R1.2', 'D1.1'],
     ['D1.2', 'bat.-'],   // routes around obstacles automatically
   ]

Why this matters: terminal positions are computed at render time (they vary with component
size, stroke width, and orientation), so hardcoded coordinates drift and leave gaps, and the
router already avoids obstacles. If you move a component, terminal-name wires re-route
automatically.

For documentation and teaching, prefer :js:func:`autoCircuit` with connection strings — it
handles both placement and routing.

Junctions are automatic
------------------------

A **junction dot** is drawn wherever three or more wire ends of the *same* electrical net
meet (a T or a star), and **never** where two *different* nets merely cross. This is derived
from the wire geometry (:js:func:`autoJunctions`) — you do not list junctions by hand. To
force or suppress a dot, use the ``junctions`` config or set ``autoJunctions: false``.

Validation
----------

:js:func:`validateCircuit` checks a config for problems and returns a list of issues (each
with a ``level`` and a ``msg``): missing or duplicate ids, orphan terminals, near-miss
wires, and out-of-bounds placement. It runs automatically unless ``skipValidation`` is set.
