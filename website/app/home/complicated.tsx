import { fade } from '../style';
import { Reveal } from './reveal';
import { style } from './style';

const HOOKS = [
  'useState useEffect useMemo useCallback useRef useContext useReducer useLayoutEffect useId useTransition',
  'useSWR useQuery useMutation useInfiniteQuery useForm useFieldArray useController useStore useSelector useDispatch',
  'useDeferredValue useSyncExternalStore useImperativeHandle useOptimistic useActionState useFormStatus useMediaQuery useDebounce useVirtualizer useLocalStorage'
].map((row) => row.split(' '));

export function Complicated() {
  return (
    <section id="react">
      <Reveal _head>
        <p _kicker>For the React app you have</p>
        <h2>
          React has gotten complicated<span>.</span>
        </h2>
      </Reveal>
      <div _rows>
        {HOOKS.map((row, i) => (
          <div _row key={i}>
            <div
              _track
              style={{
                animationDuration: `${34 + i * 6}s`,
                animationDirection: i % 2 ? 'reverse' : 'normal'
              }}>
              {[...row, ...row].map((hook, i) => (
                <span _hook key={i}>
                  {hook}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Reveal _foot>
        <p _lead>
          Hooks accumulate with features. Their logic stays tied to React.
          Wiring them makes components larger, tightly coupled, and difficult to
          trace.
        </p>
      </Reveal>
    </section>
  );
}

style(Complicated, ($) => ({
  _section: { overflow: 'hidden', scrollMarginTop: 32 },
  _head: {
    padding: [48, 24, 0],
    textAlign: 'center',
    $md: { padding: [80, 24, 0] }
  },
  _kicker: { marginBottom: 16, fontWeight: 600, color: $.soft },
  _h2: {
    fontSize: 'clamp(1.4rem, 6vw, 3rem)',
    lineHeight: 1,
    whiteSpace: 'nowrap',
    $md: { fontSize: 'clamp(1.4rem, 6vw, 3rem)' }
  },
  _rows: {
    display: 'grid',
    gap: 12,
    margin: [24, 0],
    padding: [20, 0],
    background: fade($.ink, 4),
    $md: { gap: 16, margin: [40, 0], padding: [32, 0] }
  },
  _row: {
    overflow: 'hidden',
    maskImage:
      'linear-gradient(to right, transparent, black 12%, black 88%, transparent)'
  },
  _track: {
    display: 'flex',
    gap: 12,
    width: 'max-content',
    animation: 'marquee 34s linear infinite',
    $still: { animation: 'none' }
  },
  _hook: {
    padding: [6, 14],
    fontFamily: $.mono,
    fontSize: '0.875rem',
    lineHeight: '20px',
    color: $.soft,
    background: fade($.paper, 60),
    edge: true,
    borderRadius: 99
  },
  _foot: {
    maxWidth: 720,
    margin: [0, 'auto'],
    padding: [0, 24, 48],
    textAlign: 'center',
    $md: { paddingBottom: 80 }
  }
}));
