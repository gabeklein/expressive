// api/admin/index.ts
import {
  Current,
  Unauthorized
} from "@expressive/dev/server";

const { ADMIN_KEY } = process.env;

export default () => {
  const { headers } = Current.get().request;
  const key = headers.get("x-api-key");

  if (!ADMIN_KEY || key !== ADMIN_KEY)
    throw new Unauthorized("Send a valid key.");
};
