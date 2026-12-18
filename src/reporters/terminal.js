import { ansi, renderGauge, padRight } from '../utils/ansi.js';

/**
 * Format a full analysis report for terminal output.
 * @param {object} report
 * @returns {string}
 */
export function formatTerminalReport(report) {
  const { summary, cycles, violations, nodes, gate } = report;
  const lines = [];

  lines.push('');
  lines.push(ansi.bold(ansi.cyan('  ╔══════════════════════════════════════════════════════════════╗')));
  lines.push(ansi.bold(ansi.cyan('  ║               ARCHPULSE ARCHITECTURE REPORT                  ║')));
  lines.push(ansi.bold(ansi.cyan('  ╚══════════════════════════════════════════════════════════════╝')));
  lines.push('');

  const scoreColor = summary.healthScore >= 80
    ? ansi.green
    : summary.healthScore >= 60
      ? ansi.yellow
      : ansi.red;

  lines.push(`  ${ansi.bold('Health Score:')}  ${renderGauge(summary.healthScore)}  ${scoreColor(ansi.bold(`${summary.healthScore}/100`))}`);
  lines.push(`  ${ansi.bold('Modules:')}       ${summary.totalFiles} files (${summary.totalLoc.toLocaleString()} LOC)   ${ansi.bold('Internal Edges:')} ${summary.totalEdges}   ${ansi.bold('External Pkgs:')} ${summary.totalExternalPackages}`);
  lines.push(`  ${ansi.bold('Cycles (SCC):')}  ${summary.cycleCount === 0 ? ansi.green('0') : ansi.red(String(summary.cycleCount))}   ${ansi.bold('Rule Violations:')} ${summary.ruleViolationCount === 0 ? ansi.green('0') : ansi.red(String(summary.ruleViolationCount))}   ${ansi.bold('Avg Dist (D):')} ${summary.avgDistanceFromMainSequence}`);
  lines.push('');

  // Top Architectural Hotspots
  lines.push(ansi.bold('  ── Top Architectural Hotspots (by Centrality & Blast Radius) ──'));
  lines.push(ansi.dim('  Module                                    In   Out  Blast  I     D     Zone'));
  for (const n of nodes.slice(0, 10)) {
    const zoneLabel = n.zone === 'pain'
      ? ansi.red('PAIN')
      : n.zone === 'useless'
        ? ansi.yellow('USELESS')
        : ansi.green('OK');
    const cycleTag = n.inCycle ? ansi.red(' ⟳') : '';
    lines.push(
      `  ${padRight(n.id, 41)} ${padRight(n.fanIn, 4)} ${padRight(n.fanOut, 4)} ${padRight(n.blastRadius ?? 0, 6)} ${padRight(n.instability.toFixed(2), 5)} ${padRight(n.distance.toFixed(2), 5)} ${zoneLabel}${cycleTag}`
    );
  }
  lines.push('');

  // Circular Dependencies
  if (cycles.length > 0) {
    lines.push(ansi.bold(ansi.red(`  ── Circular Dependency Clusters (${cycles.length}) ──`)));
    for (const c of cycles.slice(0, 8)) {
      lines.push(`  ${ansi.red(`#${c.id}`)} (${c.nodes.length} modules): ${c.nodes.join(ansi.dim(' ↔ '))}`);
      if (c.suggestedCut) {
        lines.push(`     ${ansi.yellow('↳ Suggested Cut:')} ${c.suggestedCut.from} → ${c.suggestedCut.to} ${ansi.dim(`(${c.suggestedCut.reason})`)}`);
      }
    }
    lines.push('');
  } else {
    lines.push(`  ${ansi.green('✔')} No circular dependencies detected.`);
    lines.push('');
  }

  // Rule Violations
  if (violations.length > 0) {
    lines.push(ansi.bold(ansi.red(`  ── Architecture Boundary Violations (${violations.length}) ──`)));
    for (const v of violations.slice(0, 15)) {
      const badge = v.severity === 'error' ? ansi.red('[ERR]') : ansi.yellow('[WARN]');
      lines.push(`  ${badge} ${ansi.bold(v.rule)}: ${v.from}:${v.line} → ${v.to}`);
      lines.push(`        ${ansi.dim(v.description)}`);
    }
    lines.push('');
  }

  // Gate Status
  if (gate.passed) {
    lines.push(`  ${ansi.green(ansi.bold('GATE PASSED'))} — All architectural thresholds and rules satisfied.`);
  } else {
    lines.push(`  ${ansi.red(ansi.bold('GATE FAILED'))}:`);
    for (const f of gate.failures) {
      lines.push(`   ${ansi.red('✘')} ${f}`);
    }
  }
  lines.push('');

  return lines.join('\n');
}

/**
 * Format blast-radius impact tree for terminal output.
 * @param {object} blast
 * @returns {string}
 */
export function formatBlastTerminal(blast) {
  const lines = [];
  lines.push('');
  lines.push(ansi.bold(ansi.cyan(`  Blast Radius for ${blast.target}`)));
  lines.push(`  Direct dependents: ${ansi.bold(blast.directCount)}   Total impacted: ${ansi.yellow(ansi.bold(blast.totalImpacted))} (${Math.round(blast.impactRatio * 100)}% of codebase)`);
  lines.push('');

  if (blast.layers.length === 0) {
    lines.push(`  ${ansi.green('✔')} Leaf module — no internal modules depend on this file.`);
  } else {
    for (const layer of blast.layers) {
      lines.push(`  ${ansi.bold(`Hop ${layer.depth}`)} (${layer.nodes.length}):`);
      for (const n of layer.nodes) {
        lines.push(`    ${ansi.dim('├─')} ${n}`);
      }
    }
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Format git architectural diff for terminal output.
 * @param {object} diff
 * @returns {string}
 */
export function formatDiffTerminal(diff) {
  const lines = [];
  const sign = (v) => (v > 0 ? `+${v}` : String(v));
  const healthDeltaStr = diff.deltas.healthScore >= 0
    ? ansi.green(sign(diff.deltas.healthScore))
    : ansi.red(sign(diff.deltas.healthScore));

  lines.push('');
  lines.push(ansi.bold(ansi.cyan(`  Architectural Diff vs ${diff.baseRef}`)));
  lines.push(`  Health Score: ${diff.baseSummary.healthScore} → ${diff.headSummary.healthScore} (${healthDeltaStr})`);
  lines.push(`  Cycles:       ${diff.baseSummary.cycleCount} → ${diff.headSummary.cycleCount} (${sign(diff.deltas.cycles)})`);
  lines.push(`  Violations:   ${diff.baseSummary.ruleViolationCount} → ${diff.headSummary.ruleViolationCount} (${sign(diff.deltas.violations)})`);
  lines.push(`  Files:        ${diff.baseSummary.totalFiles} → ${diff.headSummary.totalFiles} (${sign(diff.deltas.files)})`);
  lines.push('');

  if (diff.newCycles.length > 0) {
    lines.push(ansi.red(`  ✘ ${diff.newCycles.length} new cycle(s) introduced:`));
    for (const c of diff.newCycles) {
      lines.push(`    - ${c.nodes.join(' ↔ ')}`);
    }
  }
  if (diff.resolvedCycles.length > 0) {
    lines.push(ansi.green(`  ✔ ${diff.resolvedCycles.length} cycle(s) resolved!`));
  }
  if (diff.newViolations.length > 0) {
    lines.push(ansi.red(`  ✘ ${diff.newViolations.length} new boundary violation(s):`));
    for (const v of diff.newViolations) {
      lines.push(`    - [${v.rule}] ${v.from} → ${v.to}`);
    }
  }
  if (!diff.regressed) {
    lines.push(ansi.green('  ✔ No architectural regressions detected.'));
  }
  lines.push('');
  return lines.join('\n');
}
