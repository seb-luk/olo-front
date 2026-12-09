// @ts-check

/**
 * @fileoverview Main entry point for olo-front — a lightweight, zero-dependency vanilla JS frontend framework.
 * Exports core modules, state management, DOM utilities, routing, event systems, and constants.
 * @module olo-front
 */

import { createApp } from './lib/app.js';
import { Children } from './lib/children.js';
// Core Modules
import { Component } from './lib/component.js';
import { ComponentBuilder } from './lib/component-builder.js';
// Constants
import {
  COMPONENT_CONTENT_SLOT_VALUE,
  COMPONENT_NAME_FALLBACK,
  COMPONENT_ROOT_ELEMENT_MARK,
  DEFAULT_VIEW,
  PLACEHOLDER_DYNAMIC,
  PLACEHOLDER_STATIC,
  ROUTER_STATE_NAME,
} from './lib/constants.js';
import { Elements } from './lib/elements.js';
// Events
import { Events, OloEvent } from './lib/events.js';
import { Meta } from './lib/meta.js';
import { CurrentViewEffect, Mode } from './lib/mode.js';
import { Module } from './lib/module.js';
// Routing & Meta & Mode
import { Router } from './lib/router.js';
import { RouterOutlet } from './lib/router-outlet.js';
// Reactivity & State
import { ContentDatasetPipe, ContentViewEffect, PropertiesDatasetPipe, State } from './lib/state.js';
// DOM & Templating
import { View } from './lib/view.js';

// Register default framework dependencies on Module
Module.dependencies = {
  Component,
  ComponentBuilder,
  Elements,
  View,
  State,
  Mode,
  Children,
  Events,
  Router,
  Meta,
};

// Core Modules
// DOM & Templating
// Reactivity & State
// Events
// Routing & Meta & Mode
// Constants
export {
  Children,
  COMPONENT_CONTENT_SLOT_VALUE,
  COMPONENT_NAME_FALLBACK,
  COMPONENT_ROOT_ELEMENT_MARK,
  Component,
  ComponentBuilder,
  ContentDatasetPipe,
  ContentViewEffect,
  CurrentViewEffect,
  createApp,
  DEFAULT_VIEW,
  Elements,
  Events,
  Meta,
  Mode,
  Module,
  OloEvent,
  PLACEHOLDER_DYNAMIC,
  PLACEHOLDER_STATIC,
  PropertiesDatasetPipe,
  ROUTER_STATE_NAME,
  Router,
  RouterOutlet,
  State,
  View,
};
