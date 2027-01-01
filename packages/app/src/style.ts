import { Style } from '@expressive/jsx';

/** Numbers stay as they are: native views measure in points. */
class Points extends Style {
  default(value: unknown, key: string) {
    return { [key]: value };
  }
}

/**
 * Register style maps on a component, returned as is. A number is a point, the device's own unit.
 *
 * Calls layer in order; falsy maps are skipped. Throws once the component has rendered.
 */
export const style = /* @__PURE__ */ Points.use();
