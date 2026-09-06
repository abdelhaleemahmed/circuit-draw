// d3-stub.js — no-op stand-in for D3.
//
// sphinxcontrib-mermaid 2.x unconditionally adds a <script> tag for D3
// even when `mermaid_d3_zoom = False` (the default). With zoom disabled,
// the d3 functions are never actually called — only loaded — so an empty
// stub is sufficient to keep the build offline without changing
// behaviour. Used by `d3_use_local = '_static/d3-stub.js'` in the
// consuming volume's conf.py.
window.d3 = window.d3 || {};
