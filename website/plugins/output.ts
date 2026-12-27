import type { ResolvedConfig } from 'vite';

/** Whether a build is the one visitors get - `expressive dev build` also builds a server, and the pages it renders. */
export const isClient = ({ command, build }: ResolvedConfig) =>
  command == 'build' && build.outDir.endsWith('client');
