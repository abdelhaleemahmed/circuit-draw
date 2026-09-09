Validation System
=================

Validation runs automatically and logs to the browser console. With ``showValidation: true`` (default), errors and warnings appear as an overlay on the diagram.

What it catches
---------------

.. list-table::
   :header-rows: 1

   * - Level
     - Check
   * - ✗ Error
     - Missing component ``id``
   * - ✗ Error
     - Duplicate component ``id``
   * - ✗ Error
     - Unknown component ``type``
   * - ✗ Error
     - Zero-length component (start = end)
   * - ✗ Error
     - Wire references non-existent terminal
   * - ⚠ Warning
     - Component or label outside viewBox
   * - ⚠ Warning
     - Label text clipped by viewBox edge
   * - ⚠ Warning
     - Orphan terminal (no wire connected)
   * - ⚠ Warning
     - Near-miss: wire point within 20px of terminal (should use terminal reference)

Electrical checks
-----------------

Beyond the structural checks above, :js:func:`electricalIssues` inspects the netlist itself
(it runs whenever ``circuit-nets.js`` is loaded):

.. list-table::
   :header-rows: 1

   * - Level
     - Check
   * - ✗ Error
     - **Short** — a source's ``+`` and ``-`` land on the same net
   * - ⚠ Warning
     - **Unpowered** — a connected group of parts with no source in it

This is a quick structural sanity check, not a full solve. To actually compute the voltages
and currents — and to catch a reverse-biased diode — run the solver instead
(see :doc:`simulating`).

Validation Flow
---------------

.. mermaid::

   flowchart TD
       V1["Check component IDs"] -->|"missing/duplicate"| ERR["✗ Error"]
       V1 -->|OK| V2["Check types & positions"]
       V2 -->|"unknown/zero-length/OOB"| ERR
       V2 -->|OK| V3["Check wire terminal refs"]
       V3 -->|"non-existent terminal"| ERR
       V3 -->|OK| V4["Check orphan terminals"]
       V4 -->|"unconnected pin"| WARN["⚠ Warning"]
       V4 -->|OK| V5["Check label bounds"]
       V5 -->|"clipped by viewBox"| WARN
       V5 -->|OK| V6{"skipNearMiss?"}
       V6 -->|Yes| DONE["✓ Done"]
       V6 -->|No| V7["Near-miss proximity check"]
       V7 -->|"wire point near terminal"| WARN
       V7 -->|OK| DONE
   
       style ERR fill:#fde8e8,stroke:#c0392b,color:#721c24
       style WARN fill:#fff3cd,stroke:#e67e22,color:#856404
       style DONE fill:#d4edda,stroke:#27ae60,color:#155724
