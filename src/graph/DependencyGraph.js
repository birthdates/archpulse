/**
 * Directed dependency graph with fast forward/reverse adjacency indices
 * and immutable cloning for What-If simulations.
 */
export class DependencyGraph {
  constructor() {
    /** @type {Map<string, { id: string, kind: 'internal'|'external', language: string, loc: number, symbolCount: number, abstractCount: number, group: string }>} */
    this.nodes = new Map();
    /** @type {Array<{ from: string, to: string, kind: 'internal'|'external', specifier: string, line: number, isTypeOnly: boolean, isDynamic: boolean }>} */
    this.edges = [];
    /** @type {Map<string, Set<string>>} */
    this.internalAdj = new Map();
    /** @type {Map<string, Set<string>>} */
    this.reverseInternalAdj = new Map();
    /** @type {Map<string, Set<string>>} */
    this.externalAdj = new Map();
  }

  /**
   * Add or update a node in the graph.
   * @param {{ id: string, kind?: 'internal'|'external', language?: string, loc?: number, symbolCount?: number, abstractCount?: number }} node
   */
  addNode(node) {
    const existing = this.nodes.get(node.id);
    const group = node.id.includes('/') ? node.id.split('/').slice(0, 2).join('/') : 'root';
    const merged = {
      id: node.id,
      kind: node.kind || existing?.kind || 'internal',
      language: node.language || existing?.language || 'unknown',
      loc: node.loc ?? existing?.loc ?? 0,
      symbolCount: node.symbolCount ?? existing?.symbolCount ?? 0,
      abstractCount: node.abstractCount ?? existing?.abstractCount ?? 0,
      group
    };
    this.nodes.set(node.id, merged);

    if (!this.internalAdj.has(node.id)) this.internalAdj.set(node.id, new Set());
    if (!this.reverseInternalAdj.has(node.id)) this.reverseInternalAdj.set(node.id, new Set());
    if (!this.externalAdj.has(node.id)) this.externalAdj.set(node.id, new Set());
  }

  /**
   * Add a directed dependency edge.
   * @param {{ from: string, to: string, kind: 'internal'|'external', specifier?: string, line?: number, isTypeOnly?: boolean, isDynamic?: boolean }} edge
   */
  addEdge(edge) {
    if (!this.nodes.has(edge.from)) {
      this.addNode({ id: edge.from, kind: 'internal' });
    }
    if (!this.nodes.has(edge.to)) {
      this.addNode({ id: edge.to, kind: edge.kind, language: edge.kind === 'external' ? 'package' : 'unknown' });
    }

    const record = {
      from: edge.from,
      to: edge.to,
      kind: edge.kind,
      specifier: edge.specifier || edge.to,
      line: edge.line || 0,
      isTypeOnly: Boolean(edge.isTypeOnly),
      isDynamic: Boolean(edge.isDynamic)
    };
    this.edges.push(record);

    if (edge.kind === 'internal') {
      this.internalAdj.get(edge.from).add(edge.to);
      this.reverseInternalAdj.get(edge.to).add(edge.from);
    } else {
      this.externalAdj.get(edge.from).add(edge.to);
    }
  }

  /**
   * Return all internal node IDs in deterministic sorted order.
   * @returns {string[]}
   */
  getInternalNodeIds() {
    const ids = [];
    for (const [id, node] of this.nodes.entries()) {
      if (node.kind === 'internal') ids.push(id);
    }
    ids.sort();
    return ids;
  }

  /**
   * Return a cloned graph excluding any edge matching `from->to` in `removedEdgeKeys`.
   * @param {Set<string>} removedEdgeKeys Set of `${from}->${to}` strings
   * @returns {DependencyGraph}
   */
  cloneWithoutEdges(removedEdgeKeys) {
    const copy = new DependencyGraph();
    for (const node of this.nodes.values()) {
      copy.addNode(node);
    }
    for (const edge of this.edges) {
      if (removedEdgeKeys.has(`${edge.from}->${edge.to}`)) {
        continue;
      }
      copy.addEdge(edge);
    }
    return copy;
  }
}
