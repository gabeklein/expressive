// api/notes.ts
import { HttpError } from "@expressive/web";

const notes = ["Buy milk"];

export class Empty extends HttpError {
  status = 422;
}

export async function list() {
  return notes;
}

export async function add(text: string) {
  if (!text.trim()) throw new Empty("Write something first.");

  notes.push(text);
  return notes;
}
