/**
 * graph-checker.js — Circuit connectivity verification
 *
 * Builds a graph from wire configurations and verifies that
 * expected current paths exist with correct topology.
 */

/**
 * Build an adjacency graph from a wire config array.
 * Wires are arrays like: ['bat.+', [50,80], 'R1.1']
 * Only string elements are terminals; arrays are pixel waypoints (ignored).
 *
 * @param {Array} wires — array of wire point arrays
 * @returns {Map<string, Set<string>>} adjacency map
 */
function buildGraph(wires) {
  const adj = new Map();

  function addEdge(a, b) {
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a).add(b);
    adj.get(b).add(a);
  }

  for (const wire of wires) {
    if (!wire || wire.length < 2) continue;

    // Extract terminal names (strings) from the wire, skip pixel arrays
    const terminals = wire.filter(p => typeof p === 'string');

    // Each consecutive pair of terminals in the same wire is connected
    for (let i = 0; i < terminals.length - 1; i++) {
      addEdge(terminals[i], terminals[i + 1]);
    }
  }

  // Add internal component connections: pins of the same component
  // are connected through the component body (current flows through it).
  // Group terminals by component ID and connect them.
  const compPins = {};
  for (const term of adj.keys()) {
    const dot = term.indexOf('.');
    if (dot > 0) {
      const compId = term.substring(0, dot);
      if (!compPins[compId]) compPins[compId] = [];
      compPins[compId].push(term);
    }
  }
  for (const pins of Object.values(compPins)) {
    for (let i = 0; i < pins.length - 1; i++) {
      addEdge(pins[i], pins[i + 1]);
    }
  }

  return adj;
}

/**
 * Check if a path exists from start to end through the graph.
 * Uses BFS.
 *
 * @param {Map} adj — adjacency map
 * @param {string} start — starting terminal
 * @param {string} end — ending terminal
 * @returns {boolean}
 */
function pathExists(adj, start, end) {
  if (start === end) return true;
  if (!adj.has(start) || !adj.has(end)) return false;

  const visited = new Set();
  const queue = [start];
  visited.add(start);

  while (queue.length > 0) {
    const node = queue.shift();
    for (const neighbor of (adj.get(node) || [])) {
      if (neighbor === end) return true;
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
  }

  return false;
}

/**
 * Verify an ordered path through the graph.
 * Each consecutive pair of terminals in the path must be connected
 * (directly or through intermediate terminals of the same component).
 *
 * @param {Map} adj — adjacency map
 * @param {string[]} path — ordered list of terminals
 * @returns {{pass, failedAt, message}}
 */
function verifyPath(adj, path) {
  if (path.length < 2) return { pass: true, message: 'Path too short to verify' };

  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i];
    const to = path[i + 1];

    if (!pathExists(adj, from, to)) {
      return {
        pass: false,
        failedAt: i,
        message: `No connection from "${from}" to "${to}" (step ${i + 1} of ${path.length - 1})`,
      };
    }
  }

  return {
    pass: true,
    message: `Path verified: ${path.join(' → ')}`,
  };
}

/**
 * Check that a component is in the shortest path between two terminals.
 * Used to verify a resistor is in series with an LED (not bypassed).
 *
 * @param {Map} adj — adjacency map
 * @param {string} from — start terminal
 * @param {string} to — end terminal
 * @param {string} componentPrefix — component ID that must be traversed
 * @returns {{pass, message}}
 */
