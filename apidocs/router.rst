Wire router — ``circuit-router.js``
===================================

The A\* grid router turns *what connects to what* into clean Manhattan wire paths, and
derives junction dots from the resulting geometry.

.. js:autoclass:: CircuitRouter
   :members:

.. js:autoclass:: RoutingGrid
   :members:

.. js:autofunction:: aStarRoute

.. js:autofunction:: routeAllNets

.. js:autofunction:: simplifyPath

.. js:autofunction:: autoJunctions

.. js:autofunction:: renderRouterDebug

.. js:autoclass:: MinHeap
   :members:

.. js:autofunction:: rectilinearMST
