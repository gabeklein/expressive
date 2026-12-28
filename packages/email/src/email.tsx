import type { JSX } from '@expressive/dom';
import type { Component } from '@expressive/mvc';

import { style } from './css';

const PREVIEW = 150;
// Invisible characters that keep the body's text out of the inbox preview.
const FILLER = '\xA0\u200C\u200B\u200D\u200E\u200F\uFEFF';

interface EmailProps extends Pick<
  JSX.IntrinsicElements['body'],
  'children' | 'style'
> {
  /** Shown beside the subject in an inbox, and hidden in the email. */
  preview?: string;
  /** Default `en`. */
  lang?: string;
  /** Default `ltr`. */
  dir?: 'ltr' | 'rtl';
}

/** The document of an email. `style` applies to its body; a `<title>` or `<meta>` inside goes to its head. */
export const Email = ({
  children,
  preview,
  lang = 'en',
  dir = 'ltr',
  style
}: EmailProps): Component.Node => (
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
      {children}
    </body>
  </html>
);

style(Email, {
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
