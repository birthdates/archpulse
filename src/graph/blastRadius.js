import { findStronglyConnectedComponents } from './tarjan.js';
import { computeMetrics } from './metrics.js';

/**
 * Compute transitive reverse-dependency blast radius for a target module.
 * Answers: "If `targetId` changes or breaks, which modules are impacted?"
 * @param {import('./DependencyGraph.js').DependencyGraph} graph
 * @param {string} targetId
 */
export function computeBlastRadius(graph, targetId) {
  if (!graph.nodes.has(targetId)) {
    return null;
  }

  const visited = new Set([targetId]);
  const queue = [{ id: targetId, depth: 0 }];
  const layersMap = new Map();
  const directDependents = [];
  const transitiveDependents = [];

  while (queue.length > 0) {
    const { id, depth } = queue.shift();
    const dependents = Array.from(graph.reverseInternalAdj.get(id) || []).sort();

    for (const dep of dependents) {
      if (visited.has(dep)) continue;
      visited.add(dep);
      const nextDepth = depth + 1;
      if (nextDepth === 1) directDependents.push(dep);
      transitiveDependents.push(dep);

      if (!layersMap.has(nextDepth)) layersMap.set(nextDepth, []);
      layersMap.get(nextDepth).push(dep);
      queue.push({ id: dep, depth: nextDepth });
    }
  }

  const totalInternal = Math.max(1, graph.getInternalNodeIds().length - 1);
  const layers = Array.from(layersMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([depth, nodes]) => ({ depth, nodes: nodes.sort() }));

  return {
    target: targetId,
    directCount: directDependents.length,
    totalImpacted: transitiveDependents.length,
    impactRatio: Number((transitiveDependents.length / totalInternal).toFixed(3)),
    directDependents: directDependents.sort(),
    transitiveDependents: transitiveDependents.sort(),
    layers
  };
}

/**
 * Simulate removing one or more edges and measure architectural improvement.
 * @param {import('./DependencyGraph.js').DependencyGraph} graph
 * @param {Array<{ from: string, to: string }>} edgesToRemove
 * @param {number} [ruleViolationCount=0]
 */
export function simulateEdgeRemoval(graph, edgesToRemove, ruleViolationCount = 0) {
  const baselineCycles = findStronglyConnectedComponents(graph);
  const baselineMetrics = computeMetrics(graph, baselineCycles, ruleViolationCount);

  const keySet = new Set(edgesToRemove.map((e) => `${e.from}->${e.to}`));
  const simulatedGraph = graph.cloneWithoutEdges(keySet);
  const afterCycles = findStronglyConnectedComponents(simulatedGraph);
  const afterMetrics = computeMetrics(simulatedGraph, afterCycles, ruleViolationCount);

  return {
    removedEdges: edgesToRemove,
    before: {
      healthScore: baselineMetrics.summary.healthScore,
      cycleCount: baselineCycles.length,
      nodesInCycles: baselineMetrics.summary.nodesInCycles,
      avgCoupling: baselineMetrics.summary.avgCoupling
    },
    after: {
      healthScore: afterMetrics.summary.healthScore,
      cycleCount: afterCycles.length,
      nodesInCycles: afterMetrics.summary.nodesInCycles,
      avgCoupling: afterMetrics.summary.avgCoupling
    },
    delta: {
      healthScore: afterMetrics.summary.healthScore - baselineMetrics.summary.healthScore,
      cyclesResolved: baselineCycles.length - afterCycles.length,
      nodesFreedFromCycles: baselineMetrics.summary.nodesInCycles - afterMetrics.summary.nodesInCycles
    },
    remainingCycles: afterCycles
  };
}
