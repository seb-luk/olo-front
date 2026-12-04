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
            component:
              (typeof state === 'object' && state !== null ? state.component : undefined) ??
              'router-outlet',
            children:
              (typeof state === 'object' && state !== null ? state.children : undefined) ?? [],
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
      this.rootElement?.dataset?.oloFallbackToNative ??
      this.rootElement?.dataset?.oloPropertiesFallbackToNative;
    const value =
      /** @type {RouterOutletOptions} */ (this.options)?.fallbackToNative ??
      props?.fallbackToNative ??
      props?.fallbacktonative ??
      (datasetFallback !== undefined ? datasetFallback !== 'false' : undefined);
    return value === undefined ? true : Boolean(value);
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

    if (!nextRoute || nextRoute === this.#currentRoute) {
      return;
    }

    void this.#swapRoute(nextRoute, nextPathname);
  }

  /**
   * Atomically loads and mounts the next route fragment before tearing down the previous child.
   * @param {string} nextRoute
   * @param {string} nextPathname
   */
  async #swapRoute(nextRoute, nextPathname) {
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
    this.#restoreFocus(fragment);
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
      target.focus();
    }
  }

  /** @override */
  destroy() {
    this.#unsubscribeRoute?.();
    this.#unsubscribeRoute = undefined;
    super.destroy();
  }
}

export default RouterOutlet;
