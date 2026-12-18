import path from 'node:path';
import { JS_EXTENSIONS, parseJsFile } from './jsParser.js';
import { PYTHON_EXTENSIONS, parsePythonFile } from './pythonParser.js';
import { RUST_EXTENSIONS, parseRustFile } from './rustParser.js';

export const SUPPORTED_EXTENSIONS = new Set([
  ...JS_EXTENSIONS,
  ...PYTHON_EXTENSIONS,
  ...RUST_EXTENSIONS
]);

/**
 * Parse a source file according to its extension.
 * @param {string} relPath
 * @param {string} content
 * @param {{ fileSet: Set<string>, tsPaths?: Record<string, string[]> }} context
 */
export function parseSourceFile(relPath, content, context) {
  const ext = path.extname(relPath).toLowerCase();

  if (JS_EXTENSIONS.has(ext)) {
    return parseJsFile(relPath, content, context);
  }
  if (PYTHON_EXTENSIONS.has(ext)) {
    return parsePythonFile(relPath, content, context);
  }
  if (RUST_EXTENSIONS.has(ext)) {
    return parseRustFile(relPath, content, context);
  }

  return {
    language: 'unknown',
    loc: content.split(/\r?\n/).filter((l) => l.trim().length > 0).length,
    imports: [],
    symbolCount: 0,
    abstractCount: 0
  };
}
