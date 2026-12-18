import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseJsFile } from '../src/parsers/jsParser.js';
import { parsePythonFile } from '../src/parsers/pythonParser.js';
import { parseRustFile } from '../src/parsers/rustParser.js';

describe('Multi-language Parsers', () => {
  it('parses JS/TS imports, type-only imports, dynamic imports, and ignores comments', () => {
    const fileSet = new Set([
      'src/app.ts',
      'src/utils/math.ts',
      'src/types/user.ts',
      'src/lazy/panel.tsx'
    ]);

    const code = `
      // import { fake } from './fake';
      /* import { blockFake } from './blockFake'; */
      import fs from 'node:fs';
      import express from 'express';
      import { add } from './utils/math.js';
      import type { User } from '@types/user';
      const mod = await import('./lazy/panel');
      export interface Service { run(): void; }
      export class Engine {}
    `;

    const res = parseJsFile('src/app.ts', code, {
      fileSet,
      tsPaths: { '@types/*': ['src/types/*'] }
    });

    assert.equal(res.language, 'typescript');
    assert.equal(res.symbolCount, 2);
    assert.equal(res.abstractCount, 1);

    const targets = res.imports.map((i) => `${i.kind}:${i.target}`);
    assert.ok(targets.includes('builtin:node:fs'));
    assert.ok(targets.includes('external:express'));
    assert.ok(targets.includes('internal:src/utils/math.ts'));
    assert.ok(targets.includes('internal:src/types/user.ts'));
    assert.ok(targets.includes('internal:src/lazy/panel.tsx'));
    assert.ok(!targets.some((t) => t.includes('fake') || t.includes('blockFake')));

    const typeImp = res.imports.find((i) => i.target === 'internal:src/types/user.ts' || i.target === 'src/types/user.ts');
    assert.equal(typeImp.isTypeOnly, true);
    const dynImp = res.imports.find((i) => i.target === 'src/lazy/panel.tsx');
    assert.equal(dynImp.isDynamic, true);
  });

  it('parses Python relative, package, and external imports', () => {
    const fileSet = new Set([
      'pkg/__init__.py',
      'pkg/core.py',
      'pkg/sub/worker.py'
    ]);

    const code = `
import os, requests as req
from ..core import Engine
from . import helper
    `;

    const res = parsePythonFile('pkg/sub/worker.py', code, { fileSet });
    assert.equal(res.language, 'python');
    const targets = res.imports.map((i) => `${i.kind}:${i.target}`);
    assert.ok(targets.includes('builtin:os'));
    assert.ok(targets.includes('external:requests'));
    assert.ok(targets.includes('internal:pkg/core.py'));
  });

  it('parses Rust mod declarations, crate::, super::, and std:: imports', () => {
    const fileSet = new Set([
      'src/main.rs',
      'src/engine.rs',
      'src/net/mod.rs',
      'src/net/client.rs'
    ]);

    const code = `
use std::collections::HashMap;
use serde::Serialize;
use crate::engine::Runner;
use super::net::client;
mod engine;
    `;

    const res = parseRustFile('src/net/mod.rs', code, { fileSet });
    assert.equal(res.language, 'rust');
    const targets = res.imports.map((i) => `${i.kind}:${i.target}`);
    assert.ok(targets.includes('builtin:std'));
    assert.ok(targets.includes('external:serde'));
    assert.ok(targets.includes('internal:src/engine.rs'));
    assert.ok(targets.includes('internal:src/net/client.rs'));
  });
});
