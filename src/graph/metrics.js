/**
 * Architectural coupling, Martin's Instability/Abstractness/Distance metrics,
 * PageRank structural centrality, and overall Health Score calculation.
 */

/**
 * Compute iterative PageRank over the internal dependency graph.
 * Higher PageRank means more modules transitively depend on this node.
 * @param {import('./DependencyGraph.js').DependencyGraph} graph
 * @param {number} [damping=0.85]
 * @param {number} [iterations=30]
 * @returns {Map<string, number>}
 */
export function computePageRank(graph, damping = 0.85, iterations = 30) {
  const nodes = graph.getInternalNodeIds();
  const n = nodes.length;
  const ranks = new Map();
  if (n === 0) return ranks;

  const init = 1 / n;
  for (const id of nodes) ranks.set(id, init);

  for (let iter = 0; iter < iterations; iter++) {
    const next = new Map();
    let danglingSum = 0;

    for (const id of nodes) {
      const out = graph.internalAdj.get(id);
      if (!out || out.size === 0) {
        danglingSum += ranks.get(id);
      }
      next.set(id, (1 - damping) / n);
    }

    const danglingShare = (damping * danglingSum) / n;
    for (const id of nodes) {
      next.set(id, next.get(id) + danglingShare);
    }

    for (const u of nodes) {
      const out = graph.internalAdj.get(u);
      if (!out || out.size === 0) continue;
      const contrib = (damping * ranks.get(u)) / out.size;
      for (const v of out) {
        if (next.has(v)) {
          next.set(v, next.get(v) + contrib);
        }
      }
    }

    for (const [id, val] of next.entries()) {
      ranks.set(id, val);
    }
  }

  return ranks;
}

/**
 * Compute full architectural metrics for all internal nodes and project summary.
 * @param {import('./DependencyGraph.js').DependencyGraph} graph
 * @param {Array<{ nodes: string[] }>} cycles
 * @param {number} [ruleViolationCount=0]
 */
export function computeMetrics(graph, cycles, ruleViolationCount = 0) {
  const nodeIds = graph.getInternalNodeIds();
  const pageRanks = computePageRank(graph);
  const cycleNodeSet = new Set();
  for (const c of cycles) {
    for (const id of c.nodes) cycleNodeSet.add(id);
  }

  const nodeMetrics = [];
  let totalDistance = 0;
  let totalLoc = 0;
  let totalFanOut = 0;

  for (const id of nodeIds) {
    const node = graph.nodes.get(id);
    const fanIn = (graph.reverseInternalAdj.get(id) || new Set()).size;
    const fanOut = (graph.internalAdj.get(id) || new Set()).size;
    const externalDeps = (graph.externalAdj.get(id) || new Set()).size;

    const totalCoupling = fanIn + fanOut;
    const instability = totalCoupling === 0 ? 0 : Number((fanOut / totalCoupling).toFixed(3));
    const abstractness = node.symbolCount === 0
      ? 0
      : Number(Math.min(1, node.abstractCount / node.symbolCount).toFixed(3));
    const distance = Number(Math.abs(abstractness + instability - 1).toFixed(3));

    let zone = 'balanced';
    if (abstractness < 0.25 && instability < 0.25 && fanIn >= 2) {
      zone = 'pain';
    } else if (abstractness > 0.75 && instability > 0.75) {
      zone = 'useless';
    }

    const pr = Number(((pageRanks.get(id) || 0) * nodeIds.length).toFixed(3));

    totalDistance += distance;
    totalLoc += node.loc;
    totalFanOut += fanOut;

    nodeMetrics.push({
      id,
      language: node.language,
      group: node.group,
      loc: node.loc,
      fanIn,
      fanOut,
      externalDeps,
      instability,
      abstractness,
      distance,
      zone,
      centrality: pr,
      inCycle: cycleNodeSet.has(id)
    });
  }

  nodeMetrics.sort((a, b) => b.centrality - a.centrality || b.fanIn - a.fanIn || a.id.localeCompare(b.id));

  const n = nodeIds.length;
  const avgDistance = n === 0 ? 0 : Number((totalDistance / n).toFixed(3));
  const avgCoupling = n === 0 ? 0 : Number((totalFanOut / n).toFixed(2));
  const cycleRatio = n === 0 ? 0 : cycleNodeSet.size / n;

  // Health Score (0-100)
  const cyclePenalty = Math.min(40, cycles.length * 10 + cycleRatio * 25);
  const distancePenalty = Math.min(25, avgDistance * 25);
  const couplingPenalty = Math.min(15, Math.max(0, (avgCoupling - 3) * 2.5));
  const rulePenalty = Math.min(20, ruleViolationCount * 4);
  const healthScore = Math.max(0, Math.round(100 - cyclePenalty - distancePenalty - couplingPenalty - rulePenalty));

  const externalPackages = [];
  for (const [id, node] of graph.nodes.entries()) {
    if (node.kind === 'external') externalPackages.push(id);
  }
  externalPackages.sort();

  return {
    summary: {
      totalFiles: n,
      totalEdges: graph.edges.filter((e) => e.kind === 'internal').length,
      totalExternalPackages: externalPackages.length,
      totalLoc,
      cycleCount: cycles.length,
      nodesInCycles: cycleNodeSet.size,
      avgDistanceFromMainSequence: avgDistance,
      avgCoupling,
      ruleViolationCount,
      healthScore
    },
    nodes: nodeMetrics,
    externalPackages
  };
}
