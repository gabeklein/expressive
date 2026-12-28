const GATES = new WeakMap<Function, Map<string, readonly string[]>>();

/** Record the gates `type` is behind where it is served at `address`. */
export function guard(type: Function, address: string, gates: readonly string[]){
  const at = GATES.get(type) || new Map<string, readonly string[]>();

  GATES.set(type, at.set(address, gates));
}

/** Where `type` is served. */
export const addresses = (type: Function) => [...GATES.get(type)!.keys()];

/** Whether a request past `gates` is past every one `type` is behind - never for a class not served. */
export function clears(gates: readonly string[], type: Function){
  const at = GATES.get(type);

  return !!at && [...at.values()].every(needed => needed.every(gate => gates.includes(gate)));
}
