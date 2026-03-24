/**
 * circuit-draw — main entry point for Node.js / bundler usage
 *
 * Browser usage: include the JS files directly via <script> tags.
 * Node.js usage: const { CircuitRouter, NetLayout } = require('circuit-draw');
 *
 * Note: drawCircuit, autoCircuit, and CircuitEditor require a DOM
 * and only work in browser environments. The router and net layout
 * engines work in both Node.js and browser.
 */

const router = require('./js/circuit-router.js');
const nets = require('./js/circuit-nets.js');

module.exports = {
  // A* Router (works in Node.js + browser)
  MinHeap: router.MinHeap,
  RoutingGrid: router.RoutingGrid,
  aStarRoute: router.aStarRoute,
  simplifyPath: router.simplifyPath,
  routeAllNets: router.routeAllNets,
  CircuitRouter: router.CircuitRouter,

  // Net Layout (works in Node.js + browser)
  UnionFind: nets.UnionFind,
  extractNets: nets.extractNets,
  classifyNets: nets.classifyNets,
  buildComponentGraph: nets.buildComponentGraph,
  topoSort: nets.topoSort,
  assignGrid: nets.assignGrid,
  minimizeCrossings: nets.minimizeCrossings,
  detectBuses: nets.detectBuses,
  detectMultiSource: nets.detectMultiSource,
  NetLayout: nets.NetLayout,
};
