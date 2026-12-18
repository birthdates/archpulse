/**
 * Format rule violations and circular dependencies as SARIF 2.1.0
 * for GitHub Code Scanning integration.
 * @param {object} report
 * @returns {string}
 */
export function formatSarifReport(report) {
  const rulesMap = new Map();
  const results = [];

  for (const v of report.violations) {
    if (!rulesMap.has(v.rule)) {
      rulesMap.set(v.rule, {
        id: v.rule,
        shortDescription: { text: v.description },
        defaultConfiguration: { level: v.severity === 'warning' ? 'warning' : 'error' }
      });
    }
    results.push({
      ruleId: v.rule,
      level: v.severity === 'warning' ? 'warning' : 'error',
      message: { text: `${v.description} (${v.from} → ${v.to})` },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: v.from },
            region: { startLine: Math.max(1, v.line || 1) }
          }
        }
      ]
    });
  }

  if (report.cycles.length > 0) {
    rulesMap.set('circular-dependency', {
      id: 'circular-dependency',
      shortDescription: { text: 'Circular module dependency detected by Tarjan SCC' },
      defaultConfiguration: { level: 'error' }
    });
    for (const c of report.cycles) {
      const cut = c.suggestedCut;
      results.push({
        ruleId: 'circular-dependency',
        level: 'error',
        message: {
          text: `Circular dependency cluster #${c.id} (${c.nodes.length} modules): ${c.nodes.join(' ↔ ')}` +
            (cut ? `. Suggested cut: ${cut.from} → ${cut.to}` : '')
        },
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri: cut ? cut.from : c.nodes[0] },
              region: { startLine: 1 }
            }
          }
        ]
      });
    }
  }

  const sarif = {
    $schema: 'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'ArchPulse',
            version: '1.0.0',
            informationUri: 'https://github.com/birthdates/archpulse',
            rules: Array.from(rulesMap.values())
          }
        },
        results
      }
    ]
  };

  return JSON.stringify(sarif, null, 2);
}
