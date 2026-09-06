Core renderer — ``circuit-draw.js``
===================================

The standalone SVG renderer: it turns a component + wire configuration into a schematic,
derives junction dots, and validates the input. It has no dependencies on the other modules.

.. js:autofunction:: drawCircuit

.. js:autofunction:: validateCircuit

.. js:autofunction:: registerCircuitComponent

.. js:autofunction:: getComponentBodyBounds
