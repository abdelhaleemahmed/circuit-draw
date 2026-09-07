Net-based layout — ``circuit-nets.js``
======================================

Electrical-net extraction and net-driven placement: group connected terminals into nets,
classify them, sort components by signal flow, and reduce crossings.

.. js:autoclass:: NetLayout
   :members:

.. js:autoclass:: UnionFind
   :members:

.. js:autofunction:: extractNets

.. js:autofunction:: classifyNets

.. js:autofunction:: buildComponentGraph

.. js:autofunction:: topoSort

.. js:autofunction:: assignGrid

.. js:autofunction:: minimizeCrossings

.. js:autofunction:: detectBuses

.. js:autofunction:: detectMultiSource

.. js:autofunction:: electricalIssues

.. js:autofunction:: expandNetLabels
