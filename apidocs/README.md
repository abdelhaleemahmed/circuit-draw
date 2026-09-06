# circuit-draw.js — generated API reference (Sphinx + sphinx-js)

The API reference is **generated from the JS `/** */` comments** by
[`sphinx-js`](https://github.com/mozilla/sphinx-js) (which runs `jsdoc` under the hood),
so it stays in sync with the code. Multi-language is wired exactly like the reading hub:
the build language comes from `SPHINX_LANG` (default `en`); **Arabic (`ar`) builds
right-to-left**. Prose is translated by hand into gettext `.po` files under `locale/`.

## One-time setup

```
pip install sphinx sphinx-js sphinx-intl sphinx-rtd-theme sphinxcontrib-mermaid
npm install                      # installs jsdoc (devDependency)
```

## Build

```
apidocs\make.bat            ->  _build\html      (English)
apidocs\make.bat html-ar    ->  _build\html\ar   (Arabic, RTL)
```

or from the repo root: `npm run docs`  /  `npm run docs:ar`.

**Serving:** the mermaid + toolbar assets load from root-relative `/vendor/` URLs
(one copy, works at every page depth — the books-hub method), so the docs must be
**served over HTTP from the repo root** (which has `/vendor/`):

```
python -m http.server 8000        # from the circuit-draw repo root
# open http://localhost:8000/apidocs/_build/html/index.html
```

The en/ar switcher (top of the sidebar) swaps the sibling `html/` and `html-ar/`
build directories.

## Translating to Arabic

1. `apidocs\make.bat update-po` — refreshes `locale/ar/LC_MESSAGES/*.po` from the source
   (adds new strings, keeps existing translations).
2. Edit the `.po`: fill each `msgstr ""` with the Arabic. `.po` files are committed;
   the compiled `.mo` are generated at build time and git-ignored.
3. `apidocs\make.bat html-ar` — Sphinx compiles the `.po` and renders the RTL page.

The API *structure* (names, params, signatures) syncs automatically from the code; only
the human-language prose is translated in the `.po`.

## Windows note

`sphinx-js` invokes the JS runtime as `node.cmd`, but a standard Node install provides
`node.exe`. `bin/node.cmd` is a committed shim that forwards to `node.exe`; `make.bat`
puts `bin/` (and `../node_modules/.bin` for `jsdoc`) on `PATH` for the build.
