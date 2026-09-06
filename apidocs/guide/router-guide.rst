A* Wire Router
==============

**circuit-router.js** provides intelligent Manhattan wire routing that avoids component obstacles.

How it works
------------

* **Grid overlay** — canvas is divided into cells (default 10px)
* **Obstacle marking** — component body bounds block grid cells
* **A* pathfinding** — direction-aware search with configurable penalties
* **Path simplification** — cell-by-cell paths reduced to corner-only waypoints
* **Multi-net routing** — routes shortest nets first, crossing penalty for later nets

Configuration
-------------

.. code-block:: javascript

   autoCircuit('id', {
     components: [...],
     connections: [...],
     router: {                    // optional
       turnPenalty: 5,            // cost per 90-degree turn
       crossingPenalty: 20,       // cost for crossing existing wire
       proximityPenalty: 2,       // cost near obstacles
       componentPadding: 4,       // extra padding around components
     },
   });

Set ``router: false`` to force zone-based routing. The router is automatically used for series circuits; parallel circuits fall back to zone routing.

Standalone usage
----------------

.. code-block:: javascript

   const router = new CircuitRouter(500, 300, { turnPenalty: 5 });
   router.addObstacle({ x: 100, y: 50, w: 120, h: 20 });
   router.addNet('A-B', { x: 50, y: 60 }, { x: 350, y: 60 });
   const results = router.route();
   // results[0].pixelPath = [[50,60], [50,40], [350,40], [350,60]]
