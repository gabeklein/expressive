import { NotFound } from "@expressive/web";

export default function Missing(): never {
  throw new NotFound("Post missing does not exist.");
}
