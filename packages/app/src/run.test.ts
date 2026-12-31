import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { build, ns, run } from './run';

const configured = vi.hoisted(() => vi.fn(async () => ({ NATIVESCRIPT_CONFIG_NAME: '/config.ts', EXPRESSIVE_NATIVE: '{"id":"a.b"}' })));

vi.mock('./configured', async (actual) => ({ ...(await actual<object>()), configured }));

const { platform } = process;
const PHONE = { 'com.apple.CoreSimulator.SimRuntime.iOS-26-0': [{}] };

let root: string;
let write: ReturnType<typeof vi.fn>;

const shown = () => write.mock.calls.map(([text]) => text).join('');
const on = (name: string) => Object.defineProperty(process, 'platform', { value: name });

function put(file: string, source: string) {
  const path = join(root, file);

  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, source);
  chmodSync(path, 0o755);
}

const simulators = (devices: object) => put('bin/xcrun', `#!/bin/sh\necho '${JSON.stringify({ devices })}'\n`);

function project(source: string, dir = '') {
  put(join(dir, 'node_modules/nativescript/package.json'), `{ "bin": { "ns": "./bin/ns.js" } }`);
  put(join(dir, 'node_modules/nativescript/bin/ns.js'), source);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'app-run-'));
  write = vi.fn(() => true);
  on('darwin');
  simulators(PHONE);
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  vi.spyOn(process.stdout, 'write').mockImplementation(write as never);
  vi.stubEnv('PATH', join(root, 'bin') + delimiter + process.env.PATH);
  vi.stubEnv('NS_HMR_HOST', undefined);
  vi.stubEnv('NS_HMR_PREFER_LAN_HOST', undefined);
  vi.stubEnv('NS_HMR_PORT', undefined);
  vi.stubEnv('NO_COLOR', undefined);
  vi.stubEnv('FORCE_COLOR', undefined);
});

afterEach(() => {
  on(platform);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true });
});

const ECHO = `console.log(process.argv.slice(2).join(" "), process.env.NS_HMR_PORT, process.env.FORCE_COLOR)`;

it("will run the project's own CLI on a simulator, at a given port, until it ends", async () => {
  project(ECHO);
  Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });

  await run('ios', 5180);
  expect(shown()).toBe('run ios --emulator 5180 1\n');

  vi.stubEnv('NO_COLOR', '1');
  await run('ios');
  expect(shown()).toMatch(/\nrun ios --emulator undefined undefined\n$/);

  delete (process.stdout as { isTTY?: boolean }).isTTY;
});

it('will find the CLI in a folder above, as in a workspace', async () => {
  project(ECHO);
  vi.mocked(process.cwd).mockReturnValue(join(root, 'apps/phone'));
  await run('ios');
  expect(shown()).toMatch(/^run ios/);
});

it('will leave which device to NativeScript where the network is opted into', async () => {
  project(ECHO);
  simulators({});
  vi.stubEnv('NS_HMR_PREFER_LAN_HOST', '1');
  await run('ios');
  expect(shown()).toMatch(/^run ios undefined/);
});

it('will run android where its SDK is set', async () => {
  project(ECHO);
  on('linux');
  vi.stubEnv('ANDROID_HOME', '/sdk');
  await run('android');
  expect(shown()).toMatch(/^run android --emulator/);
});

it('will say what to install where something is missing', async () => {
  await expect(run('ios')).rejects.toThrow('run `npm install -D nativescript`');

  project(ECHO);
  simulators({ 'com.apple.CoreSimulator.SimRuntime.iOS-26-0': [], 'com.apple.CoreSimulator.SimRuntime.tvOS-26-0': [{}] });
  await expect(run('ios')).rejects.toThrow('No iOS simulator is installed');

  put('bin/xcrun', '#!/bin/sh\nexit 1\n');
  await expect(run('ios')).rejects.toThrow('iOS needs Xcode');

  on('linux');
  await expect(run('ios')).rejects.toThrow('iOS apps need a Mac');

  vi.stubEnv('ANDROID_HOME', undefined);
  await expect(run('android')).rejects.toThrow('Android needs its SDK');
  expect(write).not.toHaveBeenCalled();
});

const OPEN = 'setInterval(() => {}, 1000);';

it.each(['Unable to apply changes on device: 1. Error is: xcodebuild failed', 'Error in action chain: Vite exited'])(
  'will end NativeScript, and fail, where it stays open without the app: %s',
  async (line) => {
    project(`console.log(${JSON.stringify(line)}); ${OPEN}`);
    await expect(run('ios')).rejects.toThrow("The app did not start - NativeScript's error is above.");
    expect(shown()).toContain(line);
  }
);

it('will keep running through an error once the app has started', async () => {
  put('platforms/ios/.expressive.json', '{"id":"a.b"}');
  project(`console.log("Successfully synced application a on device 1."); setTimeout(() => console.log("Error in action chain: later"), 100); setTimeout(() => {}, 200);`);
  await run('ios');
  expect(shown()).toContain('later');
});

it('will fail as NativeScript does', async () => {
  project('process.exit(3)');
  await expect(run('ios')).rejects.toThrow('NativeScript ended with code 3.');

  project('process.kill(process.pid, "SIGKILL")');
  await expect(run('ios')).rejects.toThrow('NativeScript ended with SIGKILL.');
});

const alive = (pid: number) => {
  try {
    return kill(pid, 0);
  } catch {
    return false;
  }
};

