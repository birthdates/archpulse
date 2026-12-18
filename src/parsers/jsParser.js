import path from 'node:path';
import { toPosixPath } from '../utils/fsWalker.js';

export const JS_EXTENSIONS = new Set([
  '.js', '.mjs', '.cjs', '.jsx',
  '.ts', '.mts', '.cts', '.tsx'
]);

const RESOLVE_EXTS = [
  '', '.ts', '.tsx', '.mts', '.cts',
  '.js', '.jsx', '.mjs', '.cjs',
  '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs'
];

/**
 * Strip JS/TS comments while preserving line numbers so line-based regexes
 * never match commented-out imports.
 * @param {string} source
 * @returns {string}
 */
export function stripJsComments(source) {
  let out = '';
  let i = 0;
  const len = source.length;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (!inSingle && !inDouble && !inTemplate) {
      if (ch === '/' && next === '/') {
        while (i < len && source[i] !== '\n') {
          out += ' ';
          i += 1;
        }
        continue;
      }
      if (ch === '/' && next === '*') {
        out += '  ';
        i += 2;
        while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
          out += source[i] === '\n' ? '\n' : ' ';
          i += 1;
        }
        if (i < len) {
          out += '  ';
          i += 2;
        }
        continue;
      }
      if (ch === "'") inSingle = true;
      else if (ch === '"') inDouble = true;
      else if (ch === '`') inTemplate = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '\\' && i + 1 < len) {
      out += ch + source[i + 1];
      i += 2;
      continue;
    }

    if (inSingle && ch === "'") inSingle = false;
    else if (inDouble && ch === '"') inDouble = false;
    else if (inTemplate && ch === '`') inTemplate = false;

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Resolve a JS/TS import specifier to a relative project file path or external package.
 * @param {string} fromFile POSIX relative path
 * @param {string} specifier
 * @param {Set<string>} fileSet
 * @param {Record<string, string[]>} [tsPaths]
 * @returns {{ kind: 'internal' | 'external' | 'builtin' | 'unresolved', target: string }}
 */
export function resolveJsImport(fromFile, specifier, fileSet, tsPaths = {}) {
  if (specifier.startsWith('node:')) {
    return { kind: 'builtin', target: specifier };
  }

  // Check tsconfig path aliases first
  for (const [alias, targets] of Object.entries(tsPaths)) {
    const prefix = alias.replace(/\*$/, '');
    if (specifier.startsWith(prefix)) {
      const rest = specifier.slice(prefix.length);
      for (const rawTarget of targets) {
        const mapped = rawTarget.replace(/\*$/, '') + rest;
        const resolved = probeFileSet(mapped, fileSet);
        if (resolved) return { kind: 'internal', target: resolved };
      }
    }
  }

  if (!specifier.startsWith('.') && !specifier.startsWith('/')) {
    const parts = specifier.split('/');
    const pkgName = specifier.startsWith('@') && parts.length >= 2
      ? `${parts[0]}/${parts[1]}`
      : parts[0];
    return { kind: 'external', target: pkgName };
  }

  const fromDir = path.posix.dirname(fromFile);
  const candidateBase = toPosixPath(path.posix.normalize(path.posix.join(fromDir, specifier)));
  const resolved = probeFileSet(candidateBase, fileSet);
  if (resolved) {
    return { kind: 'internal', target: resolved };
  }

  return { kind: 'unresolved', target: candidateBase };
}

function probeFileSet(base, fileSet) {
  const clean = base.replace(/^\.\//, '');
  if (fileSet.has(clean)) return clean;

  // TypeScript ESM convention: import './foo.js' -> './foo.ts' or './foo.tsx'
  if (clean.endsWith('.js') || clean.endsWith('.mjs') || clean.endsWith('.cjs')) {
    const stem = clean.replace(/\.(m|c)?js$/, '');
    for (const tsExt of ['.ts', '.tsx', '.mts', '.cts', '.jsx']) {
      if (fileSet.has(stem + tsExt)) return stem + tsExt;
    }
  }

  for (const ext of RESOLVE_EXTS) {
    if (fileSet.has(clean + ext)) return clean + ext;
  }

  return null;
}

/**
 * Parse a JS/TS file for imports, LOC, and export/abstractness metrics.
 * @param {string} relPath
 * @param {string} rawContent
 * @param {{ fileSet: Set<string>, tsPaths?: Record<string, string[]> }} context
 */
export function parseJsFile(relPath, rawContent, context) {
  const lines = rawContent.split(/\r?\n/);
  const loc = lines.filter((l) => l.trim().length > 0).length;
  const cleaned = stripJsComments(rawContent);
  const cleanedLines = cleaned.split(/\r?\n/);

  const imports = [];
  const seen = new Set();

  const addImport = (specifier, line, isTypeOnly = false, isDynamic = false) => {
    if (!specifier) return;
    const key = `${specifier}:${line}:${isTypeOnly}:${isDynamic}`;
    if (seen.has(key)) return;
    seen.add(key);
    const resolved = resolveJsImport(relPath, specifier, context.fileSet, context.tsPaths);
    imports.push({
      specifier,
      line,
      isTypeOnly,
      isDynamic,
      ...resolved
    });
  };

  // Multi-line static import / export-from statements
  const staticImportRe = /\b(?:import|export)\s+(type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  let match;
  while ((match = staticImportRe.exec(cleaned)) !== null) {
    const line = cleaned.slice(0, match.index).split('\n').length;
    addImport(match[2], line, Boolean(match[1]), false);
  }

  // Line-level require() and dynamic import()
  cleanedLines.forEach((lineText, idx) => {
    const lineNum = idx + 1;
    const reqRe = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    let m;
    while ((m = reqRe.exec(lineText)) !== null) {
      addImport(m[1], lineNum, false, false);
    }
    const dynRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((m = dynRe.exec(lineText)) !== null) {
      addImport(m[1], lineNum, false, true);
    }
  });

  // Symbol & abstractness heuristics
  const exportMatches = cleaned.match(/\bexport\s+(?:default|async\s+function|function|const|let|var|class|abstract\s+class|interface|type|enum)\b/g) || [];
  const abstractMatches = cleaned.match(/\bexport\s+(?:interface|type|abstract\s+class|enum)\b/g) || [];

  return {
    language: relPath.endsWith('.ts') || relPath.endsWith('.tsx') || relPath.endsWith('.mts') ? 'typescript' : 'javascript',
    loc,
    imports,
    symbolCount: exportMatches.length,
    abstractCount: abstractMatches.length
  };
}
