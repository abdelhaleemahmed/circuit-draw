Component Reference
===================

Two-terminal components twoterm
-------------------------------

Positioned by start and end points: ``x, y, toX, toY``

.. list-table::
   :header-rows: 1

   * - Type
     - Color
     - Terminals
     - Properties
   * - resistor
     - #2980b9 (blue)
     - 1, 2
     - label, value, color, labelPos
   * - capacitor
     - #27ae60 (green)
     - 1, 2
     - label, value, color, labelPos
   * - inductor
     - #8e44ad (purple)
     - 1, 2
     - label, value, color, labelPos
   * - led
     - #e74c3c (red)
     - 1, 2
     - label, value, color, labelPos
   * - diode
     - #e67e22 (orange)
     - 1, 2
     - label, value, color, labelPos
   * - switch
     - var(--text)
     - 1, 2
     - label, value, labelPos
   * - pot
     - #2980b9 (blue)
     - 1, 2, wiper
     - label, value, labelPos
   * - fuse new
     - var(--text)
     - 1, 2
     - label, value, color

Point components point
----------------------

Positioned by center: ``x, y``

.. list-table::
   :header-rows: 1

   * - Type
     - Terminals
     - Properties
   * - battery
     - +, -
     - value, orient ('vertical'|'horizontal'), label
   * - voltage_source
     - +, -
     - value, orient, label
   * - ground
     - gnd
     - orient, label
   * - ic
     - *from pins config*
     - label, sublabel, color, w, h, pins: {name: side}
   * - opamp
     - in+, in-, out (V+, V-)
     - label, value, w, h, showPower
   * - npn new
     - B, C, E
     - label, value, color
   * - pnp new
     - B, E, C
     - label, value, color
   * - nmos new
     - G, D, S
     - label, value, color
   * - pmos new
     - G, S, D
     - label, value, color
   * - motor new
     - +, -
     - label, value, orient, color
   * - transformer new
     - P1, P2, S1, S2
     - label, value, color
   * - relay new
     - C1, C2, COM, NO
     - label, value, color

Common properties (all components)
----------------------------------

.. list-table::
   :header-rows: 1

   * - Property
     - Required
     - Description
   * - id
     - Yes
     - Unique identifier, used for terminal references
   * - type
     - Yes
     - Component type name
   * - label
     - No
     - Display label (set ``''`` to explicitly hide)
   * - value
     - No
     - Component value shown below label
   * - labelPos
     - No
     - 'top' (default horizontal), 'bottom', 'left', 'right'
   * - color
     - No
     - Override component color
   * - row
     - No
     - Auto-layout hint: which parallel row (0, 1, 2...)
