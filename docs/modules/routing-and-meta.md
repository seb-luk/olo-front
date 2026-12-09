# Routing & Meta Management

`olo-front` provides a client-side routing solution built directly on modern browser standards (the standard `URLPattern` API and the HTML5 History API) paired with dynamic document `<head>` management via `Meta`.

---

## 1. The `Router` Module

The `Router` handles URL matching, route parameters, navigation guards (`canMatch`), and automatic interception of internal `<a>` clicks.

```javascript
import { Router, Meta, Events, State } from 'olo-front';

const router = new Router(
  {
    routes: [
      { pattern: '/', name: 'home' },
      { pattern: '/users/:id', name: 'user-detail' },
      {
        pattern: '/admin',
        name: 'admin',
        canMatch: () => authStore.isAuthenticated(), // Navigation guard
      },
    ],
  },
  { Meta, Events, State }
);
```

### Route Pattern Syntax
`Router` uses the web standard `URLPattern` specification:
- Named parameters: `/posts/:category/:slug`
- Wildcards: `/docs/*`
- Optional segments: `/items{/:id}?`
- Trailing slashes are normalized by default (`/about` matches both `/about` and `/about/`). Pass `strictTrailingSlash: true` to require exact trailing-slash matching.

---

## 2. Navigating, Active Links & Subscriptions

### Declarative Links in HTML
Any element with `data-olo-route` inside the router's scope is automatically intercepted if it points to the same origin, and `Router` automatically keeps `aria-current="page"` in sync on matching links:

```html
<!-- Clicks are intercepted; aria-current="page" is toggled automatically -->
<a href="/users/42" data-olo-route="/users/42">View User 42</a>
```

To mark a link as the current *section* for a group of pages, add `data-olo-route-match` with one or more space-separated [`URLPattern`](https://developer.mozilla.org/docs/Web/API/URL_Pattern_API) pathname patterns, the same syntax as route definitions. When the active pathname matches a pattern (and isn't an exact match for the link), the link gets `aria-current="true"`:

```html
<!-- aria-current="page" on "/", aria-current="true" on "/cases/anything.html" and "/work/<slug>" -->
<a href="/" data-olo-route="/" data-olo-route-match="/cases/* /work/:slug">Cases</a>
```

Without a native or injected `URLPattern` (`dependencies.polyfills.URLPattern`), only literal paths and a trailing `*` wildcard (prefix match) are supported.

### Programmatic Navigation & Route Subscriptions
You can navigate imperatively with `router.navigate()` and react to deduplicated route changes with `router.onChange()` (automatically cleaned up on `router.unLink()`):

```javascript
const unsubscribe = router.onChange((next, prev) => {
  console.log(`Navigated from ${prev?.route} to ${next.route}`);
});

router.navigate('/users/99?tab=settings');
```

### Declarative Fragment Swapping with `RouterOutlet`
`RouterOutlet` is a standalone optional component that swaps `.fragment.html` pages inside a slot while hydrating cold-loaded static HTML in place without re-fetching:

```html
<main
  id="main-content"
  data-olo-component="router-outlet"
  data-olo-name="pageSlot"
  data-olo-properties-focus-selector="h1"
>
  <!-- Pre-rendered initial page -->
</main>
```

Register it explicitly with `createApp()` (or `ComponentBuilder`):

```javascript
import { createApp, RouterOutlet } from 'olo-front';

createApp({
  components: [{ component: 'router-outlet', class: RouterOutlet }],
  routes: [
    { pattern: '/', name: 'home' },
    { pattern: '/about', name: 'about' },
  ],
  contentRootFolder: '/pages',
});
```

---

## 3. Dynamic Head Management with `Meta`

The `Meta` module updates `<title>` and `<meta>` tags in the document `<head>` dynamically:

```javascript
import { Meta } from 'olo-front';

const meta = new Meta();

// Updates <title> and meta description
meta.updateMetaData({
  title: 'User Profile - Ada Lovelace',
  description: 'View Ada Lovelace profile and contributions',
  'og:title': 'Ada Lovelace on Olo',
});
```

When connected to `Router`, changes in the router's `state.content` automatically trigger `ContentMetaEffect`, ensuring search engines, browser tabs, and social graph scrapers always see the correct title and metadata.

---

## 4. Inspecting Current Route & Params

The current route parameters and URL segments are kept in reactive state:

```javascript
console.log(router.stateProperties.pathname); // "/users/42"
console.log(router.stateProperties.params);   // { id: "42" }
console.log(router.stateProperties.search);   // "?tab=settings"
```

