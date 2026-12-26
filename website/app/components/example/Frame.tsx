import { useTheme } from 'next-themes';
import { useEffect, useRef, useState } from 'react';

export default function Frame({ name }: { name: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const root = frame.current?.contentDocument?.documentElement;

    if (ready && root) root.dataset.theme = resolvedTheme;
  }, [ready, resolvedTheme]);

  return (
    <iframe
      ref={frame}
      title="Running example"
      src={`/frame/?page=${name}`}
      loading="lazy"
      onLoad={() => setReady(true)}
      className={`${ready ? 'opacity-100' : 'opacity-0'} block size-full transition-opacity duration-150 motion-reduce:transition-none`}
    />
  );
}
