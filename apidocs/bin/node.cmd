@echo off
REM Shim: sphinx-js invokes the JS runtime as "node.cmd" on Windows
REM (analyzer_utils.program_name_on_this_platform appends .cmd), but a standard
REM Node.js install provides node.exe, not node.cmd. Put this dir on PATH for the
REM docs build (the Makefile / make.bat do so) and sphinx-js finds a "node.cmd".
node.exe %*
