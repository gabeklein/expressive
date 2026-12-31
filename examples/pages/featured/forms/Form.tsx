import { Component, ref } from '@expressive/mvc';

// Base class: binds inputs and provides context to children.
export class Form extends Component {

  // Use `ref` instruction to map over known keys of `this`,
  // running a factory once per key. `this.to[key]` holds what it
  // returned - here, a ref callback which binds an input.
  to = ref(this, (key) => {
    let reset: (() => void) | undefined;

    return (el: HTMLInputElement | null) => {
      if (reset) reset();
      if (!el) return;
      reset = this.bind(el, key);
    }
  })
  
  // Bind input to its matching property; set name from key.
  // Separate method so subclasses could override.
  public bind(input: HTMLInputElement, key: keyof this) {
    if (!(key in this) || typeof key !== "string")
      throw new Error(`${this} has no property "${String(key)}"`);

    if(!input.name) input.name = key;

    const onInput = () => {
      (this as any)[key] = input.value;
    };
    const show = () => {
      input.value = this[key] as string;
    };
    const unwatch = this.set(key, show);

    show();

    input.addEventListener('input', onInput);

    return () => {
      input.removeEventListener('input', onInput);
      unwatch();
    };
  }
}
