import { useEffect } from 'react';
import NotFound from './not-found';

let started = false;

export const markStarted = () => {
  started = true;
};

/** The docs are another build, served at `/docs` - leave this one for it, unless it was served in their place. */
export default function Docs() {
  useEffect(() => {
    if (started) location.reload();
  }, []);

  return started ? null : <NotFound />;
}
