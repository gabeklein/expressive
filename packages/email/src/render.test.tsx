import { describe, expect, it, vi } from 'vitest';

import { warned } from '../test.setup';
import { Button, Css, Email, render } from '.';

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

  it.each([
    ['form', <form />],
    ['script', <script>{'x'}</script>],
    ['svg', <svg />],
    ['video', <video src="https://a.b/c.mp4" />]
  ])('will throw for <%s>', async (tag, node) => {
    await expect(render(node)).rejects.toThrow(
      `<${tag}> has no equivalent in email.`
    );
  });

  it('will throw for a button, naming what to use', async () => {
    await expect(
      render(
        <div style={{ display: 'flex' }}>
          <button>Go</button>
        </div>
      )
    ).rejects.toThrow('Use Button');
  });

  it('will keep structured data', async () => {
    const data = '{"@type":"Order"}';
    const { html, text } = await render(
      <div>
        <script type="application/ld+json">{data}</script>Hi
      </div>
    );

    expect(html).toContain(`>${data}</script>`);
    expect(text).toBe('Hi');
  });

  it.each([
    ['href="/a"', <a href="/a">x</a>],
    ['href="a/b"', <a href="a/b">x</a>],
    ['href="//a.b"', <a href="//a.b">x</a>],
    ['href=""', <a href="">x</a>],
    ['href="localhost:3000/a"', <a href="localhost:3000/a">x</a>],
    ['href="www.a.b:80"', <a href="www.a.b:80">x</a>],
    ['href="javascript:x()"', <a href="javascript:x()">x</a>],
    ['src="./a.png"', <img alt="" src="./a.png" />],
    [
      'background-image: url(/a.png)',
      <p style={{ backgroundImage: 'url("/a.png")' }}>x</p>
    ]
  ])('will throw for %s', async (what, node) => {
    await expect(render(node)).rejects.toThrow(
      new RegExp(
        `^${what.replace(/[.()?]/g, '\\$&')} on <\\w+> needs an absolute`
      )
    );
  });

  it.each([
    'https://a.b',
    'mailto:a@b.c',
    'tel:1',
    'sms:12345?body=hi',
    'http://localhost:3000/a',
    'cid:logo',
    '#top',
    '{{unsubscribe}}',
    '%unsubscribe_url%',
    '*|UNSUB|*'
  ])('will take %s as a link', async (href) => {
    const { html } = await render(<a href={href}>x</a>);

    expect(html).toContain(`href="${href}"`);
  });

  it('will throw for a link without an href, naming its component', async () => {
    await expect(
      render(<Button href={undefined as unknown as string}>Go</Button>)
    ).rejects.toThrow('<a> in Button has no href, so it links nowhere.');

    await expect(render(<a className="Footer-link">Go</a>)).rejects.toThrow(
      /^<a> has no href/
    );
    expect((await render(<a id="top">x</a>)).html).toContain('id="top"');
  });

  it('will say why an async component does not render', async () => {
    const Late: any = async () => <p>Hi</p>;

    await expect(render(<Late />)).rejects.toThrow(
      'Late() resolved no component.'
    );
  });

  it('will warn once of what clients show badly', async () => {
    const node = (
      <div>
        <img src="https://a.b/c.png" />
        <p style={{ color: 'oklch(50% 0.1 20)' }}>{'x'.repeat(110_000)}</p>
      </div>
    );

    expect(Object.keys(await render(node))).toEqual(['html', 'text']);
    await render(node);

    const said = warned.mock.calls.map(([message]) => message);

    expect(said).toEqual([
      expect.stringContaining('has no alt'),
      expect.stringContaining('color: oklch(50% 0.1 20) on <p> is ignored'),
      expect.stringMatching(/This email is 11\d KB/)
    ]);
    warned.mockReset();
  });

  it('will not warn in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    await render(<img src="https://a.b/production.png" />);
    vi.stubEnv('NODE_ENV', undefined);
    await render(<img src="https://a.b/production.png" />);
    vi.unstubAllEnvs();
  });
});
