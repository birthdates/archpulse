/**
 * Lightweight glob matcher supporting **, *, ?, and {a,b} alternatives
 * over POSIX-normalized relative paths.
 */

/**
 * Convert a glob pattern into a compiled RegExp.
 * @param {string} pattern
 * @returns {RegExp}
 */
export function globToRegExp(pattern) {
  const normalized = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  let regexStr = '^';
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];

    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          regexStr += '(?:.*/)?';
          i += 3;
          continue;
        }
        regexStr += '.*';
        i += 2;
        continue;
      }
      regexStr += '[^/]*';
      i += 1;
      continue;
    }

    if (ch === '?') {
      regexStr += '[^/]';
      i += 1;
      continue;
    }

    if (ch === '{') {
      const closeIdx = normalized.indexOf('}', i);
      if (closeIdx !== -1) {
        const group = normalized.slice(i + 1, closeIdx);
        const parts = group.split(',').map(escapeRegex);
        regexStr += `(?:${parts.join('|')})`;
        i = closeIdx + 1;
        continue;
      }
    }

    regexStr += escapeRegex(ch);
    i += 1;
  }

  regexStr += '$';
  return new RegExp(regexStr);
}

/**
 * Escape special RegExp characters in a literal segment.
 * @param {string} str
 * @returns {string}
 */
function escapeRegex(str) {
  return str.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

/**
 * Check whether a relative POSIX path matches any glob in a list.
 * @param {string} relPath
 * @param {string[]} patterns
 * @returns {boolean}
 */
export function matchesAnyGlob(relPath, patterns) {
  const norm = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  for (const pat of patterns) {
    if (!pat) continue;
    if (globToRegExp(pat).test(norm)) {
      return true;
    }
  }
  return false;
}
