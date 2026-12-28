const TOKEN =
  /<!--[\s\S]*?-->|<![^>]*>|<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</gi;
const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|wbr)$/;
const UNREAD = /^(?:head|script|style|title)$/;
const PARAGRAPH = /^(?:p|h[1-6]|ul|ol|blockquote|pre)$/;
const LINE = /^(?:address|article|div|footer|header|li|main|section|table|tr)$/;
const ENTITIES = new Map([
  ['amp', '&'],
  ['apos', "'"],
  ['gt', '>'],
  ['lt', '<'],
  ['nbsp', ' '],
  ['quot', '"']
]);

function decode(value: string) {
  return value.replace(
    /&(?:#(\d{1,6})|#x([\da-f]{1,5})|([a-z]+));/gi,
    (match, decimal?: string, hex?: string, name?: string) =>
      name
        ? (ENTITIES.get(name) ?? match)
        : String.fromCodePoint(decimal ? +decimal : parseInt(hex!, 16))
  );
}

function attribute(source: string, name: string) {
  const found = new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(source);

  return found ? decode(found[1]).trim() : '';
}

function hidden(attributes: string) {
  return (
    /(?:^|[^-\w])display:\s*none/i.test(attribute(attributes, 'style')) ||
    /\shidden(?=[\s=]|$)/i.test(attributes.replace(/"[^"]*"/g, ''))
  );
}

/** The text a reader would see in rendered markup, links written out beside their labels. */
export function toText(html: string) {
  const links: [href: string, start: number][] = [];
  const lists: number[] = [];
  let output = '';
  let marker = '';
  let breaks = 0;
  let space = false;
  let skipped = '';
  let depth = 0;

  function gap(lines: number) {
    breaks = Math.max(breaks, lines);
  }

  function write(value: string) {
    if (output) output += breaks ? '\n'.repeat(breaks) : space ? ' ' : '';

    output += marker + value;
    marker = '';
    breaks = 0;
    space = false;
  }

  function open(tag: string, attributes: string) {
    if (tag == 'br') breaks = Math.min(breaks + 1, 2);
    else if (tag == 'td' || tag == 'th') space = true;
    else if (tag == 'a')
      links.push([attribute(attributes, 'href'), output.length]);
    else if (tag == 'ul') lists.push(NaN);
    else if (tag == 'ol') lists.push(0);
    else if (tag == 'li') {
      const last = lists.length - 1;

      marker = lists[last] >= 0 ? `${++lists[last]}. ` : '- ';
    } else if (tag == 'hr') {
      gap(2);
      write('---');
      gap(2);
    } else if (tag == 'img') {
      const alt = attribute(attributes, 'alt');

      if (alt) write(alt);
    }
  }

  function close(tag: string) {
    if (tag == 'li') marker = '';
    else if (tag == 'ul' || tag == 'ol') lists.pop();
    else if (tag == 'a') {
      const [href, start] = links.pop() || ['', 0];
      const label = output.slice(start).trim();
      const target = href.replace(/^(?:mailto|tel):/i, '');

      if (!target || target[0] == '#' || label == target) return;
      if (label) output += ` (${target})`;
      else write(target);
    }
  }

  for (const [token, closing, name, attributes] of html.matchAll(TOKEN)) {
    const tag = name?.toLowerCase();

    if (skipped) {
      if (tag == skipped) depth += closing ? -1 : 1;
      if (!depth) skipped = '';
    } else if (tag) {
      if (!closing && (UNREAD.test(tag) || hidden(attributes))) {
        depth = VOID.test(tag) ? 0 : 1;
        skipped = depth ? tag : '';
        continue;
      }

      if (PARAGRAPH.test(tag))
        gap(lists.length > (closing ? 1 : 0) && /^[uo]l$/.test(tag) ? 1 : 2);
      else if (LINE.test(tag)) gap(1);

      if (closing) close(tag);
      else open(tag, attributes);
    } else if (token[0] != '<' || token == '<') {
      const words = decode(token.replace(/\s+/g, ' ').trim());

      if (/^\s/.test(token)) space = true;
      if (words) write(words);
      if (/\s$/.test(token)) space = true;
    }
  }

  return output.trim();
}
