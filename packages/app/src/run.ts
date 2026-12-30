import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import { lan } from './native';

const exec = promisify(execFile);

const STARTED = /Successfully synced application /;
const FAILED = /Unable to apply changes on device: |Error in action chain: /;

/** Path of the project's own NativeScript CLI, never a global one. */
function cli(dir = process.cwd()): string {
  const root = join(dir, 'node_modules/nativescript');
  const file = join(root, 'package.json');

  if (existsSync(file)) return join(root, JSON.parse(readFileSync(file, 'utf8')).bin.ns);

  if (dirname(dir) == dir) throw new Error("NativeScript's CLI is not installed in this project - run `npm install -D nativescript`.");

  return cli(dirname(dir));
}

/** Throws where `device` has nothing to run on, saying what to install. */
async function ready(device: string) {
  if (device == 'android') {
    if (!process.env.ANDROID_HOME)
      throw new Error("Android needs its SDK - install Android Studio, then set ANDROID_HOME to the SDK's folder.");

    return;
  }

  if (process.platform != 'darwin') throw new Error('iOS apps need a Mac - use `--device android` here.');

  const { stdout } = await exec('xcrun', ['simctl', 'list', 'devices', 'available', '-j']).catch(() => {
    throw new Error('iOS needs Xcode - install it from the App Store, open it once, then run `sudo xcode-select -s /Applications/Xcode.app`.');
  });

  const { devices } = JSON.parse(stdout) as { devices: Record<string, unknown[]> };

  if (!lan() && !Object.entries(devices).some(([runtime, found]) => runtime.includes('.iOS-') && found.length))
    throw new Error("No iOS simulator is installed - add one in Xcode's Settings, under Components.");
}

/**
 * Signals `pid` and what it runs, as `ps` lists them - a native build outlives NativeScript otherwise.
 *
 * What it detached is left alone: its own cleanup, and an emulator.
 */
function stop(pid: number, signal: NodeJS.Signals) {
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,pgid='], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((row) => row.trim().split(/\s+/).map(Number));
  const group = rows.find(([id]) => id == pid)?.[2];
  const found = [pid];

  for (const parent of found) for (const [id, of, among] of rows) if (of == parent && among == group) found.push(id);

  for (const id of found)
    try {
      process.kill(id, signal);
    } catch {}
}

/**
 * Runs the app with NativeScript's CLI, whose Vite server ends with it. Resolves once it ends.
 *
 * NativeScript stays open and idle where the app never started, so its log is read for that until it has.
 */
export async function run(device: string, port?: number): Promise<void> {
  const bin = cli();

  await ready(device);

  const { stdout } = process;
  const child = spawn(process.execPath, [bin, 'run', device, ...(lan() ? [] : ['--emulator'])], {
    stdio: ['inherit', 'pipe', 'inherit'],
    env: {
      ...process.env,
      ...(stdout.isTTY && !process.env.NO_COLOR && { FORCE_COLOR: '1' }),
      ...(port && { NS_HMR_PORT: String(port) })
    }
  });

  let ended: NodeJS.Signals | null = null;
  let starting = true;
  let failed = false;
  let log = '';

  const end = (signal: NodeJS.Signals) => {
    ended = signal;
    stop(child.pid!, signal);
  };

  child.stdout.setEncoding('utf8').on('data', (text: string) => {
    stdout.write(text);

    if (!starting) return;

    log += text;
    failed = FAILED.test(log);
    starting = !failed && !STARTED.test(log);

    if (failed) stop(child.pid!, 'SIGTERM');
  });

  process.on('SIGINT', end).on('SIGTERM', end);

  const [code, signal] = await new Promise<[number | null, NodeJS.Signals | null]>((resolve) => {
    child.on('close', (...how) => resolve(how));
  });

  process.off('SIGINT', end).off('SIGTERM', end);

  if (ended == 'SIGTERM') return;

  if ((ended ?? signal) == 'SIGINT') process.kill(process.pid, 'SIGINT');
  else if (failed) throw new Error("The app did not start - NativeScript's error is above.");
  else if (code !== 0) throw new Error(`NativeScript ended with ${signal ?? `code ${code}`}.`);
}
