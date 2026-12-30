import { describe, expect, it } from 'vitest';

import '../test.setup';
import { Container, Css, Email, render } from '.';

type Rules = Record<`_${string}` | `:${string}`, any>;

class Pack extends Css {
  readonly $ink = '#234';
  readonly $small = '@media (max-width: 480px)';
}

const style = Pack.use();

/** Rendered body, less the attributes every layout table has. */
async function body(node: () => any, rules: Rules = {}) {
  const View = () => (
    <Email style={{ fontFamily: '', fontSize: '' }}>{node()}</Email>
  );

  style(View, rules);

  const { html } = await render(<View />);

  return html
    .replace(/^.*<body[^>]*>|<\/body><\/html>$/gs, '')
    .replace(
      / role="presentation" border="0" cellpadding="0" cellspacing="0"/g,
      ''
    )
    .replace(/<\/?tbody>/g, '')
    .replace(/ font-family: Helvetica, Arial, sans-serif;/g, '')
    .replace(/ style="font-family: Helvetica, Arial, sans-serif;"/g, '');
}

const GAP = (size: number) =>
  `<td aria-hidden="true" width="${size}" style="width: ${size}px; min-width: ${size}px; line-height: ${size}px; font-size: 0;">&nbsp;</td>`;

describe('box', () => {
  it('will leave a plain block alone', async () => {
    expect(
      await body(
        () => (
          <main _a id="x">
            Hi
          </main>
        ),
        { _a: { color: 'red', display: 'block' } }
      )
    ).toBe('<div id="x" style="color: red;">Hi</div>');
  });

  it('will put padding, background and border in a cell', async () => {
    expect(
      await body(
        () => (
          <div _a id="x">
            Hi
          </div>
        ),
        { _a: { padding: 8, background: '#eee', margin: [4, 0], color: 'red' } }
      )
    ).toBe(
      '<table width="100%" style="margin: 4px 0;"><tr>' +
        '<td id="x" style="padding: 8px; background: #eee; color: red;">Hi</td>' +
        '</tr></table>'
    );
  });

  it('will size a table to hold its padding and border', async () => {
    const box = {
      width: 100,
      padding: [0, 10],
      border: '1px solid',
      borderLeft: '3px solid'
    };

    expect(await body(() => <div _a />, { _a: box })).toMatch(
      /^<table width="124" style="width: 124px;">/
    );
    expect(
      await body(() => <div _a />, {
        _a: { ...box, borderLeft: 0, borderRightWidth: 5 }
      })
    ).toMatch(/^<table width="125"/);
    expect(
      await body(() => <div _a />, { _a: { ...box, boxSizing: 'border-box' } })
    ).toMatch(/^<table width="100"/);
    expect(await body(() => <div _a />, { _a: { width: '50%' } })).toMatch(
      /^<table width="50%"/
    );
  });

  it('will hold a max-width in Outlook with a table of its own', async () => {
    expect(
      await body(() => <Container style={{ maxWidth: 480 }}>Hi</Container>)
    ).toBe(
      '<!--[if mso]><table width="480" align="center"><tr><td><![endif]-->' +
        '<table width="100%" align="center" style="max-width: 480px; margin: 0 auto;"><tr><td>Hi</td></tr></table>' +
        '<!--[if mso]></td></tr></table><![endif]-->'
    );
  });

  it('will hold a nested max-width only where it is the narrower', async () => {
    const nested = async (inner: object, outer: object) =>
      (
        await body(
          () => (
            <div _outer>
              <div _inner>Hi</div>
            </div>
          ),
          { _inner: inner, _outer: { maxWidth: 600, ...outer } }
        )
      ).match(/(?<=\[if mso\]><table width=")\d+/g);

    expect(await nested({ maxWidth: 600 }, { padding: 32 })).toEqual(['664']);
    expect(await nested({ maxWidth: 600 }, {})).toEqual(['600']);
    expect(await nested({ maxWidth: 640 }, { padding: 32 })).toEqual(['664']);
    expect(await nested({ maxWidth: 580 }, { padding: 32 })).toEqual([
      '664',
      '580'
    ]);
    expect(
      await nested({ maxWidth: 580 }, { padding: 32, boxSizing: 'border-box' })
    ).toEqual(['600']);
    expect(
      await nested({ maxWidth: 580 }, { maxWidth: 'none', width: 500 })
    ).toBeNull();
  });

  it('will keep a height on the cell', async () => {
    expect(await body(() => <div _a>Hi</div>, { _a: { minHeight: 60 } })).toBe(
      '<table width="100%"><tr><td valign="top" height="60" style="height: 60px;">Hi</td></tr></table>'
    );
    expect(
      await body(() => <div _a>Hi</div>, { _a: { height: '50%' } })
    ).toContain('<td valign="top" style="height: 50%;">');
  });

  it('will shrink an inline box', async () => {
    expect(
      await body(() => <div _a>Hi</div>, {
        _a: { display: 'inline-block', padding: 2 }
      })
    ).toBe(
      '<table style="display: inline-table;"><tr><td style="padding: 2px;">Hi</td></tr></table>'
    );
    expect(
      await body(() => <div _a>Hi</div>, { _a: { display: 'inline-block' } })
    ).toBe('<div style="display: inline-block;">Hi</div>');
  });

  it('will box text, keeping its element and margins', async () => {
    expect(
      await body(
        () => (
          <p _a title="t">
            Hi
          </p>
        ),
        { _a: { padding: 8, fontSize: 20 } }
      )
    ).toBe(
      '<table width="100%" style="margin: 20px 0px 20px 0px;"><tr><td style="padding: 8px;">' +
        '<p title="t" style="margin: 0; font-size: 20px;">Hi</p></td></tr></table>'
    );
    expect(
      await body(() => <h1 _a>Hi</h1>, { _a: { padding: 8, marginTop: 1 } })
    ).toContain('style="margin: 1px 0px 21.44px 0px;"');
  });

  it('will keep side margins beside a full-width box', async () => {
    expect(
      await body(() => <div _a>Hi</div>, {
        _a: { padding: 1, marginInline: [10, 20] }
      })
    ).toBe(
      '<table width="100%" style="margin: 0 0 0;"><tr><td style="padding: 0 20px 0 10px;">' +
        '<table width="100%"><tr><td style="padding: 1px;">Hi</td></tr></table></td></tr></table>'
    );
    expect(
      await body(() => <blockquote _a>Hi</blockquote>, { _a: { padding: 1 } })
    ).toMatch(/margin: 16px 0 16px;.*padding: 0 40px 0 40px;/);
  });

  it('will write inherited type on each cell', async () => {
    const html = await body(
      () => (
        <div _a>
          <div _b>
            <div _c>Hi</div>
          </div>
          <div _d>
            <div _c>Hi</div>
          </div>
        </div>
      ),
      {
        _a: { color: 'red', fontSize: 14 },
        _b: { fontSize: '2em' },
        _c: { padding: 1 },
        _d: { font: '12px serif' }
      }
    );

    expect(html.match(/<td[^>]*>/g)).toEqual([
      '<td style="padding: 1px; color: red;">',
      '<td style="padding: 1px; color: red;">'
    ]);
  });

  it('will write inherited type on a td of your own', async () => {
    expect(
      await body(
        () => (
          <table _a>
            <tbody>
              <tr>
                <td>Hi</td>
              </tr>
            </tbody>
          </table>
        ),
        { _a: { color: 'red', fontSize: 14 } }
      )
    ).toContain('<td style="font-size: 14px; color: red;">');
  });

  it('will hide without making a table', async () => {
    expect(
      await body(() => <div _a>Hi</div>, {
        _a: { display: 'none', padding: 4 }
      })
    ).toBe('<div style="padding: 4px; display: none; mso-hide: all;">Hi</div>');
  });

  it('will size an image by attribute too', async () => {
    expect(
      await body(
        () => [<img _a alt="" key="1" />, <img _a alt="" key="2" width="5" />],
        {
          _a: { width: 40, height: 'auto', display: 'block' }
        }
      )
    ).toBe(
      '<img alt="" width="40" style="width: 40px; height: auto; display: block;">' +
        '<img alt="" width="5" style="width: 40px; height: auto; display: block;">'
    );
  });

  it('will not touch what the head and styles hold', async () => {
    expect(await body(() => <style>{'a { position: fixed }'}</style>)).toBe(
      '<style>a { position: fixed }</style>'
    );
  });
});

describe('row', () => {
  it('will set items side by side', async () => {
    expect(
      await body(
        () => (
          <div _a>
            one
            <b>two</b>
            <i _none>no</i>
          </div>
        ),
        { _a: { display: 'flex', gap: 8 }, _none: { display: 'none' } }
      )
    ).toBe(
      `<table><tr><td valign="top">one</td>${GAP(8)}<td valign="top"><b>two</b></td></tr></table>`
    );
  });

  it('will share width by growth, and keep labels on a line', async () => {
    const html = await body(
      () => (
        <div _a>
          <div _one>1</div>
          <div _two>2</div>
          <span>label</span>
          <span>{'a long one '.repeat(5)}</span>
        </div>
      ),
      {
        _a: { display: 'flex' },
        _one: { flex: 1 },
        _two: { flex: 'none', flexGrow: 3 }
      }
    );

    expect(html).toMatch(/^<table width="100%">/);
    expect(html).toContain('<td valign="top" width="25%"><div>1</div></td>');
    expect(html).toContain('<td valign="top" width="75%"><div>2</div></td>');
    expect(html).toContain(
      '<td valign="top" style="white-space: nowrap;"><span>label'
    );
    expect(html).toContain('<td valign="top"><span>a long one');
  });

  it('will take an item width, padding included', async () => {
    const html = await body(
      () => (
        <div _a>
          <div _px>1</div>
          <div _border>2</div>
          <div _basis>3</div>
          <div _pct>4</div>
          <div _auto>5</div>
        </div>
      ),
      {
        _a: { display: 'flex' },
        _px: { width: 100, padding: 8 },
        _border: { width: 100, padding: 8, boxSizing: 'border-box' },
        _basis: { flex: '0 1 40px' },
        _pct: { width: '20%' },
        _auto: { flex: 'auto', width: '10em' }
      }
    );

    expect(html).toContain(
      '<td valign="top" width="116" style="padding: 8px; box-sizing: border-box; min-width: 116px;">1</td>'
    );
    expect(html).toContain('width="100" style="padding: 8px;');
    expect(html).toContain('width="40"');
    expect(html).toContain('<td valign="top" width="20%"><div>4</div></td>');
    expect(html).toContain('<td valign="top" width="100%">');
  });

  it('will give stretched items one cell, and others their own table', async () => {
    const items = () => (
      <div _a>
        <div _b>1</div>
        <div _b _c>
          2
        </div>
      </div>
    );
    const rules = { _b: { padding: 4 }, _c: { alignSelf: 'center' } };

    expect(await body(items, { ...rules, _a: { display: 'flex' } })).toBe(
      '<table><tr><td valign="top" style="padding: 4px;">1</td>' +
        '<td valign="middle"><table><tr><td style="padding: 4px;">2</td></tr></table></td></tr></table>'
    );
    expect(
      await body(items, {
        ...rules,
        _a: { display: 'flex', alignItems: 'flex-start' }
      })
    ).toContain('<td valign="top"><table><tr><td style="padding: 4px;">1</td>');
  });

  it('will justify', async () => {
    const row = (justifyContent: string) =>
      body(
        () => (
          <div _a>
            <i>1</i>
            <i>2</i>
            <i>3</i>
          </div>
        ),
        { _a: { display: 'flex', justifyContent } }
      );

    expect(await row('center')).toMatch(
      /^<table align="center"><tr><td valign="top"><i>1/
    );
    expect(await row('flex-end')).toMatch(
      /^<table width="100%"><tr><td align="right"><table><tr><td valign="top" align="left"><i>1/
    );
    expect(await row('space-between')).toBe(
      '<table width="100%"><tr><td valign="top"><i>1</i></td>' +
        '<td valign="top" align="center"><i>2</i></td>' +
        '<td valign="top" align="right"><i>3</i></td></tr></table>'
    );
  });

  it('will box a row that is styled itself', async () => {
    expect(
      await body(
        () => (
          <p _a>
            <b>1</b>
          </p>
        ),
        { _a: { display: 'flex', padding: 4 } }
      )
    ).toBe(
      '<table width="100%" style="margin: 16px 0px 16px 0px;"><tr><td style="padding: 4px;">' +
        '<table><tr><td valign="top"><b>1</b></td></tr></table></td></tr></table>'
    );
    expect(
      await body(() => <div _a>1</div>, { _a: { display: 'inline-flex' } })
    ).toMatch(/^<table style="display: inline-table;">/);
  });

  it('will lay out inside a cell of your own', async () => {
    expect(
      await body(
        () => (
          <table>
            <tbody>
              <tr>
                <td _a>1</td>
              </tr>
            </tbody>
          </table>
        ),
        { _a: { display: 'flex' } }
      )
    ).toContain('<td><table><tr><td valign="top">1</td></tr></table></td>');
  });

  it('will render with nothing in it', async () => {
    expect(await body(() => <div _a />, { _a: { display: 'flex' } })).toBe(
      '<table></table>'
    );
  });
});

describe('column', () => {
  it('will stack items with gaps between', async () => {
    expect(
      await body(
        () => (
          <div _a>
            <div>1</div>
            <div _b>2</div>
          </div>
        ),
        {
          _a: { display: 'flex', flexDirection: 'column', gap: [4, 9] },
          _b: { alignSelf: 'flex-end' }
        }
      )
    ).toBe(
      '<table width="100%"><tr><td><div>1</div></td></tr>' +
        '<tr><td aria-hidden="true" height="4" style="height: 4px; line-height: 4px; font-size: 0;">&nbsp;</td></tr>' +
        '<tr><td align="right"><div>2</div></td></tr></table>'
    );
  });

  it('will shrink items it does not stretch', async () => {
    expect(
      await body(
        () => (
          <div _a>
            <div _b>1</div>
          </div>
        ),
        {
          _a: {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center'
          },
          _b: { padding: 4 }
        }
      )
    ).toContain(
      '<td align="center"><table><tr><td style="padding: 4px;">1</td>'
    );
  });
});

describe('grid', () => {
  const cells = (count: number) => () => (
    <div _a>
      {Array.from({ length: count }, (_, i) => (
        <b key={i}>{i}</b>
      ))}
    </div>
  );

  it('will fill rows of columns', async () => {
    const html = await body(cells(3), {
      _a: {
        display: 'grid',
        gridTemplateColumns: 'repeat(2, 1fr)',
        gap: '4px 8px'
      }
    });

    expect(html).toBe(
      `<table width="100%"><tr><td valign="top" width="50%"><b>0</b></td>${GAP(8)}<td valign="top" width="50%"><b>1</b></td></tr>` +
        '<tr><td aria-hidden="true" height="4" colspan="3" style="height: 4px; line-height: 4px; font-size: 0;">&nbsp;</td></tr>' +
        `<tr><td valign="top" width="50%"><b>2</b></td>${GAP(8)}<td width="50%"></td></tr></table>`
    );
  });

  it('will take fixed, shared and automatic tracks', async () => {
    const html = await body(cells(4), {
      _a: { display: 'grid', gridTemplateColumns: '80px 1fr 3fr auto' }
    });

    expect(html).toContain(
      'width="80" style="box-sizing: border-box; min-width: 80px;"><b>0'
    );
    expect(html).toContain('width="25%"><b>1');
    expect(html).toContain('width="75%"><b>2');
    expect(html).toContain('<td valign="top"><b>3');
  });

  it('will stack without columns', async () => {
    expect(
      await body(cells(2), {
        _a: {
          display: 'grid',
          gridTemplateColumns: 'none',
          rowGap: 4,
          columnGap: 2
        }
      })
    ).toMatch(
      /^<table width="100%"><tr><td><b>0<\/b><\/td><\/tr><tr><td aria-hidden="true" height="4"/
    );
  });
});

describe('condition', () => {
  const head = async (node: () => any, rules: Rules) => {
    const View = () => <Email>{node()}</Email>;

    style(View, rules);

    const { html } = await render(<View />);

    return {
      css: /<style>(.*)<\/style><\/head>/s
        .exec(html)?.[1]
        .replace(/V\w+-media_max-width_480px-\w+/g, 'x'),
      html: html.replace(/V\w+-media_max-width_480px-\w+/g, 'x')
    };
  };

  it('will send each part to the element that has it', async () => {
    const { css, html } = await head(() => <p _a>Hi</p>, {
      _a: {
        padding: 8,
        $small: { padding: '1rem', margin: 0, color: 'var(--ink)' }
      }
    });

    expect(css).toBe(
      [
        '@media (max-width: 480px){.x{margin: 0 !important;}}',
        '@media (max-width: 480px){.x-cell{padding: 16px !important;}}',
        '@media (max-width: 480px){.x-text{color: #234 !important;}}'
      ].join('\n')
    );
    expect(html).toMatch(
      /<table [^>]*class="x"[^>]*><tbody><tr><td class="x-cell"[^>]*><p class="x-text"/
    );
  });

  it('will stack a row', async () => {
    const { css, html } = await head(
      () => (
        <div _a>
          <b>1</b>
          <b>2</b>
        </div>
      ),
      { _a: { display: 'flex', gap: 4, $small: { flexDirection: 'column' } } }
    );

    expect(css).toBe(
      '@media (max-width: 480px){.x-item{display: block !important; width: 100% !important; box-sizing: border-box !important;}}'
    );
    expect(html.match(/class="x-item"/g)).toHaveLength(3);
  });

  it('will reach a cell that stands for its item', async () => {
    const { html } = await head(
      () => (
        <div _a>
          <div _b>1</div>
        </div>
      ),
      {
        _a: { display: 'flex' },
        _b: { padding: 4, $small: { display: 'none' } }
      }
    );

    expect(html).toMatch(
      /<td class="x" valign="top"|<td valign="top" class="x"/
    );
  });

  it('will write a state plainly', async () => {
    const { css } = await head(
      () => (
        <div _a>
          <a _b href="https://a.b">
            Go
          </a>
        </div>
      ),
      {
        _a: { ':hover': { _b: { color: 'blue' } } },
        _b: { ':hover': { color: 'red' } }
      }
    );

    expect(css).toMatch(/^\.[\w-]+:hover\{color: red !important;\}$/m);
    expect(css).toMatch(
      /^\.[\w-]+-group:hover \.[\w-]+\{color: blue !important;\}$/m
    );
  });

  it('will write a state of the root for the root itself', async () => {
    const { css, html } = await head(
      () => (
        <a _b href="https://a.b">
          Go
        </a>
      ),
      { ':hover': { _b: { color: 'blue' } } }
    );

    expect(css).toMatch(
      /^(\.[\w-]+-group:hover) (\.[\w-]+), \1\2\{color: blue !important;\}$/m
    );

    const [, group, rule] = /^\.([\w-]+):hover \.([\w-]+)/m.exec(css!)!;
    const [, classes] = /<a [^>]*class="([^"]*)"/.exec(html)!;

    expect(classes.split(' ')).toEqual(expect.arrayContaining([group, rule]));
  });

  it('will throw for a change of layout', async () => {
    const change = (rule: object) =>
      head(() => <div _a>Hi</div>, { _a: { display: 'flex', $small: rule } });

    await expect(change({ display: 'grid' })).rejects.toThrow(
      'display: grid in a condition'
    );
    await expect(change({ flexDirection: 'row' })).rejects.toThrow(
      'flex-direction: row in a condition'
    );
    await expect(change({ gap: 4 })).rejects.toThrow('gap in a condition');
    await expect(change({ flex: 1 })).rejects.toThrow('flex in a condition');
  });
});

