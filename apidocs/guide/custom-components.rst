Custom Components (Plugins)
===========================

Register new component types using the plugin API:

.. code-block:: javascript

   registerCircuitComponent('transformer', 'twoterm',
     (g, labelLayer, x1, y1, x2, y2, comp, terminals, collisions) => {
       // Draw your component using SVG helpers
       // ...
   
       // Register terminals so wires can connect
       terminals.set(comp.id, '1', x1, y1);
       terminals.set(comp.id, '2', x2, y2);
   
       // Register body for collision detection
       collisions.addComponent(x1, y1, x2, y2, 12);
   
       // Add labels (collision-aware)
       // Use addLabels helper or place manually
   });

Component modes
---------------

.. list-table::
   :header-rows: 1

   * - Mode
     - Positioned by
     - Renderer signature
   * - twoterm
     - x, y → toX, toY
     - (g, ll, x1, y1, x2, y2, comp, terms, col)
   * - point
     - x, y (center)
     - (g, ll, x, y, comp, terms, col)
