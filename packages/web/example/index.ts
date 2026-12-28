import { config } from "@expressive/web";

export default config({
  port: Number(process.env.PORT) || 3100,
});
