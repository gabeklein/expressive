import { Memory, Type, str } from "@expressive/orm";

export class Sealed extends Type {
  text = str();
}

Memory.new({ Sealed });
