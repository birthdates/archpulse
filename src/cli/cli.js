import fs from 'node:fs';
import path from 'node:path';
import { analyzeProject, diffArchitecture } from '../analyzer/index.js';
import { computeBlastRadius } from '../graph/index.js';
import {
  formatTerminalReport,
  formatBlastTerminal,
  formatDiffTerminal,
  formatJsonReport,
  formatSarifReport,
  formatMermaidReport,
  formatSvgReport
} from '../reporters/index.js';
import { createWorkbenchServer } from '../server/server.js';

const HELP_TEXT = `
ArchPulse v1.0.0 — Codebase Architecture, Coupling & Blast-Radius Analyzer

Usage:
  archpulse analyze [dir] [--format terminal|json|sarif|mermaid|svg] [--out file] [--config file]
  archpulse check   [dir] [--config file]
  archpulse blast   <file> [dir] [--format terminal|json]
  archpulse diff    [baseRef] [dir] [--format terminal|json] [--fail-on-regression]
  archpulse serve   [dir] [--port 4173] [--config file]
  archpulse init    [dir]
  archpulse --help

Examples:
  archpulse analyze .
  archpulse analyze . --format svg --out docs/architecture.svg
  archpulse check .
  archpulse blast src/graph/DependencyGraph.js .
  archpulse diff main . --fail-on-regression
  archpulse serve . --port 4173
`;

/**
 * Parse CLI argv into command, positionals, and flags.
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const positionals = [];
  const flags = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      flags.help = true;
    } else if (arg === '-v' || arg === '--version') {
      flags.version = true;
    } else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('-')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(arg);
    }
  }

  return {
    command: positionals[0] || 'help',
    args: positionals.slice(1),
    flags
  };
}

function renderByFormat(report, format) {
  switch (format) {
    case 'json':
      return formatJsonReport(report);
    case 'sarif':
      return formatSarifReport(report);
    case 'mermaid':
      return formatMermaidReport(report);
    case 'svg':
      return formatSvgReport(report);
    case 'terminal':
    default:
      return formatTerminalReport(report);
  }
}

/**
 * Execute CLI and return exit code.
 * @param {string[]} argv
 * @returns {Promise<number>}
 */
export async function runCli(argv) {
  const { command, args, flags } = parseArgs(argv);

  if (flags.help || command === 'help') {
    process.stdout.write(HELP_TEXT);
    return 0;
  }
  if (flags.version) {
    process.stdout.write('1.0.0\n');
    return 0;
  }

  const configPath = typeof flags.config === 'string' ? flags.config : undefined;
  const format = typeof flags.format === 'string' ? flags.format : 'terminal';

  if (command === 'analyze' || command === 'check') {
    const targetDir = args[0] || '.';
    const report = analyzeProject(targetDir, { configPath });
    const output = renderByFormat(report, format);

    if (typeof flags.out === 'string') {
      const outPath = path.resolve(flags.out);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, output, 'utf8');
      process.stdout.write(`Wrote ${format} report to ${outPath}\n`);
    } else {
      process.stdout.write(output + '\n');
    }

    if (command === 'check' && !report.gate.passed) {
      return 1;
    }
    return 0;
  }

  if (command === 'blast') {
    const targetFile = args[0];
    if (!targetFile) {
      process.stderr.write('Error: `archpulse blast <file> [dir]` requires a target file.\n');
      return 2;
    }
    const targetDir = args[1] || '.';
    const report = analyzeProject(targetDir, { configPath });
    const blast = computeBlastRadius(report.graph, targetFile);
    if (!blast) {
      process.stderr.write(`Error: Module "${targetFile}" not found in ${path.resolve(targetDir)}\n`);
      return 2;
    }
    const out = format === 'json' ? JSON.stringify(blast, null, 2) : formatBlastTerminal(blast);
    process.stdout.write(out + '\n');
    return 0;
  }

  if (command === 'diff') {
    const baseRef = args[0] || 'HEAD~1';
    const targetDir = args[1] || '.';
    const diff = diffArchitecture(targetDir, baseRef, { configPath });
    const out = format === 'json' ? JSON.stringify(diff, null, 2) : formatDiffTerminal(diff);
    process.stdout.write(out + '\n');
    if (flags['fail-on-regression'] && diff.regressed) {
      return 1;
    }
    return 0;
  }

  if (command === 'init') {
    const targetDir = path.resolve(args[0] || '.');
    const cfgFile = path.join(targetDir, '.archpulserc.json');
    if (fs.existsSync(cfgFile)) {
      process.stderr.write(`.archpulserc.json already exists at ${cfgFile}\n`);
      return 1;
    }
    const starter = {
      ignore: ['node_modules/**', 'dist/**', 'build/**', 'coverage/**'],
      thresholds: { minHealthScore: 70, maxCycles: 0 },
      rules: [
        {
          name: 'domain-pure',
          description: 'Domain layer must not depend on infrastructure',
          from: 'src/domain/**',
          forbid: ['src/infra/**']
        }
      ]
    };
    fs.writeFileSync(cfgFile, JSON.stringify(starter, null, 2) + '\n', 'utf8');
    process.stdout.write(`Created ${cfgFile}\n`);
    return 0;
  }

  if (command === 'serve') {
    const targetDir = args[0] || '.';
    const port = Number(flags.port) || 4173;
    const server = createWorkbenchServer(targetDir, { configPath });
    await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
    process.stdout.write(`ArchPulse Interactive Workbench running at http://127.0.0.1:${port}\n`);
    return -1; // keep alive
  }

  process.stderr.write(`Unknown command: ${command}\nRun \`archpulse --help\` for usage.\n`);
  return 2;
}
