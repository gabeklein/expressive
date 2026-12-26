import { Component } from '@expressive/mvc';

import { style } from './style';

const DISCORD =
  'M20.32 4.37a19.8 19.8 0 0 0-4.89-1.51 13.8 13.8 0 0 0-.63 1.28 18.3 18.3 0 0 0-5.58 0 12.6 12.6 0 0 0-.64-1.28 20 20 0 0 0-4.9 1.52C.58 9.05-.26 13.61.16 18.1a19.9 19.9 0 0 0 6 3.03 14.7 14.7 0 0 0 1.29-2.1 12.9 12.9 0 0 1-2.03-.98l.5-.39a14.2 14.2 0 0 0 12.17 0l.51.39c-.65.39-1.33.72-2.03.98.37.73.8 1.43 1.29 2.1a19.9 19.9 0 0 0 6-3.03c.5-5.2-.85-9.72-3.54-13.73ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Zm7.97 0c-1.19 0-2.16-1.08-2.16-2.42 0-1.33.95-2.42 2.16-2.42 1.21 0 2.17 1.1 2.15 2.42 0 1.34-.94 2.42-2.15 2.42Z';
const GITHUB =
  'M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4M9 18c-4.51 2-5-2-7-2';

const read = async (url: string, key: string) => {
  const reply = await fetch(url);
  const value = reply.ok ? (await reply.json())[key] : undefined;

  return typeof value == 'number'
    ? Intl.NumberFormat('en-US', { notation: 'compact' }).format(value)
    : '';
};

/** Links to where the project lives, and how many are there. */
export class Community extends Component {
  members = '';
  stars = '';

  protected new() {
    this.get(() => {
      read('/api/discord-stats', 'members').then(
        (count) => (this.members = count),
        () => {}
      );
      read(
        'https://api.github.com/repos/gabeklein/expressive',
        'stargazers_count'
      ).then(
        (count) => (this.stars = count),
        () => {}
      );
    });
  }

  render() {
    const { members, stars } = this;

    return (
      <div _links>
        <a
          href="https://discord.gg/EBWC7HyTBd"
          target="_blank"
          rel="noreferrer">
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="currentColor"
            aria-hidden="true">
            <path d={DISCORD} />
          </svg>
          Discord
          {members && <small>{members}</small>}
        </a>
        <a
          href="https://github.com/gabeklein/expressive"
          target="_blank"
          rel="noreferrer">
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true">
            <path d={GITHUB} />
          </svg>
          GitHub
          {stars && <small>{stars}</small>}
        </a>
      </div>
    );
  }
}

style(Community, ($) => ({
  _links: { display: 'grid', gap: 2, marginTop: 4, paddingTop: 8, edge: 'Top' },
  _a: {
    row: 8,
    padding: [6, 10],
    color: $.soft,
    textDecoration: 'none',
    borderRadius: 8,
    ':hover': { color: $.ink, background: $.fill }
  },
  _small: {
    padding: [2, 6],
    fontSize: '0.75rem',
    lineHeight: '16px',
    background: $.fill,
    borderRadius: 99
  }
}));
