import path from 'node:path';

export const RUST_EXTENSIONS = new Set(['.rs']);

/**
 * Resolve a Rust `mod` or `use` path to an internal `.rs` file or external crate.
 * @param {string} fromFile
 * @param {string} specifier
 * @param {Set<string>} fileSet
 * @returns {{ kind: 'internal' | 'external' | 'builtin', target: string }}
 */
export function resolveRustImport(fromFile, specifier, fileSet) {
  const fromDir = path.posix.dirname(fromFile);

  if (specifier.startsWith('std::') || specifier.startsWith('core::') || specifier.startsWith('alloc::')) {
    return { kind: 'builtin', target: specifier.split('::')[0] };
  }

  if (specifier.startsWith('crate::')) {
    const parts = specifier.replace(/^crate::/, '').split('::');
    const resolved = probeRustParts('src', parts, fileSet);
    if (resolved) return { kind: 'internal', target: resolved };
  } else if (specifier.startsWith('super::')) {
    const parentDir = path.posix.dirname(fromDir);
    const parts = specifier.replace(/^super::/, '').split('::');
    const resolved = probeRustParts(parentDir, parts, fileSet);
    if (resolved) return { kind: 'internal', target: resolved };
  } else if (specifier.startsWith('self::')) {
    const parts = specifier.replace(/^self::/, '').split('::');
    const resolved = probeRustParts(fromDir, parts, fileSet);
    if (resolved) return { kind: 'internal', target: resolved };
  } else if (!specifier.includes('::')) {
    // `mod foo;`
    const resolved = probeRustParts(fromDir, [specifier], fileSet);
    if (resolved) return { kind: 'internal', target: resolved };
  }

  const crateName = specifier.split('::')[0];
  return { kind: 'external', target: crateName };
}

function probeRustParts(baseDir, parts, fileSet) {
  for (let len = parts.length; len >= 1; len--) {
    const sub = parts.slice(0, len).join('/');
    const fileCand = path.posix.normalize(path.posix.join(baseDir, `${sub}.rs`));
    if (fileSet.has(fileCand)) return fileCand;
    const modCand = path.posix.normalize(path.posix.join(baseDir, `${sub}/mod.rs`));
    if (fileSet.has(modCand)) return modCand;
  }
  return null;
}

/**
 * Parse a Rust file for `mod` and `use` dependencies, LOC, and trait abstractness.
 * @param {string} relPath
 * @param {string} rawContent
 * @param {{ fileSet: Set<string> }} context
 */
export function parseRustFile(relPath, rawContent, context) {
  const lines = rawContent.split(/\r?\n/);
  const loc = lines.filter((l) => {
    const t = l.trim();
    return t.length > 0 && !t.startsWith('//');
  }).length;

  const imports = [];
  let symbolCount = 0;
  let abstractCount = 0;

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    if (!line) return;

    if (/\bpub\s+(?:fn|struct|enum|trait|type|const)\b/.test(line)) {
      symbolCount += 1;
    }
    if (/\bpub\s+trait\b/.test(line)) {
      abstractCount += 1;
    }

    const modMatch = line.match(/^(?:pub\s+)?mod\s+([a-zA-Z0-9_]+)\s*;/);
    if (modMatch) {
      const res = resolveRustImport(relPath, modMatch[1], context.fileSet);
      imports.push({
        specifier: `mod ${modMatch[1]}`,
        line: lineNum,
        isTypeOnly: false,
        isDynamic: false,
        ...res
      });
      return;
    }

    const useMatch = line.match(/^(?:pub\s+)?use\s+([a-zA-Z0-9_:]+)/);
    if (useMatch) {
      const res = resolveRustImport(relPath, useMatch[1], context.fileSet);
      imports.push({
        specifier: useMatch[1],
        line: lineNum,
        isTypeOnly: false,
        isDynamic: false,
        ...res
      });
    }
  });

  return {
    language: 'rust',
    loc,
    imports,
    symbolCount,
    abstractCount
  };
}
