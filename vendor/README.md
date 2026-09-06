# Vendored mermaid + diagram viewer toolbar

This directory holds the vendored offline assets that turn a Sphinx
`.. mermaid::` block into a zoomable, pannable, fit-to-screen, exportable,
fullscreen-capable diagram — without any CDN calls and without
duplicating ~3 MB of JS into every volume.

Files in this directory:

| File                  | Purpose                                                                 |
| --------------------- | ----------------------------------------------------------------------- |
| `mermaid.min.js`      | Mermaid 11.13.0 IIFE bundle. Sets `globalThis.mermaid`.                 |
| `mermaid-shim.js`     | Tiny ESM wrapper: loads the IIFE bundle via `<script>`, re-exports it.  |
| `d3-stub.js`          | 460-byte no-op so sphinxcontrib-mermaid's unconditional D3 load is happy. |
| `diagram-viewer.js`   | Toolbar (zoom / pan / fit / reset / fullscreen / export) attach logic.  |
| `diagram-viewer.css`  | Toolbar + viewport box styling. Includes `:fullscreen` rules.           |

All assets are served from `/vendor/...` (root-relative URLs). The dev
server (`serve.py` at the repo root) sends `Cache-Control: no-store` so
edits to these files appear on the next page load — no hard reload
needed.

---

## Wiring a new volume to use this

In the volume's `docs/source/conf.py`, add:

```python
extensions = list(extensions) + ['sphinxcontrib.mermaid']

# Disable sphinxcontrib-mermaid's own fullscreen modal — our toolbar's
# `dv-fullscreen` button calls native fullscreen on the wrapper, which
# keeps every control in one bar and visible inside the fullscreen view.
mermaid_fullscreen = False

# Vendored mermaid + d3 stub. Both URLs are root-relative so the same
# value works from every page regardless of depth. Don't go back to
# `'../../../../../../../vendor/...'` literals.
mermaid_use_local = '/vendor/mermaid-shim.js'
d3_use_local      = '/vendor/d3-stub.js'

# Toolbar JS + CSS
html_js_files  = list(html_js_files)  + ['/vendor/diagram-viewer.js']
html_css_files = list(html_css_files) + ['/vendor/diagram-viewer.css']
```

That's it. Build the volume; every `.. mermaid::` block on every page
gets the toolbar.

---

## Why each piece is the way it is

These are **load-bearing** decisions. Each one fixes a concrete bug
that bit us. Don't "simplify" without reading the rationale.

### 1. Vendor at `/vendor/` at repo root, not in `shared/_static/`

Sphinx copies everything in `_static/` into every volume's build
output. `mermaid.min.js` is ~2.9 MB. With ten volumes that's ~30 MB
duplicated. Putting it in `/vendor/` (served by the dev server / web
host directly) means **one copy, referenced by every volume**.

Trade-off: requires the docs to be served over HTTP from the repo
root. The TTS widget already requires this, so the constraint is
already paid for.

### 2. Root-relative URLs (`/vendor/...`), not relative-up paths

Sphinx's `add_js_file` mechanism prepends `_static/` to any filename
that doesn't contain `://`. That mangles `../../../vendor/...` paths
but leaves absolute (`/`-rooted) URLs alone (because
`posixpath.join('_static', '/x')` returns `/x`).

Same URL works from every page regardless of depth. No per-volume
relative-path math. Don't replace with relatives.

### 3. `mermaid_use_local` points to a `.js` ESM shim, not `.mjs`

sphinxcontrib-mermaid emits:

```html
<script type="module">import mermaid from "<URL>";</script>
```

So the URL must serve a real ESM module. We don't have an ESM build of
mermaid on hand, only the IIFE bundle. The shim is a tiny ESM module
that:

1. Dynamically inserts a `<script src="mermaid.min.js">` tag.
2. Awaits its load.
3. Re-exports `globalThis.mermaid` as the ESM default.

The file extension is `.js`, not `.mjs`, because Python's
`http.server` serves `.mjs` as `text/plain` — and browsers reject ESM
imports for non-JS MIME types.

### 4. `d3-stub.js` exists because of a sphinxcontrib bug

