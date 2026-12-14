import type { Route } from "@expressive/router";

import { NUMBER } from "../number";
import type { Key } from "../vite/params";

/** A route's own param: its tag, and the key of the `[name]` it serves - none for a route below one. */
export interface Level {
  tag: string;
  keys: Key[];
}

/** A generated route's params - its own level, and those of the `[name]`s above it. */
export interface Bound {
  level: Level;
  // Static names beside its own key - a param never takes one.
  taken?: string[];
  above?: Key[];
}

const LAST = new WeakMap<Route, Record<string, unknown>>();
const BOUND = new WeakMap<Route, Bound>();

export const boundOf = (route: Route): Bound | undefined => BOUND.get(route.is);

export const bind = (route: Route, bound: Bound) => void BOUND.set(route.is, bound);

/** How many keys a route's own path fills - the params in its `to`, less a rest. */
const carried = (route: Route) => route.to.split("/").filter(part => part.startsWith(":")).length;

const rawOf = (match: Record<string, string>, keys: Key[]) => keys.map(key => (key.kind === "rest" ? match["*"] : match[key.name]));

/** Whether a matched route's segments convert - a number key holds a number, the first key no static name beside it. */
export function valid(route: Route, bound: Bound): boolean {
  const { match } = route;
  const raw = match && rawOf(match, bound.level.keys);

  return !raw || (!bound.taken?.includes(raw[0]?.toLowerCase()!) && raw.every((raw, i) => bound.level.keys[i].kind !== "number" || raw === undefined || NUMBER.test(raw)));
}

/** A route's params, converted - the last ones it matched once it no longer matches. */
export function values(route: Route, bound: Bound, match = route.match): Record<string, unknown> | undefined {
  const { is } = route;

  if (!match) return LAST.get(is);

  const keys = [...(bound.above ?? []), ...bound.level.keys];
  const raw = rawOf(match, keys);
  const found = Object.fromEntries(keys.map(({ name, kind, value }, i) => [
    name,
    kind === "rest" ? (raw[i] ? raw[i]!.split("/") : []) : raw[i] === undefined ? value : kind === "number" ? Number(raw[i]) : raw[i],
  ]));

  LAST.set(is, found);
  return found;
}

const nearest = (route: Route | undefined): [Route, Bound] | undefined => {
  for (let at = route; at; at = at.parent) {
    const bound = boundOf(at);
    if (bound) return [at, bound];
  }
};

/** A relative path resolved below a bare path, with the defaults it left out filled in. */
export function filled(route: Route, resolved: string): string {
  const [at, bound] = nearest(route) ?? [];

  if (!at) return resolved;

  const missing = bound!.level.keys.slice(carried(at)).filter(key => key.kind !== "rest");
  const base = at.router.anchor(at).slice(0, -1);
  const below = resolved.slice(base.length);

  if (!missing.length || !resolved.startsWith(base + "/") || /^\/([?#]|$)/.test(below)) return resolved;

  return [base, ...missing.map(key => key.value), ""].join("/") + below.slice(1);
}

/** The path a route serves with `next` merged over its params, defaults filled - only while it matches. */
export function pathOf(route: Route, bound: Bound, next: Record<string, unknown>): string {
  const { keys } = bound.level;
  const anchor = route.router.anchor(route).slice(0, -1);

  for (const key in next)
    if (!keys.some(({ name }) => name === key))
      throw new Error(`${bound.level.tag}: goto() sets the route's own param - "${key}" isn't it${keys.length ? `, ${keys[0].name} is` : "; it has none"}.`);

  if (anchor.includes("/:")) throw new Error(`${bound.level.tag}: params are set while its route matches - this one no longer does.`);

  const defaults = Object.fromEntries(keys.map(({ name, kind, value }) => [name, kind === "rest" ? [] : value]));
  const merged = { ...defaults, ...values(route, bound), ...next };
  const parts = anchor.split("/");
  const tail = keys.flatMap(({ name, kind }) => (kind === "rest" ? (merged[name] as string[]) : [String(merged[name])]));

  return [...parts.slice(0, parts.length - carried(route)), ...tail].join("/");
}
