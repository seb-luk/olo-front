/**
 * @fileoverview Standalone RouterOutlet component that swaps HTML fragments in place on route changes.
 * Composes Component, Router, and ComponentBuilder without coupling core modules to outlet behavior.
 * @module routerOutlet
 */

// @ts-check

import { Component } from './component.js';
import { ROUTER_STATE_NAME } from './constants.js';

/**
 * @import {
 *   ModuleDependencies,
 *   RouteScroll,
 *   RouterOutletOptions,
 *   StateConfig,
 *   StateModule,
 *   URLSegments,
 * } from './modules.d.ts';
 */

/**
 * Declarative route outlet component.
 *
 * Hydrates pre-rendered static content on cold load without re-fetching,
 * atomically loads and mounts route fragments on subsequent navigations,
 * optionally restores keyboard focus via `focusSelector`, and degrades
 * gracefully to native browser navigation if a fragment cannot be fetched.
 *
 * Manages scroll position after each navigation: a link whose URL has a hash
 * scrolls to and focuses that anchor; any other link follows the outlet's `scroll`
 * option (`top` by default, or `none`); back/forward restores the saved position.
 */
export class RouterOutlet extends Component {
  /** @type {string | undefined} */
  #currentRoute;

  /** @type {(() => void) | undefined} */
  #unsubscribeRoute;

  /** @type {number} */
  #swapToken = 0;

  /**
   * @param {StateModule | StateConfig | string} [state]
   * @param {RouterOutletOptions} [options]
   * @param {ModuleDependencies} [dependencies]
   */
  constructor(state, options = {}, dependencies = {}) {
    const resolvedState =
      typeof state === 'object' && state !== null && 'setComponent' in state
        ? state
        : {
            ...(typeof state === 'object' && state !== null ? state : {}),
            component: (typeof state === 'object' && state !== null ? state.component : undefined) ?? 'router-outlet',
            children: (typeof state === 'object' && state !== null ? state.children : undefined) ?? [],
          };

    super(/** @type {any} */ (resolvedState), options, dependencies);
  }

