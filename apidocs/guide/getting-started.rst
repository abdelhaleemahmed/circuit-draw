Quick Start
===========

Include the scripts
-------------------

.. code-block:: html

   <script src="js/circuit-draw.js"></script>
   <script src="js/circuit-auto.js"></script>  <!-- optional, for auto-layout -->

Which API should I use?
-----------------------

.. mermaid::

   flowchart TD
       Q1{"Common circuit type?\n(LED, series, parallel,\nRC, divider)"}
       Q1 -->|Yes| T["Use autoTemplate()"]
       Q1 -->|No| Q2{"Custom topology but\ndon't want to manage\ncoordinates?"}
       Q2 -->|Yes| A["Use autoCircuit()"]
       Q2 -->|No| Q3{"Need precise control\nover every position?"}
       Q3 -->|Yes| M["Use drawCircuit()"]
       Q3 -->|No| A
   
       style T fill:#d4edda,stroke:#27ae60
       style A fill:#e8f4fd,stroke:#2980b9
       style M fill:#fef3e2,stroke:#e67e22
       style Q1 fill:#fff,stroke:#333
       style Q2 fill:#fff,stroke:#333
       style Q3 fill:#fff,stroke:#333

Method 1: Template (easiest)
----------------------------

.. code-block:: html

   <div id="my-circuit"></div>
   <script>
   autoTemplate('led', 'my-circuit', {
     source: { value: '5V' },
     resistor: '330Ω',
     led: 'Red',
     showCurrent: true
   });
   </script>

Method 2: Auto-layout (flexible)
--------------------------------

.. code-block:: html

   <div id="my-circuit"></div>
   <script>
   autoCircuit('my-circuit', {
     components: [
       { id: 'bat', type: 'battery', value: '12V' },
       { id: 'R1', type: 'resistor', label: 'R1', value: '100Ω' },
       { id: 'R2', type: 'resistor', label: 'R2', value: '200Ω' },
     ],
     connections: ['bat.+ → R1 → R2 → bat.-'],
     showCurrent: true
   });
   </script>

Method 3: Manual (full control)
-------------------------------

.. code-block:: html

   <div id="my-circuit"></div>
   <script>
   drawCircuit('my-circuit', {
     width: 400, height: 200,
     components: [
       { id: 'bat', type: 'battery', x: 50, y: 100, value: '9V', orient: 'vertical' },
       { id: 'R1', type: 'resistor', x: 120, y: 40, toX: 300, toY: 40, label: 'R1', value: '330Ω' },
     ],
     wires: [
       ['bat.+', [50, 40], 'R1.1'],
       ['R1.2', [350, 40], [350, 160], [50, 160], 'bat.-'],
     ],
   });
   </script>
