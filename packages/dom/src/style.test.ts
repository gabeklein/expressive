import { describe, expect, it, vi } from 'vitest';

import { Component } from '@expressive/mvc';

import { createElement, hydrate, Portal, render, Style, style } from './index';
import { renderToString } from './server';
import { applyDeclarations, serialize } from './style';
import { attached, place, rules } from '../test.setup';

describe('applyDeclarations', () => {
  it('will set and clear custom properties', () => {
    const declarations = document.createElement('div').style;

    applyDeclarations(declarations, { '--count': 2, '--empty': null, color: null });

    expect(declarations.getPropertyValue('--count')).toBe('2');
    expect(declarations.getPropertyValue('--empty')).toBe('');
    expect(declarations.color).toBe('');
  });
});

describe('blocked', () => {
  it('will say why, over server styles too, leaving one element however often it is tried', () => {
    const page = document.implementation.createHTMLDocument();

    function Blocked() {
      return createElement('i', { _tone: true });
    }

    style(Blocked, { _tone: { color: 'red' } });

    page.head.innerHTML = '<style>/*0,1*/.tone-a{color: red;}</style>';

    const sheet = vi.spyOn(HTMLStyleElement.prototype, 'sheet', 'get').mockReturnValue(null as any);

    try {
      for (let i = 0; i < 3; i++)
        expect(() => render(createElement(Blocked, {}), page.createElement('div'))).toThrow('Content-Security-Policy');
    } finally {
      sheet.mockRestore();
    }

    expect(page.querySelectorAll('style[data-expressive]')).toHaveLength(1);
  });
});

describe('undeclared', () => {
  it('will not read the style of an element without declarations', () => {
    const read = vi.spyOn(HTMLElement.prototype, 'style', 'get');

    try {
      const root = place(createElement('p', { className: 'plain' }, createElement('b', null)));

      expect(root.innerHTML).toContain('<p class="plain"><b></b></p>');
      expect(read).not.toBeCalled();

      place(createElement('p', { style: { color: 'red' } }));
      expect(read).toBeCalled();
    } finally {
      read.mockRestore();
    }
  });
});

describe('important', () => {
  const important = { marginTop: '2px !important', '--gap': '1px!IMPORTANT' };

  it('will set, replace and clear a value marked important', () => {
    const { style } = document.createElement('div');

    applyDeclarations(style, important);
    expect(style.getPropertyValue('margin-top')).toBe('2px');
    expect(style.getPropertyPriority('margin-top')).toBe('important');
    expect(style.getPropertyValue('--gap')).toBe('1px');
    expect(style.getPropertyPriority('--gap')).toBe('important');

    applyDeclarations(style, { marginTop: '3px' }, important);
    expect(style.cssText).toBe('margin-top: 3px;');
  });

  it('will name a property as the server does', () => {
    const { style } = document.createElement('div');
    const set = vi.spyOn(style, 'setProperty');

    applyDeclarations(style, { cssFloat: 'left ! important', webkitLineClamp: '3 !important', WebkitTextStroke: '1px !important' });
    expect(set.mock.calls.map(([name]) => name)).toEqual(['float', '-webkit-line-clamp', '-webkit-text-stroke']);
  });

  it('will keep it in a rule', () => {
    expect(serialize(document, { marginTop: '2px !important' })).toBe('margin-top: 2px !important;');
  });
});

describe('serialize', () => {
  it('will keep a var() shorthand beside its longhand', () => {
    expect(serialize(document, { margin: 'var(--gap) 1px', marginTop: '2px' }))
      .toBe('margin: var(--gap) 1px; margin-top: 2px;');
  });

  it('will skip a declaration the CSSOM rejects', () => {
    expect(serialize(document, { color: 'red', width: 'nonsense' })).toBe('color: red;');
  });
});