describe('no equivalent', () => {
  const Card = () => (
    <div _a>
      <div _b>Hi</div>
    </div>
  );

  let rules: any = {};

  style(Card, () => rules);

  const refuse = (a: object, b: object = {}) => {
    const View = () => (
      <div _a>
        <div _b>Hi</div>
      </div>
    );

    rules = {};
    style(View, { _a: a, _b: b } as any);

    return expect(
      render(
        <Email>
          <View />
        </Email>
      )
    ).rejects;
  };

  it('will name the property, element and component', async () => {
    await refuse({ position: 'absolute' }).toThrow(
      'position on <div _a> in View has no equivalent in email.'
    );
    await expect(
      render(
        <Email>
          <div style={{ float: 'left' } as any}>Hi</div>
        </Email>
      )
    ).rejects.toThrow('float on <div> has no equivalent in email.');
  });

  it('will refuse values', async () => {
    await refuse({ width: 'calc(100% - 4px)' }).toThrow('calc() on');
    await refuse({ width: '50vw' }).toThrow('width: 50vw on');
    await refuse({ display: 'contents' }).toThrow('display: contents on');
  });

  it('will refuse a list of sizes in an inline style', async () => {
    const show = (style: any) => render(<p style={style}>Hi</p>);

    await expect(show({ padding: [12, 24] })).rejects.toThrow(
      'padding: 12,24 on <p> is not valid CSS.'
    );
    await show({ borderTop: '1px solid rgb(0, 0, 0)' });
  });

  it('will refuse layout tables cannot do', async () => {
    const flex = { display: 'flex' };

    await refuse({ ...flex, flexWrap: 'wrap' }).toThrow('flex-wrap: wrap');
    await refuse({ ...flex, flexDirection: 'row-reverse' }).toThrow(
      'row-reverse'
    );
    await refuse({ ...flex, justifyContent: 'space-around' }).toThrow(
      'space-around'
    );
    await refuse({ ...flex, alignItems: 'last baseline' }).toThrow(
      'align-items'
    );
    await refuse({ ...flex, gap: '1em' }).toThrow('gap: 1em');
    await refuse(flex, { alignSelf: 'anchor-center' }).toThrow('align-self');
    await refuse(flex, { marginLeft: 'auto' }).toThrow('margin: auto in a row');
    await refuse({
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, 90px)'
    }).toThrow('grid-template-columns');
    await expect(
      render(
        <Email>
          <span style={{ display: 'flex' }}>Hi</span>
        </Email>
      )
    ).rejects.toThrow('display: flex on <span>');
  });

  it('will drop what does no harm', async () => {
    const { html } = await render(
      <Email>
        <b
          style={{
            position: 'relative',
            zIndex: 1,
            transition: 'all 1s',
            order: 0,
            gap: 4,
            flex: 1,
            flexWrap: 'nowrap'
          }}>
          Hi
        </b>
      </Email>
    );

    expect(html).toContain('<b>Hi</b>');
  });
});

