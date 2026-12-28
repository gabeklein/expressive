import { useTheme } from 'next-themes';
import { useEffect, useRef, useState } from 'react';

import { EXAMPLE_LABELS } from '@/routes/examples/loader';

export default function Frame({ name }: { name: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const { resolvedTheme } = useTheme();
  const src = `/frame/?page=${name}`;

  const paint = () => {
    const document = frame.current?.contentDocument;

    if (document) document.documentElement.dataset.theme = resolvedTheme;
  };

  // A frame sits at `/` while it runs, so reloading it lands on the site itself.
  const onLoad = () => {
    const { contentDocument, contentWindow } = frame.current!;

    if (!contentDocument?.body.classList.contains('example')) {
      setReady(false);
      contentWindow?.location.replace(src);
      return;
    }

    paint();
    setReady(true);
  };

  useEffect(paint, [resolvedTheme]);

  return (
    <iframe
      ref={frame}
      title={`${EXAMPLE_LABELS[name].replace(/`/g, '')} example`}
      src={src}
      loading="lazy"
      onLoad={onLoad}
      className={`${ready ? 'opacity-100' : 'opacity-0'} block size-full transition-opacity duration-150 motion-reduce:transition-none`}
    />
  );
}
