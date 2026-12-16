import { describe, expect, it, vi } from 'vitest';
import { CurrentViewEffect, Mode } from './mode.js';

describe('Mode', () => {
  it('should initialize and set modes correctly with array', () => {
    const mode = new Mode(['light', 'dark']);
    expect(mode.modes).toEqual({ DEFAULT: ['light', 'dark'] });
    expect(mode.current).toEqual(['light']); // defaults to first mode in set
  });

  it('should initialize and set modes correctly with object', () => {
    const mode = new Mode({
      modes: {
        theme: ['light', 'dark'],
        size: ['sm', 'md', 'lg'],
      },
      current: ['dark', 'lg'],
    });

    expect(mode.modes).toEqual({
      theme: ['light', 'dark'],
      size: ['sm', 'md', 'lg'],
    });

    // Check if the current modes are applied correctly
    expect(mode.current.includes('dark')).toBe(true);
    expect(mode.current.includes('lg')).toBe(true);
  });

  it('should update current mode', () => {
    const mode = new Mode({
      theme: ['light', 'dark'],
    });

    expect(mode.current).toEqual(['light']);
    mode.setCurrent('dark');
    expect(mode.current).toEqual(['dark']);

    // Setting via setter
    mode.current = 'light';
    expect(mode.current).toEqual(['light']);
  });

  it('should update modes via setter', () => {
    const mode = new Mode(['light', 'dark']);
    mode.setModes({ color: ['red', 'blue'] });
    expect(mode.modes).toEqual({ color: ['red', 'blue'] }); // DEFAULT is deleted

    // Setting via setter adds to the sets
    mode.modes = { size: ['big', 'small'] };
    expect(mode.modes).toEqual({ color: ['red', 'blue'], size: ['big', 'small'] });
  });

  it('should handle undefined modes and current', () => {
    const mode = new Mode(['test']);
    expect(mode.setCurrent(undefined)).toEqual(['test']);
    expect(mode.setModes(undefined)).toEqual({ DEFAULT: ['test'] });
  });

  it('should apply CurrentViewEffect correctly', () => {
    const element = { dataset: /** @type {Record<string, string>} */ ({}) };
    class MockElements {
      constructor() {
        this.get = vi.fn().mockReturnValue(element);
      }
    }
    /** @type {any} */
    const dependencies = { Elements: MockElements };
    const options = { selector: { name: 'test' } };

    CurrentViewEffect(['Dark', 'LG'], options, dependencies);
    expect(element.dataset.oloMode).toBe('dark lg');

    // Test early returns
    CurrentViewEffect(['Dark'], /** @type {any} */ (null), dependencies);
    CurrentViewEffect(['Dark'], options, /** @type {any} */ (null));
  });

  it('should prefer the bound root element over a selector lookup', () => {
    const rootElement = { dataset: /** @type {Record<string, string>} */ ({}) };
    const lookup = vi.fn().mockReturnValue(null);
    class MockElements {
      constructor() {
        this.get = lookup;
      }
    }
    // Unnamed components get a generated name that is not present in the DOM, so a lookup would miss.
    /** @type {any} */
    const options = { selector: { name: 'expander_x1y2' }, state: { options: { rootElement } } };

    CurrentViewEffect(['Expanded'], options, { Elements: /** @type {any} */ (MockElements) });

    expect(rootElement.dataset.oloMode).toBe('expanded');
    expect(lookup).not.toHaveBeenCalled();
  });

  it('should warn and ignore undeclared modes', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const mode = new Mode(['collapsed', 'expanded'], { selector: { name: 'faq' } });

    mode.setCurrent('open');

    expect(mode.current).toEqual(['collapsed']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Mode "open" of "faq" is not declared'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Declared modes: collapsed, expanded'));
    warn.mockRestore();
  });
});
