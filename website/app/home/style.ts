import { plain, Site } from '../style';

export const style = Site.use(plain, ($) => ({
  _h2: { face: '1.875rem', textWrap: 'balance', $md: { fontSize: '2.25rem', lineHeight: 1.11 } },
  _lead: { fontSize: '1.125rem', lineHeight: 1.556, color: $.soft, textWrap: 'pretty' },
  _code: {
    padding: [2, 6],
    fontFamily: $.mono,
    fontSize: '0.875rem',
    background: $.fill,
    borderRadius: 4
  },
  _nowrap: { whiteSpace: 'nowrap' }
}));
