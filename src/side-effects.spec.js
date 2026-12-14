// @vitest-environment node
// @ts-check

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';

const packageRoot = path.resolve(import.meta.dirname, '..');
const entryPath = path.join(packageRoot, 'src/index.js');

/**
 * Bundles a consumer that imports only `createApp`, as apps do, and returns the generated code.
 * @param {string} root - Temporary project directory.
 * @returns {Promise<string>}
 */
async function bundleConsumer(root) {
  fs.writeFileSync(
    path.join(root, 'main.js'),
    `import { createApp } from ${JSON.stringify(entryPath)};\ncreateApp({ autoMount: false });\n`,
  );
  const result = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: { entry: path.join(root, 'main.js'), formats: ['es'], fileName: 'main' },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  return outputs
    .flatMap((output) => ('output' in output ? output.output : []))
    .map((chunk) => ('code' in chunk ? chunk.code : ''))
    .join('\n');
}

describe('package side effects', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'olo-front-side-effects-'));

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('declares the entry points as side-effectful', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf-8'));
    expect(pkg.sideEffects).toEqual(expect.arrayContaining(['./src/index.js', './dist/index.js']));
  });

  // index.js registers the default dependencies (Elements, Router, Mode, …) on Module as an import
  // side effect. If a bundler tree-shakes that away, components hydrate without Elements and find
  // no children: everything works in an unbundled dev server and silently breaks in production.
  it('keeps the default dependency registration when a bundler tree-shakes the package', async () => {
    const code = await bundleConsumer(root);

    expect(code).toMatch(/\bModule\.dependencies\s*=/);
    expect(code).toMatch(/\bElements = class\b/);
    expect(code).toMatch(/\bRouter = class\b/);
  }, 30_000);
});
