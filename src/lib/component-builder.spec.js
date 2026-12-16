import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Children } from './children.js';
import { Component } from './component.js';
import { ComponentBuilder } from './component-builder.js';
import { Elements } from './elements.js';
import { State } from './state.js';

describe('ComponentBuilder', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = '<body></body>';
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () =>
        Promise.resolve('<template data-olo-component="mock-comp" data-olo-view="default"><div>Mock</div></template>'),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * Runs timers after 1 ms, so that the waits between retries don't slow the specs down.
   * @param {typeof setTimeout} originalSetTimeout
   * @returns {any}
   */
  const createFastTimeout = (originalSetTimeout) => (/** @type {() => void} */ cb) => originalSetTimeout(cb, 1);

  /** @returns {any} */
  const getDependencies = (comps = {}) => ({
    Elements,
    Component,
    State,
    Children,
    Components: comps,
  });

  it('should be defined', () => {
    expect(ComponentBuilder).toBeDefined();
  });

  it('should build from template and fetch local templates', async () => {
    const template = document.createElement('template');
    template.dataset.oloComponent = 'test-comp';
    template.dataset.oloView = 'default';
    template.innerHTML = '<div>Build Me</div>';
    document.body.appendChild(template);

    class TestComp extends Component {}
    const deps = getDependencies({ 'test-comp': TestComp });
    const builder = new ComponentBuilder([], { scope: document.documentElement }, deps);

    const comp = await builder.buildFromTemplate(
      'test-comp',
      'default',
      { component: 'test-comp', name: 'instance1' },
      { localFirst: true },
      deps,
    );

    expect(comp).toBeDefined();
    expect(comp?.component).toBe('test-comp');
    expect(comp?.name).toBe('instance1');
    expect(comp?.rootElement?.textContent).toBe('Build Me');
  });

  it('should build from content', async () => {
    class TestComp extends Component {}
    const deps = getDependencies({ 'test-comp': TestComp });
    const builder = new ComponentBuilder([], { scope: document.documentElement }, deps);

    const rootElement = document.createElement('div');
    rootElement.dataset.oloComponent = 'test-comp';
    rootElement.dataset.oloName = 'instance2';
    rootElement.innerHTML = 'Inline Content';

    const comp = await builder.buildFromContent(
      'instance2',
      { component: 'test-comp', name: 'instance2' },
      { rootElement },
      deps,
    );

    expect(comp).toBeDefined();
    expect(comp?.component).toBe('test-comp');
    expect(comp?.name).toBe('instance2');
    expect(comp?.rootElement?.textContent).toBe('Inline Content');
  });

  it('should resolve and fetch view', async () => {
    const template = document.createElement('template');
    template.dataset.oloComponent = 'view-comp';
    template.dataset.oloView = 'test-view';
    template.innerHTML = '<p>View Content</p>';
    document.body.appendChild(template);

    class ViewComp extends Component {}
    const deps = getDependencies({ 'view-comp': ViewComp });
    const builder = new ComponentBuilder([], { scope: document.documentElement }, deps);

    const viewElem = await builder.getView('view-comp', 'test-view', { localFirst: true });

    expect(viewElem).toBeDefined();
    expect(viewElem?.tagName).toBe('TEMPLATE');
    expect(viewElem?.content.textContent).toBe('View Content');
  });

  it('should fall back to pre-defined component classes', async () => {
    const template = document.createElement('template');
    template.dataset.oloComponent = 'remote-comp';
    template.dataset.oloView = 'default';
    template.innerHTML = '<div>Remote View</div>';
    document.body.appendChild(template);

    class RemoteComp extends Component {
      /** @override */
      onInit() {
        this.remoteInited = true;
      }
    }
    const deps = getDependencies({ 'remote-comp': RemoteComp });
    const builder = new ComponentBuilder([], { scope: document.documentElement }, deps);

    const comp = await builder.buildFromTemplate(
      'remote-comp',
      'default',
      { component: 'remote-comp', name: 'remote1' },
      { localFirst: true },
      deps,
    );

    expect(comp).toBeDefined();
    expect(/** @type {any} */ (comp).remoteInited).toBe(true);
  });

  it('should fetch view remotely if not found locally', async () => {
    class MockComp extends Component {}
    const deps = getDependencies({ 'mock-comp': MockComp });
    const builder = new ComponentBuilder([], { scope: document.documentElement }, deps);

    const viewElem = await builder.getView('mock-comp', 'default', { localFirst: false });

    expect(global.fetch).toHaveBeenCalled();
    expect(viewElem).toBeDefined();
    expect(viewElem?.tagName).toBe('TEMPLATE');
    expect(viewElem?.content.textContent).toBe('Mock');
  });

  it('should throw error if view cannot be found', async () => {
    class MissComp extends Component {}
    const deps = getDependencies({ 'miss-comp': MissComp });
    const builder = new ComponentBuilder([], { scope: document.documentElement }, deps);

    const view = await builder.getView('miss-comp', 'default', { localFirst: true });
    expect(view).toBeUndefined();
  });

  it('should load content correctly', async () => {
    class MockComp extends Component {}
    const deps = getDependencies({ 'mock-comp': MockComp });
    const builder = new ComponentBuilder([], { scope: document.documentElement }, deps);

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () =>
        Promise.resolve(
          '<div data-olo-component="mock-comp" data-olo-name="test-page">Loaded</div><template data-olo-component="some-comp" data-olo-view="default"><div></div></template>',
        ),
    });

    const content = await builder.loadContent('test-page');
    expect(global.fetch).toHaveBeenCalled();
    expect(content).toBeDefined();
    expect(content?.dataset.oloComponent).toBe('mock-comp');
    expect(content?.dataset.oloName).toBe('test-page');
  });

  it('should load templates for static placeholders in content, but not for hydrated components', async () => {
    const deps = getDependencies({ hydrated: Component, placed: Component });
    const builder = new ComponentBuilder([], { scope: document.documentElement }, deps);

    const fetchMock = vi.fn(async (/** @type {unknown} */ url) => ({
      ok: true,
      text: async () =>
        String(url).includes('placed.component.html')
          ? '<template data-olo-component="placed"><p>Placed</p></template>'
          : `<article data-olo-name="test-page">
              <div data-olo-component="hydrated">Already rendered</div>
              <div data-olo-component="placed" data-olo-placeholder="STATIC"></div>
            </article>`,
    }));
    global.fetch = /** @type {any} */ (fetchMock);

    await builder.loadContent('test-page');
    const view = await builder.getView('placed');

    expect(view?.content.textContent).toBe('Placed');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'pages/test-page.fragment.html',
      'components/placed/placed.component.html',
    ]);

    // A hydrated component still gets its template once it is really needed
    await builder.getView('hydrated');
    expect(global.fetch).toHaveBeenLastCalledWith('components/hydrated/hydrated.component.html', expect.any(Object));
  });

  it('should load a class only once when it is needed in parallel', async () => {
    const builder = new ComponentBuilder([], { scope: document.documentElement }, getDependencies());
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const originalSetTimeout = global.setTimeout;
    const retryTimer = vi.fn((/** @type {() => void} */ cb, /** @type {number | undefined} */ _ms) =>
      originalSetTimeout(cb, 1),
    );
    global.setTimeout = /** @type {any} */ (retryTimer);

    await Promise.all([
      builder.getView('missing-comp', 'default', { localFirst: true }),
      builder.getView('missing-comp', 'default', { localFirst: true }),
    ]);
    await builder.getView('missing-comp', 'default', { localFirst: true });
    global.setTimeout = originalSetTimeout;

    // One set of three retries, reported once
    expect(retryTimer.mock.calls.filter(([, ms]) => [1000, 2000, 4000].includes(ms ?? 0))).toHaveLength(3);
    expect(consoleError).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });

  it('should load a template file once with retries, shared by every place that needs it', async () => {
    const template = document.createElement('template');
    template.dataset.oloComponent = 'once-comp';
    template.innerHTML = '<p>Local default</p>';
    document.body.appendChild(template);

    const builder = new ComponentBuilder(
      [],
      { scope: document.documentElement },
      getDependencies({ 'once-comp': Component }),
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    const originalSetTimeout = global.setTimeout;
    global.setTimeout = createFastTimeout(originalSetTimeout);

    const views = await Promise.all([builder.getView('once-comp', 'compact'), builder.getView('once-comp', 'compact')]);
    expect(views).toEqual([undefined, undefined]);
    expect(await builder.getView('once-comp', 'wide')).toBeUndefined();
    global.setTimeout = originalSetTimeout;

    // One attempt and three retries in total, not per caller or view
    expect(global.fetch).toHaveBeenCalledTimes(4);
    expect(consoleError).toHaveBeenCalledTimes(1);

    // The failed request doesn't discard the local template
    expect((await builder.getView('once-comp'))?.content.textContent).toBe('Local default');
    consoleError.mockRestore();
  });

  it('should handle fetch errors gracefully in loadContent', async () => {
    const builder = new ComponentBuilder([], { scope: document.documentElement }, getDependencies());
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    const originalSetTimeout = global.setTimeout;
    global.setTimeout = createFastTimeout(originalSetTimeout);

    const promise = builder.loadContent('fail-page');
    const content = await promise;
    expect(content).toBeUndefined();

    global.setTimeout = originalSetTimeout;
  });

  it('should try to load component class dynamically and handle failure', async () => {
    const builder = new ComponentBuilder([], { scope: document.documentElement }, getDependencies());

    global.fetch = vi.fn().mockRejectedValue(new Error('no html'));

    const originalSetTimeout = global.setTimeout;
    global.setTimeout = createFastTimeout(originalSetTimeout);

    const promise = builder.getView('dynamic-comp', 'default', { localFirst: true });
    const result = await promise;

    expect(result).toBeUndefined();

    global.setTimeout = originalSetTimeout;
  });

  it('should extract styles and add them to head', async () => {
    class StyledComp extends Component {}
    const deps = getDependencies({ 'styled-comp': StyledComp });
    const addMetaElements = vi.fn();
    deps.Meta = class {
      addMetaElements = addMetaElements;
    };

    const builder = new ComponentBuilder([], { scope: document.documentElement }, deps);

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () =>
        Promise.resolve(`
        <head>
          <style data-olo-component="styled-comp">body { color: red; }</style>
        </head>
        <body>
          <template data-olo-component="styled-comp" data-olo-view="default"><div>Styled</div></template>
        </body>
      `),
    });

    await builder.getView('styled-comp', 'default', { localFirst: false });

    expect(addMetaElements).toHaveBeenCalledTimes(1);
    const [styles] = addMetaElements.mock.calls[0];
    expect(styles).toHaveLength(1);
    expect(styles[0].textContent).toBe('body { color: red; }');
  });

  it('should automatically stamp state.component from rootElement when omitted', async () => {
    class PageStub extends Component {}
    const deps = getDependencies({ page: PageStub });
    const builder = new ComponentBuilder(
      [{ component: 'page', class: PageStub }],
      { scope: document.documentElement },
      deps,
    );

    const el = document.createElement('article');
    el.setAttribute('data-olo-component', 'page');
    el.setAttribute('data-olo-name', 'about');

    /** @type {any} */
    const rawState = { name: 'about', children: [] };
    const instance = await builder.buildFromContent('about', rawState, { rootElement: el }, deps);

    expect(instance).toBeInstanceOf(PageStub);
    expect(rawState.component).toBe('page');
  });
});
