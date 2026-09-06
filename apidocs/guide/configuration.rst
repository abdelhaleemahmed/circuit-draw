Configuration reference
=======================

Options accepted by :js:func:`drawCircuit` (and, where relevant, :js:func:`autoCircuit`):

.. code-block:: js

   drawCircuit('id', {
     width: 500,
     height: 300,
     grid: 10,
     showGrid: true,
     showTerminals: false,      // debug: show terminal dots
     showCollisions: false,     // debug: show label collision rects
     showValidation: true,      // show validation warnings
     skipValidation: false,     // skip validation entirely
     skipNearMiss: false,       // skip near-miss wire warnings
     showTooltips: true,        // hover tooltips on components
     animateCurrent: false,     // animated current flow on wires
     autoJunctions: true,       // derive junction dots from geometry
     components: [ /* ... */ ],
     wires: [ /* ... */ ],
     junctions: [ /* manual dots, optional */ ],
   });

Debug overlays (``showTerminals``, ``showCollisions``, ``showRouter``) are the fastest way to
see why a wire or label landed where it did.
