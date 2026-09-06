@echo off
REM Build the circuit-draw.js API reference (sphinx-js -> HTML), multi-language.
REM Puts jsdoc (../node_modules/.bin) and the node.cmd shim (bin/) on PATH so
REM sphinx-js can run jsdoc on Windows.
REM
REM   make            English HTML   -> _build\html\en
REM   make html-ar    Arabic  HTML   -> _build\html\ar   (RTL)
REM   make update-po  refresh Arabic .po from the source (translate the .po, then rebuild)
REM   make clean      remove _build
setlocal
set "HERE=%~dp0"
set "PATH=%HERE%bin;%HERE%..\node_modules\.bin;%PATH%"
set "TARGET=%1"
if "%TARGET%"=="" set "TARGET=html"

if /I "%TARGET%"=="html" (
  set SPHINX_LANG=en
  python -m sphinx -b html . _build\html\en
  goto :eof
)
if /I "%TARGET%"=="html-ar" (
  set SPHINX_LANG=ar
  python -m sphinx -b html . _build\html\ar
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
