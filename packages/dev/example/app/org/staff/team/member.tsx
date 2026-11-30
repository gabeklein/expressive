import { Params as Org } from "../..";
import { Params as Team } from ".";

export const Params = { name: "" };

export function Page() {
  return <h1>{Params.name} of team {Team.id} at {Org.id}</h1>;
}
