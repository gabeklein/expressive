import { atom, useAtom } from 'jotai';
import React, { useMemo } from 'react';

function useFooBarBaz() {
  const a = useMemo(() => ({
    foo: atom(0), bar: atom('hello'), baz: atom(true),
  }), []);

  const [foo, setFoo] = useAtom(a.foo);
  const [bar] = useAtom(a.bar);
  const [baz] = useAtom(a.baz);
  const bump = () => setFoo(f => f + 1);

  return { foo, bar, baz, bump };
}

function Widget() {
  const { foo, bar, baz, bump } = useFooBarBaz();

  return (
    <button onClick={bump}>
      {foo} · {bar} · {String(baz)}
    </button>
  );
}
