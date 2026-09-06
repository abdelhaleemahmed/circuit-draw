Auto-Layout API - autoCircuit()
===============================

.. code-block:: javascript

   autoCircuit(containerId, desc)

No coordinates needed. Describe components and connections — the zone-based engine handles positioning.

Desc properties
---------------

.. list-table::
   :header-rows: 1

   * - Property
     - Type
     - Description
   * - components
     - array
     - Component objects with ``id`` and ``type`` (no x/y needed)
   * - connections
     - array
     - Connection strings: ``'bat.+ → R1 → R2 → bat.-'``
   * - showCurrent
     - bool
     - Show current direction arrow
   * - showPoints
     - bool
     - Debug: numbered dots + connection table
   * - labels
     - array
     - Extra labels (positioned by x/y)
   * - annotations
     - array
     - Extra annotations

Connection string syntax
------------------------

.. code-block:: javascript

   // Component IDs auto-resolve to default terminals:
   'bat.+ → R1 → R2 → bat.-'
   // R1 → resolves to R1.1 (input) when receiving, R1.2 (output) when sending
   
   // Explicit terminal references:
   'R1.2 → R3 → R2.2'
   
   // IC pins use their configured names:
   'bat.+ → U1.IN'
   'U1.OUT → RL → bat.-'
   'U1.GND → G1.gnd'

Zone-based layout
-----------------

.. mermaid::

   block-beta
       columns 5
       LABEL["LABEL ZONE"]:5
       BAT["BAT\nZONE"]:1 SPLIT["S\nP\nL\nI\nT"]:1 ROW0["ROW 0 — main path\nR1 ── R2 ── R3"]:1 REJOIN["R\nE\nJ\nO\nI\nN"]:1 RETURN["RETURN\nWIRE"]:1
       space:2 ROW1["ROW 1 — branch\nR4 ── R5"]:1 space:2
       BOTTOM["BOTTOM ZONE — return wire"]:5
   
       style LABEL fill:#f0f0f0,stroke:#aaa,color:#666
       style BAT fill:#fde8e8,stroke:#c0392b
       style SPLIT fill:#e8f4fd,stroke:#2980b9
       style ROW0 fill:#fff,stroke:#2980b9
       style REJOIN fill:#e8f4fd,stroke:#2980b9
       style RETURN fill:#fef3e2,stroke:#e67e22
       style ROW1 fill:#fff,stroke:#8e44ad
       style BOTTOM fill:#f0f0f0,stroke:#aaa,color:#666

Row hints
---------

Override auto-detection by specifying which row each component belongs to:

.. code-block:: javascript

   components: [
     { id: 'R1', type: 'resistor', label: 'R1', value: '100Ω', row: 0 },
     { id: 'R2', type: 'resistor', label: 'R2', value: '200Ω', row: 1 },
   ]
