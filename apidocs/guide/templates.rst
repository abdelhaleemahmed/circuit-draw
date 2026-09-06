Templates - autoTemplate()
==========================

.. code-block:: javascript

   autoTemplate(templateName, containerId, params)

.. list-table::
   :header-rows: 1

   * - Template
     - Params
     - Description
   * - simple
     - ``source, component``
     - Battery + one component
   * - series
     - ``source, components[]``
     - Battery + N components in series
   * - parallel
     - ``source, components[]``
     - Battery + N components in parallel
   * - voltage-divider
     - ``source, r1, r2``
     - R1-R2 voltage divider
   * - led
     - ``source, resistor, led``
     - LED with current-limiting resistor
   * - rc
     - ``source, resistor, capacitor``
     - RC time constant circuit
   * - rl
     - ``source, resistor, inductor``
     - RL time constant circuit
   * - regulator
     - ``source, ic, load``
     - Voltage regulator with load

All templates accept ``showCurrent: true`` and ``showPoints: true``.
