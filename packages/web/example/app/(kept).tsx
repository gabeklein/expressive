import { Kept } from "../shared/kept";

export default function KeptPage() {
  return <h1>{typeof Kept == "function" && "kept"}</h1>;
}
