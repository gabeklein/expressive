import { Kept } from "../shared/kept";

export default function KeptPage() {
  return <h1>{new Kept().name}</h1>;
}
