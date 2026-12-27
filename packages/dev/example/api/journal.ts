import { Memory, Type, date, now, str } from "@expressive/orm";

export class Entry extends Type {
  tag = str();
  text = str();
  written = date({ fallback: now });

  static read() {
    return true;
  }

  static write() {
    return true;
  }

  get secret() {
    return `kept on the server: ${this.text}`;
  }
}

export class Sealed extends Type {
  text = str();
}

Memory.new({ Entry, Sealed });
