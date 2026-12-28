import { describe, expect, it } from 'vitest';

import { warned } from '../test.setup';
import { Column, Container, Email, Row, Section, Text, render } from '.';

describe('layout', () => {
  it('will nest presentation tables', async () => {
    const { html, text } = await render(
      <Email>
        <Container style={{ maxWidth: 480 }}>
          <Section>
            <Row>
              <Column width="50%">a</Column>
              <Column>b</Column>
            </Row>
          </Section>
        </Container>
      </Email>
    );

    expect(html.match(/<table[^>]* role="presentation"/g)).toHaveLength(3);
    expect(html).toContain('style="max-width: 480px;"');
    expect(html).toContain('<tr><td width="50%">a</td><td>b</td></tr>');
    expect(text).toBe('a b');
  });

  it('will warn once of content outside a Column', async () => {
    const letter = () =>
      render(
        <Email>
          <Row>secret</Row>
          <Row>
            <Column>a</Column>
            <Text>secret</Text>
          </Row>
        </Email>
      );

    await letter();
    await letter();

    const said = warned.mock.calls.map(([message]) => message);

    expect(said).toEqual([
      'Text is directly in a table row, so clients move it out of the table. Wrap it in a <Column>.',
      '<p> is directly in a table row, so clients move it out of the table. Wrap it in a <Column>.'
    ]);
    warned.mockReset();
  });
});
