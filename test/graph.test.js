import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DependencyGraph,
  findStronglyConnectedComponents,
  computeMetrics,
  computeBlastRadius,
  simulateEdgeRemoval
} from '../src/graph/index.js';

describe('Graph Algorithms & Metrics', () => {
  it('detects strongly connected components (cycles) and suggests a clean cut', () => {
    const g = new DependencyGraph();
    g.addNode({ id: 'a.js', kind: 'internal', loc: 50, symbolCount: 2, abstractCount: 0 });
    g.addNode({ id: 'b.js', kind: 'internal', loc: 50, symbolCount: 2, abstractCount: 0 });
    g.addNode({ id: 'c.js', kind: 'internal', loc: 50, symbolCount: 2, abstractCount: 0 });
    g.addNode({ id: 'd.js', kind: 'internal', loc: 50, symbolCount: 2, abstractCount: 0 });

    // Cycle: a -> b -> c -> a (with b -> a? no, c -> a is type-only)
    g.addEdge({ from: 'a.js', to: 'b.js', kind: 'internal' });
    g.addEdge({ from: 'b.js', to: 'c.js', kind: 'internal' });
    g.addEdge({ from: 'c.js', to: 'a.js', kind: 'internal', isTypeOnly: true });
    g.addEdge({ from: 'd.js', to: 'a.js', kind: 'internal' });

    const cycles = findStronglyConnectedComponents(g);
    assert.equal(cycles.length, 1);
    assert.deepEqual(cycles[0].nodes, ['a.js', 'b.js', 'c.js']);
    assert.equal(cycles[0].suggestedCut.from, 'c.js');
    assert.equal(cycles[0].suggestedCut.to, 'a.js');
  });

  it('computes coupling, Martin metrics, and blast radius layers', () => {
    const g = new DependencyGraph();
    for (const id of ['core.js', 'service.js', 'api.js', 'cli.js']) {
      g.addNode({ id, kind: 'internal', loc: 40, symbolCount: 4, abstractCount: 0 });
    }
    g.addEdge({ from: 'service.js', to: 'core.js', kind: 'internal' });
    g.addEdge({ from: 'api.js', to: 'service.js', kind: 'internal' });
    g.addEdge({ from: 'cli.js', to: 'service.js', kind: 'internal' });

    const cycles = findStronglyConnectedComponents(g);
    assert.equal(cycles.length, 0);

    const metrics = computeMetrics(g, cycles, 0);
    const core = metrics.nodes.find((n) => n.id === 'core.js');
    assert.equal(core.fanIn, 1);
    assert.equal(core.fanOut, 0);
    assert.equal(core.instability, 0);

    const blast = computeBlastRadius(g, 'core.js');
    assert.equal(blast.directCount, 1);
    assert.equal(blast.totalImpacted, 3);
    assert.equal(blast.layers.length, 2);
    assert.deepEqual(blast.layers[0].nodes, ['service.js']);
    assert.deepEqual(blast.layers[1].nodes, ['api.js', 'cli.js']);
  });

  it('simulates edge removal and improves health score when cycle is broken', () => {
    const g = new DependencyGraph();
    g.addNode({ id: 'x.js', kind: 'internal', loc: 30, symbolCount: 1, abstractCount: 0 });
    g.addNode({ id: 'y.js', kind: 'internal', loc: 30, symbolCount: 1, abstractCount: 0 });
    g.addEdge({ from: 'x.js', to: 'y.js', kind: 'internal' });
    g.addEdge({ from: 'y.js', to: 'x.js', kind: 'internal' });

    const sim = simulateEdgeRemoval(g, [{ from: 'y.js', to: 'x.js' }], 0);
    assert.equal(sim.before.cycleCount, 1);
    assert.equal(sim.after.cycleCount, 0);
    assert.equal(sim.delta.cyclesResolved, 1);
    assert.ok(sim.delta.healthScore > 0);
  });
});