function mustPassThrough(adj, from, to, componentPrefix) {
  // BFS to find shortest path from 'from' to 'to'
  if (!adj.has(from) || !adj.has(to)) {
    return { pass: false, message: `Terminal "${from}" or "${to}" not in graph` };
  }

  const visited = new Set();
  const parent = new Map();
  const queue = [from];
  visited.add(from);
  let found = false;

  while (queue.length > 0) {
    const node = queue.shift();
    if (node === to) { found = true; break; }
    for (const neighbor of (adj.get(node) || [])) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        parent.set(neighbor, node);
        queue.push(neighbor);
      }
    }
  }

  if (!found) {
    return { pass: false, message: `No path from "${from}" to "${to}"` };
  }

  // Reconstruct shortest path
  const path = [to];
  let cur = to;
  while (cur !== from) {
    cur = parent.get(cur);
    path.unshift(cur);
  }

  // Check if any node in the path belongs to the required component
  const passesThrough = path.some(n => n.startsWith(componentPrefix + '.'));

  return {
    pass: passesThrough,
    message: passesThrough
      ? `Shortest path passes through ${componentPrefix}: ${path.join(' → ')}`
      : `Shortest path does NOT pass through ${componentPrefix}: ${path.join(' → ')}`,
  };
}

/**
 * Check that a terminal is connected to at least one other terminal.
 * (Detects floating/disconnected pins.)
 */
function isConnected(adj, terminal) {
  return adj.has(terminal) && adj.get(terminal).size > 0;
}

/**
 * Get all terminals in the graph that belong to a specific component.
 */
function getComponentTerminals(adj, componentId) {
  const terms = [];
  for (const key of adj.keys()) {
    if (key.startsWith(componentId + '.')) terms.push(key);
  }
  return terms;
}

/**
 * Verify that a component's terminal appears earlier in a path than another.
 * Used to check polarity (e.g., LED anode closer to supply than cathode).
 *
 * @param {string[]} path — ordered path
 * @param {string} shouldBeFirst — terminal that should appear first
 * @param {string} shouldBeSecond — terminal that should appear after
 * @returns {{pass, message}}
 */
function checkOrder(path, shouldBeFirst, shouldBeSecond) {
  const idx1 = path.indexOf(shouldBeFirst);
  const idx2 = path.indexOf(shouldBeSecond);

  if (idx1 === -1) return { pass: false, message: `"${shouldBeFirst}" not found in path` };
  if (idx2 === -1) return { pass: false, message: `"${shouldBeSecond}" not found in path` };

  const pass = idx1 < idx2;
  return {
    pass,
    message: pass
      ? `Correct order: "${shouldBeFirst}" (pos ${idx1}) before "${shouldBeSecond}" (pos ${idx2})`
      : `Wrong order: "${shouldBeFirst}" (pos ${idx1}) should come before "${shouldBeSecond}" (pos ${idx2})`,
  };
}

/**
 * Run all checks for a circuit specification.
 *
 * @param {Array} wires — wire config from drawCircuit
 * @param {object} spec — circuit specification
 * @returns {{pass, results: Array<{name, pass, message}>}}
 */
function checkCircuit(wires, spec) {
  const adj = buildGraph(wires);
  const results = [];

  // Check paths
  if (spec.paths) {
    for (const p of spec.paths) {
      const result = verifyPath(adj, p.terminals);
      results.push({ name: `Path: ${p.name}`, ...result });
    }
  }

  // Check rules
  if (spec.rules) {
    for (const rule of spec.rules) {
      if (rule.type === 'mustPassThrough') {
        const result = mustPassThrough(adj, rule.from, rule.to, rule.component);
        results.push({ name: `Rule: ${rule.name}`, ...result });
      } else if (rule.type === 'order') {
        // Find the path that contains both terminals
        const allTerms = [...adj.keys()];
        const result = checkOrder(
          spec.paths?.[0]?.terminals || allTerms,
          rule.first, rule.second
        );
        results.push({ name: `Rule: ${rule.name}`, ...result });
      } else if (rule.type === 'connected') {
        const connected = isConnected(adj, rule.terminal);
        results.push({
          name: `Rule: ${rule.name}`,
          pass: connected,
          message: connected
            ? `"${rule.terminal}" is connected`
            : `"${rule.terminal}" is FLOATING (not connected)`,
        });
      }
    }
  }

  return {
    pass: results.every(r => r.pass),
    results,
  };
}

module.exports = {
  buildGraph, pathExists, verifyPath, mustPassThrough,
  isConnected, getComponentTerminals, checkOrder, checkCircuit,
};
