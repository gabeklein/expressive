import { Link, Route } from '@expressive/web';

import { Actions } from './actions';
import { GROUPS, plainly } from './examples';
import { Frame } from './frame';
import { style } from './style';

/** A page of a section's docs that runs its examples in place, one at a time. */
export class Gallery extends Route {
  label = 'Playground';
  meta = { description: 'Pick one and it runs here, beside a link to its source' };
  /** Groups of examples it offers. */
  groups: string[] = [];
  shown = '';
  runs = 0;

  Index() {
    const { groups, is, runs } = this;
    const listed = GROUPS.filter(({ slug }) => groups.includes(slug));
    const all = listed.flatMap(({ children = [] }) => children);
    const at = all.find(({ path }) => path == this.shown) ?? all[0];

    return (
      <>
        <div _stage>
          <Frame key={at.path + runs} of={at.path} label={plainly(at.label)} />
          <Actions of={at.path} restart={() => is.runs++} />
        </div>
        <Link _open to={`/examples/${at.path}`}>
          Open {plainly(at.label)} with its source →
        </Link>
        {listed.map(({ slug, label, children = [] }) => (
          <section key={slug} aria-label={label}>
            <strong>{label}</strong>
            <div _picks>
              {children.map(({ path, label }) => (
                <button
                  _pick
                  _picked={path == at.path}
                  aria-pressed={path == at.path}
                  key={path}
                  type="button"
                  onClick={() => (is.shown = path)}>
                  {plainly(label)}
                </button>
              ))}
            </div>
          </section>
        ))}
      </>
    );
  }
}

style(Gallery, ($) => ({
  _Index: {
    _stage: {
      position: 'relative',
      height: 520,
      overflow: 'hidden',
      edge: true,
      borderRadius: $.radius
    },
    _open: {
      display: 'block',
      margin: [8, 0, 32],
      textAlign: 'end',
      fontSize: '0.875rem',
      fontWeight: 500,
      textDecoration: 'none',
      color: $.soft,
      ':hover': { color: $.ink }
    },
    _section: { marginBottom: 24 },
    _strong: { fontSize: '0.875rem', fontWeight: 600 },
    _picks: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 },
    _pick: {
      padding: [4, 12],
      fontSize: '0.875rem',
      color: $.soft,
      edge: true,
      borderRadius: 99,
      ':hover': { color: $.ink, background: $.fill }
    },
    _picked: { color: $.ink, background: $.fill, borderColor: $.accent }
  }
}));
