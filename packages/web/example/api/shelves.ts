import { Type, str } from "@expressive/orm";

export class Shelf extends Type {
  name = str();

  protected static read() {
    return true;
  }
}
