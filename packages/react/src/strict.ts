type State = <S>(initial: S | (() => S)) => [S, (next: (previous: S) => S) => void];

const STRICT_EFFECTS = 16;

/**
 * React 18's StrictMode replays effects but, unlike 19, runs a state initializer once. Repeating
 * it there tells `useSetup` to expect a replay. Only development builds replay.
 */
export function strictState(React: any): State {
  const { ReactDebugCurrentFrame: dev, ReactCurrentOwner: owner } =
    React.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED || {};

  if (!dev) return React.useState;

  return (initial) => React.useState(
    typeof initial == 'function' && owner?.current?.mode & STRICT_EFFECTS
      ? () => ((initial as Function)(), (initial as Function)())
      : initial
  );
}
