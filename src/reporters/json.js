/**
 * Serialize an AnalysisReport to formatted JSON (omitting internal graph instance).
 * @param {object} report
 * @returns {string}
 */
export function formatJsonReport(report) {
  const { graph: _graph, ...serializable } = report;
  return JSON.stringify(serializable, null, 2);
}
