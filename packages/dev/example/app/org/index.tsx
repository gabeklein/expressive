/** URL params for everything in org/. */
export const Params = {
  /** The organisation's id. */
  id: ""
};

export function Page() {
  return <h1>Org {Params.id}</h1>;
}
