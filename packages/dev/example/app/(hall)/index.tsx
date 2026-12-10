import { Link } from "@expressive/dev";
import { Model } from "@expressive/mvc";

export const Params = { id: "" };

export default class Hall extends Model {
  id = Params.id;

  protected async new() {
    await new Promise(done => setTimeout(done, 200));
  }
}

export function Page() {
  const { id } = Hall.get();

  return (
    <>
      <h1>Hall {Params.id} of {id}</h1>
      <Link to="/hall/2">Hall 2</Link>
    </>
  );
}
