import { Current, Unauthorized } from "@expressive/dev/server";

export default () => {
  if (Current.get().request.headers.get("authorization") != "Bearer example") throw new Unauthorized();
};
