import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeInMemoryFiles } from '../src/analyzer/index.js';
import { formatSarifReport, formatMermaidReport, formatSvgReport } from '../src/reporters/index.js';

describe('Rule Engine & Reporters', () => {
  it('enforces forbid and forbidExternal boundary rules and generates SARIF/Mermaid/SVG', () => {
    const files = new Map([
      ['src/domain/user.js', "import db from '../infra/db.js';\nimport lodash from 'lodash';\nexport const user = 1;"],
      ['src/infra/db.js', 'export const db = 1;']
    ]);

    const config = {
      ignore: [],
      thresholds: { minHealthScore: 50, maxCycles: 0 },
      rules: [
        {
          name: 'domain-no-infra',
          description: 'Domain cannot import infrastructure',
          from: 'src/domain/**',
          forbid: ['src/infra/**'],
          forbidExternal: ['lodash']
        }
      ]
    };

    const report = analyzeInMemoryFiles(files, config);
    assert.equal(report.violations.length, 2);
    assert.equal(report.gate.passed, false);

    const sarif = JSON.parse(formatSarifReport(report));
    assert.equal(sarif.version, '2.1.0');
    assert.equal(sarif.runs[0].results.length, 2);

    const mermaid = formatMermaidReport(report);
    assert.ok(mermaid.startsWith('flowchart LR'));
    assert.ok(mermaid.includes('-->'));

    const svg = formatSvgReport(report);
    assert.ok(svg.startsWith('<svg'));
    assert.ok(svg.includes('ArchPulse Architecture Map'));
  });
});
