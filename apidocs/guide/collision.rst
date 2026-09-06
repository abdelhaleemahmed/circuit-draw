Collision Detection
===================

The ``CollisionMap`` tracks bounding boxes of all placed labels and component bodies. Each new label checks for overlap and auto-nudges to a clear position.

How it works
------------

.. mermaid::

   flowchart TD
       A["Component renders"] --> B["Register body rect\nas occupied"]
       B --> C["Try to place label\nat preferred position"]
       C --> D{"Overlaps\nexisting rect?"}
       D -->|No| E["Place label\nRegister rect"]
       D -->|Yes| F["Try 12 nudge\ndirections"]
       F --> G{"Found clear\nposition?"}
       G -->|Yes| E
       G -->|No| H["Place at original\nposition (fallback)"]
       H --> E
       E --> I["Next label/component"]
   
       style A fill:#e8f4fd,stroke:#2980b9
       style D fill:#fef3e2,stroke:#e67e22
       style G fill:#fef3e2,stroke:#e67e22
       style E fill:#d4edda,stroke:#27ae60
       style H fill:#fde8e8,stroke:#c0392b

Component-specific padding
--------------------------

.. list-table::
   :header-rows: 1

   * - Component
     - Padding
     - Why
   * - Resistor
     - 12px
     - Zigzag amplitude 8px + margin
   * - LED
     - 18px
     - Triangle 10px + emission arrows
   * - Diode
     - 14px
     - Triangle height + margin
   * - Capacitor, Inductor
     - 12px
     - Plate/bump height + margin
   * - Switch
     - 16px
     - Diagonal arm extends 12px
   * - IC
     - exact rect
     - Box dimensions from config
