export interface Match {
  params: Record<string, string>;
}

/**
 * Match a `path` against a route `pattern`. Returns captured params on success,
 * or null on no match.
 *
 * - Literal segments match case-insensitively.
 * - `:name` segments capture into `params.name`, decoded - as written when one doesn't decode.
 * - Trailing `*` is a catch-all that matches zero or more remaining segments,
 *   captured into `params['*']` as written in the URL, as decoding would lose which `/` separate them.
 * - Trailing slashes are normalized (treated as equivalent).
 */
export function matchPattern(pattern: string, path: string): Match | null {
  const patternParts = split(pattern);
  const pathParts = split(path);
  const catchAll = patternParts[patternParts.length - 1] === '*';
  const fixed = catchAll ? patternParts.length - 1 : patternParts.length;

  if (catchAll ? pathParts.length < fixed : pathParts.length !== fixed)
    return null;

  const params: Record<string, string> = {};

  for (let i = 0; i < fixed; i++) {
    const p = patternParts[i];
    const v = pathParts[i];
    if (p.startsWith(':'))
      params[p.slice(1)] = decode(v);
    else if (p.toLowerCase() !== v.toLowerCase())
      return null;
  }

  if (catchAll) params['*'] = pathParts.slice(fixed).join('/');

  return { params };
}

/**
 * Compose a parent base with a relative or absolute `to` pattern, producing
 * the full pattern used for matching. Absolute `to` (leading `/`) ignores base.
 */
export function fullPattern(base: string, to: string): string {
  if (to.startsWith('/')) return to;
  if (!to) return base;
  return base + '/' + to;
}

/**
 * The "own" portion of a `to` pattern that children compose against as their
 * base. Strips trailing catch-all (`/*` or `*`) since catch-all is for
 * matching, not nesting. Empty / pure catch-all yields ''.
 */
export function patternSegment(to: string): string {
  if (!to || to === '*') return '';
  const slashed = to.startsWith('/') ? to : '/' + to;
  return slashed.replace(/\/?\*$/, '');
}

/**
 * The concrete prefix of `path` that `pattern` claims, with `:param` segments
 * taking their value from the corresponding path segment. Literal segments must
 * agree (case-insensitive). Returns null when they don't, or when `path` is
 * shorter than `pattern`. Trailing catch-all should be stripped by the caller -
 * this matches a fixed-length prefix only.
 */
export function fillPath(pattern: string, path: string): string | null {
  const pat = split(pattern);
  const parts = split(path);

  if (parts.length < pat.length) return null;

  for (let i = 0; i < pat.length; i++) {
    const p = pat[i];
    if (!p.startsWith(':') && p.toLowerCase() !== parts[i].toLowerCase())
      return null;
  }

  return '/' + parts.slice(0, pat.length).join('/');
}

/** The `:param` names declared in a pattern, in order (colon stripped). */
export function paramNames(pattern: string): string[] {
  return split(pattern).filter((p) => p.startsWith(':')).map((p) => p.slice(1));
}

/**
 * Substitute a pattern's `:param` segments from a params map, encoded. One absent
 * from the map keeps its segment of `path`, as written, or without a `path` is
 * left in place (`:name`), so the caller can detect it as unresolved. Literal
 * segments pass through unchanged.
 */
export function fillParams(pattern: string, params: Record<string, string | undefined>, path = ''): string {
  const current = split(path);
  const parts = split(pattern).map((p, i) => {
    if (!p.startsWith(':')) return p;

    const value = params[p.slice(1)];

    if (value === undefined) return current[i] ?? p;
    if (/^\.{0,2}$/.test(value))
      throw new Error(`Route "${pattern}" cannot set param "${p.slice(1)}" to "${value}" - a URL drops an empty, "." or ".." segment.`);

    return encodeURIComponent(value);
  });

  return '/' + parts.join('/');
}

function decode(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function split(path: string) {
  const trimmed = path.replace(/^\/+|\/+$/g, '');
  return trimmed === '' ? [] : trimmed.split('/');
}

export function assertAbsolute(to: string) {
  if (!to.startsWith('/'))
    throw new Error(
      `Router.go requires an absolute path; got "${to}". Relative paths must be resolved via a Route (e.g. Route.get().go).`
    );
}

export function isExternal(to: string): boolean {
  return /^[a-z][a-z\d+.-]*:/i.test(to) || to.startsWith('//');
}

export function toUrl(url: string, base = '/'): URL {
  return new URL(url, 'router://_' + base);
}

/**
 * Collapse `.`/`..` and stray slashes without touching browser globals, and
 * canonicalize the query so stored urls match the `url` getter byte-for-byte.
 */
export function normalize(to: string): string {
  return canonicalize(to);
}

/**
 * Re-serialize a url's query through the map model (last value per key,
 * `URLSearchParams` encoding) so it is identical to what the `url` getter emits.
 * This is what makes the history-dedup a sound string comparison.
 */
export function canonicalize(url: string): string {
  const { pathname, searchParams, hash } = toUrl(url);
  const search = searchOf(new Map(searchParams));
  return pathname + (search ? '?' + search : '') + hash;
}

/** Canonical query serialization: skips `undefined`, last-value-per-key, form encoding. */
export function searchOf(entries: Iterable<readonly [string, string | undefined]>): string {
  const params = new URLSearchParams();

  for (const [key, value] of entries)
    if (value !== undefined) params.append(key, value);

  return params.toString();
}
