/**
 * Tarjan's Strongly Connected Components (SCC) algorithm in O(V + E)
 * with feedback-edge ranking to suggest minimal cycle-breaking cuts.
 */

/**
 * Find all circular dependency clusters (SCCs of size >= 2 or self-loops).
 * @param {import('./DependencyGraph.js').DependencyGraph} graph
 * @returns {Array<{ id: number, nodes: string[], edges: Array<{ from: string, to: string }>, suggestedCut: { from: string, to: string, reason: string } | null }>}
 */
export function findStronglyConnectedComponents(graph) {
  const nodeIds = graph.getInternalNodeIds();
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const onStack = new Set();
  const stack = [];
  const rawSccs = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    const neighbors = graph.internalAdj.get(v) || new Set();
    for (const w of neighbors) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        component.push(w);
      } while (w !== v);

      if (component.length > 1) {
        component.sort();
        rawSccs.push(component);
      } else if (component.length === 1) {
        const only = component[0];
        if ((graph.internalAdj.get(only) || new Set()).has(only)) {
          rawSccs.push(component);
        }
      }
    }
  }

  for (const id of nodeIds) {
    if (!indices.has(id)) {
      strongConnect(id);
    }
  }

  rawSccs.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));

  return rawSccs.map((nodes, idx) => {
    const memberSet = new Set(nodes);
    const edges = [];
    for (const u of nodes) {
      for (const v of graph.internalAdj.get(u) || []) {
        if (memberSet.has(v)) {
          edges.push({ from: u, to: v });
        }
      }
    }

    const suggestedCut = rankCycleBreakEdge(graph, nodes, edges);
    return {
      id: idx + 1,
      nodes,
      edges,
      suggestedCut
    };
  });
}

/**
 * Pick the best edge in a cycle to cut (preferring edges pointing into
 * low-fan-in nodes or dynamic/type-only edges).
 * @param {import('./DependencyGraph.js').DependencyGraph} graph
 * @param {string[]} nodes
 * @param {Array<{ from: string, to: string }>} edges
 */
function rankCycleBreakEdge(graph, nodes, edges) {
  if (edges.length === 0) return null;

  let best = null;
  let bestScore = -Infinity;

  for (const edge of edges) {
    const targetFanIn = (graph.reverseInternalAdj.get(edge.to) || new Set()).size;
    const sourceFanOut = (graph.internalAdj.get(edge.from) || new Set()).size;
    const matchingRaw = graph.edges.find((e) => e.from === edge.from && e.to === edge.to);
    const typeBonus = matchingRaw?.isTypeOnly ? 15 : 0;
    const dynamicBonus = matchingRaw?.isDynamic ? 6 : 0;
    const score = typeBonus + dynamicBonus + (10 / Math.max(1, targetFanIn)) - sourceFanOut * 0.1;

    if (score > bestScore) {
      bestScore = score;
      const reason = matchingRaw?.isTypeOnly
        ? 'Type-only import; extract shared types to break cycle cleanly'
        : targetFanIn <= 2
          ? `Low fan-in target (${targetFanIn}); minimal refactor surface`
          : 'Lowest coupling impact within cycle cluster';
      best = { from: edge.from, to: edge.to, reason };
    }
  }

  return best;
}
