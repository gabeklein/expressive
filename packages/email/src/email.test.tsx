import { describe, expect, it } from 'vitest';

import '../test.setup';
import { Email, render } from '.';

describe('Email', () => {
  it('will render a document', async () => {
    const { html } = await render(
      <Email lang="fr" style={{ backgroundColor: '#eee' }}>
        Salut
      </Email>
    );

    expect(html).toMatch(/^<!DOCTYPE html PUBLIC .*<html dir="ltr" lang="fr">/);
    expect(html).toMatch(
      /<body style="[^"]*background-color: #eee;[^"]*">Salut</
    );
  });

  it('will hide the preview, padded to keep the body out of it', async () => {
    const { html, text } = await render(<Email preview="Soon">Body</Email>);
    const [, preview] = /<div style="[^"]*display: none;[^>]*>([^<]*)</.exec(
      html
    )!;

    expect(preview.startsWith('Soon&nbsp;\u200C')).toBe(true);
    expect(text).toBe('Body');
  });

  it('will not pad a long preview', async () => {
    const preview = 'x'.repeat(200);
    const { html } = await render(<Email preview={preview}>Body</Email>);

    expect(html).toContain(`>${preview}</div>`);
  });

  it('will write its base type on the cells of a table', async () => {
    const { html } = await render(
      <Email>
        <div style={{ padding: 8 }}>Hi</div>
      </Email>
    );

    expect(html).toContain(
      '<td style="padding: 8px; font-family: Helvetica, Arial, sans-serif; font-size: 16px;">Hi</td>'
    );
  });

  it('will nest, an inner one overriding only what it sets', async () => {
    const { html } = await render(
      <Email lang="fr" preview="Outer" style={{ color: 'red', margin: 4 }}>
        <Email preview="Inner" style={{ color: 'blue' }}>
          <p>Salut</p>
        </Email>
      </Email>
    );

    expect(html.match(/<body/g)).toHaveLength(1);
    expect(html).toContain('lang="fr"');
    expect(html).toContain('>Inner&nbsp;');
    expect(html).not.toContain('Outer');
    expect(html).toMatch(/<body style="[^"]*margin: 4px;[^"]*color: blue;/);
  });

  it('will write the same document without one', async () => {
    const Body = () => <p style={{ padding: 8 }}>Hi</p>;

    expect(await render(<Body />)).toEqual(
      await render(
        <Email>
          <Body />
        </Email>
      )
    );
  });
});
