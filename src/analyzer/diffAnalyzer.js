import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { SUPPORTED_EXTENSIONS } from '../parsers/index.js';
import { DEFAULT_IGNORES } from '../utils/fsWalker.js';
import { matchesAnyGlob } from '../utils/glob.js';
import { loadConfig } from '../rules/index.js';
import { analyzeInMemoryFiles, analyzeProject } from './analyzeProject.js';

/**
 * Compare current working directory architecture against a git ref (e.g. HEAD~1, main).
 * @param {string} targetDir
 * @param {string} baseRef
 * @param {object} [options]
 */
export function diffArchitecture(targetDir, baseRef = 'HEAD~1', options = {}) {
  const rootDir = path.resolve(targetDir);
  const config = loadConfig(rootDir, options.configPath);
  const headReport = analyzeProject(rootDir, options);

  const rawList = execFileSync('git', ['ls-tree', '-r', '--name-only', baseRef], {
    cwd: rootDir,
    encoding: 'utf8'
  });

  const ignorePatterns = [...DEFAULT_IGNORES, ...config.ignore];
  const baseFiles = new Map();

  for (const line of rawList.split(/\r?\n/)) {
    const relPath = line.trim();
    if (!relPath) continue;
    const ext = path.extname(relPath).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) continue;
    if (matchesAnyGlob(relPath, ignorePatterns)) continue;

    try {
      const content = execFileSync('git', ['show', `${baseRef}:${relPath}`], {
        cwd: rootDir,
        encoding: 'utf8',
        maxBuffer: 10 * 1024 * 1024
      });
      baseFiles.set(relPath, content);
    } catch {
      // Skip binary or unreadable git objects
    }
  }

  const baseReport = analyzeInMemoryFiles(baseFiles, config);

  const baseNodeIds = new Set(baseReport.nodes.map((n) => n.id));
  const headNodeIds = new Set(headReport.nodes.map((n) => n.id));

  const addedFiles = headReport.nodes.filter((n) => !baseNodeIds.has(n.id)).map((n) => n.id);
  const removedFiles = baseReport.nodes.filter((n) => !headNodeIds.has(n.id)).map((n) => n.id);

  const cycleKey = (c) => c.nodes.join('|');
  const baseCycleKeys = new Set(baseReport.cycles.map(cycleKey));
  const headCycleKeys = new Set(headReport.cycles.map(cycleKey));

  const newCycles = headReport.cycles.filter((c) => !baseCycleKeys.has(cycleKey(c)));
  const resolvedCycles = baseReport.cycles.filter((c) => !headCycleKeys.has(cycleKey(c)));

  const violKey = (v) => `${v.rule}:${v.from}->${v.to}`;
  const baseViolKeys = new Set(baseReport.violations.map(violKey));
  const headViolKeys = new Set(headReport.violations.map(violKey));

  const newViolations = headReport.violations.filter((v) => !baseViolKeys.has(violKey(v)));
  const resolvedViolations = baseReport.violations.filter((v) => !headViolKeys.has(violKey(v)));

  return {
    baseRef,
    baseSummary: baseReport.summary,
    headSummary: headReport.summary,
    deltas: {
      healthScore: headReport.summary.healthScore - baseReport.summary.healthScore,
      cycles: headReport.summary.cycleCount - baseReport.summary.cycleCount,
      violations: headReport.summary.ruleViolationCount - baseReport.summary.ruleViolationCount,
      files: headReport.summary.totalFiles - baseReport.summary.totalFiles,
      edges: headReport.summary.totalEdges - baseReport.summary.totalEdges
    },
    addedFiles,
    removedFiles,
    newCycles,
    resolvedCycles,
    newViolations,
    resolvedViolations,
    regressed: newCycles.length > 0 || newViolations.length > 0
  };
}
