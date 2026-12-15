import type { Route } from "@expressive/router";

import { NUMBER } from "../number";
import type { Key } from "../vite/params";

/** A route's own param: its tag, and the key of the `[name]` it serves - none for a route below one. */
export interface Level {
  tag: string;
  key?: Key;
}

/** A generated route's params - its own level, and those of the `[name]`s above it. */
export interface Bound {
  level: Level;
  // Static names beside its own key - a param never takes one.
  taken?: string[];
  above?: Key[];
}

const BOUND = new WeakMap<Route, Bound>();

export const boundOf = (route: Route): Bound | undefined => BOUND.get(route.is);

export const bind = (route: Route, bound: Bound) => void BOUND.set(route.is, bound);

/** Whether a route's own path fills its key - a param in its `to`, which a rest's `*` isn't. */
const carries = (route: Route) => route.to.split("/").some(part => part.startsWith(":"));

const rawOf = (match: Record<string, string>, key: Key): string | undefined => (key.kind === "rest" ? match["*"] : match[key.name]);

/** A segment decoded - as written when it isn't valid, as on the server. */
const decode = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

/** Whether a matched route's segment converts - a number key holds a number, and no static name beside it is taken. */
export function valid(route: Route, { level: { key }, taken }: Bound): boolean {
  const { match } = route;
  const raw = match && key && rawOf(match, key);
  const value = raw === undefined ? undefined : decode(raw);

  return value === undefined || (!taken?.includes(value.toLowerCase()) && (key!.kind !== "number" || NUMBER.test(value)));
}

/** A matching route's params, decoded and converted. */
export function values(route: Route, bound: Bound, match = route.match!): Record<string, unknown> {
  const keys = [...(bound.above ?? []), bound.level.key].filter(key => key !== undefined);

  return Object.fromEntries(keys.map(key => {
    const raw = rawOf(match, key);

    return [key.name, key.kind === "rest" ? (raw ? raw.split("/").map(decode) : []) : raw === undefined ? key.value : key.kind === "number" ? Number(decode(raw)) : decode(raw)];
  }));
}

const nearest = (route: Route | undefined): [Route, Bound] | undefined => {
  for (let at = route; at; at = at.parent) {
    const bound = boundOf(at);
    if (bound) return [at, bound];
  }
};

/** A relative path resolved below a bare path, with the default it left out filled in. */
export function filled(route: Route, resolved: string): string {
  const [at, bound] = nearest(route) ?? [];

  if (!at) return resolved;

  const { key } = bound!.level;
  const base = at.router.anchor(at).slice(0, -1);
  const below = resolved.slice(base.length);

  if (!key || key.kind === "rest" || carries(at) || !resolved.startsWith(base + "/") || /^\/([?#]|$)/.test(below)) return resolved;

  return `${base}/${encodeURIComponent(key.value!)}/${below.slice(1)}`;
}

/** The path a route serves with `next` merged over its param, its default filled - only while it matches. */
export function pathOf(route: Route, bound: Bound, next: Record<string, unknown>): string {
  const { key: own, tag } = bound.level;
  const anchor = route.router.anchor(route).slice(0, -1);

  for (const key in next)
    if (key !== own?.name) throw new Error(`${tag}: goto() sets the route's own param - "${key}" isn't it${own ? `, ${own.name} is` : "; it has none"}.`);

  if (!route.match) throw new Error(`${tag}: params are set while its route matches - this one no longer does.`);

  const parts = anchor.split("/");
  const kept = parts.slice(0, parts.length - Number(carries(route)));

  if (!own) return kept.join("/");

  const value = { [own.name]: own.kind === "rest" ? [] : own.value, ...values(route, bound), ...next }[own.name];
  const tail = own.kind === "rest" ? (value as string[]) : [String(value)];
  const lost = tail.find(part => part === "" || part === "." || part === "..");

  if (lost !== undefined) throw new Error(`${tag}: goto() can't set ${own.name} to ${JSON.stringify(own.kind === "rest" ? value : lost)} - a URL drops an empty, "." or ".." segment.`);

  return [...kept, ...tail.map(encodeURIComponent)].join("/");
}
