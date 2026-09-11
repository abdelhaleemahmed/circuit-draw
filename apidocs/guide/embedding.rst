Embedding & portability
=======================

circuit-draw is plain, dependency-free JavaScript that runs entirely in the browser. There
is nothing to install and nothing to build to *use* it: a page loads a few ``.js`` files and
calls the API. That makes it trivial to drop a live, simulated circuit into any page — a hub
book, a one-off HTML file, a copy carried to another PC on a USB stick, or a tablet — and
have it work offline.

What you actually ship
----------------------

The library is six files in ``js/`` (about 360 KB of text, zero dependencies) plus one
small stylesheet, ``css/embed.css``:

.. list-table::
   :header-rows: 1

   * - File
     - Needed for
   * - ``css/embed.css``
     - **the wire/component colours** — theme variables scoped to ``.circuit-draw-embed`` (always; see the pitfall below)
   * - ``circuit-draw.js``
     - the renderer + ``drawCircuit`` (always)
   * - ``circuit-router.js``
     - clean Manhattan wire routing (without it, wires are straight lines)
   * - ``circuit-nets.js``
     - net labels + electrical checks
   * - ``circuit-solve.js``
     - simulation — ``solveDC`` / ``solveTransient`` / ``toSPICE`` (for ``showValues``, Run)
   * - ``circuit-auto.js``
     - ``autoTemplate`` / ``autoCircuit`` auto-layout (optional)
   * - ``circuit-editor.js``
     - the interactive drag-and-drop editor (optional)

A page that only draws and simulates fixed circuits needs the first four JS files **and**
``css/embed.css``; add ``circuit-auto.js`` / ``circuit-editor.js`` only if you use auto-layout
or the editor.

.. warning::

   **Load ``embed.css`` and put ``class="circuit-draw-embed"`` on the container, or the
   wires are invisible.** circuit-draw colours its SVG with CSS variables
   (``var(--text)``, ``var(--accent)``, …) that inside this app come from ``css/style.css``'s
   ``:root``. On any *other* page those variables are undefined, and an undefined
   ``var(--text)`` makes ``stroke`` compute to ``none`` — so every wire and component line
   renders **invisible** even though the solver still returns correct numbers. It looks like
   a broken diagram but the drawing is fine; it just has no colour. ``embed.css`` supplies
   those variables, scoped to the ``.circuit-draw-embed`` wrapper so it neither depends on
   nor overrides the host page's own ``:root`` (light + dark palettes both included).

The minimal recipe
------------------

Any HTML page becomes a circuit page with the stylesheet, a ``<div>``, the script tags, and
one call::

    <link rel="stylesheet" href="css/embed.css">
    <div class="circuit-draw-embed" id="demo"></div>

    <script src="js/circuit-draw.js"></script>
    <script src="js/circuit-router.js"></script>
    <script src="js/circuit-nets.js"></script>
    <script src="js/circuit-solve.js"></script>
    <script>
      drawCircuit('demo', {
        width: 460, height: 150, grid: 10,
        components: [
          { id: 'bat', type: 'battery',  x: 40,  y: 80, orient: 'vertical', value: '9V' },
          { id: 'R1',  type: 'resistor', x: 40,  y: 30, toX: 240, toY: 30, label: 'R1', value: '330Ω' },
          { id: 'D1',  type: 'led',      x: 240, y: 30, toX: 240, toY: 130, label: 'D1' },
        ],
        wires: [['bat.+', 'R1.1'], ['R1.2', 'D1.1'], ['D1.2', 'bat.-']],
        showValues: true,          // ← solve and print the V/I on the diagram
      });
    </script>

``starter.html`` at the repo root is exactly this, plus a Simulate toggle — copy it (with the
``js/`` folder) as your template.

The one thing that changes: the path
------------------------------------

The only difference between deployments is the ``src=`` prefix on the script tags — where the
page finds ``js/``. Point it wherever the folder actually is:

* ``src="js/circuit-draw.js"`` — ``js/`` sits next to the HTML (the standalone starter).
* ``src="../../js/circuit-draw.js"`` — the HTML is two folders deep (the tutorials).
* ``src="/vendor/circuit-draw/circuit-draw.js"`` — one shared copy served from the site root
  (the hub).

Nothing else — no config, no environment — differs.

Two ways to deploy
------------------

**Standalone (copy a book to another PC, a tablet, a USB stick).** Keep the HTML page(s) and
a copy of ``js/`` together and the ``src="js/…"`` prefix pointing at it. Open the HTML in any
modern browser: it runs **fully offline**, no server, no install. This is the model
``starter.html`` demonstrates — two things travel together, the page and ``js/``.

**Hub / shared (many books on the reading hub).** Put **one** copy of ``js/`` at a known
location — the same pattern the hub already uses for offline assets under ``/vendor/`` — and
point every book's script tags at it (``src="/vendor/circuit-draw/…"``). No per-book
duplication; update the library in one place. If a book must also be detachable on its own,
copy that shared folder alongside it when you hand it out — you are back to the standalone
case.

On a tablet / touch screen
--------------------------

Rendering and **Simulate** are tap-friendly and work in mobile browsers offline. The one
feature that expects a precise pointer is the drag-and-drop **editor** (dragging parts,
wiring, dragging labels); the tutorials and simulated figures need only taps.

What you do *not* need
----------------------

None of the development tooling ships or is required to run a circuit: Node.js, npm,
Playwright, Python/Sphinx and ngspice are only for **building and verifying** the library
(unit tests, these docs, the SPICE cross-check). A reader on a bare PC with none of it opens
the HTML and everything works, because the solver runs in the browser's own JavaScript engine.
