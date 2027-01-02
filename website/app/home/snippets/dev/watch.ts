// api/(watch).ts
export function GET() {
  const { request } = Current.get();

  return new ReadableStream({
    start(to) {
      const stop = show.get(({ free }) => {
        to.enqueue(encode(`data: ${free}\n\n`));
      });

      request.signal.addEventListener("abort", stop);
    }
  });
}
