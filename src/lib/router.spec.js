import 'urlpattern-polyfill';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Elements } from './elements.js';
import { Events } from './events.js';
import { Meta } from './meta.js';
import { Router } from './router.js';
import { State } from './state.js';
import { View } from './view.js';

describe('Router', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should initialize router with state, meta, and events', () => {
    const scope = document.createElement('div');
    const router = new Router({ scope }, { Meta, Events, State, Elements, View });

    expect(router.meta).toBeDefined();
    expect(router.events).toBeDefined();
    expect(router.scope).toBe(scope);
    expect(router.stateProperties).toBeDefined();
  });

  it('should handle stateProperties getter and setter', () => {
    const router = new Router({}, { Meta, Events, State });
    const pushStateSpy = vi.spyOn(window.history, 'pushState');

    router.stateProperties = { pathname: '/test' };
    expect(router.stateProperties.pathname).toBe('/test');

    // PropertiesUrlEffect should trigger meta to update URL
    expect(pushStateSpy).toHaveBeenCalled();
  });

  it('should update scope and add link listeners', () => {
    const router = new Router({}, { Meta, Events, State, View, Elements });
    const scope = document.createElement('div');
    const link = document.createElement('a');
    link.dataset.oloRoute = '/foo';
    scope.appendChild(link);

    document.body.appendChild(scope);

    router.scope = scope; // trigger setter

    const setStateSpy = vi.spyOn(router, 'setState');
    link.click();

    expect(setStateSpy).toHaveBeenCalled();
    const callArg = setStateSpy.mock.calls[0][0];
    expect(callArg?.pathname).toBe('/foo');

    document.body.removeChild(scope);
  });

  it('should not intercept external links', () => {
    const router = new Router({}, { Meta, Events, State, View, Elements });
    const scope = document.createElement('div');
    const link = document.createElement('a');
    link.dataset.oloRoute = 'https://google.com';
    scope.appendChild(link);
    document.body.appendChild(scope);

    router.scope = scope;
    const setStateSpy = vi.spyOn(router, 'setState');

    const clickEvent = new Event('click', { cancelable: true });
    link.dispatchEvent(clickEvent);

    expect(setStateSpy).not.toHaveBeenCalled();
    expect(clickEvent.defaultPrevented).toBe(false); // External navigation allowed

    document.body.removeChild(scope);
  });

  it('should handle unparseable route gracefully', () => {
    const router = new Router({}, { Meta, Events, State, View, Elements });
    const scope = document.createElement('div');
    const link = document.createElement('a');
    link.dataset.oloRoute = 'http://:80';
    scope.appendChild(link);
    document.body.appendChild(scope);

    router.scope = scope;
    const clickEvent = new Event('click', { cancelable: true });
    link.dispatchEvent(clickEvent);

    document.body.removeChild(scope);
  });

  it('should unLink and stop all events', () => {
    const router = new Router({}, { Meta, Events, State });
    const stopAllSpy = vi.spyOn(/** @type {Events} */ (router.events), 'stopAll');
    router.unLink();
    expect(stopAllSpy).toHaveBeenCalled();
  });

  it('should listen to popstate on window', () => {
    const router = new Router({}, { Meta, Events, State });
    const setStateSpy = vi.spyOn(router, 'setState');

    window.dispatchEvent(new Event('popstate'));
    expect(setStateSpy).toHaveBeenCalled();
  });

  it('should handle ContentMetaEffect and PropertiesUrlEffect via manual trigger', () => {
    /** @type {any} */
    let mockStateInstance;
    class MockState {
      constructor() {
        this.addEffect = vi.fn((key, effect) => {
          if (key === 'content') this.contentEffect = effect;
          if (key === 'properties') this.propertiesEffect = effect;
        });
        mockStateInstance = this;
      }
    }

    const router = new Router({}, { Meta, Events, State: /** @type {any} */ (MockState) });
    const metaSpy = vi.spyOn(/** @type {Meta} */ (router.meta), 'updateMetaData');
    const updateUrlSpy = vi.spyOn(/** @type {Meta} */ (router.meta), 'updateCurrentURL');

    mockStateInstance.contentEffect({ title: 'New Title' }, { currentModule: router });
    expect(metaSpy).toHaveBeenCalledWith({ title: 'New Title' });

    mockStateInstance.propertiesEffect({ pathname: '/path' }, { currentModule: router });
    expect(updateUrlSpy).toHaveBeenCalledWith({ pathname: '/path' });
  });

  describe('URLPattern & Route Matching', () => {
    it('should extract single and multiple dynamic parameters from pathname', () => {
      const router = new Router(
        {
          routes: [
            { pattern: '/users/:id', name: 'user-detail' },
            { pattern: '/posts/:category/:slug', name: 'post-detail' },
          ],
        },
        { Meta, Events, State },
      );

      router.setState({ pathname: '/users/42' });
      expect(router.stateProperties.params).toEqual({ id: '42' });
      expect(router.stateProperties.route).toBe('user-detail');
      expect(router.stateProperties.matchedRoute?.name).toBe('user-detail');

      router.setState({ pathname: '/posts/tech/modern-web' });
      expect(router.stateProperties.params).toEqual({ category: 'tech', slug: 'modern-web' });
      expect(router.stateProperties.route).toBe('post-detail');
    });

    // LEVEL 1: Native URLPattern regex constraints
    it('Level 1: should resolve collisions between /:order/:id and /:user/:id using regex constraints', () => {
      const router = new Router(
        {
          routes: [
            { pattern: '/:order(orders?)/:id(\\d+)', name: 'orders' },
            { pattern: '/:user(users?)/:id([a-z]+)', name: 'users' },
          ],
        },
        { Meta, Events, State },
      );

      const orderMatch = router.match('/orders/123');
      expect(orderMatch).not.toBeNull();
      expect(orderMatch?.route.name).toBe('orders');
      expect(orderMatch?.params).toEqual({ order: 'orders', id: '123' });

      const userMatch = router.match('/users/alice');
      expect(userMatch).not.toBeNull();
      expect(userMatch?.route.name).toBe('users');
      expect(userMatch?.params).toEqual({ user: 'users', id: 'alice' });
    });

    // LEVEL 2: Registration order (First-Match Wins)
    it('Level 2: should prioritize routes based strictly on registration order (first-match wins)', () => {
      // Scenario A: Static route registered before dynamic route -> static route matches
      const routerWithStaticFirst = new Router(
        {
          routes: [
            { pattern: '/users/new', name: 'user-new' },
            { pattern: '/users/:id', name: 'user-detail' },
          ],
        },
        { Meta, Events, State },
      );

      const matchA = routerWithStaticFirst.match('/users/new');
      expect(matchA?.route.name).toBe('user-new');

      // Scenario B: If dynamic route is registered first, it matches first (pure first-match without magic scoring)
      const routerWithDynamicFirst = new Router(
        {
          routes: [
            { pattern: '/users/:id', name: 'user-detail' },
            { pattern: '/users/new', name: 'user-new' },
          ],
        },
        { Meta, Events, State },
      );

      const matchB = routerWithDynamicFirst.match('/users/new');
      expect(matchB?.route.name).toBe('user-detail');
      expect(matchB?.params).toEqual({ id: 'new' });
    });

    // LEVEL 3: Runtime canMatch guard predicate
    it('Level 3: should resolve collisions using canMatch guard predicate', () => {
      const router = new Router(
        {
          routes: [
            {
              pattern: '/:section/:id',
              name: 'order-route',
              canMatch: (params) => ['order', 'checkout'].includes(params.section ?? ''),
            },
            {
              pattern: '/:section/:id',
              name: 'user-route',
            },
          ],
        },
        { Meta, Events, State },
      );

      const checkoutMatch = router.match('/checkout/500');
      expect(checkoutMatch?.route.name).toBe('order-route');

      const profileMatch = router.match('/profile/500');
      expect(profileMatch?.route.name).toBe('user-route');
    });

    it('should support adding and removing routes dynamically', () => {
      const router = new Router({}, { Meta, Events, State });
      expect(router.routes).toHaveLength(0);

      router.addRoute({ pattern: '/docs/:page', name: 'docs' });
      expect(router.routes).toHaveLength(1);

      const matchBefore = router.match('/docs/getting-started');
      expect(matchBefore?.params.page).toBe('getting-started');

      const removed = router.removeRoute('docs');
      expect(removed).toBe(true);
      expect(router.routes).toHaveLength(0);

      const matchAfter = router.match('/docs/getting-started');
      expect(matchAfter).toBeNull();
    });

    it('should match URLs without mutating state via match()', () => {
      const router = new Router(
        {
          routes: [{ pattern: '/test/:val', name: 'test-route' }],
        },
        { Meta, Events, State },
      );

      const result = router.match('/test/hello');
      expect(result?.params.val).toBe('hello');
      expect(router.stateProperties.params).toEqual({});
    });

    it('should handle routes without matches gracefully', () => {
      const router = new Router(
        {
          routes: [{ pattern: '/known', name: 'known' }],
        },
        { Meta, Events, State },
      );

      router.setState({ pathname: '/unknown' });
      expect(router.stateProperties.params).toEqual({});
      expect(router.stateProperties.route).toBeUndefined();
      expect(router.stateProperties.matchedRoute).toBeUndefined();
    });

    it('should support injecting URLPattern via dependencies.polyfills', () => {
      const mockExec = vi.fn().mockReturnValue({ pathname: { groups: { id: 'mocked-id' } } });
      class MockURLPattern {
        exec = mockExec;
      }

      const router = new Router(
        {
          routes: [{ pattern: '/mock/:id', name: 'mock' }],
        },
        {
          Meta,
          Events,
          State,
          polyfills: {
            URLPattern: MockURLPattern,
          },
        },
      );

      const match = router.match('/mock/123');
      expect(mockExec).toHaveBeenCalled();
      expect(match?.params.id).toBe('mocked-id');
    });

    it('should normalize trailing slashes by default and respect strictTrailingSlash', () => {
      const relaxedRouter = new Router({ routes: [{ pattern: '/about', name: 'about' }] }, { Meta, Events, State });

      expect(relaxedRouter.match('/about')?.route.name).toBe('about');
      expect(relaxedRouter.match('/about/')?.route.name).toBe('about');

      const strictRouter = new Router(
        { routes: [{ pattern: '/about', name: 'about' }], strictTrailingSlash: true },
        { Meta, Events, State },
      );

      expect(strictRouter.match('/about')?.route.name).toBe('about');
      expect(strictRouter.match('/about/')).toBeNull();
    });

    it('should sync aria-current="page" on managed route links on init and navigation', () => {
      document.body.innerHTML = `
        <nav>
          <a href="/" data-olo-route="/">Home</a>
          <a href="/about/" data-olo-route="/about/">About</a>
          <a href="https://example.com" data-olo-route="https://example.com">External</a>
        </nav>
      `;
      const nav = /** @type {HTMLElement} */ (document.querySelector('nav'));
      const homeLink = document.querySelector('a[href="/"]');
      const aboutLink = document.querySelector('a[href="/about/"]');
      const extLink = document.querySelector('a[href="https://example.com"]');

      window.history.replaceState(null, '', '/');
      const router = new Router(
        {
          scope: nav,
          routes: [
            { pattern: '/', name: 'home' },
            { pattern: '/about', name: 'about' },
          ],
        },
        { Meta, Events, State },
      );

      expect(homeLink?.getAttribute('aria-current')).toBe('page');
      expect(aboutLink?.getAttribute('aria-current')).toBeNull();
      expect(extLink?.getAttribute('aria-current')).toBeNull();

      router.navigate('/about');

      expect(homeLink?.getAttribute('aria-current')).toBeNull();
      expect(aboutLink?.getAttribute('aria-current')).toBe('page');
      expect(router.stateProperties.route).toBe('about');

      router.unLink();
    });

    it('should set aria-current="true" on links whose data-olo-route-match URLPattern matches the active pathname', () => {
      document.body.innerHTML = `
        <nav>
          <a href="/" data-olo-route="/" data-olo-route-match="/cases/* /work/:slug">Cases</a>
          <a href="/about" data-olo-route="/about">About</a>
        </nav>
      `;
      const nav = /** @type {HTMLElement} */ (document.querySelector('nav'));
      const casesLink = document.querySelector('a[href="/"]');
      const aboutLink = document.querySelector('a[href="/about"]');

      window.history.replaceState(null, '', '/');
      const router = new Router(
        {
          scope: nav,
          routes: [
            { pattern: '/', name: 'home' },
            { pattern: '/about', name: 'about' },
            { pattern: '/cases/audi', name: 'cases/audi' },
            { pattern: '/work/:slug', name: 'work' },
            { pattern: '/cases-archive', name: 'cases-archive' },
          ],
        },
        { Meta, Events, State },
      );

      expect(casesLink?.getAttribute('aria-current')).toBe('page');

      router.navigate('/cases/audi');
      expect(casesLink?.getAttribute('aria-current')).toBe('true');
      expect(aboutLink?.getAttribute('aria-current')).toBeNull();

      router.navigate('/work/nestle');
      expect(casesLink?.getAttribute('aria-current')).toBe('true');

      // Segment-aware: "/cases-archive" must not match "/cases/*"
      router.navigate('/cases-archive');
      expect(casesLink?.getAttribute('aria-current')).toBeNull();

      router.navigate('/about');
      expect(casesLink?.getAttribute('aria-current')).toBeNull();
      expect(aboutLink?.getAttribute('aria-current')).toBe('page');

      router.unLink();
    });

    it('should fall back to trailing-wildcard prefix matching for data-olo-route-match without URLPattern', () => {
      document.body.innerHTML = `
        <nav>
          <a href="/" data-olo-route="/" data-olo-route-match="/cases/*">Cases</a>
        </nav>
      `;
      const nav = /** @type {HTMLElement} */ (document.querySelector('nav'));
      const casesLink = document.querySelector('a[href="/"]');
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      class UnsupportedURLPattern {
        constructor() {
          throw new Error('unsupported');
        }
      }

      window.history.replaceState(null, '', '/cases/audi');
      const router = new Router(
        {
          scope: nav,
          routes: [
            { pattern: '/', name: 'home' },
            { pattern: '/cases/audi', name: 'cases/audi' },
          ],
        },
        { Meta, Events, State, polyfills: { URLPattern: /** @type {any} */ (UnsupportedURLPattern) } },
      );

      expect(casesLink?.getAttribute('aria-current')).toBe('true');

      router.unLink();
      errorSpy.mockRestore();
    });

    it('should notify onChange subscribers with (next, prev), deduplicate unchanged routes, and clean up on unLink', () => {
      window.history.replaceState(null, '', '/');
      const router = new Router(
        {
          routes: [
            { pattern: '/', name: 'home' },
            { pattern: '/about', name: 'about' },
          ],
        },
        { Meta, Events, State },
      );

      const spy = vi.fn();
      const unsubscribe = router.onChange(spy);

      // Should not fire on initial subscription
      expect(spy).not.toHaveBeenCalled();

      // Navigating to same route with trailing slash should be deduplicated
      router.navigate('/');
      expect(spy).not.toHaveBeenCalled();

      // Navigating to a new route fires with (next, prev)
      router.navigate('/about/');
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0].route).toBe('about');
      expect(spy.mock.calls[0][1].route).toBe('home');

      // Same route again (without trailing slash) is deduplicated
      router.navigate('/about');
      expect(spy).toHaveBeenCalledTimes(1);

      // Unsubscribe stops notifications
      unsubscribe();
      router.navigate('/');
      expect(spy).toHaveBeenCalledTimes(1);

      // unLink cleans up remaining subscribers
      const spy2 = vi.fn();
      router.onChange(spy2);
      router.unLink();
      router.navigate('/about');
      expect(spy2).not.toHaveBeenCalled();
    });
  });
  describe('Scroll intent', () => {
    /** @param {string} html */
    const setup = (html) => {
      window.history.replaceState(null, '', '/');
      const scope = document.createElement('div');
      scope.innerHTML = html;
      document.body.appendChild(scope);
      const router = new Router({ routes: ['/', '/about'] }, { Meta, Events, State, View, Elements });
      router.scope = scope;
      return { router, scope };
    };

    afterEach(() => {
      window.history.replaceState(null, '', '/');
    });

    it('keeps the URL hash of clicked links in state and the address bar', () => {
      const { router, scope } = setup(`
        <a id="plain" data-olo-route="/about">About</a>
        <a id="anchor" data-olo-route="/about#team">Team</a>
      `);

      /** @param {string} id */
      const click = (id) => /** @type {HTMLElement} */ (scope.querySelector(`#${id}`)).click();

      click('plain');
      expect(router.stateProperties.route).toBe('/about');
      expect(router.stateProperties.hash).toBe('');
      expect(router.stateProperties.scroll).toBeUndefined();

      click('anchor');
      expect(router.stateProperties.hash).toBe('#team');
      expect(window.location.hash).toBe('#team');

      router.unLink();
    });

    it('clears a previous restore intent on link clicks and navigate()', () => {
      const { router, scope } = setup('<a id="plain" data-olo-route="/about">About</a>');

      window.history.replaceState({ oloScrollY: 300 }, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
      expect(router.stateProperties.scroll).toBe('restore');

      /** @type {HTMLElement} */ (scope.querySelector('#plain')).click();
      expect(router.stateProperties.scroll).toBeUndefined();
      expect(router.stateProperties.scrollY).toBeUndefined();

      window.dispatchEvent(new PopStateEvent('popstate'));
      router.navigate('/about#team');
      expect(router.stateProperties.hash).toBe('#team');
      expect(router.stateProperties.scroll).toBeUndefined();

      router.unLink();
    });

    it('marks back/forward navigations as restore with the saved scroll position', () => {
      const { router } = setup('');
      window.history.replaceState({ oloScrollY: 300 }, '', '/about');
      window.dispatchEvent(new PopStateEvent('popstate'));

      expect(router.stateProperties.pathname).toBe('/about');
      expect(router.stateProperties.scroll).toBe('restore');
      expect(router.stateProperties.scrollY).toBe(300);
      router.unLink();
    });

    it('notifies onChange when only the hash changes', () => {
      const { router } = setup('');
      const callback = vi.fn();
      router.onChange(callback);

      router.navigate('/about');
      router.navigate('/about#team');
      router.navigate('/about#team');

      expect(callback).toHaveBeenCalledTimes(2);
      router.unLink();
    });
  });
});
