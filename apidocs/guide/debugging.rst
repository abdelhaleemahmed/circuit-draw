Debug Modes
===========

.. list-table::
   :header-rows: 1

   * - Flag
     - Effect
   * - showTerminals: true
     - Red dots with names at every component pin
   * - showCollisions: true
     - Red overlay showing collision detection bounding boxes
   * - showGrid: true
     - Visible grid lines (requires ``grid`` > 0)
   * - showValidation: true
     - Error/warning overlay on diagram (default: on)
   * - showPoints: true
     - auto only Numbered dots on SVG + HTML connection table

Combine multiple flags for comprehensive debugging:

.. code-block:: javascript

   drawCircuit('id', {
     ...config,
     showTerminals: true,
     showCollisions: true,
     showGrid: true,
     grid: 20,
   });
