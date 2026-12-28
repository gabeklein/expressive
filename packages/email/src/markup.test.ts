import { describe, expect, it } from 'vitest';

import { declarations, parse, serialize, split, write } from './markup';

describe('markup', () => {
  it('will write what it read', () => {
    const html =
      '<!--[if mso]><i a="1"><![endif]--><p title="a &quot;b&quot; &amp; c&nbsp;&lt;" class="x y" style="color: red;">1 &lt; 2<br><img src="/a"></p><script>if (a < b) "</p>"</script>';

    expect(serialize(parse(html))).toBe(html);
  });

  it('will read loose markup', () => {
    expect(
      serialize(
        parse(`<P id=a data-b='c' hidden>one</b><b>two</p>three<style>a{}`)
      )
    ).toBe(
      '<p id="a" data-b="c" hidden="">one<b>two</b></p>three<style>a{}</style>'
    );
  });

  it('will split outside quotes and parentheses', () => {
    expect(split('a "b c" url(d e) f(g (h i) j)', /^\s$/)).toEqual([
      'a',
      '"b c"',
      'url(d e)',
      'f(g (h i) j)'
    ]);
  });

  it('will keep the last of a repeated declaration, in its place', () => {
    expect(
      write(declarations(`color: red; background: url("a;b:c"); color: blue`))
    ).toBe('background: url("a;b:c"); color: blue;');
  });
});
