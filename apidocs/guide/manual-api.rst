Manual API - drawCircuit()
==========================

.. code-block:: javascript

   drawCircuit(containerId, config)

Config properties
-----------------

.. list-table::
   :header-rows: 1

   * - Property
     - Type
     - Default
     - Description
   * - width
     - number
     - 500
     - SVG viewBox width
   * - height
     - number
     - 300
     - SVG viewBox height
   * - grid
     - number
     - 0
     - Grid snap size (0 = off)
   * - components
     - array
     - []
     - Component objects (see §6)
   * - wires
     - array
     - []
     - Wire paths (see §8)
   * - junctions
     - array
     - []
     - Junction dots: ``[x,y]`` or ``'R1.2'``
   * - currentArrows
     - array
     - []
     - ``{ x, y, dir: 'right' }`` or ``{ at: 'R1.1', dir }``
   * - labels
     - array
     - []
     - ``{ x, y, text, color, size, anchor }``
   * - annotations
     - array
     - []
     - Same as labels, rendered in muted color
   * - showValidation
     - bool
     - true
     - Show validation error overlay
   * - showTerminals
     - bool
     - false
     - Red dots at all pin positions
   * - showCollisions
     - bool
     - false
     - Red overlay on collision rects
   * - showGrid
     - bool
     - false
     - Visible grid lines
   * - skipNearMiss
     - bool
     - false
     - Skip near-miss proximity warnings
