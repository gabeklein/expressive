let names: string[] = [];

/** Notes the components a page renders through, on their way to it. */
export function provide<T extends object>(components: T) {
  names = Object.keys(components);

  return components;
}

/** Whether the page shown can use a component. */
export const isProvided = (name: string) => names.includes(name);
