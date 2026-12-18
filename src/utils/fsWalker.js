import fs from 'node:fs';
import path from 'node:path';
import { matchesAnyGlob } from './glob.js';

export const DEFAULT_IGNORES = [
  'node_modules/**',
  '.git/**',
  'dist/**',
  'build/**',
  'coverage/**',
  'target/**',
  '__pycache__/**',
  '.venv/**',
  'venv/**',
  '.next/**',
  '.nuxt/**',
  '.archpulse-cache/**'
];

/**
 * Normalize a filesystem path to POSIX forward slashes.
 * @param {string} p
 * @returns {string}
 */
export function toPosixPath(p) {
  return p.split(path.sep).join('/');
}

/**
 * Load simple ignore patterns from a root .gitignore if present.
 * @param {string} rootDir
 * @returns {string[]}
 */
export function loadGitignorePatterns(rootDir) {
  const gitignorePath = path.join(rootDir, '.gitignore');
  if (!fs.existsSync(gitignorePath)) return [];

  const content = fs.readFileSync(gitignorePath, 'utf8');
  const patterns = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const cleaned = line.replace(/^\//, '');
    if (cleaned.endsWith('/')) {
      patterns.push(`${cleaned}**`);
    } else if (!cleaned.includes('/')) {
      patterns.push(cleaned, `**/${cleaned}`, `${cleaned}/**`, `**/${cleaned}/**`);
    } else {
      patterns.push(cleaned, `${cleaned}/**`);
    }
  }
  return patterns;
}

/**
 * Recursively collect source files in rootDir matching supported extensions.
 * @param {string} rootDir
 * @param {object} [options]
 * @param {string[]} [options.ignore]
 * @param {Set<string>} [options.extensions]
 * @returns {string[]} Sorted POSIX relative file paths
 */
export function walkSourceFiles(rootDir, options = {}) {
  const absRoot = path.resolve(rootDir);
  const gitignores = loadGitignorePatterns(absRoot);
  const ignorePatterns = [
    ...DEFAULT_IGNORES,
    ...gitignores,
    ...(options.ignore || [])
  ];
  const extensions = options.extensions || null;
  const results = [];

  function visit(currentAbs) {
    let entries;
    try {
      entries = fs.readdirSync(currentAbs, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(currentAbs, entry.name);
      const relPath = toPosixPath(path.relative(absRoot, fullPath));

      if (matchesAnyGlob(relPath, ignorePatterns)) {
        continue;
      }

      if (entry.isDirectory()) {
        if (matchesAnyGlob(`${relPath}/`, ignorePatterns)) continue;
        visit(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!extensions || extensions.has(ext)) {
          results.push(relPath);
        }
      }
    }
  }

  visit(absRoot);
  results.sort();
  return results;
}
