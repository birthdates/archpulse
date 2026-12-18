import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeProject } from '../analyzer/index.js';
import { computeBlastRadius, simulateEdgeRemoval } from '../graph/index.js';
import {
  formatJsonReport,
  formatSarifReport,
  formatMermaidReport,
  formatSvgReport
} from '../reporters/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '../web');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8'
};

/**
 * Create an HTTP server for the ArchPulse Interactive Workbench.
 * @param {string} targetDir
 * @param {object} [options]
 * @param {string} [options.configPath]
 */
export function createWorkbenchServer(targetDir, options = {}) {
  let currentReport = analyzeProject(targetDir, options);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/api/report') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(formatJsonReport(currentReport));
      return;
    }

    if (req.method === 'GET' && pathname === '/api/blast') {
      const file = url.searchParams.get('file');
      if (!file) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Missing ?file= parameter' }));
        return;
      }
      const blast = computeBlastRadius(currentReport.graph, file);
      if (!blast) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Module not found: ${file}` }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(blast));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/rescan') {
      currentReport = analyzeProject(targetDir, options);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(formatJsonReport(currentReport));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/simulate') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 1024 * 1024) req.destroy();
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const removeEdges = Array.isArray(parsed.removeEdges) ? parsed.removeEdges : [];
          const sim = simulateEdgeRemoval(
            currentReport.graph,
            removeEdges,
            currentReport.violations.length
          );
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(sim));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/export') {
      const fmt = url.searchParams.get('format') || 'json';
      if (fmt === 'svg') {
        res.writeHead(200, {
          'Content-Type': 'image/svg+xml',
          'Content-Disposition': 'attachment; filename="archpulse-graph.svg"'
        });
        res.end(formatSvgReport(currentReport));
        return;
      }
      if (fmt === 'mermaid') {
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': 'attachment; filename="archpulse-graph.mmd"'
        });
        res.end(formatMermaidReport(currentReport));
        return;
      }
      if (fmt === 'sarif') {
        res.writeHead(200, {
          'Content-Type': 'application/sarif+json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="archpulse.sarif"'
        });
        res.end(formatSarifReport(currentReport));
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="archpulse-report.json"'
      });
      res.end(formatJsonReport(currentReport));
      return;
    }

    // Static web assets
    const assetRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const assetPath = path.resolve(WEB_DIR, assetRel);
    if (!assetPath.startsWith(WEB_DIR) || !fs.existsSync(assetPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(assetPath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(assetPath).pipe(res);
  });

  return server;
}