  /**
   * Resolves the optional focus target selector from options, state properties, or dataset.
   * @returns {string | undefined}
   */
  #getFocusSelector() {
    const props = /** @type {Record<string, unknown> | undefined} */ (this.state?.properties);
    const value =
      /** @type {RouterOutletOptions} */ (this.options)?.focusSelector ??
      props?.focusSelector ??
      props?.focusselector ??
      this.rootElement?.dataset?.oloFocusSelector ??
      this.rootElement?.dataset?.oloPropertiesFocusSelector;
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }

  /**
   * Resolves whether failed fragment fetches should fall back to native navigation.
   * @returns {boolean}
   */
  #shouldFallbackToNative() {
    const props = /** @type {Record<string, unknown> | undefined} */ (this.state?.properties);
    const datasetFallback =
      this.rootElement?.dataset?.oloFallbackToNative ?? this.rootElement?.dataset?.oloPropertiesFallbackToNative;
    const value =
      /** @type {RouterOutletOptions} */ (this.options)?.fallbackToNative ??
      props?.fallbackToNative ??
      props?.fallbacktonative ??
      (datasetFallback !== undefined ? datasetFallback !== 'false' : undefined);
    return value === undefined ? true : Boolean(value);
  }

  /**
   * Resolves the outlet's scroll behaviour from options, state properties, or dataset. Defaults to `'top'`.
   * @returns {RouteScroll}
   */
  #getDefaultScroll() {
    const props = /** @type {Record<string, unknown> | undefined} */ (this.state?.properties);
    const value =
      /** @type {RouterOutletOptions} */ (this.options)?.scroll ??
      props?.scroll ??
      this.rootElement?.dataset?.oloScroll ??
      this.rootElement?.dataset?.oloPropertiesScroll;
    return value === 'none' ? 'none' : 'top';
  }

  /**
   * Resolves the component name used to instantiate loaded route fragments.
   * @returns {string}
   */
  #getPageComponentName() {
    const props = /** @type {Record<string, unknown> | undefined} */ (this.state?.properties);
    const value =
      /** @type {RouterOutletOptions} */ (this.options)?.pageComponent ??
      props?.pageComponent ??
      props?.pagecomponent ??
      this.rootElement?.dataset?.oloPageComponent ??
      this.rootElement?.dataset?.oloPropertiesPageComponent;
    return typeof value === 'string' && value.length > 0 ? value : 'page';
  }

  /** @override */
  onReady() {
    const locationState = this.state?.getState?.(ROUTER_STATE_NAME);
    this.#currentRoute = /** @type {string | undefined} */ (
      this.router?.stateProperties?.route ?? locationState?.properties?.route
    );

    // The outlet restores scroll positions itself; hand control back to the browser
    // while the page is unloaded so cross-document back/forward keeps native restoration.
    const meta = this.router?.meta;
    meta?.setScrollRestoration?.('manual');
    this.events?.listen?.({
      target: window,
      event: 'pagehide',
      callback: () => {
        meta?.saveScrollPosition?.();
        meta?.setScrollRestoration?.('auto');
      },
    });
    this.events?.listen?.({
      target: window,
      event: 'pageshow',
      callback: () => meta?.setScrollRestoration?.('manual'),
    });

    if (this.router?.onChange) {
      this.#unsubscribeRoute = this.router.onChange((next) => {
        this.#handleRouteUpdate(next);
      });
    } else if (locationState?.addEffect) {
      /** @type {(props: any) => void} */
      const effect = (props) => {
        this.#handleRouteUpdate(/** @type {URLSegments} */ (props ?? {}));
      };
      locationState.addEffect('properties', effect);
      this.#unsubscribeRoute = () => {
        locationState.removeEffect?.('properties', effect);
      };
    }
  }

  /**
   * @param {URLSegments} next
   */
  #handleRouteUpdate(next) {
    const nextRoute = next?.route;
    const nextPathname = String(next?.pathname ?? '/');

    if (!nextRoute) {
      return;
    }

    if (nextRoute === this.#currentRoute) {
      // Same page (e.g. hash or search change): nothing to swap, only scroll.
      if (this.rootElement instanceof HTMLElement) {
        this.#applyScroll(next, this.rootElement);
      }
      return;
    }

    void this.#swapRoute(nextRoute, nextPathname, next);
  }

  /**
   * Atomically loads and mounts the next route fragment before tearing down the previous child.
   * @param {string} nextRoute
   * @param {string} nextPathname
   * @param {URLSegments} next - Router state of the navigation, carrying its scroll intent.
   */
  async #swapRoute(nextRoute, nextPathname, next) {
    const swapId = ++this.#swapToken;
    const slot = this.rootElement;
    const builder = this.dependencies?.componentBuilder;

    if (!(slot instanceof HTMLElement) || !builder) {
      if (this.#shouldFallbackToNative()) {
        window.location.assign(nextPathname);
      }
      return;
    }

    const fragment = await builder.loadContent?.(nextRoute, this.state);
    if (swapId !== this.#swapToken) {
      return;
    }

    if (!(fragment instanceof HTMLElement)) {
      if (this.#shouldFallbackToNative()) {
        window.location.assign(nextPathname);
      }
      return;
    }

    const previousRoute = this.#currentRoute;
    const pageComponentName = this.#getPageComponentName();
    const pageComponent = await builder.buildFromContent?.(
      nextRoute,
      /** @type {any} */ ({ name: nextRoute, component: pageComponentName, children: [] }),
      { ...this.options, parentState: this.state, rootElement: fragment },
      this.dependencies,
    );

    if (swapId !== this.#swapToken) {
      pageComponent?.destroy?.();
      return;
    }

    if (previousRoute && previousRoute !== nextRoute) {
      this.state?.children?.remove?.({ name: previousRoute });
    }

    slot.replaceChildren(fragment);
    await pageComponent?.mount?.();

    this.#currentRoute = nextRoute;
    if (!this.#applyScroll(next, fragment)) {
      this.#restoreFocus(fragment);
    }
  }

  /**
   * Restores the saved position on back/forward; otherwise scrolls to (and focuses)
   * the hash target when the URL has one, or applies the outlet's `scroll` option.
   * A hash without a matching element scrolls to the top, like the browser does.
   * @param {URLSegments} next
   * @param {HTMLElement} root - Element the anchor target must be inside.
   * @returns {boolean} Whether focus was moved to an anchor target.
   */
  #applyScroll(next, root) {
    const meta = this.router?.meta;
    const hash = next?.hash ?? '';

    if (next?.scroll === 'restore') {
      meta?.scrollToPosition?.(next?.scrollY ?? 0);
      return false;
    }

    if (hash.length > 1) {
      const target = this.#findAnchorTarget(hash, root);
      if (target) {
        if (!target.hasAttribute('tabindex')) {
          target.setAttribute('tabindex', '-1');
        }
        target.focus({ preventScroll: true });
        target.scrollIntoView();
        return true;
      }
    } else if (this.#getDefaultScroll() === 'none') {
      return false;
    }

    meta?.scrollToPosition?.(0);
    return false;
  }

  /**
   * Finds the element whose `id` matches the URL hash inside `root`.
   * @param {string} hash - URL hash including the leading `#`.
   * @param {HTMLElement} root
   * @returns {HTMLElement | undefined}
   */
  #findAnchorTarget(hash, root) {
    let id = '';
    try {
      id = decodeURIComponent(hash.replace(/^#/, ''));
    } catch {
      return undefined;
    }
    if (!id) {
      return undefined;
    }
    const target = root.ownerDocument?.getElementById(id);
    return target instanceof HTMLElement && root.contains(target) ? target : undefined;
  }

  /**
   * Moves focus to the configured `focusSelector` element inside the swapped fragment, if set.
   * @param {HTMLElement} root
   */
  #restoreFocus(root) {
    const selector = this.#getFocusSelector();
    if (!selector) {
      return;
    }

    const target = root.querySelector(selector);
    if (target instanceof HTMLElement) {
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1');
      }
      target.focus({ preventScroll: true });
    }
  }

  /** @override */
  destroy() {
    this.router?.meta?.setScrollRestoration?.('auto');
    this.#unsubscribeRoute?.();
    this.#unsubscribeRoute = undefined;
    super.destroy();
  }
}

export default RouterOutlet;
