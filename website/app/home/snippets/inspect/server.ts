import { createServer } from "node:http";

const dev = process.env.NODE_ENV != "production";
const inspect = dev && (await import("@expressive/inspect/http")).handle;

createServer((req, res) => {
  if (inspect && req.url == "/__inspect") return inspect(req, res);

  app(req, res);
}).listen(3000);
