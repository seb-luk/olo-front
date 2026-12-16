// @ts-check

import { afterEach, describe, expect, it, vi } from 'vitest';
import { Component, createApp } from '../index.js';

describe('createApp', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
  });

  it('wires default dependencies, circular componentBuilder, and mounts root component', async () => {
    let mounted = false;

    class DemoShell extends Component {
      /** @override */
      onReady() {
        mounted = true;
      }
    }

    document.body.innerHTML = `<div data-olo-component="demo-shell" data-olo-name="demo-shell"></div>`;

    const app = createApp({
      components: [{ component: 'demo-shell', class: DemoShell }],
      routes: [{ pattern: '/', name: 'home' }],
      rootSelector: '[data-olo-component="demo-shell"]',
      contentRootFolder: '/pages',
      autoMount: false,
    });

    expect(app.dependencies.componentBuilder).toBe(app.componentBuilder);

    const root = await app.mount();
    await root?.ready;

    expect(root).toBeInstanceOf(DemoShell);
    expect(mounted).toBe(true);
    root?.destroy();
  });

  it('returns undefined from mount() when rootSelector matches no element', async () => {
    const app = createApp({
      rootSelector: '[data-olo-component="missing"]',
      autoMount: false,
    });

    const root = await app.mount();
    expect(root).toBeUndefined();
  });
});
