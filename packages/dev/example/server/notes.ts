import { Model } from "@expressive/mvc";

export class Notes extends Model {
  list = ["Water the plants"];

  add(text: string) {
    this.list = [...this.list, text];
    return this.list.length;
  }
}

export const notes = Notes.new();
