import { describe, expect, it } from 'vitest';

import '../test.setup';
import { Css, Email, render } from '.';

class Pack extends Css {
  readonly $small = '@media (max-width: 480px)';
}

const style = Pack.use();

const Card = () => (
  <div _card className="own">
    <b _name>Name</b>
  </div>
);

style(Card, {
  _card: {
    padding: 24,
    msoPaddingAlt: [4, 8],
    msoLineHeightRule: 'exactly',
    msoHide: 'none',
    $small: { padding: '8px !important' }
  },
  _name: { color: 'red', msoTextRaise: 2 }
});

describe('render', () => {
  it('will inline styles and drop the classes they came from', async () => {
    const { html } = await render(
      <Email>
        <Card />
      </Email>
    );

    expect(html).toContain('<b style="color: red; mso-text-raise: 2px;">');
    expect(html).toContain(
      'padding: 24px; mso-padding-alt: 4px 8px; mso-line-height-rule: exactly; mso-hide: none;'
    );
  });

  it('will keep media queries in the head, under their classes', async () => {
    const { html } = await render(
      <Email>
        <Card />
      </Email>
    );
    const [, name] =
      /<style>@media \(max-width: 480px\)\{\.([\w-]+)\{padding: 8px !important;\}\}<\/style><\/head>/.exec(
        html
      )!;
    const [, names] = /<div class="([^"]*)"/.exec(html)!;

    expect(names.split(' ').sort()).toEqual([name, 'own'].sort());
  });

  it('will put a title in the head', async () => {
    const { html, text } = await render(
      <Email>
        <title>Receipt</title>
        Body
      </Email>
    );

    expect(html).toContain('<title>Receipt</title></head>');
    expect(text).toBe('Body');
  });

  it('will escape content in both parts', async () => {
    const { html, text } = await render(<Email>{'<script>x</script>'}</Email>);

    expect(html).toContain('&lt;script&gt;');
    expect(text).toBe('<script>x</script>');
  });

  it('will reject when rendering throws', async () => {
    const Bad = () => {
      throw new Error('bad date');
    };

    await expect(
      render(
        <Email>
          <Bad />
        </Email>
      )
    ).rejects.toThrow('bad date');
  });

  it('will render a document of your own', async () => {
    const { html } = await render(
      <html>
        <head />
        <body>Hi</body>
      </html>
    );

    expect(html).toMatch(/<html><head><\/head><body>Hi<\/body><\/html>$/);
  });

  it('will throw without a document', async () => {
    await expect(render(<p>Hi</p>)).rejects.toThrow('wrap it in <Email>');
    await expect(
      render(
        <html>
          <body>Hi</body>
        </html>
      )
    ).rejects.toThrow('wrap it in <Email>');
  });
});
