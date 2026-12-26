import { Model } from "@expressive/mvc";

const KNOWN = new WeakSet<Function>();

export class Kept extends Model {
  name = "kept";
}

KNOWN.add(Kept);

export const known = () => KNOWN.has(Kept);
