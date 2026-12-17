/** A call's path with each `:name` filled from `pathname`, the page it's made from - throws when that page sits outside the params. */
export function calledAt(at: string, name: string, pathname: string): string {
  const pattern = at.split("/");
  const path = pathname.split("/");
  const last = pattern.findLastIndex(part => part.startsWith(":"));
  const missing = pattern.slice(0, last + 1).findIndex((part, i) => (part.startsWith(":") ? !path[i] : part.toLowerCase() !== path[i]?.toLowerCase()));

  if (missing < 0) return pattern.map((part, i) => (part.startsWith(":") ? path[i] : part)).join("/");

  const lacks = pattern[missing].startsWith(":") ? pattern[missing].slice(1) : pattern.slice(0, missing + 1).join("/");

  throw new Error(`${name}() is served at ${at}/${name}, and ${pathname} has no ${lacks} to fill it from - call it from a page under ${pattern.slice(0, last + 1).join("/")}.`);
}
