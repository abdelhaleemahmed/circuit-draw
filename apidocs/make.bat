@echo off
REM Build the circuit-draw.js documentation (User Guide + API reference), multi-language.
REM Uses the books-hub (bbb) infrastructure: offline mermaid via /vendor/, en/ar switcher.
REM Puts jsdoc (../node_modules/.bin) and the node.cmd shim (bin/) on PATH for sphinx-js.
REM
REM Build layout matches lang-switch.js (sibling html/ + html-ar/):
REM   make            English  -> _build\html
REM   make html-ar    Arabic   -> _build\html-ar   (RTL)
REM   make update-po  refresh the Arabic .po from the source
REM   make clean      remove _build
REM
REM NOTE: mermaid + toolbar assets load from root-relative /vendor/ URLs, so serve the
REM docs over HTTP from the circuit-draw repo root (which has /vendor/), e.g.
REM   python -m http.server 8000    (from the repo root), then open
REM   http://localhost:8000/apidocs/_build/html/index.html
setlocal
set "HERE=%~dp0"
set "PATH=%HERE%bin;%HERE%..\node_modules\.bin;%PATH%"
set "TARGET=%1"
if "%TARGET%"=="" set "TARGET=html"

if /I "%TARGET%"=="html" (
  set SPHINX_LANG=en
  python -m sphinx -b html . _build\html
  goto :eof
)
if /I "%TARGET%"=="html-ar" (
  set SPHINX_LANG=ar
  python -m sphinx -b html . _build\html-ar
  goto :eof
)
if /I "%TARGET%"=="update-po" (
  set SPHINX_LANG=en
  python -m sphinx -b gettext . _build\gettext
  python -c "from sphinx_intl.commands import main; main()" update -p _build\gettext -l ar
  goto :eof
)
if /I "%TARGET%"=="clean" (
  if exist _build rmdir /s /q _build
  goto :eof
)
echo Unknown target "%TARGET%". Use: html ^| html-ar ^| update-po ^| clean
