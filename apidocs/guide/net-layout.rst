Net-Based Layout
================

**circuit-nets.js** provides advanced layout for complex topologies that the zone-based engine can't handle.

Features
--------

* **Net extraction** — groups connected terminals into electrical nets using Union-Find
* **Net classification** — identifies power, ground, and signal nets
* **Topological sort** — orders components by signal flow (Kahn's algorithm with cycle detection)
* **Crossing minimization** — barycenter heuristic reorders rows to reduce wire crossings
* **Bus detection** — identifies nets connecting 3+ components (power/ground rails)
* **Multi-source support** — detects multiple voltage sources and floating sub-circuits

Usage
-----

.. code-block:: javascript

   // Automatic: triggers for multi-source circuits
   autoCircuit('id', {
     components: [
       { id: 'bat1', type: 'battery', value: '5V' },
       { id: 'bat2', type: 'battery', value: '12V' },
       { id: 'R1', type: 'resistor' },
       { id: 'R2', type: 'resistor' },
     ],
     connections: ['bat1.+ → R1 → bat1.-', 'bat2.+ → R2 → bat2.-'],
   });
   
   // Explicit opt-in
   autoCircuit('id', { netLayout: true, ... });
