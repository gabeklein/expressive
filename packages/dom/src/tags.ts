const ALIASES: Record<string, string> = {
  acceptCharset: 'accept-charset',
  autoFocus: 'autofocus',
  contentEditable: 'contenteditable',
  htmlFor: 'for',
  httpEquiv: 'http-equiv'
};
const ENUMERATED = ['contentEditable', 'contenteditable', 'draggable', 'spellcheck'];
const HOISTED = new Set(['title', 'meta', 'link']);
const SVG = 'http://www.w3.org/2000/svg';
const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW = new Set(['script', 'style']);
const BOOLEAN = new Set(
  ('allowfullscreen async autofocus autoplay checked controls default defer disabled formnovalidate hidden inert ismap ' +
  'itemscope loop multiple muted nomodule novalidate open playsinline readonly required reversed selected').split(' ')
);

function isEvent(key: string) {
  return /^on[A-Z]/.test(key);
}

function isHoisted(type: unknown, props: Record<string, any>) {
  return HOISTED.has(type as string) && props.itemProp == null && props.itemprop == null;
}

const DETAIL = /^(og:(?:image|video|audio)):.+/;

/**
 * What a head element says about the page, which one other element says at a time. Undefined for one that adds up, as a stylesheet does.
 *
 * `og:image:width` belongs to `og:image`, so an image is replaced with its details.
 */
function headKey(tag: string, get: (name: string) => unknown) {
  if (tag == 'title') return tag;
  if (tag == 'link') return String(get('rel')).toLowerCase() == 'canonical' ? 'canonical' : undefined;

  const name = tag == 'meta' && (get('name') || get('property'));

  return name ? `meta ${String(name).toLowerCase().replace(DETAIL, '$1')}` : undefined;
}

/** An element every document has already. */
function isDocument(type: unknown) {
  return type == 'html' || type == 'head' || type == 'body';
}

function isStringified(key: string) {
  return key.startsWith('aria-') || key.startsWith('data-') || ENUMERATED.includes(key);
}

export { ALIASES, BOOLEAN, RAW, SVG, VOID, headKey, isDocument, isEvent, isHoisted, isStringified };
