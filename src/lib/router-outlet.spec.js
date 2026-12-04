// @ts-check

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COMPONENT_NAME_FALLBACK,
  Children,
  Component,
  ComponentBuilder,
  Elements,
  Events,
  Meta,
  Mode,
  Router,
  RouterOutlet,
  State,
} from '../index.js';

const ROUTES = [
  { pattern: '/', name: 'home' },
  { pattern: '/about', name: 'about' },
];

const ABOUT_FRAGMENT = `<!DOCTYPE html>
<html lang="en">
  <head>
    <title>About Page</title>
    <meta name="description" content="About description" />
  </head>
  <body>
    <article data-olo-component="page" data-olo-name="about">
      <h1>About</h1>
      <p>About body</p>
    </article>
  </body>
</html>`;

/**
 * @param {string} html
 * @param {Record<string, any>} [extraOptions]
 */
async function mountFixture(html, extraOptions = {}) {
  document.body.innerHTML = html;

  /** @type {Record<string, any>} */
  const dependencies = {
    Component,
    Elements,
    Events,
    Mode,
    State,
    Children,
    Meta,
    Router,
  };

  const componentBuilder = new ComponentBuilder(
    [
      { component: COMPONENT_NAME_FALLBACK, class: Component },
      { component: 'router-outlet', class: RouterOutlet },
      { component: 'page', class: Component },
    ],
    /** @type {any} */ ({ contentRootFolder: '/pages', routes: ROUTES, ...extraOptions }),
    dependencies,
  );
  dependencies.componentBuilder = componentBuilder;

  const rootElement = /** @type {HTMLElement} */ (
    document.querySelector('[data-olo-component="shell"]')
  );

  const shell = await componentBuilder.buildFromContent(
    'shell',
    new State({ name: 'shell', component: 'shell', children: [] }, {}, dependencies),
    /** @type {any} */ ({ rootElement, routes: ROUTES, ...extraOptions }),
    dependencies,
  );
  await shell?.ready;

  return { shell, componentBuilder, dependencies };
}

describe('RouterOutlet', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
  });

  it('hydrates pre-rendered content without fetching and swaps fragments on route change with opt-in focus', async () => {
    window.history.replaceState(null, '', '/');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(ABOUT_FRAGMENT, {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    const { shell } = await mountFixture(`
      <div data-olo-component="shell" data-olo-name="shell">
        <nav>
          <a href="/" data-olo-route="/">Home</a>
          <a href="/about/" data-olo-route="/about/">About</a>
        </nav>
        <main data-olo-component="router-outlet" data-olo-name="outlet" data-olo-properties-focus-selector="h1">
          <article data-olo-component="page" data-olo-name="home">
            <h1>Home</h1>
          </article>
        </main>
      </div>
    `);

    expect(fetchSpy).not.toHaveBeenCalled();

    const aboutLink = /** @type {HTMLAnchorElement} */ (document.querySelector('a[href="/about/"]'));
    aboutLink.click();

    await vi.waitFor(() => {
      expect(document.querySelector('main article[data-olo-name="about"] h1')?.textContent).toBe('About');
    });

    expect(fetchSpy).toHaveBeenCalledWith('/pages/about.fragment.html', expect.any(Object));
    expect(document.querySelector('main article[data-olo-name="home"]')).toBeNull();
    expect(document.title).toBe('About Page');
    expect(document.activeElement?.tagName).toBe('H1');
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');

    shell?.destroy();
  });

  it('leaves focus untouched when focusSelector is not configured', async () => {
    window.history.replaceState(null, '', '/');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(ABOUT_FRAGMENT, {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    const { shell } = await mountFixture(`
      <div data-olo-component="shell" data-olo-name="shell">
        <nav>
          <a href="/about" data-olo-route="/about">About</a>
        </nav>
        <main data-olo-component="router-outlet" data-olo-name="outlet">
          <article data-olo-component="page" data-olo-name="home">
            <h1>Home</h1>
          </article>
        </main>
      </div>
    `);

    const aboutLink = /** @type {HTMLAnchorElement} */ (document.querySelector('a[href="/about"]'));
    aboutLink.focus();
    aboutLink.click();

    await vi.waitFor(() => {
      expect(document.querySelector('main article[data-olo-name="about"]')).not.toBeNull();
    });

    expect(document.activeElement?.tagName).not.toBe('H1');

    shell?.destroy();
  });

  it('does not tear down current page when fragment fails to load and fallbackToNative is disabled', async () => {
    window.history.replaceState(null, '', '/');
    const origSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(
      /** @type {any} */ ((cb) => origSetTimeout(cb, 1)),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Not Found', { status: 404 }));

    const { shell } = await mountFixture(
      `
      <div data-olo-component="shell" data-olo-name="shell">
        <nav>
          <a href="/about" data-olo-route="/about">About</a>
        </nav>
        <main data-olo-component="router-outlet" data-olo-name="outlet" data-olo-properties-fallback-to-native="false">
          <article data-olo-component="page" data-olo-name="home">
            <h1>Home</h1>
          </article>
        </main>
      </div>
    `,
      { fallbackToNative: false },
    );

    const aboutLink = /** @type {HTMLAnchorElement} */ (document.querySelector('a[href="/about"]'));
    aboutLink.click();

    await vi.waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalled();
    });

    // Wait briefly for retries to settle
    await new Promise((r) => origSetTimeout(r, 50));
    expect(document.querySelector('main article[data-olo-name="home"]')).not.toBeNull();

    shell?.destroy();
  });
});
