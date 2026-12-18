import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkbenchServer } from '../src/server/server.js';
import { runCli } from '../src/cli/cli.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

/**
 * Dispatch an HTTP request directly to an http.Server instance without binding a TCP socket.
 */
function dispatchHttp(server, method, urlPath, body = null) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = urlPath;
    req.headers = {};

    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.headers = {};
    res.writeHead = (code, headers = {}) => {
      res.statusCode = code;
      Object.assign(res.headers, headers);
    };
    res.write = (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk) => {
      if (chunk !== undefined) res.write(chunk);
      resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8')
      });
    };

    server.emit('request', req, res);
    if (body !== null) {
      req.emit('data', Buffer.from(body));
    }
    req.emit('end');
  });
}

describe('Interactive Workbench Server & CLI', () => {
  it('serves API endpoints and static UI assets', async () => {
    const server = createWorkbenchServer(REPO_ROOT);

    const htmlRes = await dispatchHttp(server, 'GET', '/');
    assert.equal(htmlRes.status, 200);
    assert.ok(htmlRes.body.includes('ArchPulse'));

    const reportRes = await dispatchHttp(server, 'GET', '/api/report');
    assert.equal(reportRes.status, 200);
    const report = JSON.parse(reportRes.body);
    assert.ok(report.summary.totalFiles >= 10);

    const blastRes = await dispatchHttp(
      server,
      'GET',
      `/api/blast?file=${encodeURIComponent('src/utils/glob.js')}`
    );
    assert.equal(blastRes.status, 200);
    const blast = JSON.parse(blastRes.body);
    assert.ok(blast.totalImpacted >= 1);

    const simRes = await dispatchHttp(
      server,
      'POST',
      '/api/simulate',
      JSON.stringify({ removeEdges: [] })
    );
    assert.equal(simRes.status, 200);
    const sim = JSON.parse(simRes.body);
    assert.equal(sim.delta.cyclesResolved, 0);

    const svgRes = await dispatchHttp(server, 'GET', '/api/export?format=svg');
    assert.equal(svgRes.status, 200);
    assert.ok(svgRes.body.includes('<svg'));

    const notFound = await dispatchHttp(server, 'GET', '/nonexistent.js');
    assert.equal(notFound.status, 404);
  });

  it('runs CLI check and blast commands cleanly', async () => {
    const checkCode = await runCli(['check', REPO_ROOT]);
    assert.equal(checkCode, 0);

    const blastCode = await runCli(['blast', 'src/utils/glob.js', REPO_ROOT, '--format', 'json']);
    assert.equal(blastCode, 0);
  });
});
