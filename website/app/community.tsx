import { Model } from '@expressive/mvc';

import { Icon } from './icon';
import { style } from './style';

export const DISCORD = 'https://discord.gg/EBWC7HyTBd';
export const GITHUB = 'https://github.com/gabeklein/expressive';

const read = async (url: string, key: string) => {
  const reply = await fetch(url);
  const count = (await reply.json())[key];

  if (typeof count != 'number') return '';

  return count < 1000
    ? String(count)
    : `${(count / 1000).toFixed(count < 10000 ? 1 : 0)}k`;
};

/** How many are where the project lives. */
export class Stats extends Model {
  members = '';
  stars = '';

  protected new() {
    this.get(() => {
      const quiet = () => {};

      read('/api/discord-stats', 'members').then(
        (count) => (this.members = count),
        quiet
      );
      read(
        'https://api.github.com/repos/gabeklein/expressive',
        'stargazers_count'
      ).then((count) => (this.stars = count), quiet);
    });
  }
}

/** Links to where the project lives - in a `bar`, by icon alone until there is room. */
export function Community({ bar }: { bar?: boolean }) {
  const { members, stars } = Stats.get();

  return (
    <>
      <a
        _bar={bar}
        href={DISCORD}
        target="_blank"
        rel="noreferrer"
        aria-label="Discord">
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="currentColor"
          aria-hidden="true">
          <path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.51 13.8 13.8 0 0 0-.63 1.28 18.3 18.3 0 0 0-5.58 0 12.6 12.6 0 0 0-.64-1.28 20 20 0 0 0-4.9 1.52C.58 9.05-.26 13.61.16 18.1a19.9 19.9 0 0 0 6 3.03 14.7 14.7 0 0 0 1.29-2.1 12.9 12.9 0 0 1-2.03-.98l.5-.39a14.2 14.2 0 0 0 12.17 0l.51.39c-.65.39-1.33.72-2.03.98.37.73.8 1.43 1.29 2.1a19.9 19.9 0 0 0 6-3.03c.5-5.2-.85-9.72-3.54-13.73ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Zm7.97 0c-1.19 0-2.16-1.08-2.16-2.42 0-1.33.95-2.42 2.16-2.42 1.21 0 2.17 1.1 2.15 2.42 0 1.34-.94 2.42-2.15 2.42Z" />
        </svg>
        <span>Discord</span>
        {members && <small>{members}</small>}
      </a>
      <a
        _bar={bar}
        href={GITHUB}
        target="_blank"
        rel="noreferrer"
        aria-label="GitHub">
        <Icon of="github" />
        <span>GitHub</span>
        {stars && <small>{stars}</small>}
      </a>
    </>
  );
}

style(Community, ($) => ({
  row: 6,
  _bar: {
    pill: [0, 0],
    width: 36,
    height: 36,
    fontSize: '0.875rem',
    fontWeight: 500,
    color: $.soft,
    ':hover': { color: $.ink, background: $.fill },
    _span: { display: 'none', $xl: { display: 'inline' } },
    _small: { display: 'none', $xl: { display: 'inline' } },
    $xl: { width: 'auto', padding: [0, 10] }
  },
  _small: {
    minWidth: 28,
    padding: [2, 6],
    textAlign: 'center',
    fontSize: '0.75rem',
    lineHeight: '16px',
    color: $.soft,
    background: $.fill,
    borderRadius: 99
  }
}));