describe('long text', () => {
  const url = 'https://example.com/a/long/address';

  it('will let a printed URL break, so it fits a phone', async () => {
    expect(await body(() => <p>See {url}</p>)).toBe(
      `<p style="word-break: break-word;">See ${url}</p>`
    );
    expect(await body(() => <p>See a site</p>)).toBe('<p>See a site</p>');
  });

  it('will keep a choice of its own, or of an element around', async () => {
    expect(
      await body(() => <p style={{ wordBreak: 'keep-all' }}>{url}</p>)
    ).toContain('style="word-break: keep-all;"');
    expect(
      await body(() => (
        <div style={{ wordBreak: 'keep-all' }}>
          <p>{url}</p>
        </div>
      ))
    ).toContain(`<p>${url}</p>`);
  });

  it('will leave a row, a cell and what is not shown', async () => {
    const row = { display: 'flex' };
    const grid = { display: 'grid', gridTemplateColumns: '1fr 1fr' };

    for (const node of [
      <div style={row}>
        <p>{url}</p>
        <p style={{ flex: 1 }}>b</p>
      </div>,
      <div style={row}>
        {url}
        <b>b</b>
      </div>,
      <div style={grid}>
        <p>{url}</p>
      </div>,
      <table>
        <tr>
          <td>{url}</td>
        </tr>
      </table>,
      <div style={{ display: 'none' }}>{url}</div>
    ])
      expect(await body(() => node)).not.toContain('break-word');
  });

  it('will count characters, not how they are escaped', async () => {
    expect(await body(() => <p>{'a&b&c&d&e&f&g'}</p>)).not.toContain('break');
  });
});

