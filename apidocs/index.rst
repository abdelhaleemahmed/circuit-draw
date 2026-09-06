circuit-draw.js — API reference
===============================

Lightweight, zero-dependency SVG circuit-schematic renderer with A\* wire routing,
net-based auto-layout, and an interactive editor. This reference is generated from the
source ``/** */`` comments, so it tracks the code.

.. note::

   This page is the *generated API reference*. For the narrative quick-start and the
   template/component tables, see the project ``README.md`` and ``docs/index.html``.

.. contents:: On this page
   :local:
   :depth: 1


Wire router (``circuit-router.js``)
-----------------------------------

The A\* grid router turns *what connects to what* into clean Manhattan wire paths, and
derives junction dots from the resulting geometry.

.. js:autofunction:: autoJunctions

.. js:autofunction:: aStarRoute

.. js:autofunction:: simplifyPath

.. js:autofunction:: routeAllNets

.. js:autoclass:: RoutingGrid
   :members:

.. js:autoclass:: CircuitRouter
   :members:
