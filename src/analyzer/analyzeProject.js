import fs from 'node:fs';
import path from 'node:path';
import { walkSourceFiles } from '../utils/fsWalker.js';
import { parseSourceFile, SUPPORTED_EXTENSIONS } from '../parsers/index.js';
import {
  DependencyGraph,
  findStronglyConnectedComponents,
  computeMetrics,
  computeBlastRadius
} from '../graph/index.js';
import { loadConfig, evaluateRules, evaluateGate } from '../rules/index.js';

/**
 * Load tsconfig.json compilerOptions.paths if present.
 * @param {string} rootDir
 * @returns {Record<string, string[]>}
 */
function loadTsPaths(rootDir) {
  const tsconfigPath = path.join(rootDir, 'tsconfig.json');
  if (!fs.existsSync(tsconfigPath)) return {};
  try {
    const raw = fs.readFileSync(tsconfigPath, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    const parsed = JSON.parse(raw);
    return parsed?.compilerOptions?.paths || {};
  } catch {
    return {};
  }
}

/**
 * Analyze a list of in-memory source files (used by both disk analyzer and git diff analyzer).
 * @param {Map<string, string>} fileContents Map of POSIX relative path -> source text
 * @param {object} config
 * @param {Record<string, string[]>} [tsPaths={}]
 */
export function analyzeInMemoryFiles(fileContents, config, tsPaths = {}) {
  const fileSet = new Set(fileContents.keys());
  const graph = new DependencyGraph();

  for (const [relPath, content] of fileContents.entries()) {
    const parsed = parseSourceFile(relPath, content, { fileSet, tsPaths });
    graph.addNode({
      id: relPath,
      kind: 'internal',
      language: parsed.language,
      loc: parsed.loc,
      symbolCount: parsed.symbolCount,
      abstractCount: parsed.abstractCount
    });

    for (const imp of parsed.imports) {
      if (imp.kind === 'internal' || imp.kind === 'external') {
        graph.addEdge({
          from: relPath,
          to: imp.target,
          kind: imp.kind,
          specifier: imp.specifier,
          line: imp.line,
          isTypeOnly: imp.isTypeOnly,
          isDynamic: imp.isDynamic
        });
      }
    }
  }

  const cycles = findStronglyConnectedComponents(graph);
  const violations = evaluateRules(graph, config.rules);
  const metrics = computeMetrics(graph, cycles, violations.length);

  // Attach blast radius count to each node metric
  for (const nodeMetric of metrics.nodes) {
    const blast = computeBlastRadius(graph, nodeMetric.id);
    nodeMetric.blastRadius = blast ? blast.totalImpacted : 0;
  }

  const gate = evaluateGate(metrics.summary, config.thresholds, violations);

  const languageBreakdown = {};
  for (const node of metrics.nodes) {
    languageBreakdown[node.language] = (languageBreakdown[node.language] || 0) + 1;
  }

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      ...metrics.summary,
      languageBreakdown
    },
    gate,
    cycles,
    violations,
    nodes: metrics.nodes,
    externalPackages: metrics.externalPackages,
    edges: graph.edges,
    graph
  };
}

/**
 * Analyze a project directory on disk.
 * @param {string} targetDir
 * @param {object} [options]
 * @param {string} [options.configPath]
 */
export function analyzeProject(targetDir, options = {}) {
  const rootDir = path.resolve(targetDir);
  const config = loadConfig(rootDir, options.configPath);
  const tsPaths = loadTsPaths(rootDir);
  const files = walkSourceFiles(rootDir, {
    ignore: config.ignore,
    extensions: SUPPORTED_EXTENSIONS
  });

  const fileContents = new Map();
  for (const relPath of files) {
    const absPath = path.join(rootDir, relPath);
    try {
      fileContents.set(relPath, fs.readFileSync(absPath, 'utf8'));
    } catch {
      // Skip unreadable files
    }
  }

  const report = analyzeInMemoryFiles(fileContents, config, tsPaths);
  return {
    rootDir,
    configPath: config.configPath,
    ...report
  };
}
