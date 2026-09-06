Best Practices
==============

For manual circuits
-------------------

* **Always use terminal references** for wire endpoints — ``'R1.2'`` not ``[270, 40]``
* **Use raw [x,y] only for routing corners** where the wire turns
* **Keep corners >20px from terminals** to avoid near-miss warnings
* **Use showTerminals: true** during development to verify pin positions
* **Give every component a unique id**
* **Set label: ''** explicitly if you want no label (don't omit it and get confused)

For auto-layout circuits
------------------------

* **Use row hints** (``row: 0``, ``row: 1``) when auto-detection fails
* **Use showPoints: true** to see the connection point table for debugging
* **Keep connection strings simple** — one path per string
* **Use explicit terminal names** for IC pins: ``'U1.IN'`` not just ``'U1'``

General
-------

* **Start with templates** for common circuits, then customize
* **Use the test page** (``test-circuits.html``) as a reference for working examples
* **Check the browser console** for validation warnings even when the overlay is hidden
* **Design the layout structure first** — define zones, rows, columns before placing components
