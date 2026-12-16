import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Meta } from './meta.js';

describe('Meta', () => {
  /** @type {Meta} */
  let meta;

  beforeEach(() => {
    meta = new Meta();
    document.head.innerHTML = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should initialize and get current URL', () => {
    const url = meta.getCurrentURL();
    expect(url.pathname).toBeDefined();
    expect(url.hostname).toBeDefined();
  });

  it('should get origin and href URL segments', () => {
    expect(meta.getURLSegment('origin')).toContain('http://');
    expect(meta.getURLSegment('href')).toContain('http://');
  });

  it('should update meta tags', () => {
    meta.updateMetaData({
      title: 'New Title',
      description: 'New Desc',
      author: 'Tester',
      canonicalUrl: 'http://test.com',
      language: 'en',
    });

    expect(document.head.querySelector('title')?.textContent).toBe('New Title');
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe('New Desc');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('http://test.com');
    expect(document.head.querySelector('meta[http-equiv="content-language"]')?.getAttribute('content')).toBe('en');

    // Update again to cover existing tags
    meta.updateMetaData({ title: 'Another Title' });
    expect(document.head.querySelector('title')?.textContent).toBe('Another Title');

    // Image alt text is mirrored to OpenGraph and Twitter tags
    meta.updateMetaData({ imageAlt: 'Alt text' });
    expect(document.head.querySelector('meta[property="og:image:alt"]')?.getAttribute('content')).toBe('Alt text');
    expect(document.head.querySelector('meta[name="twitter:image:alt"]')?.getAttribute('content')).toBe('Alt text');

    // Remove tags
    meta.updateMetaData(/** @type {any} */ ({ description: undefined }));
    expect(document.head.querySelector('meta[name="description"]')).toBeNull();
  });

  it('should extract metadata from html', () => {
    const div = document.createElement('div');
    div.innerHTML = `
      <title>Extracted Title</title>
      <meta name="description" content="Extracted Desc">
      <link rel="canonical" href="http://extract.com">
      <meta property="og:type" content="article">
      <meta property="og:image" content="http://extract.com/og.jpg">
      <meta property="og:image:alt" content="Extracted Alt">
      <meta name="unknown" content="skip">
    `;

    const extracted = meta.extractMetaData(div);
    expect(extracted.title).toBe('Extracted Title');
    expect(extracted.description).toBe('Extracted Desc');
    expect(extracted.canonicalUrl).toBe('http://extract.com');
    expect(extracted.type).toBe('article');
    expect(extracted.image).toBe('http://extract.com/og.jpg');
    expect(extracted.imageAlt).toBe('Extracted Alt');

    // Empty extraction
    expect(meta.extractMetaData(/** @type {any} */ (null))).toEqual({});
  });

  it('should check isRootPage', () => {
    const div = document.createElement('div');
    div.innerHTML = '<meta name="root" content="true">';
    expect(meta.isRootPage(div)).toBe(true);

    div.innerHTML = '';
    expect(meta.isRootPage(div)).toBe(false);
  });

  it('should update current URL and push state', () => {
    const pushStateSpy = vi.spyOn(window.history, 'pushState');
    meta.updateCurrentURL({ pathname: '/new-path' });
    expect(pushStateSpy).toHaveBeenCalled();
  });

  it('should catch error in updateCurrentURL with external origin', () => {
    const assignSpy = vi.spyOn(window.location, 'assign').mockImplementation(() => {});

    // Try to update with an external URL to trigger the origin check / catch
    meta.updateCurrentURL({ protocol: 'https:', hostname: 'external.com', pathname: '/' });
    expect(assignSpy).toHaveBeenCalled();
  });

  it('keeps the URL hash in current URL segments, href and pushed history entries', () => {
    window.history.replaceState(null, '', '/start');
    meta.updateCurrentURL({ pathname: '/about', hash: '#team' });

    expect(window.location.pathname).toBe('/about');
    expect(window.location.hash).toBe('#team');
    expect(meta.getCurrentURL().hash).toBe('#team');
    expect(meta.getURLSegment('href')).toMatch(/\/about#team$/);

    window.history.replaceState(null, '', '/');
  });

  it('saves the scroll position on the current entry before pushing a new one', () => {
    window.history.replaceState({ other: 1 }, '', '/start');
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(420);

    meta.updateCurrentURL({ pathname: '/next' });
    expect(meta.getSavedScrollPosition()).toBeUndefined();

    window.history.back();
    return vi.waitFor(() => {
      expect(window.location.pathname).toBe('/start');
      expect(window.history.state).toEqual({ other: 1, oloScrollY: 420 });
      expect(meta.getSavedScrollPosition()).toBe(420);
      window.history.replaceState(null, '', '/');
    });
  });

  it('scrolls instantly to a position and sets scroll restoration', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    meta.scrollToPosition(120);
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 120, left: 0, behavior: 'instant' });

    meta.setScrollRestoration('manual');
    expect(window.history.scrollRestoration).toBe('manual');
    meta.setScrollRestoration('auto');
    expect(window.history.scrollRestoration).toBe('auto');
  });
});
