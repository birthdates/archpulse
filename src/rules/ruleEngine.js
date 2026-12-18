import { matchesAnyGlob } from '../utils/glob.js';

/**
 * Evaluate architecture boundary rules against all dependency edges.
 * Supports:
 * - `from` + `forbid`: array of forbidden target globs (internal or external)
 * - `from` + `allowOnly`: array of allowed target globs (internal)
 * - `forbidExternal`: boolean or array of forbidden external package globs
 *
 * @param {import('../graph/DependencyGraph.js').DependencyGraph} graph
 * @param {Array<object>} rules
 * @returns {Array<{ rule: string, description: string, severity: 'error'|'warning', from: string, to: string, line: number, specifier: string }>}
 */
export function evaluateRules(graph, rules = []) {
  const violations = [];

  for (const rule of rules) {
    const fromGlobs = Array.isArray(rule.from) ? rule.from : [rule.from];
    const severity = rule.severity === 'warning' ? 'warning' : 'error';

    for (const edge of graph.edges) {
      if (!matchesAnyGlob(edge.from, fromGlobs)) continue;

      if (Array.isArray(rule.forbid) && matchesAnyGlob(edge.to, rule.forbid)) {
        violations.push({
          rule: rule.name || 'forbidden-dependency',
          description: rule.description || `Forbidden dependency from ${edge.from} to ${edge.to}`,
          severity,
          from: edge.from,
          to: edge.to,
          line: edge.line || 1,
          specifier: edge.specifier
        });
      }

      if (edge.kind === 'internal' && Array.isArray(rule.allowOnly)) {
        const sameModule = edge.from === edge.to;
        if (!sameModule && !matchesAnyGlob(edge.to, rule.allowOnly)) {
          violations.push({
            rule: rule.name || 'allow-only-violation',
            description: rule.description || `${edge.from} may only depend on [${rule.allowOnly.join(', ')}]`,
            severity,
            from: edge.from,
            to: edge.to,
            line: edge.line || 1,
            specifier: edge.specifier
          });
        }
      }

      if (edge.kind === 'external' && rule.forbidExternal) {
        const forbiddenExt = Array.isArray(rule.forbidExternal) ? rule.forbidExternal : ['*'];
        if (matchesAnyGlob(edge.to, forbiddenExt)) {
          violations.push({
            rule: rule.name || 'forbidden-external-dependency',
            description: rule.description || `External package "${edge.to}" is forbidden in ${edge.from}`,
            severity,
            from: edge.from,
            to: edge.to,
            line: edge.line || 1,
            specifier: edge.specifier
          });
        }
      }
    }
  }

  return violations;
}

/**
 * Evaluate threshold gates (`minHealthScore`, `maxCycles`).
 * @param {object} summary
 * @param {object} thresholds
 * @param {Array} violations
 * @returns {{ passed: boolean, failures: string[] }}
 */
export function evaluateGate(summary, thresholds, violations) {
  const failures = [];
  const errors = violations.filter((v) => v.severity === 'error');

  if (errors.length > 0) {
    failures.push(`${errors.length} architecture boundary rule violation(s)`);
  }
  if (typeof thresholds.maxCycles === 'number' && summary.cycleCount > thresholds.maxCycles) {
    failures.push(`Cycle count ${summary.cycleCount} exceeds maxCycles (${thresholds.maxCycles})`);
  }
  if (typeof thresholds.minHealthScore === 'number' && summary.healthScore < thresholds.minHealthScore) {
    failures.push(`Health score ${summary.healthScore} is below minHealthScore (${thresholds.minHealthScore})`);
  }

  return {
    passed: failures.length === 0,
    failures
  };
}
