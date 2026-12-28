import { describe, expect, it } from 'vitest';

import '../test.setup';
import { Button, Email, Heading, Hr, Link, Text, render } from '.';

const body = async (node: any) => {
  const { html } = await render(<Email>{node}</Email>);

  return html.replace(/^.*<body[^>]*>|<\/body><\/html>$/g, '');
};

describe('content', () => {
  it('will render elements with their styles inline', async () => {
    expect(await body(<Text id="a">Hi</Text>)).toBe(
      '<p id="a" style="margin: 16px 0; font-size: 16px; line-height: 24px;">Hi</p>'
    );
    expect(await body(<Hr />)).toMatch(/^<hr style="width: 100%;/);
  });

  it('will let style override defaults', async () => {
    expect(await body(<Text style={{ fontSize: 12 }}>Hi</Text>)).toContain(
      'font-size: 12px'
    );
  });

  it('will render a heading by level', async () => {
    expect(await body(<Heading>A</Heading>)).toMatch(/^<h1 .*<\/h1>$/);
    expect(await body(<Heading level={3}>A</Heading>)).toMatch(
      /^<h3 .*<\/h3>$/
    );
  });

  it('will open links in a new tab unless told', async () => {
    expect(await body(<Link href="https://a.b/c">A</Link>)).toContain(
      'target="_blank" href="https://a.b/c"'
    );
    expect(
      await body(
        <Link href="https://a.b/c" target="_self">
          A
        </Link>
      )
    ).toContain('target="_self"');
  });
});

describe('Button', () => {
  it('will pad for Outlook as elsewhere', async () => {
    const html = await body(<Button href="https://a.b/c">Go</Button>);

    expect(html).toContain('padding: 12px 20px;');
    expect(html).toContain('mso-padding-alt: 0;');
    expect(html).toContain(
      '<!--[if mso]><i style="mso-font-width:500%;mso-text-raise:18" hidden>&#8202;&#8202;</i><![endif]--><span style="mso-text-raise: 9px;">Go</span>'
    );
  });

  it('will take its own style', async () => {
    const html = await body(
      <Button
        href="https://a.b/c"
        style={{ padding: '8px 0', backgroundColor: 'red' }}>
        Go
      </Button>
    );

    expect(html).toContain('mso-font-width:0%');
    expect(html).toContain('background-color: red;');
    expect(html).not.toContain('#000000');
  });

  it('will read as a link in text', async () => {
    const { text } = await render(
      <Email>
        <Button href="https://a.b">Go</Button>
      </Email>
    );

    expect(text).toBe('Go (https://a.b)');
  });
});
