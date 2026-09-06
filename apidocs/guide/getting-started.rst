Getting started
===============

Include the scripts
-------------------

Load the modules you need, in dependency order (core first). No build step, no CDN.

.. code-block:: html

   <script src="js/circuit-draw.js"></script>
   <script src="js/circuit-auto.js"></script>
   <script src="js/circuit-router.js"></script>

For the interactive editor, also add ``circuit-nets.js`` + ``circuit-editor.js`` and the
two stylesheets (``css/style.css``, ``css/editor.css``).

Which API should I use?
-----------------------

* **Just want a standard circuit?** Use a **template** (below).
* **Have a specific set of parts and connections?** Use **auto-layout** (``autoCircuit``).
* **Need pixel-exact placement?** Use **manual** (``drawCircuit``).

Method 1 — template (easiest)
-----------------------------

.. code-block:: html

   <div id="my-circuit"></div>
   <script>
   autoTemplate('led', 'my-circuit', {
     source: { value: '5V' },
     resistor: '330Ω',
     led: 'Red',
     showCurrent: true,
   });
   </script>

See :doc:`templates` for the full list.

Method 2 — auto-layout (flexible)
---------------------------------

Describe the parts and how they connect; the layout engine and router do the rest.

.. code-block:: html

   <script>
   autoCircuit('my-circuit', {
     components: [
       { id: 'bat', type: 'battery', value: '12V' },
       { id: 'R1', type: 'resistor', label: 'R1', value: '1kΩ' },
       { id: 'Q1', type: 'npn', label: 'Q1' },
     ],
     connections: ['bat.+ → R1 → Q1.C', 'Q1.E → bat.-'],
   });
   </script>

Method 3 — manual (full control)
--------------------------------

Place components at pixel positions; wire named terminals (never pixel coordinates — see
:doc:`wiring`).

.. code-block:: html

   <script>
   drawCircuit('my-circuit', {
     width: 500, height: 250,
     components: [
       { id: 'bat', type: 'battery', x: 50, y: 130, orient: 'vertical', value: '9V' },
       { id: 'R1', type: 'resistor', x: 150, y: 80, toX: 300, toY: 80, label: 'R1', value: '330Ω' },
     ],
     wires: [ ['bat.+', 'R1.1'], ['R1.2', 'bat.-'] ],
   });
   </script>

The precise parameters of each call are in the API reference: :js:func:`drawCircuit`,
:js:func:`autoCircuit`, :js:func:`autoTemplate`.
