Interactive Editor
==================

**circuit-editor.js** provides a full visual circuit builder.

Standalone editor
-----------------

.. code-block:: html

   <div id="editor" style="height:600px"></div>
   <script>
   const editor = new CircuitEditor('editor');
   </script>

Inline edit mode
----------------

Add editable pencil buttons to any existing circuit diagram:

.. code-block:: html

   <script>CircuitEditor.enableInline();</script>

Editor features
---------------

.. list-table::
   :header-rows: 1

   * - Feature
     - How
   * - Add component
     - Click in palette (20 types with search)
   * - Select
     - Click component (Shift+click for multi-select)
   * - Move
     - Drag component (grid snapping, toggle with Snap button)
   * - Wire
     - Click terminal → click to pin corners → click terminal to finish
   * - Drag wire
     - Click+drag wire segment (perpendicular movement)
   * - Rotate
     - R key or Rotate button (90-degree rotation)
   * - Flip
     - F key or Flip button (reverse pin direction)
   * - Delete
     - Delete key (components, wires, or multi-selection)
   * - Copy/Paste
     - Ctrl+C / Ctrl+V (duplicates with new IDs)
   * - Undo/Redo
     - Ctrl+Z / Ctrl+Y
   * - Zoom/Pan
     - Scroll to zoom, middle-drag or Ctrl+drag to pan
   * - Properties
     - Right panel: edit ID, label, value, color, orientation
   * - Live code
     - Code tab: view/edit circuit config, Apply/Reset
   * - Export
     - Copy Code (JS), SVG, PNG (2x resolution)
   * - Save/Load
     - JSON file save/load + localStorage auto-save
   * - Auto-arrange
     - Repositions using net layout engine
   * - Dark mode
     - Toggle button in toolbar
   * - Keyboard help
     - ? key shows shortcut overlay

Simulate and labels
-------------------

The toolbar also carries the simulation and label controls (see :doc:`simulating` and
:doc:`labels`):

.. list-table::
   :header-rows: 1

   * - Control
     - What it does
   * - Run
     - Solves the DC operating point of the drawn circuit and prints the voltages and
       currents on it; the supply current is shown in the status bar
   * - Values
     - Toggles the solved V / I overlay
   * - Probe
     - Click a terminal to pin just its voltage, or a component to pin its current — instead
       of the all-values overlay; click a pinned probe again to remove it
   * - Labels
     - Toggles the component name / value labels
   * - Flow
     - Toggles the current-flow animation (scaled by each wire's current)
   * - Value color
     - A colour picker for the solved-value labels
   * - Move a label
     - Drag any label (name, value, net label, solved value) to reposition it — the offset
       is stored, undoable, and saved with the circuit
   * - Style a label
     - Click a label to open a popover for its size, font and colour