describe('values', () => {
  it('will write out rem, variables and logical names', async () => {
    expect(
      await body(
        () => (
          <b _a>
            <i _z>Hi</i>
          </b>
        ),
        {
          _a: {
            '--gap': 'calc(1px)',
            '--gap2': 'var(--none, var(--ink))',
            margin: ['0.5rem', '-1rem'],
            marginInline: 4
          },
          _z: {
            color: 'var(--gap2)',
            textAlign: 'end',
            inlineSize: 5,
            minBlockSize: 6,
            borderInlineStart: '1px solid',
            borderBlockColor: 'red',
            textIndent: 0
          }
        }
      )
    ).toBe(
      '<b style="margin: 8px -16px; margin-left: 4px; margin-right: 4px;">' +
        '<i style="color: #234; text-align: right; width: 5px; min-height: 6px; border-left: 1px solid; border-top-color: red; border-bottom-color: red; text-indent: 0;">Hi</i></b>'
    );
  });

  it('will follow direction', async () => {
    expect(
      await body(
        () => (
          <section dir="rtl">
            <b _a>
              <i dir="ltr" _a />
            </b>
          </section>
        ),
        { _a: { textAlign: 'start', paddingInlineStart: 3 } }
      )
    ).toBe(
      '<div dir="rtl"><b style="text-align: right; padding-right: 3px;"><i dir="ltr" style="text-align: left; padding-left: 3px;"></i></b></div>'
    );
  });

  it('will throw for a variable without a value', async () => {
    const color = (value: string, more = {}) =>
      render(
        <Email>
          <b style={{ ...more, color: value }}>Hi</b>
        </Email>
      );

    await expect(color('var(--nope)')).rejects.toThrow(
      '--nope on <b> has no value'
    );
    await expect(
      color('var(--a)', { '--a': 'var(--b)', '--b': 'var(--a)' })
    ).rejects.toThrow('has no value');
  });
});
