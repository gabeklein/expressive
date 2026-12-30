import { Type, asc, many, str } from "@expressive/orm";

import { Entry } from "./journal";

export class Shelf extends Type {
  name = str();
  entries = many(Entry, { written: asc() });

  protected static read() {
    return true;
  }
}
