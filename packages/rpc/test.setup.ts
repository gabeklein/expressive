// Servers under test load mvc from source, a copy for each beside this process's own - kept off the list
// by which rpc refuses a gate. A test of that refusal sets a list of its own.
Object.assign(globalThis, { [Symbol.for("@expressive/mvc")]: Object.assign([], { push: () => 0 }) });

export {};
