/**
 * Generate a standalone publication-grade dark-mode SVG architecture diagram
 * grouped by module layer/directory with bezier dependency edges and metrics header.
 * @param {object} report
 * @returns {string}
 */
export function formatSvgReport(report) {
  const groups = new Map();
  for (const node of report.nodes) {
    if (!groups.has(node.group)) groups.set(node.group, []);
    groups.get(node.group).push(node);
  }

  const groupNames = Array.from(groups.keys()).sort();
  const colWidth = 230;
  const colGap = 40;
  const nodeHeight = 40;
  const nodeGap = 14;
  const padX = 40;
  const headerHeight = 90;

  const maxRows = Math.max(1, ...Array.from(groups.values()).map((g) => g.length));
  const width = Math.max(820, padX * 2 + groupNames.length * colWidth + Math.max(0, groupNames.length - 1) * colGap);
  const height = headerHeight + 60 + maxRows * (nodeHeight + nodeGap) + 40;

  const positions = new Map();
  groupNames.forEach((gName, colIdx) => {
    const x = padX + colIdx * (colWidth + colGap);
    const members = groups.get(gName);
    members.forEach((node, rowIdx) => {
      const y = headerHeight + 48 + rowIdx * (nodeHeight + nodeGap);
      positions.set(node.id, { x, y, w: colWidth, h: nodeHeight, node });
    });
  });

  const cycleEdgeSet = new Set();
  for (const c of report.cycles) {
    for (const e of c.edges) cycleEdgeSet.add(`${e.from}->${e.to}`);
  }

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const svg = [];
  svg.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
  svg.push(`<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1120"/>
      <stop offset="100%" stop-color="#111827"/>
    </linearGradient>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b"/>
    </marker>
    <marker id="arrow-cycle" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444"/>
    </marker>
  </defs>`);

  svg.push(`<rect width="${width}" height="${height}" fill="url(#bg)" rx="12"/>`);

  // Header
  const scoreColor = report.summary.healthScore >= 80 ? '#22c55e' : report.summary.healthScore >= 60 ? '#eab308' : '#ef4444';
  svg.push(`<text x="${padX}" y="40" fill="#f8fafc" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20" font-weight="700">ArchPulse Architecture Map</text>`);
  svg.push(`<text x="${padX}" y="64" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, monospace" font-size="13">${report.summary.totalFiles} modules • ${report.summary.totalEdges} edges • ${report.summary.cycleCount} cycles • ${report.summary.ruleViolationCount} violations</text>`);
  svg.push(`<rect x="${width - 180}" y="22" width="140" height="44" rx="8" fill="#1e293b" stroke="${scoreColor}" stroke-width="1.5"/>`);
  svg.push(`<text x="${width - 110}" y="49" text-anchor="middle" fill="${scoreColor}" font-family="ui-monospace, monospace" font-size="16" font-weight="700">Health ${report.summary.healthScore}/100</text>`);

  // Group headers
  groupNames.forEach((gName, colIdx) => {
    const x = padX + colIdx * (colWidth + colGap);
    svg.push(`<text x="${x}" y="${headerHeight + 28}" fill="#38bdf8" font-family="ui-monospace, monospace" font-size="12" font-weight="600">${esc(gName)}</text>`);
  });

  // Edges
  const seenEdges = new Set();
  for (const edge of report.edges) {
    if (edge.kind !== 'internal') continue;
    const key = `${edge.from}->${edge.to}`;
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);

    const a = positions.get(edge.from);
    const b = positions.get(edge.to);
    if (!a || !b) continue;

    const isCycle = cycleEdgeSet.has(key);
    const x1 = a.x + a.w;
    const y1 = a.y + a.h / 2;
    const x2 = b.x;
    const y2 = b.y + b.h / 2;
    const dx = Math.max(30, Math.abs(x2 - x1) * 0.45);
    const stroke = isCycle ? '#ef4444' : '#475569';
    const marker = isCycle ? 'url(#arrow-cycle)' : 'url(#arrow)';
    const opacity = isCycle ? '0.95' : '0.55';

    svg.push(`<path d="M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}" fill="none" stroke="${stroke}" stroke-width="${isCycle ? 2 : 1.3}" stroke-opacity="${opacity}" marker-end="${marker}"/>`);
  }

  // Nodes
  for (const [id, pos] of positions.entries()) {
    const label = id.split('/').pop();
    const border = pos.node.inCycle ? '#ef4444' : pos.node.zone === 'pain' ? '#f59e0b' : '#334155';
    svg.push(`<rect x="${pos.x}" y="${pos.y}" width="${pos.w}" height="${pos.h}" rx="7" fill="#1e293b" stroke="${border}" stroke-width="1.5"/>`);
    svg.push(`<text x="${pos.x + 12}" y="${pos.y + 18}" fill="#f1f5f9" font-family="ui-monospace, monospace" font-size="12" font-weight="600">${esc(label)}</text>`);
    svg.push(`<text x="${pos.x + 12}" y="${pos.y + 32}" fill="#94a3b8" font-family="ui-monospace, monospace" font-size="10">in:${pos.node.fanIn} out:${pos.node.fanOut} blast:${pos.node.blastRadius ?? 0}</text>`);
  }

  svg.push('</svg>');
  return svg.join('\n');
}
