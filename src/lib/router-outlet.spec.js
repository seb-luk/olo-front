// @ts-check

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Children,
  COMPONENT_NAME_FALLBACK,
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

  const rootElement = /** @type {HTMLElement} */ (document.querySelector('[data-olo-component="shell"]'));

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
      /** @type {any} */ ((/** @type {() => void} */ cb) => origSetTimeout(cb, 1)),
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
  describe('scroll management', () => {
    const TEAM_FRAGMENT = ABOUT_FRAGMENT.replace(
      '<p>About body</p>',
      '<p>About body</p><section id="team"><h2>Team</h2></section>',
    );

    const HOME_FRAGMENT = ABOUT_FRAGMENT.replaceAll('About', 'Home')
      .replace('data-olo-name="about"', 'data-olo-name="home"')
      .replace('<p>Home body</p>', '<p>Home body</p><section id="intro"><h2>Intro</h2></section>');

    /** @param {string} [outletAttrs] */
    const shellHtml = (outletAttrs = '') => `
      <div data-olo-component="shell" data-olo-name="shell">
        <nav>
          <a id="to-about" href="/about" data-olo-route="/about">About</a>
          <a id="to-about-top" href="/about#top" data-olo-route="/about#top">About</a>
          <a id="to-team" href="/about#team" data-olo-route="/about#team">Team</a>
          <a id="to-intro" href="/#intro" data-olo-route="/#intro">Intro</a>
        </nav>
        <main data-olo-component="router-outlet" data-olo-name="outlet" data-olo-properties-focus-selector="h1" ${outletAttrs}>
          <article data-olo-component="page" data-olo-name="home">
            <h1>Home</h1>
            <section id="intro"><h2>Intro</h2></section>
          </article>
        </main>
      </div>
    `;

    /** @param {string} id */
    const click = (id) => /** @type {HTMLElement} */ (document.getElementById(id)).click();

    const waitForAbout = () =>
      vi.waitFor(() => {
        expect(document.querySelector('main article[data-olo-name="about"]')).not.toBeNull();
      });

    /** @type {ReturnType<typeof vi.fn>} */
    let scrollIntoView;
    /** @type {ReturnType<typeof vi.spyOn>} */
    let scrollTo;

    beforeEach(() => {
      window.history.replaceState(null, '', '/');
      vi.spyOn(globalThis, 'fetch').mockImplementation(
        async (url) =>
          new Response(String(url).includes('home') ? HOME_FRAGMENT : TEAM_FRAGMENT, {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          }),
      );
      scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = /** @type {any} */ (scrollIntoView);
    });

    it('takes over scroll restoration and scrolls to the top after a swap by default', async () => {
      const { shell } = await mountFixture(shellHtml());
      expect(window.history.scrollRestoration).toBe('manual');

      click('to-about');
      await waitForAbout();

      expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' });
      expect(document.activeElement?.tagName).toBe('H1');

      shell?.destroy();
      expect(window.history.scrollRestoration).toBe('auto');
    });

    it('keeps the scroll position when the outlet scroll option is none, but still follows anchors', async () => {
      const { shell } = await mountFixture(shellHtml('data-olo-properties-scroll="none"'));

      click('to-about');
      await waitForAbout();
      expect(scrollTo).not.toHaveBeenCalled();
      expect(document.activeElement?.tagName).toBe('H1');

      click('to-intro');
      await vi.waitFor(() => {
        expect(document.querySelector('main article[data-olo-name="home"]')).not.toBeNull();
      });
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(document.getElementById('intro'));
      expect(document.activeElement).toBe(document.getElementById('intro'));
      expect(scrollTo).not.toHaveBeenCalled();

      shell?.destroy();
    });

    it('scrolls to the top when the hash has no matching element (e.g. #top)', async () => {
      const { shell } = await mountFixture(shellHtml('data-olo-properties-scroll="none"'));

      click('to-about-top');
      await waitForAbout();

      expect(scrollIntoView).not.toHaveBeenCalled();
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' });
      expect(document.activeElement?.tagName).toBe('H1');

      shell?.destroy();
    });

    it('scrolls to and focuses the hash target in the new page instead of the h1', async () => {
      const { shell } = await mountFixture(shellHtml());

      click('to-team');
      await waitForAbout();

      const team = /** @type {HTMLElement} */ (document.getElementById('team'));
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.contexts[0]).toBe(team);
      expect(document.activeElement).toBe(team);
      expect(team.getAttribute('tabindex')).toBe('-1');
      expect(scrollTo).not.toHaveBeenCalled();

      shell?.destroy();
    });

    it('scrolls to a hash target on the current page without fetching', async () => {
      const { shell } = await mountFixture(shellHtml());

      click('to-intro');

      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('intro'));
      expect(document.activeElement).toBe(document.getElementById('intro'));

      shell?.destroy();
    });

    it('restores the saved scroll position on back/forward navigation', async () => {
      const { shell } = await mountFixture(shellHtml());

      click('to-about');
      await waitForAbout();
      scrollTo.mockClear();

      window.history.replaceState({ oloScrollY: 640 }, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));

      await vi.waitFor(() => {
        expect(document.querySelector('main article[data-olo-name="home"]')).not.toBeNull();
      });
      expect(scrollTo).toHaveBeenCalledWith({ top: 640, left: 0, behavior: 'instant' });

      shell?.destroy();
    });
  });
});
