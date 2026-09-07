Core renderer — ``circuit-draw.js``
===================================

The standalone SVG renderer: it turns a component + wire configuration into a schematic,
derives junction dots, and validates the input. It has no dependencies on the other modules.

Accessibility
-------------

Every rendered SVG carries ``role="img"``, is keyboard-focusable (``tabindex="0"``), and is
labelled by a ``<title>`` (a short accessible name) and ``<desc>`` (a plain-language
listing of the components and their connections), so a screen reader announces the
schematic instead of skipping it (O9). :js:func:`circuitSummary` builds that text; pass
``ariaLabel`` / ``description`` on the config to override it. The current-flow animation
also honours ``prefers-reduced-motion`` and stops for users who ask for reduced motion.

.. js:autofunction:: drawCircuit

.. js:autofunction:: validateCircuit

.. js:autofunction:: circuitSummary

.. js:autofunction:: registerCircuitComponent

.. js:autofunction:: getComponentBodyBounds
