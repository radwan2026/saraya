import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEnv, extractText } from '../src/openai.js';

test('loadEnv reads keys, strips quotes/BOM, keeps existing env', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-'));
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, '﻿TEST_A=one\r\nexport TEST_B="two words"\n# comment\nTEST_C=keep\n');
  process.env.TEST_C = 'original';
  assert.equal(loadEnv(file), true);
  assert.equal(process.env.TEST_A, 'one');
  assert.equal(process.env.TEST_B, 'two words');
  assert.equal(process.env.TEST_C, 'original');
  assert.equal(loadEnv(path.join(dir, 'missing')), false);
});

test('extractText joins output_text parts from Responses API', () => {
  const res = { output: [
    { type: 'reasoning', summary: [] },
    { type: 'message', content: [{ type: 'output_text', text: 'مرحبا ' }, { type: 'output_text', text: 'بك' }] },
  ] };
  assert.equal(extractText(res), 'مرحبا بك');
  assert.equal(extractText({ output_text: 'x' }), 'x');
  assert.equal(extractText({}), '');
});