const kill = process.kill.bind(process);

/** Records what the test process is ended by, and lets signals to others through. */
function ending() {
  const ended = vi.fn();

  vi.spyOn(process, 'kill').mockImplementation((pid, signal) => (pid == process.pid ? ended(signal) ?? true : kill(pid, signal)));

  return ended;
}

const CHILDREN = `
  const { spawn } = require("node:child_process");
  const open = ["-e", "setInterval(() => {}, 1000)"];
  const build = spawn(process.execPath, open, { stdio: "inherit" });
  const emulator = spawn(process.execPath, open, { stdio: "ignore", detached: true });
  console.log("up", build.pid, emulator.pid);
  ${OPEN}`;

it('will pass a signal on to all NativeScript runs but what it detached, ending by SIGINT and returning for SIGTERM', async () => {
  const ended = ending();
  const listeners = process.listenerCount('SIGINT');

  project(CHILDREN);

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    write.mockClear();

    const before = process.listeners(signal);
    const running = run('ios');

    await vi.waitFor(() => expect(shown()).toMatch(/^up/), 3000);
    expect(ended).not.toHaveBeenCalled();

    const [build, emulator] = shown().match(/\d+/g)!.map(Number);

    process.listeners(signal).find((listener) => !before.includes(listener))!(signal);
    await running;
    await vi.waitFor(() => expect(alive(build)).toBe(false));
    expect(alive(emulator)).toBe(true);
    kill(emulator, 'SIGKILL');
  }

  expect(ended).toHaveBeenCalledExactlyOnceWith('SIGINT');
  expect(process.listenerCount('SIGINT')).toBe(listeners);
});

it('will end by SIGINT where NativeScript took Ctrl-C itself', async () => {
  const ended = ending();

  project('process.kill(process.pid, "SIGINT")');
  await run('ios');
  expect(ended).toHaveBeenCalledExactlyOnceWith('SIGINT');
});

it('will end where NativeScript is gone by the time a signal comes', async () => {
  vi.spyOn(process, 'kill').mockImplementation(() => {
    throw new Error('ESRCH');
  });
  project(`console.log("Error in action chain: x"); setTimeout(() => {}, 300);`);
  await expect(run('ios')).rejects.toThrow('The app did not start');
});

const GENERATE = `
  const { appendFileSync, existsSync, mkdirSync, writeFileSync } = require("fs");
  const { NATIVESCRIPT_CONFIG_NAME, EXPRESSIVE_NATIVE } = process.env;
  appendFileSync("ran", [...process.argv.slice(2), existsSync("platforms/ios/old") ? "kept" : "made", NATIVESCRIPT_CONFIG_NAME, EXPRESSIVE_NATIVE].join(" ") + "\\n");
  mkdirSync("platforms/ios", { recursive: true });
  writeFileSync("platforms/ios/old", "");`;

/** The project's CLI, generating a native project, then `source`. Returns what it was called with. */
function recording(source = '') {
  project(`process.chdir(${JSON.stringify(root)}); ${GENERATE} ${source}`);

  return () => readFileSync(join(root, 'ran'), 'utf8').trim().split('\n');
}

const changed = () => configured.mockResolvedValueOnce({ NATIVESCRIPT_CONFIG_NAME: '/config.ts', EXPRESSIVE_NATIVE: '{"id":"a.c"}' });

it("will hand NativeScript the app's config, and have it make its project again where that changed", async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const ran = recording(`console.log("Successfully synced application a");`);

  put('platforms/ios/old', '');
  put('platforms/android/old', '');

  await run('ios');
  await run('ios');
  changed();
  await run('ios');

  expect(ran()).toEqual([
    'run ios --emulator made /config.ts {"id":"a.b"}',
    'run ios --emulator kept /config.ts {"id":"a.b"}',
    'run ios --emulator made /config.ts {"id":"a.c"}'
  ]);
  expect(log.mock.calls).toEqual(Array(2).fill([expect.stringContaining('makes platforms/ios again')]));
  expect(existsSync(join(root, 'platforms/android/old'))).toBe(true);
});

it('will make it again after a start that failed', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const ran = recording(`console.log("Error in action chain: x"); ${OPEN}`);

  for (const _ of [1, 2]) await expect(run('ios')).rejects.toThrow('did not start');

  expect(ran()).toEqual(Array(2).fill(expect.stringContaining('made')));
});

it('will build the app for release, warning where its server has no address', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const ran = recording();

  vi.stubEnv('API_URL', undefined);
  await build('ios');
  expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('API_URL is not set'));

  vi.stubEnv('API_URL', 'https://api.test');
  await build('ios');
  changed();
  await build('ios');
  expect(ran().map((line) => line.split(' /')[0])).toEqual(['build ios --release made', 'build ios --release kept', 'build ios --release made']);
  expect(warn).toHaveBeenCalledOnce();

  recording('process.exit(65)');
  await expect(build('ios')).rejects.toThrow('NativeScript ended with code 65.');
});

it('will run NativeScript as given', async () => {
  const ran = recording();

  await ns(['plugin', 'add', 'x', '--force']);
  expect(ran()).toEqual(['plugin add x --force made /config.ts {"id":"a.b"}']);

  recording('process.kill(process.pid, "SIGTERM")');
  await expect(ns(['doctor'])).rejects.toThrow('NativeScript ended with SIGTERM.');
});
