"""Sphinx configuration for the circuit-draw.js documentation.

User Guide (narrative) + API Reference (generated from the JS ``/** */`` comments via
sphinx-js / jsdoc, so it tracks the code).

This reuses the books-hub ("bbb") documentation infrastructure:

* ``sphinx_rtd_theme`` with the shared theme options.
* **Offline mermaid** via the vendored ``/vendor/`` shim + the diagram-viewer toolbar
  (zoom / pan / fit / fullscreen / export) — no CDN.
* An **en/ar language switcher** (``lang-switch.js``) plus **RTL** support for Arabic.

Build language comes from ``SPHINX_LANG`` (default ``en``). The mermaid + toolbar assets
are referenced with root-relative ``/vendor/...`` URLs (one copy, works from every page
depth), so the docs must be **served over HTTP from a root that exposes** ``/vendor/`` —
the circuit-draw repo root. See ``apidocs/README.md``.

    make.bat            English -> _build/html
    make.bat html-ar    Arabic  -> _build/html-ar   (RTL)
"""
import os

# -- Project ----------------------------------------------------------------
project = 'circuit-draw.js'
author = 'Ahmed Abdelhaleem'
copyright = '2026, Ahmed Abdelhaleem'

# -- Extensions -------------------------------------------------------------
# sphinx_js: API reference from jsdoc.  sphinxcontrib.mermaid: guide diagrams.
extensions = ['sphinx_js', 'sphinxcontrib.mermaid']

# sphinx-js (JS -> docs via jsdoc)
js_language = 'javascript'
js_source_path = '../js'
root_for_relative_js_paths = '..'
primary_domain = 'js'

source_suffix = '.rst'
master_doc = 'index'
exclude_patterns = ['_build', 'Thumbs.db', '.DS_Store']

# -- Internationalization — gettext pipeline (bbb pattern) ------------------
_build_lang = os.environ.get('SPHINX_LANG', 'en')
language = _build_lang
locale_dirs = ['locale/']
gettext_compact = False
gettext_uuid = True
gettext_location = True

# -- HTML output (bbb infrastructure) ---------------------------------------
html_theme = 'sphinx_rtd_theme'
html_static_path = ['_static']
html_theme_options = {
    'navigation_depth': 3,
    'collapse_navigation': False,
    'sticky_navigation': True,
    'includehidden': True,
    'titles_only': False,
}

# Offline mermaid: the vendored ESM shim loads the IIFE bundle (no CDN); the
# diagram-viewer toolbar wraps each diagram. Root-relative so the same value works
# from every page depth — do NOT change to relative-up paths (Sphinx would mangle them).
mermaid_fullscreen = False
mermaid_use_local = '/vendor/mermaid-shim.js'
d3_use_local = '/vendor/d3-stub.js'

# Language switcher + shared styling; Arabic adds the RTL sheet + fix-up JS.
html_css_files = ['lang-switch.css', 'reading-guide.css', '/vendor/diagram-viewer.css']
html_js_files = ['lang-switch.js', '/vendor/diagram-viewer.js']
if _build_lang == 'ar':
    html_css_files = ['lang-switch.css', 'reading-guide.css', 'rtl.css',
                      '/vendor/diagram-viewer.css']
    html_js_files = ['lang-switch.js', 'fix-rtl.js', '/vendor/diagram-viewer.js']
