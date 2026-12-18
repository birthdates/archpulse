/**
 * Export internal dependency graph as a Mermaid flowchart grouped by directory.
 * @param {object} report
 * @returns {string}
 */
export function formatMermaidReport(report) {
  const lines = ['flowchart LR'];
  const idMap = new Map();
  let counter = 0;

  for (const node of report.nodes) {
    idMap.set(node.id, `N${counter++}`);
  }

  const groups = new Map();
  for (const node of report.nodes) {
    if (!groups.has(node.group)) groups.set(node.group, []);
    groups.get(node.group).push(node);
  }

  for (const [groupName, groupNodes] of groups.entries()) {
    const safeGroup = groupName.replace(/[^a-zA-Z0-9_]/g, '_');
    lines.push(`  subgraph ${safeGroup}["${groupName}"]`);
    for (const n of groupNodes) {
      const nid = idMap.get(n.id);
      const label = n.id.split('/').pop();
      lines.push(`    ${nid}["${label}"]`);
    }
    lines.push('  end');
  }

  const cycleEdgeSet = new Set();
  for (const c of report.cycles) {
    for (const e of c.edges) {
      cycleEdgeSet.add(`${e.from}->${e.to}`);
    }
  }

  const seenEdges = new Set();
  const cycleEdgeIndices = [];
  let edgeIdx = 0;

  for (const edge of report.edges) {
    if (edge.kind !== 'internal') continue;
    const key = `${edge.from}->${edge.to}`;
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);

    const fromId = idMap.get(edge.from);
    const toId = idMap.get(edge.to);
    if (!fromId || !toId) continue;

    lines.push(`  ${fromId} --> ${toId}`);
    if (cycleEdgeSet.has(key)) {
      cycleEdgeIndices.push(edgeIdx);
    }
    edgeIdx += 1;
  }

  for (const idx of cycleEdgeIndices) {
    lines.push(`  linkStyle ${idx} stroke:#ef4444,stroke-width:2px`);
  }

  return lines.join('\n');
}
