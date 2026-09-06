"""Sphinx configuration for the circuit-draw.js API reference.

Generated from the JS ``/** */`` comments via sphinx-js (jsdoc under the hood), so
the reference stays in sync with the code. Multi-language is wired exactly like the
reading hub: the build language comes from the ``SPHINX_LANG`` env var (default
``en``); Arabic (``ar``) builds right-to-left. Translations live as gettext ``.po``
files under ``locale/`` and are filled in by hand (Sphinx scaffolds/updates them).

    # English
    SPHINX_LANG=en  sphinx-build -b html . _build/html/en
    # Arabic (RTL)
    SPHINX_LANG=ar  sphinx-build -b html . _build/html/ar

jsdoc must be on PATH — the project ships it as a devDependency, so prepend
``../node_modules/.bin`` (see Makefile / make.bat).
"""
import os

# -- Project ----------------------------------------------------------------
project = 'circuit-draw.js'
author = 'Ahmed Abdelhaleem'
copyright = '2026, Ahmed Abdelhaleem'

# -- Extensions -------------------------------------------------------------
# sphinx_js: generate the API reference from the JS /** */ comments via jsdoc.
# sphinxcontrib.mermaid: render the architecture/flow diagrams in the User Guide.
extensions = ['sphinx_js', 'sphinxcontrib.mermaid']
js_language = 'javascript'
# Where the JS source lives, relative to this conf.py.
js_source_path = '../js'
# Anchor for relative paths shown in the docs.
root_for_relative_js_paths = '..'
# The .js domain is primary so bare :func: refs resolve to JS symbols.
primary_domain = 'js'

# -- Internationalization — mirror the reading hub --------------------------
_build_lang = os.environ.get('SPHINX_LANG', 'en')
language = _build_lang
locale_dirs = ['locale/']       # locale/<lang>/LC_MESSAGES/*.po
gettext_compact = False         # one .po per source file
gettext_uuid = True             # stable message ids across edits
gettext_location = True         # keep source locations in the .po

# -- HTML output ------------------------------------------------------------
html_theme = 'sphinx_rtd_theme'
html_static_path = ['_static']
# Arabic gets the RTL stylesheet (the RTD theme already flips much of the layout
# when `language = 'ar'`; rtl.css nudges the API-signature blocks).
html_css_files = ['rtl.css'] if _build_lang == 'ar' else []

exclude_patterns = ['_build', 'Thumbs.db', '.DS_Store']
