Components & terminals
======================

Twenty built-in component types, each exposing **named terminals** you reference in wires
(``bat.+``, ``R1.1``, ``Q1.B`` ...).

.. list-table::
   :header-rows: 1
   :widths: 20 44 36

   * - Category
     - Types
     - Terminals
   * - Sources
     - ``battery``, ``voltage_source``, ``ground``
     - ``+`` ``-`` / ``gnd``
   * - Passive
     - ``resistor``, ``capacitor``, ``inductor``, ``pot``, ``fuse``
     - ``1`` ``2`` (+ ``wiper`` for ``pot``)
   * - Semiconductors
     - ``led``, ``diode``, ``npn``, ``pnp``, ``nmos``, ``pmos``
     - ``1`` ``2`` / ``B`` ``C`` ``E`` / ``G`` ``D`` ``S``
   * - Other
     - ``switch``, ``motor``, ``transformer``, ``relay``, ``ic``, ``opamp``
     - varies

Common properties (all components): ``id`` (required, unique), ``type``, ``label``,
``value``, ``color``, and — for manual placement — ``x`` / ``y`` (and ``orient`` or
``toX`` / ``toY`` for two-terminal parts).

You can add your own types with :js:func:`registerCircuitComponent`.