describe('targets', () => {
  function sheet(root: Document | ShadowRoot) {
    return root.querySelector<HTMLStyleElement>('style[data-expressive=dom]');
  }

  function adopted(root: ShadowRoot) {
    return root.adoptedStyleSheets.flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText));
  }

  function shadow() {
    return document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
  }

  it('will style a tree rendered into a shadow root', () => {
    const Inside = () => createElement('p', {});

    style(Inside, { color: 'red' });

    const root = shadow();
    render(createElement(Inside, {}), root);

    expect(root.children).toHaveLength(1);
    expect(adopted(root).some((rule) => rule.includes('color: red'))).toBe(true);
    expect(getComputedStyle(root.querySelector('p')!).color).toBe('red');
  });

  it('will style a shadow root whose host is detached', () => {
    const Loose = () => createElement('p', {});

    style(Loose, { color: 'teal' });

    const root = document.createElement('div').attachShadow({ mode: 'open' });
    render(createElement(Loose, {}), root);
    document.body.append(root.host);

    expect(getComputedStyle(root.querySelector('p')!).color).toBe('teal');
  });

  it('will keep a shadow root styled across renders into it', () => {
    const Again = () => createElement('p', {});

    style(Again, { color: 'navy' });

    const root = shadow();
    render(createElement(Again, {}), root);
    render(createElement(Again, {}), root);

    expect(root.adoptedStyleSheets).toHaveLength(1);
    expect(getComputedStyle(root.querySelector('p')!).color).toBe('navy');
  });

  it('will style an update in a shadow root', async () => {
    class Toggle extends Component {
      on = false;

      render() {
        return createElement('p', { _on: this.on });
      }
    }

    style(Toggle, { _on: { color: 'olive' } });

    const root = shadow();
    const [view] = [Toggle.new()];
    render(view, root);
    view.on = true;
    await new Promise((resolve) => setTimeout(resolve));

    expect(getComputedStyle(root.querySelector('p')!).color).toBe('olive');
  });

  it('will style a portal into a shadow root', () => {
    const into = shadow();
    const Ported = () => createElement(Portal, { into, children: createElement('b', {}) });

    style(Ported, { _b: { color: 'blue' } });
    place(createElement(Ported, {}));

    expect(getComputedStyle(into.querySelector('b')!).color).toBe('blue');
  });

  it('will style a tree in another document', () => {
    const other = document.implementation.createHTMLDocument();
    const Away = () => createElement('p', {});

    style(Away, { color: 'green' });
    render(createElement(Away, {}), other.body.appendChild(other.createElement('main')));

    expect(sheet(other)).not.toBeNull();
  });

  it('will write a variable default declared after the sheet opened', () => {
    const Early = () => createElement('i', {});

    style(Early, { color: 'red' });
    place(createElement(Early, {}));

    class Later extends Style {
      readonly $laterHue = 'maroon';
    }

    const later = Later.use();
    const Plain = () => createElement('i', { style: { color: 'var(--later-hue)' } });

    later(Plain, {});

    const node = place(createElement(Plain, {}), attached()).querySelector('i')!;

    expect(getComputedStyle(node).color).toBe('maroon');
  });

  it('will write pack roots for a shadow root into its document', () => {
    class Shaded extends Style {
      readonly $shadeHue = 'purple';
    }

    const Swatch = () => createElement('i', {});

    Shaded.use()(Swatch, ($) => ({ color: $.shadeHue }));

    const root = shadow();
    render(createElement(Swatch, {}), root);

    const written = [...document.head.querySelectorAll('style[data-expressive=root]')].map((element) => element.textContent);

    expect(written.some((text) => text!.includes('--shade-hue'))).toBe(true);
    expect(getComputedStyle(root.querySelector('i')!).color).toBe('purple');

    render(createElement(Swatch, {}), shadow());
    render(createElement(Swatch, {}), document.createElement('main'));

    const again = [...document.head.querySelectorAll('style[data-expressive=root]')].filter((element) => element.textContent!.includes('--shade-hue'));

    expect(again).toHaveLength(1);
  });

  it('will style a fallback a late recovery draws in a shadow root', async () => {
    const Waiting = () => createElement('i', {});

    style(Waiting, { color: 'red' });

    class Inner extends Component {
      catch() {
        return Promise.reject('escalated');
      }

      render(): never {
        throw 'initial';
      }
    }

    class Outer extends Component {
      fallback = createElement(Waiting, {});

      catch() {
        return new Promise<void>(() => {});
      }

      render() {
        return createElement(Inner, {});
      }
    }

    const root = shadow();
    render(createElement(Outer, {}), root);
    await new Promise((resolve) => setTimeout(resolve));

    expect(getComputedStyle(root.querySelector('i')!).color).toBe('red');
  });
});

describe('sheet', () => {
  it('will reopen a sheet removed from the head', () => {
    const First = () => createElement('i', {});
    const Second = () => createElement('b', {});

    style(First, { color: 'red' });
    style(Second, { color: 'blue' });
    place(createElement(First, {}));
    document.head.querySelector('style[data-expressive=dom]')!.remove();

    const node = place(createElement(Second, {}), attached()).querySelector('b')!;

    expect(getComputedStyle(node).color).toBe('blue');
  });

  it('will insert a later rule ahead of deeper ones', () => {
    const Button = () => createElement('button', {});
    const Toolbar = () => createElement('nav', { children: createElement(Button, { _accent: true }) });
    const Later = () => createElement('i', {});

    style(Toolbar, { _accent: { color: 'red' } });
    style(Later, { color: 'blue' });
    place(createElement(Toolbar, {}));
    place(createElement(Later, {}));

    const selectors = rules().map((rule) => rule.split(' ')[0]);

    expect(selectors).toContain('.Later');
    expect(selectors.indexOf('.Later')).toBeLessThan(selectors.indexOf('.Toolbar_accent-d1'));
  });

  it('will rewrite pack roots into a recreated head', () => {
    class Late extends Style {
      readonly $lateHue = 'navy';
    }

    const late = Late.use();
    const Dot = () => createElement('i', {});
    const Again = () => createElement('b', {});

    late(Dot, ($) => ({ color: $.lateHue }));
    late(Again, ($) => ({ color: $.lateHue }));
    place(createElement(Dot, {}));

    for (const element of document.head.querySelectorAll('style[data-expressive]')) element.remove();

    const node = place(createElement(Again, {}), attached()).querySelector('b')!;

    expect(getComputedStyle(node).color).toBe('navy');
  });
});