sphinxcontrib-mermaid unconditionally adds a `<script src="...d3...">`
tag even when `mermaid_d3_zoom = False`. The 460-byte stub
(`window.d3 = window.d3 || {};`) is enough to satisfy it without
loading the real 270 KB d3 bundle.

### 5. `mermaid_fullscreen = False` (disable sphinxcontrib's button)

If left at the default `True`, sphinxcontrib adds its own fullscreen
button **outside** our toolbar (separate position, separate styling),
and its fullscreen mode is a modal overlay that **doesn't include our
toolbar** — so users can't zoom / pan / export while in fullscreen.

We provide our own `dv-fullscreen` button in the unified toolbar that
uses the native browser fullscreen API on the `.dv-wrap` wrapper.
Every control stays visible inside the fullscreen view.

### 6. Toolbar lives on the `.dv-wrap` wrapper, not inside `.mermaid`

Mermaid's render replaces `<pre class="mermaid">`'s **innerHTML** with
the rendered SVG. Anything we appended as a child of `.mermaid` gets
wiped. Attributes (like `data-dv-attached`) survive innerHTML resets,
but **child elements do not**.

So the toolbar is appended to `.dv-wrap` (a wrapper around `.mermaid`,
either created by us or reused from sphinxcontrib's
`.mermaid-container` if present). Children of `.dv-wrap` are not
touched by mermaid's renders.

### 7. SVG reference is looked up dynamically each `apply()` call

Mermaid re-renders on theme changes and during async-render passes,
**replacing the SVG node** in the DOM. If we cache the SVG reference
at attach time, our zoom/pan handlers end up mutating an orphaned
node and the visible SVG never moves.

`currentSvg()` re-queries `mermaidEl.querySelector('svg')` on every
`apply()`, `fitToViewport()`, and `exportSvg()` call.

### 8. SVG `width`/`height` attributes pinned to viewBox dimensions

Mermaid stamps `width="100%"` plus inline `style="max-width: 650px"`
on the rendered SVG. With those attributes, the SVG renders at
`min(parent_width, 650px)` — which can be much larger than the
viewBox's natural width. Our `transform: scale(N)` then multiplies
that already-huge rendered box, causing visible overflow past the
viewport.

In `apply()` we read the viewBox and set `width`/`height` attributes
to its dimensions (e.g. `width="650"` `height="929"`). Now the SVG
renders at a predictable size and the transform scales a known box.

This is the same trick kxray's static-analysis viewer uses for
graphviz SVGs (`books/lrzsz/_xray/kxray/site/js/diagram_viewer.js`).

### 9. Auto-fit fires multiple times

Mermaid renders asynchronously, and the wrap's dimensions can settle
at different points depending on theme / fonts / layout. We fire
`fitToViewport()` at:

- 100 ms, 500 ms, 1500 ms after attach (initial render passes)
- on every `MutationObserver` childList change inside `.mermaid`
  (debounced to 50 ms — covers mermaid re-rendering after theme
  toggle)
- 50 / 200 / 500 ms after `requestFullscreen()` resolves (covers the
  fullscreen transition)
- on `fullscreenchange` (covers exit, and entries we didn't
  initiate)

Belt-and-braces, deliberately. Removing any of these has caused
"diagram doesn't fit" bugs.

### 10. `mermaid_fullscreen = False` means a stale `add_fullscreen=True`
inline script can survive in the browser disk cache

If you previously built with the default (`mermaid_fullscreen = True`)
and then switched to `False`, the new HTML is correct but Chrome's
disk cache may still serve the old inline script — which adds
sphinxcontrib's separate fullscreen button on top of ours.

The dev server (`serve.py`) sends `Cache-Control: no-store` so this
doesn't bite during development. For deployed builds, a hard reload
on the affected pages is needed once after the switch.

---

## Adding the toolbar to a new diagram backend

If you ever need this for non-mermaid SVGs (graphviz, d3, raw `<svg>`),
the attach logic in `diagram-viewer.js` is mermaid-specific in two
spots:

1. The `closest('.mermaid')` walk in `attach()`.
2. The `MutationObserver` inside `.mermaid` for re-render.

For other backends, you'd swap those for the appropriate parent
selector. The transform / fit / fullscreen / export plumbing is
generic.
