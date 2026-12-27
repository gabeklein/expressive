import React, { useState, useCallback } from 'react';

function useFooBarBaz() {
  const [foo, setFoo] = useState(0);
  const [bar, setBar] = useState('hello');
  const [baz, setBaz] = useState(true);

  const bump = useCallback(() => setFoo(f => f + 1), []);

  return { foo, bar, baz, bump, setFoo, setBar, setBaz };
}

function Widget() {
  const { foo, bar, baz, bump } = useFooBarBaz();

  return (
    <button onClick={bump}>
      {foo} · {bar} · {String(baz)}
    </button>
  );
}