describe('prerendered sheet', () => {
  async function prerender(node: any) {
    const { html, css } = await renderToString(node);
    const page = document.implementation.createHTMLDocument();
    const other = page.head.appendChild(page.createElement('style'));
    const sheet = page.head.appendChild(page.createElement('style'));
    const root = page.body.appendChild(page.createElement('main'));

    other.textContent = '/* reset, base */ .other{color: red;}';
    sheet.textContent = `\n  ${css}`;
    root.innerHTML = html;

    return { page, root, sheet };
  }

  function selectors(sheet: HTMLStyleElement) {
    return [...sheet.sheet!.cssRules].map((rule) => rule.cssText.replace(/-[0-9a-z]+(?=[\s:{])/g, '').split(' {')[0]).filter((selector) => selector[0] == '.');
  }

  it('will hydrate over it without rewriting classes or rules', async () => {
    const Card = () => createElement('div', { children: createElement('span', {}) });

    style(Card, { color: 'blue', _span: { color: 'red' }, '@media (min-width: 1px)': { padding: '1px' }, ':not(.off)': { _div: { margin: '1px' } } });

    const { page, root, sheet } = await prerender(createElement(Card, {}));
    const before = sheet.sheet!.cssRules.length;
    const observer = new MutationObserver(() => {});

    observer.observe(root, { attributes: true, subtree: true });
    hydrate(createElement(Card, {}), root);

    expect(observer.takeRecords()).toEqual([]);
    expect(page.querySelectorAll('style[data-expressive=dom]')).toHaveLength(1);
    expect(sheet.dataset.expressive).toBe('dom');
    expect(sheet.sheet!.cssRules).toHaveLength(before);
  });

  it('will insert a later rule in cascade order among its rules', async () => {
    const Button = () => createElement('button', {});
    const Toolbar = () => createElement('nav', { children: createElement(Button, { _accent: true }) });
    const Later = () => createElement('i', {});

    style(Button, { color: 'black' });
    style(Toolbar, { _accent: { color: 'red' } });
    style(Later, { color: 'blue' });

    const { page, root, sheet } = await prerender(createElement(Toolbar, {}));

    hydrate(createElement(Toolbar, {}), root);
    render(createElement(Later, {}), page.body.appendChild(page.createElement('div')));

    expect(selectors(sheet)).toEqual(['.Button', '.Later', '.Toolbar_accent-d1']);
  });

  it('will insert a rule the browser dropped from it', async () => {
    const Panel = () => createElement('section', { children: createElement('b', {}) });

    style(Panel, { color: 'blue', _b: { color: 'red' } });

    const { root, sheet } = await prerender(createElement(Panel, {}));

    while (sheet.sheet!.cssRules.length > 1) sheet.sheet!.deleteRule(1);
    hydrate(createElement(Panel, {}), root);

    expect(selectors(sheet)).toEqual(['.Panel', '.Panel_b']);
  });

  it('will keep its place past a rule or group the browser emptied', async () => {
    const Card = () => createElement('section', { children: [createElement('b', {}), createElement('i', {})] });

    style(Card, { color: 'blue', '@media (min-width: 1px)': { color: 'red' }, _b: { color: 'red' }, _i: { color: 'red' } });

    const { root, sheet } = await prerender(createElement(Card, {}));
    const rules = sheet.sheet!;

    (rules.cssRules[1] as CSSMediaRule).deleteRule(0);
    rules.deleteRule(2);
    hydrate(createElement(Card, {}), root);

    expect(selectors(sheet)).toEqual(['.Card', '.Card_b', '.Card_i']);
    expect([...rules.cssRules].filter((rule) => rule.cssText.startsWith('@media'))).toHaveLength(1);
  });

  it('will insert a scoped rule beside one it holds under the same state', async () => {
    const List = (props: { more?: boolean }) => createElement('ul', { children: [createElement('li', {}), props.more && createElement('em', {})] });

    style(List, { ':has(> .k)': { _li: { color: 'red' }, _em: { color: 'blue' } } });

    const { page, root, sheet } = await prerender(createElement(List, {}));

    hydrate(createElement(List, {}), root);
    render(createElement(List, { more: true }), page.body.appendChild(page.createElement('div')));

    expect([...sheet.sheet!.cssRules].filter((rule) => rule.cssText.includes('List_em'))).toHaveLength(1);
  });
});
