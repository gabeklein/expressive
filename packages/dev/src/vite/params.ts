export type Kind = "string" | "number" | "rest";

/** One key of a route's params - `value` is the bare path's default, absent where the URL must supply it. */
export interface Key {
  name: string;
  kind: Kind;
  value?: string | number;
}
