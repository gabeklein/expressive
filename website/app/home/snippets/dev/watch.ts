// api/(watch).ts
import { Current } from "@expressive/dev/server";
import { show } from "../models/show";

export function GET() {
  const { request, setHeader } = Current.get();
  const text = new TextEncoder();

  setHeader("content-type", "text/event-stream");

  return new ReadableStream({
    start(to) {
      const stop = show.get(({ free }) => {
        to.enqueue(text.encode(`data: ${free}\n\n`));
      });

      request.signal.addEventListener("abort", stop);
    }
  });
}
