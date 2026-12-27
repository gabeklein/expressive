import { Type, str } from "@expressive/orm";

export class Author extends Type {
  name = str();

  static read() {
    return true;
  }
}
