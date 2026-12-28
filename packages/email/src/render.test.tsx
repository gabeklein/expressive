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
    $small: { padding: 8 }
  },
  _name: { color: 'red', msoTextRaise: 2 }
});

describe('render', () => {
  it('will inline styles and keep only classes in use', async () => {
    const { html } = await render(
      <Email>
        <Card />
      </Email>
    );

    expect(html).toContain('<b style="color: red; mso-text-raise: 2px;">');
    expect(html).toContain(
      'padding: 24px; mso-padding-alt: 4px 8px; mso-line-height-rule: exactly; mso-hide: none;'
    );
    expect(html).toMatch(/<table [^>]*class="own"/);
    expect(html).toMatch(/<td class="Card_card-media[\w-]+-cell"/);
    expect(html).toMatch(
      /<style>@media \(max-width: 480px\)\{\.Card_card-media[\w-]+-cell\{padding: 8px !important;\}\}<\/style><\/head>/
    );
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

  it('will throw where there is nothing to send', async () => {
    await expect(render(null)).rejects.toThrow('nothing to send');
  });

  it('will throw for a document of your own without a head', async () => {
    await expect(
      render(
        <html>
          <body>Hi</body>
        </html>
      )
    ).rejects.toThrow('needs a <head>');
  });
});
