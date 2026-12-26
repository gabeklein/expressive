import { Manifest, type Exposed } from "@expressive/rpc/vite";

export type { Exposed };

type Signature = Exposed["signatures"][string];

export class Exposure extends Manifest<Exposed> {
  readonly api = new Map<string, Exposed>();

  /** The signatures of an `api/` route's calls the client imports, by name - a remote class a call taking its `body` - and its error classes' export names by id. */
  idsOf(file: string): { calls: Record<string, Signature>; classes: Record<string, string> } {
    const exposed = this.api.get(file);

    if (!exposed) return { calls: {}, classes: {} };

    return {
      calls: Object.fromEntries([...exposed.calls.map(name => [name, exposed.signatures[name]]), ...(exposed.remotes ?? []).map(({ name }) => [name, ["body"]])]),
      classes: Object.fromEntries(exposed.errors.map(({ name }) => [this.classId(exposed, name), name])),
    };
  }
}
