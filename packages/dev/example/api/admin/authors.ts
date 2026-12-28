import { Type, str } from "@expressive/orm";

export class Author extends Type {
  name = str();

  protected static read() {
    return true;
  }
}
