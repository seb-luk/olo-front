# Component & ComponentBuilder

The `Component` class is the central orchestrator in `olo-front`. It brings together `State`, `Elements`, `Events`, and `Router` under a unified, declarative lifecycle.

---

## 1. Anatomy of a Component

A component extends `Component` and passes its initial state and options to `super()` (companion dependencies like `Elements`, `State`, and `Events` are auto-wired by default via `Module.dependencies`):

```javascript
import { Component } from 'olo-front';

export class UserCard extends Component {
  constructor(rootElement, initialUser = {}) {
    super(
      // 1. Initial State Configuration
      {
        name: `user-${initialUser.id || 'anonymous'}`,
        component: 'user-card',
        content: {
          name: initialUser.name ?? 'Guest',
          bio: initialUser.bio ?? '',
        },
        properties: {
          isAdmin: Boolean(initialUser.isAdmin),
        },
        mode: ['ACTIVE'],
      },
      // 2. Component Options
      {
        rootElement,
      }
      // 3. Dependencies are optional — default dependencies are auto-wired via Module.dependencies!
    );
  }

  // Lifecycle Hook: Executed when the component is ready and attached
  async onReady() {
    // Scoped ID helper for accessibility attributes
    const inputId = this.id('input'); // e.g. "user-12-input"

    // Add event listener with automatic cleanup on destroy
    this.on('editBtn', 'click', () => {
      this.state.setMode(['EDITING']);
    });
  }

  // Lifecycle Hook: Invoked when active view/template switches
  async onViewChange({ view, previousView, rootElement }) {
    console.log(`Switched view from ${previousView} to ${view}`);
  }

  // Cleanup hook
  onDestroy() {
    console.log(`Component ${this.name} destroyed`);
  }
}
```

### Defaults for Every Instance: `static defaults`

Components hydrated from pre-rendered markup are usually created without a state object (only the root element is known). Declare the state every instance needs as `static defaults` instead of overriding the constructor:

```javascript
export class Disclosure extends Component {
  static defaults = {
    properties: { open: false },
    mode: ['closed', 'open'], // one mode set; starts on 'closed'
  };
}
```

`Component` deep-copies the defaults into each instance's state. Values from the constructor argument or the root element's data attributes take precedence. Never put `name` in defaults: names come from `data-olo-name` or are generated per instance.

The initial mode is written to `data-olo-mode` as soon as the root element is bound, before `onInit()`, so there is no need to call `setMode` just to initialise it.

---

## 2. Built-in Instance Properties & Event Helpers

Inside your component methods, you have access to:

| Property / Method | Type | Description |
| :--- | :--- | :--- |
| `this.name` | `string` | Unique instance name (`data-olo-name`) |
| `this.component` | `string` | Component type identifier (`data-olo-component`) |
| `this.rootElement` | `HTMLElement` | Root element in the DOM for this component |
| `this.state` | `StateModule` | Reactive state node managing content, properties, and modes |
| `this.elements` | `ElementsModule` | Scoped DOM querying, element replacement, and templating |
| `this.events` | `EventsModule` | Lifecycle-aware event listener manager |
| `this.on(target, event, fn)` | `Function` | Convenience shorthand for `this.events.listen` with auto-teardown |
| `this.off(target, event, fn)` | `Function` | Convenience shorthand for `this.events.unlisten` |
| `this.router` | `RouterModule` | Local router instance (if configured) |
| `this.ready` | `Promise<Component>` | Resolves when `onReady` completes |

### Instance-Scoped IDs: `this.id(suffix)`

To link `<label for="...">` and `<input id="...">` or ARIA attributes without causing clashes across multiple component instances, use `this.id(suffix)`:

```javascript
const checkboxId = this.id('terms-toggle'); // => "user-anonymous-terms-toggle"
```

---

## 3. Lifecycle Hooks

`Component` provides asynchronous lifecycle hooks that you can override:

```mermaid
sequenceDiagram
    participant App as Browser / App
    participant C as Component
    participant DOM as Light DOM

    App->>C: new Component(state, options, deps)
    C->>C: onInit()
    App->>C: mount()
    C->>DOM: Mount view & compile children
    C->>C: onReady()
    Note over C: Active & Reactive
    App->>C: setView('compact')
    C->>C: onViewChange({ view, previousView })
    App->>C: destroy()
    C->>C: onDestroy()
    C->>DOM: Events.stopAll() & remove rootElement
```

- **`onInit()`**: Called immediately after state, elements, and event wrappers are established.
- **`onReady()`**: Called after `mount()` has completed and child components have been initialized.
- **`onViewChange({ view, previousView, rootElement })`**: Fired after switching view templates via `setView()`.
- **`onAddChild(child)` / `onRemoveChild(child)`**: Fired when child components are dynamically added or removed.
- **`onError(error, context)`**: Centralized error boundary hook for rendering or view-compilation failures.
- **`onDestroy()`**: Called right before listeners are aborted, child states detached, and the root element removed.

---

## 4. Multi-View Switching: `setView(name)`

Components can alternate between different `<template>` representations (e.g. `card`, `table-row`, `full-detail`):

```javascript
// Switches the component's rendered HTML to the 'editing' template
await userCard.setView('editing');
```

When switching views:

1. `olo-front` clones the new template via `Elements`.
2. Re-binds child states and syncs `content` and `properties` to the new markup.
3. Automatically tears down previous event listeners via `Events.stopAll()`.
4. Triggers `onViewChange`.

---

## 5. Dynamic Loading with `ComponentBuilder`

`ComponentBuilder` manages asynchronous registration, dynamic template fetching, and lazy-loading of components:

```javascript
import { ComponentBuilder } from 'olo-front';

const builder = new ComponentBuilder({
  components: {
    'todo-item': () => import('./components/todo-item.js'),
    'modal-dialog': () => import('./components/modal-dialog.js'),
  },
  fetchTemplate: async (component, view) => {
    const res = await fetch(`/templates/${component}.${view}.html`);
    return res.text();
  },
});

// Mount all components found in document body
await builder.build(document.body);
```

### Exponential Backoff & Retry

Network requests in `ComponentBuilder` include built-in exponential backoff retries, ensuring resilient hydration in slow or flaky network conditions. A component's class and template file are each loaded once: every other place that needs the component shares that load and its result, even if it finally failed.

### Template Files

A component's template file (`<component>/<component>.component.html`) is requested only when a view is needed that isn't available locally: for a static placeholder, a component built from a template, or `setView()`. Components already rendered in a page or route fragment are hydrated in place and don't request it, so the styles they need must be part of the page.
