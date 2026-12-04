import { Link } from "@expressive/dev";
import { Model } from "@expressive/mvc";

export const Params = { id: "lobby" };

export default class Space extends Model {
  name = Params.id.toUpperCase();
}

export function Page() {
  const { name } = Space.get();

  return (
    <>
      <h1>Space {name}</h1>
      <Link to="notes">Notes</Link>
    </>
  );
}
