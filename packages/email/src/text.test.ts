import { describe, expect, it } from 'vitest';

import { toText } from './text';

describe('toText', () => {
  it('will separate paragraphs, lines and cells', () => {
    expect(
      toText(
        '<h1>Title</h1>\n<p>One\n  two <b>three</b>.</p>' +
          '<table><tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></tbody></table>' +
          '<div>x<br>y<br><br><br>z</div>w'
      )
    ).toBe('Title\n\nOne two three.\n\na b\nc\nx\ny\n\nz\nw');
  });

  it('will write links beside their labels', () => {
    expect(
      toText(
        '<p><a href="https://a.b/?x=1&amp;y=2">Open</a> now, ' +
          '<a href="https://a.b">https://a.b</a>, ' +
          '<a href="mailto:me@a.b">me@a.b</a>, <a href="tel:555">Call</a>, ' +
          '<a href="#top">Top</a>, <a>none</a>, ' +
          '<a href="https://c.d"><img src="x"></a></p>'
      )
    ).toBe(
      'Open (https://a.b/?x=1&y=2) now, https://a.b, me@a.b, Call (555), Top, none, https://c.d'
    );
  });

  it('will mark list items', () => {
    expect(
      toText(
        '<p>List</p><ul><li>a<ol><li>one</li><li></li><li>three</li></ol></li><li>b</li></ul><p>End</p><li>loose</li>'
      )
    ).toBe('List\n\n- a\n1. one\n3. three\n- b\n\nEnd\n\n- loose');
  });

  it('will write rules and image descriptions', () => {
    expect(toText('<img alt="Logo"><hr><p>Text</p><img alt="">')).toBe(
      'Logo\n\n---\n\nText'
    );
  });

  it('will leave out what a reader does not see', () => {
    expect(
      toText(
        '<!DOCTYPE html><html><head><title>t</title></head><style>a{}</style>' +
          '<div style="color: red; display: none;">no<div>no</div>no</div>' +
          '<!--[if mso]><i>no</i><![endif]--><p hidden="">no</p><img hidden alt="no">' +
          '<p title="a hidden display: none">yes</p>'
      )
    ).toBe('yes');
  });

  it('will read stray closing tags', () => {
    expect(toText('a</a></ul>b')).toBe('a\n\nb');
  });

  it('will decode entities once', () => {
    expect(
      toText('&amp;lt; &lt;b&gt; &quot;&nbsp;&#39;&#x2019; &bogus; 1 < 2')
    ).toBe('&lt; <b> " \'\u2019 &bogus; 1 < 2');
  });
});
