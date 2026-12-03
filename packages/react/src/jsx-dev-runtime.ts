import { Fragment, jsxDEV as _jsxDEV } from 'react/jsx-dev-runtime';
import { portals, root, stamp } from './style';

const jsxDEV: typeof _jsxDEV = portals((type, props, ...rest) => _jsxDEV(root(type), stamp(props), ...rest));

/** The host wrapper the runtime renders `type` through, if it has one - for `@expressive/react/vite`'s React Refresh registration. */
function hosted(type: unknown) {
  const host = typeof type == 'function' || (type && typeof type == 'object') ? root(type) : undefined;
  return host === type ? undefined : host;
}

export { Fragment, hosted, jsxDEV };
export type { JSX } from './jsx-runtime';
