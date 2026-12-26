import { AsyncLocalStorage } from 'node:async_hooks';
import { Console } from 'node:console';
import { Readable, Writable } from 'node:stream';

import type { Input } from './help';

/** A runnable command by its path below the one asked, or `error` for one that did not load. */
interface Tool {
  path: string[];
  help?: string;
  inputs: Input[];
  error?: string;
}

interface Request {
  id?: string | number;
  method: string;
  params?: any;
}

/** Protocol revisions served, newest first. */
const VERSIONS = ['2025-11-25', '2025-06-18', '2024-11-05'];

class Fault extends Error {
  constructor(
    readonly code: number,
    message: string
  ) {
    super(message);
  }
}

function argv(inputs: Input[], given: Record<string, unknown>) {
  const options: string[] = [];
  const operands: string[] = [];
  const unknown = Object.keys(given).find((name) => !inputs.some((input) => input.name == name));
  let skipped: string | undefined;

  if (unknown !== undefined) throw new Error(`Unknown input "${unknown}".`);

  for (const { name, option, schema } of inputs) {
    const value = given[name];

    if (value === undefined || value === null) {
      if (!option) skipped ??= name;
      continue;
    }

    const { type } = schema;
    const isScalar = (item: unknown) => typeof item == 'string' || typeof item == 'number';
    const fits = type == 'boolean' ? typeof value == type : type == 'array' ? Array.isArray(value) && value.every(isScalar) : isScalar(value);

    if (!fits) throw new Error(`"${name}" must be ${type == 'array' ? 'an array' : `a ${type}`}.`);

    if (Array.isArray(value) && !value.length && schema.default) throw new Error(`"${name}" cannot be empty.`);

    if (type == 'boolean') options.push(value ? `--${option}` : `--no-${option}`);
    else if (option) options.push(...[value].flat().map((item) => `--${option}=${item}`));
    else if (skipped) throw new Error(`"${name}" needs "${skipped}" as well.`);
    else operands.push(...[value].flat().map(String));
  }

  return [...options, '--', ...operands];
}

/**
 * Take over the process's streams - `send` and `lines` use the real stdout and stdin. Whatever a call
 * prints goes to its own buffer, else to stderr. Commands see an empty stdin and no TTY.
 */
function takeover() {
  const { stdin, stdout, stderr } = process;
  const calls = new AsyncLocalStorage<Buffer[]>();
  const undo: (() => void)[] = [];
  const send = stdout.write.bind(stdout);
  const log = stderr.write.bind(stderr);

  const patch = (target: any, key: string, value: PropertyDescriptor) => {
    const before = Object.getOwnPropertyDescriptor(target, key);

    Object.defineProperty(target, key, { ...value, configurable: true });
    undo.push(() => (before ? Object.defineProperty(target, key, before) : delete target[key]));
  };

  const write = (chunk: string | Uint8Array, ...rest: unknown[]) => {
    const encoding = rest.find((arg) => typeof arg == 'string') as BufferEncoding | undefined;
    const done = rest.find((arg) => typeof arg == 'function') as (() => void) | undefined;
    const bytes = typeof chunk == 'string' ? Buffer.from(chunk, encoding) : Buffer.from(chunk);
    const call = calls.getStore();

    if (call) call.push(bytes);
    else log(bytes);

    done?.();

    return true;
  };

  const local = new Console(new Writable({ write: (chunk, _, done) => (write(chunk), done()) }));

  for (const stream of [stdout, stderr]) {
    patch(stream, 'isTTY', { value: false });
    patch(stream, 'write', { value: write });
  }

  patch(process, 'stdin', { get: () => Readable.from([]) });

  for (const [key, value] of Object.entries(local).filter(([, value]) => typeof value == 'function'))
    patch(console, key, { value, writable: true });

  return {
    async *lines() {
      let rest = '';

      for await (const chunk of stdin.setEncoding('utf8')) {
        const lines = (rest + chunk).split('\n');

        rest = lines.pop()!;
        yield* lines;
      }

      yield rest;
    },
    send: (message: object) => send(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n'),
    async record(run: () => Promise<number>) {
      const text: Buffer[] = [];
      const code = await calls.run(text, run);

      return [code, Buffer.concat(text).toString()] as const;
    },
    restore: () => undo.splice(0).reverse().forEach((restore) => restore())
  };
}

/** Serve `found` over stdio as an MCP server until stdin ends - each call is one `run`. */
async function serve(
  { lines, send, record }: ReturnType<typeof takeover>,
  name: string,
  about: string | undefined,
  found: Tool[],
  run: (argv: string[]) => Promise<number>
) {
  const self = name.split(' ').at(-1)!;
  const tools = new Map<string, Tool>();

  const call = async (name: string, given: Record<string, unknown>) => {
    const tool = tools.get(name);

    if (!tool) throw new Fault(-32602, `Unknown tool: ${name}`);

    const [code, text] = await record(async () => {
      try {
        return await run([...tool.path, ...argv(tool.inputs, given)]);
      } catch (error) {
        console.error((error as Error).message);
        return 2;
      }
    });

    return { content: [{ type: 'text', text: text || `Exit code ${code}.` }], isError: code != 0 };
  };

  const answer = async ({ method, params }: Request) => {
    switch (method) {
      case 'initialize':
        return {
          protocolVersion: VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name, version: '0.0.0' },
          instructions: about
        };
      case 'ping':
        return {};
      case 'tools/list':
        return {
          tools: [...tools].map(([name, { help, inputs }]) => ({
            name,
            description: help,
            inputSchema: {
              type: 'object',
              properties: Object.fromEntries(inputs.map((input) => [input.name, input.schema])),
              required: inputs.filter((input) => input.required).map((input) => input.name),
              additionalProperties: false
            }
          }))
        };
      case 'tools/call':
        return call(params?.name, params?.arguments || {});
      default:
        throw new Fault(-32601, `Unknown method: ${method}`);
    }
  };

  const receive = async (line: string) => {
    if (!line.trim()) return;

    let request: Partial<Request> | null;

    try {
      request = JSON.parse(line);
    } catch {
      return send({ id: null, error: { code: -32700, message: 'Not JSON.' } });
    }

    if (!request?.method || request.id === undefined) return;

    const { id } = request;

    try {
      send({ id, result: await answer(request as Request) });
    } catch (error) {
      const { code, message } = error as Fault;

      send({ id, error: { code, message } });
    }
  };

  for (const tool of found) {
    let id = tool.path.join('_') || self;

    while (tools.has(id)) id = `${self}_${id}`;

    if (tool.error) console.error(`${[name, ...tool.path].join(' ')}: ${tool.error}`);
    else tools.set(id, tool);
  }

  const pending: Promise<unknown>[] = [];

  for await (const line of lines()) pending.push(receive(line));

  await Promise.all(pending);

  return 0;
}

export { serve, takeover };
export type { Tool };
