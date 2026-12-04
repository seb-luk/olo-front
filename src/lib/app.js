/**
 * @fileoverview Lightweight bootstrap factory (`createApp`) wiring default olo-front dependencies,
 * ComponentBuilder, and root hydration while remaining decoupled from optional components.
 * @module app
 */

// @ts-check

import { Component } from './component.js';
import { ComponentBuilder } from './component-builder.js';
import { COMPONENT_NAME_FALLBACK } from './constants.js';
import { Module } from './module.js';
import { State } from './state.js';

/**
 * @import {
 *   ComponentAssets,
 *   ComponentModule,
 *   CreateAppOptions,
 *   ModuleDependencies,
 *   OloApp,
 * } from './modules.d.ts';
 */

/**
 * Bootstraps an `olo-front` application with sensible defaults while preserving full DI override support.
 *
 * @param {CreateAppOptions} [options]
 * @returns {OloApp}
 */
export function createApp(options = {}) {
  const {
    components = [],
    routes,
    rootSelector = '[data-olo-component]',
    rootComponent,
    rootName,
    contentRootFolder,
    componentRootFolder,
    dependencies: customDependencies = {},
    autoMount = true,
  } = options;

  /** @type {ModuleDependencies} */
  const dependencies = {
    ...Module.dependencies,
    ...customDependencies,
  };

  const hasFallback = components.some((entry) =>
    typeof entry === 'string'
      ? entry === COMPONENT_NAME_FALLBACK
      : entry?.component === COMPONENT_NAME_FALLBACK,
  );

  /** @type {(ComponentAssets | string)[]} */
  const resolvedComponents = hasFallback
    ? [...components]
    : [{ component: COMPONENT_NAME_FALLBACK, class: dependencies.Component ?? Component }, ...components];

  const BuilderCtor = dependencies.ComponentBuilder ?? ComponentBuilder;
  const builderOptions = /** @type {any} */ ({
    ...(contentRootFolder !== undefined ? { contentRootFolder } : {}),
    ...(componentRootFolder !== undefined ? { componentRootFolder } : {}),
    ...(routes !== undefined ? { routes } : {}),
  });

  const componentBuilder = new BuilderCtor(resolvedComponents, builderOptions, dependencies);
  dependencies.componentBuilder = componentBuilder;

  /**
   * Hydrates the root component in place.
   * @returns {Promise<ComponentModule | undefined>}
   */
  async function mount() {
    const rootElement =
      typeof HTMLElement !== 'undefined' && rootSelector instanceof HTMLElement
        ? rootSelector
        : typeof document !== 'undefined' && typeof rootSelector === 'string'
          ? document.querySelector(rootSelector)
          : null;

    if (!(rootElement instanceof HTMLElement)) {
      return undefined;
    }

    const resolvedComponent =
      rootComponent ?? rootElement.dataset.oloComponent ?? COMPONENT_NAME_FALLBACK;
    const resolvedName = rootName ?? rootElement.dataset.oloName ?? resolvedComponent;
    const StateCtor = dependencies.State ?? State;
    const rootState = new StateCtor(
      { name: resolvedName, component: resolvedComponent, children: [] },
      {},
      dependencies,
    );

    return componentBuilder.buildFromContent?.(
      resolvedName,
      rootState,
      /** @type {any} */ ({
        rootElement,
        ...(routes !== undefined ? { routes } : {}),
      }),
      dependencies,
    );
  }

  if (autoMount && typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => void mount(), { once: true });
    } else {
      void mount();
    }
  }

  return {
    componentBuilder,
    dependencies,
    mount,
  };
}
