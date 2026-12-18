import path from 'node:path';

export const PYTHON_EXTENSIONS = new Set(['.py']);

const PYTHON_STDLIB_HINTS = new Set([
  'os', 'sys', 're', 'json', 'math', 'time', 'datetime', 'pathlib',
  'typing', 'collections', 'itertools', 'functools', 'subprocess',
  'logging', 'unittest', 'dataclasses', 'abc', 'enum', 'asyncio',
  'http', 'urllib', 'io', 'csv', 'sqlite3', 'hashlib', 'uuid', 'random'
]);

/**
 * Resolve a Python import statement to an internal file or external/stdlib module.
 * @param {string} fromFile
 * @param {string} moduleSpec
 * @param {number} relativeDots
 * @param {Set<string>} fileSet
 * @returns {{ kind: 'internal' | 'external' | 'builtin', target: string }}
 */
export function resolvePythonImport(fromFile, moduleSpec, relativeDots, fileSet) {
  if (relativeDots > 0) {
    let baseDir = path.posix.dirname(fromFile);
    for (let i = 1; i < relativeDots; i++) {
      baseDir = path.posix.dirname(baseDir);
    }
    const modPath = moduleSpec ? moduleSpec.replace(/\./g, '/') : '';
    const candidate = modPath
      ? path.posix.normalize(path.posix.join(baseDir, modPath))
      : baseDir;

    if (fileSet.has(`${candidate}.py`)) {
      return { kind: 'internal', target: `${candidate}.py` };
    }
    if (fileSet.has(`${candidate}/__init__.py`)) {
      return { kind: 'internal', target: `${candidate}/__init__.py` };
    }
  }

  const modPath = moduleSpec.replace(/\./g, '/');
  if (fileSet.has(`${modPath}.py`)) {
    return { kind: 'internal', target: `${modPath}.py` };
  }
  if (fileSet.has(`${modPath}/__init__.py`)) {
    return { kind: 'internal', target: `${modPath}/__init__.py` };
  }
  if (fileSet.has(`src/${modPath}.py`)) {
    return { kind: 'internal', target: `src/${modPath}.py` };
  }
  if (fileSet.has(`src/${modPath}/__init__.py`)) {
    return { kind: 'internal', target: `src/${modPath}/__init__.py` };
  }

  const topLevel = moduleSpec.split('.')[0];
  if (PYTHON_STDLIB_HINTS.has(topLevel)) {
    return { kind: 'builtin', target: topLevel };
  }
  return { kind: 'external', target: topLevel };
}

/**
 * Parse a Python file for imports, LOC, and abstractness heuristics.
 * @param {string} relPath
 * @param {string} rawContent
 * @param {{ fileSet: Set<string> }} context
 */
export function parsePythonFile(relPath, rawContent, context) {
  const lines = rawContent.split(/\r?\n/);
  const loc = lines.filter((l) => {
    const t = l.trim();
    return t.length > 0 && !t.startsWith('#');
  }).length;

  const imports = [];
  let symbolCount = 0;
  let abstractCount = 0;

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) return;

    if (/^(?:def|class|async\s+def)\s+/.test(line)) {
      symbolCount += 1;
    }
    if (/\b(?:ABC|Protocol|abstractmethod)\b/.test(line)) {
      abstractCount += 1;
    }

    // from ... import ...
    const fromMatch = line.match(/^from\s+(\.*)([a-zA-Z0-9_.]*)\s+import\s+(.+)$/);
    if (fromMatch) {
      const dots = fromMatch[1].length;
      const mod = fromMatch[2];
      const importedNames = fromMatch[3].split(',').map((s) => s.trim().split(/\s+as\s+/)[0]);

      if (mod) {
        const res = resolvePythonImport(relPath, mod, dots, context.fileSet);
        imports.push({
          specifier: `${fromMatch[1]}${mod}`,
          line: lineNum,
          isTypeOnly: false,
          isDynamic: false,
          ...res
        });
      } else if (dots > 0) {
        for (const name of importedNames) {
          if (!name || name === '*') continue;
          const res = resolvePythonImport(relPath, name, dots, context.fileSet);
          imports.push({
            specifier: `${fromMatch[1]}${name}`,
            line: lineNum,
            isTypeOnly: false,
            isDynamic: false,
            ...res
          });
        }
      }
      return;
    }

    // import a, b as c
    const impMatch = line.match(/^import\s+(.+)$/);
    if (impMatch) {
      const items = impMatch[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0]);
      for (const item of items) {
        if (!item) continue;
        const res = resolvePythonImport(relPath, item, 0, context.fileSet);
        imports.push({
          specifier: item,
          line: lineNum,
          isTypeOnly: false,
          isDynamic: false,
          ...res
        });
      }
    }
  });

  return {
    language: 'python',
    loc,
    imports,
    symbolCount,
    abstractCount
  };
}
