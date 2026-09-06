circuit-draw.js — API reference
===============================

Lightweight, zero-dependency SVG circuit-schematic renderer with A\* wire routing,
net-based auto-layout, and an interactive editor. This reference is generated from the
source ``/** */`` comments (via jsdoc + sphinx-js), so it tracks the code.

.. note::

   For the narrative quick-start and the template/component tables, see the project
   ``README.md`` and ``docs/index.html``. The pages below are the generated API reference,
   one per module.

The five modules layer cleanly — the core renderer stands alone, and each layer above uses
only the ones below it:

* **core** (``circuit-draw.js``) — the SVG renderer: components, terminals, wires, validation.
* **auto** (``circuit-auto.js``) — auto-layout and the built-in templates.
* **router** (``circuit-router.js``) — the A\* wire router and junction derivation.
* **nets** (``circuit-nets.js``) — net extraction and net-based placement.
* **editor** (``circuit-editor.js``) — the interactive drag-and-drop editor.

.. toctree::
   :maxdepth: 2
   :caption: Modules

   core
   auto
   router
   nets
   editor
