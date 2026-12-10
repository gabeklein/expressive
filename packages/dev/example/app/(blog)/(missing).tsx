import { NotFound } from "@expressive/dev";

export default function Missing(): never {
  throw new NotFound("Post missing does not exist.");
}
