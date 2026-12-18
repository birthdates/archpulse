import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_CONFIG = {
  ignore: [],
  thresholds: {
    minHealthScore: 0,
    maxCycles: Infinity,
    maxDistanceFromMainSequence: 1.0
  },
  rules: []
};

/**
 * Load `.archpulserc.json` (or explicit config path) if present, merged with defaults.
 * @param {string} rootDir
 * @param {string} [configPath]
 */
export function loadConfig(rootDir, configPath) {
  const candidate = configPath
    ? path.resolve(rootDir, configPath)
    : path.join(path.resolve(rootDir), '.archpulserc.json');

  if (!fs.existsSync(candidate)) {
    return { ...DEFAULT_CONFIG, configPath: null };
  }

  const raw = JSON.parse(fs.readFileSync(candidate, 'utf8'));
  return {
    ignore: Array.isArray(raw.ignore) ? raw.ignore : [],
    thresholds: {
      ...DEFAULT_CONFIG.thresholds,
      ...(raw.thresholds || {})
    },
    rules: Array.isArray(raw.rules) ? raw.rules : [],
    configPath: candidate
  };
}
