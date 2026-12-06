import { join } from 'node:path';

interface Chain {
  resolve: { extensions: { prepend(extension: string): unknown } };
  module: { rule(name: string): any; rules: { delete(name: string): unknown } };
}

interface Webpack {
  chainWebpack(chain: (config: Chain, env: { hmr?: boolean }) => void): void;
}

/**
 * Add TSX and state-keeping hot reload to a NativeScript webpack config.
 *
 * @example
 * webpack.init(env);
 * expressive(webpack);
 * return webpack.resolveConfig();
 */
export function expressive(webpack: Webpack) {
  webpack.chainWebpack((config, env) => {
    config.resolve.extensions.prepend('.tsx');
    config.module.rule('ts').test([/\.tsx?$/]);

    if (!env.hmr) return;

    config.module.rules.delete('hmr-core');
    config.module
      .rule('expressive-hot')
      .enforce('post')
      .test(/\.tsx?$/)
      .use('expressive-hot')
      .loader(join(__dirname, 'loader.cjs'));
  });
}
