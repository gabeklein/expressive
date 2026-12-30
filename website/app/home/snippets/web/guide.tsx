// app/(guide)/index.tsx
import { Docs } from "@expressive/mdx";
import { Counter } from "../counter";

export default class Guide extends Docs {
  site = "Acme";
  pages = ["setup", "demo"];
  Counter = Counter;
}
