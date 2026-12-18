/**
 * Zero-dependency ANSI terminal styling and formatting helpers.
 */

const supportsColor =
  process.env.FORCE_COLOR === '1' ||
  (process.env.NO_COLOR === undefined && process.stdout.isTTY);

function wrap(code, reset = '\x1b[0m') {
  return (text) => (supportsColor ? `${code}${text}${reset}` : String(text));
}

export const ansi = {
  bold: wrap('\x1b[1m'),
  dim: wrap('\x1b[2m'),
  red: wrap('\x1b[31m'),
  green: wrap('\x1b[32m'),
  yellow: wrap('\x1b[33m'),
  blue: wrap('\x1b[34m'),
  magenta: wrap('\x1b[35m'),
  cyan: wrap('\x1b[36m'),
  white: wrap('\x1b[37m'),
  bgRed: wrap('\x1b[41m'),
  bgGreen: wrap('\x1b[42m'),
  bgYellow: wrap('\x1b[43m')
};

/**
 * Render an ASCII bar gauge of width `width` for a 0-100 score.
 * @param {number} score
 * @param {number} [width=24]
 * @returns {string}
 */
export function renderGauge(score, width = 24) {
  const clamped = Math.max(0, Math.min(100, score));
  const filled = Math.round((clamped / 100) * width);
  const empty = width - filled;
  const bar = `${'█'.repeat(filled)}${'░'.repeat(empty)}`;
  if (clamped >= 80) return ansi.green(bar);
  if (clamped >= 60) return ansi.yellow(bar);
  return ansi.red(bar);
}

/**
 * Pad or truncate a string to exact visible width.
 * @param {string} str
 * @param {number} len
 * @returns {string}
 */
export function padRight(str, len) {
  const s = String(str);
  if (s.length >= len) return s.slice(0, Math.max(0, len - 1)) + (len > 1 ? '…' : '');
  return s + ' '.repeat(len - s.length);
}
