Templates
=========

Eleven ready-made circuits. Instantiate one with :js:func:`autoTemplate` and your
parameters.

.. list-table::
   :header-rows: 1
   :widths: 26 74

   * - Name
     - Description
   * - ``simple``
     - Battery + a single component
   * - ``series``
     - Multiple components in series
   * - ``parallel``
     - Multiple components in parallel
   * - ``led``
     - Battery + resistor + LED
   * - ``rc``
     - RC filter
   * - ``rl``
     - RL filter
   * - ``voltage-divider``
     - Two-resistor voltage divider
   * - ``regulator``
     - IC voltage regulator with a load
   * - ``common-emitter``
     - NPN amplifier with biasing resistors
   * - ``wheatstone``
     - Four-resistor Wheatstone bridge
   * - ``motor-driver``
     - NPN switch driving a DC motor

Register your own with :js:func:`registerTemplate` (a function that receives parameters
and returns an :js:func:`autoCircuit` description).
