import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
} from 'react';

import { namesLike } from '../lib/namesLike';
import { onKeyboardAway } from '../lib/windowHeight';

/** The list is not made lower than this while there is room for it on the other side. */
const LEAST_ROOM = 150;
const TALLEST = 280;
/** Room left between the list, its field and the window's edge. */
const GAP = 4;

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'> & {
  value: string;
  onValue: (value: string) => void;
  /** Everything that can be chosen, in its order. */
  names: string[];
  /** A name was chosen from the list. */
  onPick: (name: string) => void;
  /** What the list is of, for what reads the screen. */
  listLabel: string;
  /** The list stays open after a choice, for choosing several. */
  several?: boolean;
};

/**
 * A field to type a name in, with the names there are under it.
 *
 * The list is Bever's own and not the browser's (`<datalist>`): that one is
 * a window of the system on a phone, which was drawn in the wrong place and
 * cut off once the field was typed in, and looks unlike everything else on
 * a computer.
 */
export function SuggestField({ value, onValue, names, onPick, listLabel, several = false, ...input }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  /** The name the arrow keys are at; -1 while they were not used. */
  const [at, setAt] = useState(-1);
  const [place, setPlace] = useState<{ above: boolean; height: number }>({ above: false, height: TALLEST });
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const offered = useMemo(() => namesLike(names, value), [names, value]);
  // The one name there is, typed out already, is nothing to choose.
  const typedOut = offered.names.length === 1 && offered.names[0] === value;
  const showing = open && offered.names.length > 0 && !typedOut;

  // Under the field, or over it where the window (which a phone's keyboard
  // makes shorter) has more room there.
  useLayoutEffect(() => {
    if (!showing) return undefined;
    const fit = () => {
      const box = field.current?.getBoundingClientRect();
      if (!box) return;
      const under = window.innerHeight - box.bottom - 2 * GAP;
      const over = box.top - 2 * GAP;
      const above = under < LEAST_ROOM && over > under;
      setPlace({ above, height: Math.max(80, Math.min(TALLEST, above ? over : under)) });
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [showing]);

  useEffect(() => {
    if (at >= 0) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  // With the keyboard put away the list has nothing to be under.
  useEffect(() => onKeyboardAway(() => setOpen(false)), []);

  const pick = (name: string) => {
    setAt(-1);
    setOpen(several);
    onPick(name);
  };
  return (
    <span className="suggest-field">
      <input
        {...input}
        ref={field}
        value={value}
        role="combobox"
        aria-expanded={showing}
        aria-controls={showing ? id : undefined}
        aria-autocomplete="list"
        aria-activedescendant={showing && at >= 0 ? `${id}-${at}` : undefined}
        autoComplete="off"
        onChange={(event) => {
          setOpen(true);
          setAt(-1);
          onValue(event.target.value);
        }}
        onFocus={(event) => {
          // A field that has a name in it already is not asking for one.
          if (!value) setOpen(true);
          input.onFocus?.(event);
        }}
        onClick={() => setOpen(true)}
        onBlur={(event) => {
          setOpen(false);
          setAt(-1);
          input.onBlur?.(event);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
          if (step && offered.names.length) {
            event.preventDefault();
            if (!showing) setOpen(true);
            else {
              const count = offered.names.length;
              setAt((current) =>
                current < 0 ? (step > 0 ? 0 : count - 1) : (current + step + count) % count,
              );
            }
            return;
          }
          if (event.key === 'Enter' && showing && at >= 0) {
            const name = offered.names[at];
            if (name !== undefined) {
              event.preventDefault();
              pick(name);
              return;
            }
          }
          if (event.key === 'Escape' && showing) {
            // The list first; what the field is in, after that.
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            setAt(-1);
            return;
          }
          input.onKeyDown?.(event);
        }}
      />
      {showing && (
        <div
          className={`suggestions ${place.above ? 'above' : ''}`}
          style={{ maxHeight: place.height }}
          // A press on the list leaves the field its focus, and a phone its keyboard.
          onMouseDown={(event) => event.preventDefault()}
        >
          <div id={id} ref={list} role="listbox" aria-label={listLabel}>
            {offered.names.map((name, index) => (
              <div
                key={name}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === at}
                className={index === at ? 'at' : ''}
                onClick={() => pick(name)}
              >
                {name}
              </div>
            ))}
          </div>
          {offered.more > 0 && <p>{offered.more.toLocaleString()} more: type to find them</p>}
        </div>
      )}
    </span>
  );
}
