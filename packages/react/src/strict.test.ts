import { expect, it, vi } from 'vitest';
import { strictState } from './strict';

it('will leave state alone if internals name no owner', () => {
  const useState = vi.fn();
  const init = () => 0;

  strictState({
    useState,
    __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED: { ReactDebugCurrentFrame: {} }
  })(init);

  expect(useState).toBeCalledWith(init);
});
