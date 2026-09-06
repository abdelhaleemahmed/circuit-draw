Overview
========

**circuit-draw.js** is a lightweight, zero-dependency SVG circuit-schematic renderer with
an interactive editor, A\* wire routing, and net-based auto-layout, drawn with
IEEE-standard component symbols. It runs in the browser with no framework.

Three ways to draw a circuit
----------------------------

There are three APIs, from easiest to most control. Most documentation and teaching use the
first two.

#. **Templates** — one call for a common circuit (LED, RC, voltage divider, ...).
   See :doc:`getting-started`.
#. **Auto-layout** — you list the parts and how they connect; the engine places them and the
   router draws the wires.
#. **Manual** — you place components at pixel coordinates and the router draws the wires
   between named terminals.

Architecture
------------

Five modules layer cleanly — each uses only the ones below it:

* **core** (``circuit-draw.js``) — the SVG renderer: components, terminals, wires, validation.
* **auto** (``circuit-auto.js``) — auto-layout and the built-in templates.
* **router** (``circuit-router.js``) — the A\* wire router and junction derivation.
* **nets** (``circuit-nets.js``) — net extraction and net-based placement.
* **editor** (``circuit-editor.js``) — the interactive drag-and-drop editor.

Each is documented in the :doc:`../core` / :doc:`../auto` / :doc:`../router` / :doc:`../nets`
/ :doc:`../editor` API pages.

Key features
------------

* 20 built-in IEEE symbols (resistor, capacitor, inductor, LED, diode, switch,
  potentiometer, battery, ground, op-amp, transistors, MOSFETs, motor, transformer, relay, ...).
* A\* Manhattan wire routing with turn / crossing / proximity penalties.
* Net-based auto-layout (topological ordering, crossing minimization, bus detection).
* Automatic junction dots derived from wire geometry (no manual bookkeeping).
* Interactive editor with palette, wiring, undo/redo, live code panel, and export.
* Export to SVG, 2x PNG, or copyable JS; ``localStorage`` autosave and JSON save/load.
* Dark-mode aware via CSS variables.
