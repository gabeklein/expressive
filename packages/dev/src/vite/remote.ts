import { kebab } from "@expressive/rpc/protocol";
import { Manifest, type Exposed } from "@expressive/rpc/vite";

export type { Exposed };

type Signature = Exposed["signatures"][string];

export class Exposure extends Manifest<Exposed> {
  readonly api = new Map<string, Exposed>();

  /** The signatures of an `api/` route's calls the client imports, by name, its error classes' export names by id, and its remote classes' by the segment each is served at. */
  idsOf(file: string): { calls: Record<string, Signature>; classes: Record<string, string>; remotes: Record<string, string> } {
    const exposed = this.api.get(file);

    if (!exposed) return { calls: {}, classes: {}, remotes: {} };

    return {
      calls: Object.fromEntries(exposed.calls.map(name => [name, exposed.signatures[name]])),
      classes: Object.fromEntries(exposed.errors.map(({ name }) => [this.classId(exposed, name), name])),
      remotes: Object.fromEntries((exposed.remotes ?? []).map(({ name }) => [kebab(name), name])),
    };
  }
}
