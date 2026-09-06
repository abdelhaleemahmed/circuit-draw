Terminal Reference
==================

Terminals are the exact connection points of each component. Reference them as ``componentId.terminalName``.

.. list-table::
   :header-rows: 1

   * - Component
     - Terminals
     - Description
   * - Resistor, Capacitor, Inductor, LED, Diode, Switch
     - R1.1, R1.2
     - Pin 1 = input/start, Pin 2 = output/end
   * - Potentiometer
     - P1.1, P1.2, P1.wiper
     - End terminals + adjustable wiper
   * - Battery, Voltage Source
     - bat.+, bat.-
     - Positive and negative terminals
   * - Ground
     - G1.gnd
     - Ground connection point
   * - IC
     - U1.IN, U1.OUT, U1.GND
     - Named from ``pins`` config
   * - Op-Amp
     - U1.in+, U1.in-, U1.out
     - Optional: U1.V+, U1.V- with showPower
