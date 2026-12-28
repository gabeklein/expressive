import type { JSX } from '@expressive/dom';
import { type Component, Model } from '@expressive/mvc';

import { style } from './css';

const PREVIEW = 150;
// Invisible characters that keep the body's text out of the inbox preview.
const FILLER = '\xA0\u200C\u200B\u200D\u200E\u200F\uFEFF';

export interface Options {
  preview?: string;
  lang?: string;
  dir?: 'ltr' | 'rtl';
  style?: JSX.IntrinsicElements['body']['style'];
}

/** What each `<Email>` in one render sets, by depth. Its presence tells them they are in an email. */
export class Envelope extends Model {
  _layers: Options[] = [];
}

/** The document around an email's content, which goes at the end of its body. */
export const Document = ({
  preview,
  lang = 'en',
  dir = 'ltr',
  style
}: Options): Component.Node => (
  <html dir={dir} lang={lang}>
    <head>
      <meta content="text/html; charset=UTF-8" httpEquiv="Content-Type" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="x-apple-disable-message-reformatting" />
    </head>
    <body _body style={style}>
      {preview && (
        <div _preview>
          {preview + FILLER.repeat(Math.max(0, PREVIEW - preview.length))}
        </div>
      )}
    </body>
  </html>
);

style(Document, {
  _body: {
    margin: 0,
    backgroundColor: '#ffffff',
    fontFamily: 'Helvetica, Arial, sans-serif',
    // Gmail's own default is 13px.
    fontSize: 16
  },
  _preview: {
    display: 'none',
    overflow: 'hidden',
    lineHeight: '1px',
    opacity: 0,
    maxHeight: 0,
    maxWidth: 0,
    msoHide: 'all'
  }
});
