Overview & Architecture
=======================

**circuit-draw.js** is a zero-dependency SVG circuit schematic renderer *and* DC simulator
for educational documentation. It provides six modules:

* **circuit-draw.js** — Core SVG renderer with 20 IEEE-standard components
* **circuit-auto.js** — Auto-layout engine with zone-based placement and 11 templates
* **circuit-router.js** — A\* grid-based wire router with turn/crossing penalties, rip-up/reroute, and auto-junctions
* **circuit-nets.js** — Net-based layout engine with topological sort, crossing minimization, and electrical checks
* **circuit-solve.js** — DC operating-point solver (nonlinear diode/LED model) + SPICE netlist export
* **circuit-editor.js** — Interactive visual editor with drag-and-drop, wiring, simulation, label editing, undo/redo, and export

Architecture
------------

.. mermaid::

   graph TD
       subgraph AUTO["circuit-auto.js"]
           CP["Connection Parser"] --> TA["Topology Analyzer"]
           TA --> ZL["Zone-Based Layout Engine"]
           ZL --> CG["Config Generator"]
       end
   
       CG -->|"drawCircuit(config)"| DRAW
   
       subgraph DRAW["circuit-draw.js"]
           TM["Terminal Map"] --> SVG["SVG Renderer"]
           CR["Component Registry"] --> SVG
           CD["Collision Detection"] --> SVG
           SVG --> VE["Validation Engine"]
       end
   
       SVG -->|"Layered output"| OUT["grid → wires → components → labels"]
       VE -->|"Errors & warnings"| DBG["Console + Overlay"]
   
       style AUTO fill:#e8f4fd,stroke:#2980b9,color:#1a1a2e
       style DRAW fill:#e8f8e8,stroke:#27ae60,color:#1a1a2e
       style CP fill:#fff,stroke:#2980b9
       style TA fill:#fff,stroke:#2980b9
       style ZL fill:#fff,stroke:#2980b9
       style CG fill:#fff,stroke:#2980b9
       style TM fill:#fff,stroke:#27ae60
       style CR fill:#fff,stroke:#27ae60
       style CD fill:#fff,stroke:#27ae60
       style SVG fill:#fff,stroke:#27ae60
       style VE fill:#fff,stroke:#e67e22

Key Features
------------

* 20 built-in IEEE-standard component symbols
* Terminal-aware connectivity (no more guessing pin positions)
* **DC simulation** — solve node voltages and branch currents, print them on the diagram,
  and export a SPICE netlist (:doc:`simulating`)
* **Nonlinear diode/LED model** — forward voltage rides the real I–V curve; reverse bias blocks
* **Current-flow animation** scaled by each wire's actual current
* Auto-junction dots, named net labels, and rip-up/reroute wiring
* Electrical validation (shorts, unpowered sections) plus a visual error overlay
* **Per-label control** — show/hide, color, size, font, and drag-to-position each label (:doc:`labels`)
* **Accessibility** — every SVG carries a screen-reader title/description and honours reduced motion
* Zone-based auto-layout with 11 pre-built templates (series, parallel, LED, RC, RL, …)
* Dark mode compatible (CSS variables)
* Zero runtime dependencies

Rendering Pipeline
------------------

.. mermaid::

   flowchart LR
       P1["Phase 1\nComponents"] --> P2["Phase 2\nWires"]
       P2 --> P3["Phase 3\nJunctions"]
       P3 --> P4["Phase 4\nCurrent Arrows"]
       P4 --> P5["Phase 5\nLabels"]
       P5 --> P6["Phase 6\nValidation"]
   
       P1 -->|"Populates"| TM["Terminal Map"]
       P1 -->|"Registers"| CM["Collision Map"]
       TM -->|"Resolves positions"| P2
       CM -->|"Nudges overlaps"| P5
   
       style P1 fill:#e8f4fd,stroke:#2980b9
       style P2 fill:#e8f4fd,stroke:#2980b9
       style P3 fill:#e8f4fd,stroke:#2980b9
       style P4 fill:#e8f4fd,stroke:#2980b9
       style P5 fill:#e8f4fd,stroke:#2980b9
       style P6 fill:#fef3e2,stroke:#e67e22
       style TM fill:#d4edda,stroke:#27ae60
       style CM fill:#d4edda,stroke:#27ae60

Component Type Hierarchy
------------------------

.. mermaid::

   graph TD
       COMP["Component"] --> TT["Two-Terminal\n(x,y → toX,toY)"]
       COMP --> PT["Point\n(x,y center)"]
   
       TT --> R["resistor"]
       TT --> C["capacitor"]
       TT --> L["inductor"]
       TT --> LED["led"]
       TT --> DI["diode"]
       TT --> SW["switch"]
       TT --> POT["pot"]
   
       PT --> BAT["battery"]
       PT --> VS["voltage_source"]
       PT --> GND["ground"]
       PT --> IC["ic"]
       PT --> OP["opamp"]
   
       style COMP fill:#fff,stroke:#333
       style TT fill:#e8f4fd,stroke:#2980b9
       style PT fill:#fde8e8,stroke:#c0392b
       style R fill:#dbeafe,stroke:#2980b9
       style C fill:#d1fae5,stroke:#27ae60
       style L fill:#ede9fe,stroke:#8e44ad
       style LED fill:#fee2e2,stroke:#e74c3c
       style DI fill:#ffedd5,stroke:#e67e22
