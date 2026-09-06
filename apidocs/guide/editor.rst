The interactive editor
======================

Open ``editor.html`` for the standalone editor, or embed one:

.. code-block:: html

   <div id="editor" style="height:600px"></div>
   <script>const editor = new CircuitEditor('editor');</script>

Features
--------

* **Palette** — 20 component types with SVG icons, grouped by category; click to add.
* **Drag & drop** — move with grid snapping (``Alt`` for free position).
* **Wiring** — click a terminal to start, click to pin corners, click a terminal to finish;
  ``Esc`` cancels.
* **Selection** — click components or wires; ``Delete`` removes; ``R`` rotates 90°, ``F`` flips.
* **Property panel** — edit id, label, value, color, orientation per component.
* **Live code panel** — see and edit the ``autoCircuit`` config in real time.
* **Undo / redo** — ``Ctrl+Z`` / ``Ctrl+Y`` for every action.
* **Persistence** — autosaves to ``localStorage``; Save / Load JSON files.
* **Export** — copy JS code, download SVG, or download 2x PNG.
* **Auto-arrange** — reposition using the net-layout engine.

Inline edit mode
----------------

Add an edit pencil to any already-rendered diagram:

.. code-block:: html

   <script>CircuitEditor.enableInline();  // call after circuits are rendered</script>

The full class is documented at :js:class:`CircuitEditor`.
