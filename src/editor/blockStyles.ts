import { holdsLayout } from './clipSanitizer';

/**
 * Text that takes its font, its size, its colour, being bold, slanted or
 * underlined, or how it is aligned, from the block it is in; and text in a
 * `font` element.
 *
 * Evernote writes a look on the letters it applies to, in a span. Text that
 * was pasted from elsewhere often has it on the block around them instead:
 * a piece of code copied from an editor is one `div` that names a font of
 * one width and a size, with its lines in it. The editor keeps a look as a
 * mark on letters and reads one from a span only, so such text was shown in
 * the note's own font, size and colour, where Evernote shows it as it was
 * pasted.
 *
 * Here the page given to the editor has those looks on the letters: what a
 * block says of its text is put on a span around the text in it. Nothing is
 * stored for it; a note is stored with the spans only once it is changed.
 */

/** What is carried from a block to the letters in it. */
interface Look {
  family: string;
  size: string;
  colour: string;
  /** Bold, slanted, and the lines under or through the letters. */
  weight: string;
  slant: string;
  lines: string;
  /** To the middle, to the right, or to both edges; nothing for the side text begins at. */
  align: string;
}

const NONE: Look = { family: '', size: '', colour: '', weight: '', slant: '', lines: '', align: '' };

/** Elements that hold lines or other blocks, whose style is not read as a mark by itself. */
const BLOCK =
  /^(DIV|P|LI|TD|TH|BLOCKQUOTE|H[1-6]|UL|OL|TABLE|TBODY|THEAD|TFOOT|TR|CAPTION|CENTER|SECTION|ARTICLE|HEADER|FOOTER|MAIN|ASIDE|NAV|FIGURE|FIGCAPTION|ADDRESS|DL|DT|DD|EN-NOTE|BODY)$/;
/** Blocks that are a line of text themselves: the editor reads how such a one is aligned from it. */
const LINE = /^(DIV|P|H[1-6])$/;

/** A page that has a block with one of the looks: only such a page is gone through. */
const WORTH =
  /<font\b|<center\b|\salign\s*=|<(?:div|p|li|td|th|blockquote|h[1-6]|ul|ol|table|tbody|tr|section|article|dl|dt|dd)\b[^>]*\sstyle\s*=\s*"(?:[^"]*[;\s])?(?:font-family|font-size|font-weight|font-style|text-decoration(?:-line)?|text-align|color)\s*:/i;

/**
 * Whether a colour is the dark of ordinary text: black, or a grey near it.
 * Pasted text names one on every block. It is left to the note's own ink,
 * which looks the same on a light screen and can be read on a dark one.
 */
function ordinaryDark(colour: string): boolean {
  const value = colour.trim().toLowerCase();
  if (value === 'black' || value === 'windowtext') return true;
  let parts: number[] | null = null;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value);
  if (hex?.[1]) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((digit) => digit + digit).join('') : hex[1];
    parts = [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16));
  } else {
    const listed = /^rgba?\(([^)]+)\)$/.exec(value);
    if (listed?.[1])
      parts = listed[1]
        .split(/[\s,/]+/)
        .slice(0, 3)
        .map(Number);
  }
  if (!parts || parts.length < 3 || parts.some((part) => !Number.isFinite(part))) return false;
  return Math.max(...parts) < 80 && Math.max(...parts) - Math.min(...parts) < 28;
}

/** What a block says of the text in it, over what the blocks around it say. */
function lookOf(element: HTMLElement, around: Look): Look {
  const { fontFamily, fontSize, color, fontWeight, fontStyle } = element.style;
  const drawn = element.style.textDecorationLine || element.style.textDecoration;
  const lines = ['underline', 'line-through'].filter((line) => drawn.includes(line)).join(' ');
  const own = (value: string) => value !== '' && !/^(inherit|initial|unset|revert)$/i.test(value);
  return {
    family: own(fontFamily) ? fontFamily : around.family,
    size: own(fontSize) ? fontSize : around.size,
    // A colour that is the ordinary dark ends one that was carried: the text is the note's ink again.
    colour: own(color) ? (ordinaryDark(color) ? '' : color) : around.colour,
    weight: own(fontWeight) ? (/^(bold(er)?|[5-9]\d\d)$/.test(fontWeight) ? 'bold' : '') : around.weight,
    slant: own(fontStyle) ? (/^(italic|oblique)/.test(fontStyle) ? 'italic' : '') : around.slant,
    // Lines are not taken away by a block inside: they are drawn through all of it.
    lines: [...new Set(`${around.lines} ${lines}`.split(' ').filter(Boolean))].join(' '),
    align: alignOf(element) ?? around.align,
  };
}

/** How a block says its text is aligned, by a style, by `align`, or by being a `center`; null when it says nothing. */
function alignOf(element: HTMLElement): string | null {
  const said = (
    element.style.textAlign ||
    element.getAttribute('align') ||
    (element.tagName === 'CENTER' ? 'center' : '')
  )
    .toLowerCase()
    .replace('-webkit-', '');
  if (!said || /^(inherit|initial|unset|revert)$/.test(said)) return null;
  return /^(center|right|justify)$/.test(said) ? said : '';
}

/** The sizes `<font size>` names, one to seven. */
const FONT_SIZES = ['10px', '13px', '16px', '18px', '24px', '32px', '48px'];

/**
 * A `font` element as a span that says the same: pages written before
 * styles were, and what was pasted from them, name a colour, a font and a
 * size this way, and the editor knows no such element.
 */
function fontAsSpan(font: Element): void {
  const span = font.ownerDocument.createElement('span');
  const size = font.getAttribute('size')?.trim() ?? '';
  const step = /^[+-]/.test(size) ? 3 + Number.parseInt(size, 10) : Number.parseInt(size, 10);
  const colour = font.getAttribute('color')?.trim() ?? '';
  const style = [
    font.getAttribute('style') ?? '',
    colour && !ordinaryDark(colour) && `color: ${colour}`,
    font.getAttribute('face') && `font-family: ${font.getAttribute('face')}`,
    Number.isFinite(step) && `font-size: ${FONT_SIZES[Math.min(7, Math.max(1, step)) - 1]}`,
  ]
    .filter(Boolean)
    .join('; ');
  if (style) span.setAttribute('style', style);
  span.append(...font.childNodes);
  font.replaceWith(span);
}

const styleOf = (look: Look) =>
  [
    look.family && `font-family: ${look.family}`,
    look.size && `font-size: ${look.size}`,
    look.colour && `color: ${look.colour}`,
    look.weight && `font-weight: ${look.weight}`,
    look.slant && `font-style: ${look.slant}`,
    look.lines && `text-decoration: ${look.lines}`,
  ]
    .filter(Boolean)
    .join('; ');

/** A block that is kept as it is, or not shown: nothing in it is touched. */
const leftAlone = (element: HTMLElement) =>
  /(^|;)\s*(--en-clipped-content|--en-codeblock|display\s*:\s*none)/i.test(
    element.getAttribute('style') ?? '',
  ) ||
  element.tagName === 'PRE' ||
  // Laid-out markup is kept whole by the smallest `div` that holds it.
  (element.tagName === 'DIV' && holdsLayout(element));

function carry(element: HTMLElement, around: Look): void {
  if (leftAlone(element)) return;
  const look = lookOf(element, around);
  const style = styleOf(look);
  const line = LINE.test(element.tagName);
  let run: HTMLElement | null = null;
  for (const child of [...element.childNodes]) {
    if (child instanceof HTMLElement && BLOCK.test(child.tagName)) {
      run = null;
      carry(child, look);
      continue;
    }
    if (child instanceof HTMLElement) {
      for (const font of [...child.querySelectorAll('font')].reverse()) fontAsSpan(font);
      if (child.tagName === 'FONT') {
        const next = child.nextSibling;
        fontAsSpan(child);
        // The span that took its place is what is gone on with.
        const taken = (next ? next.previousSibling : element.lastChild) as ChildNode;
        run = place(element, taken, run, style, look, line);
        continue;
      }
    }
    if (child.nodeType !== Node.TEXT_NODE && !(child instanceof HTMLElement)) continue;
    run = place(element, child, run, style, look, line);
  }
}

/**
 * Puts text, or what stands in a line of it, where its looks are: on one
 * span for as long as the line goes on, and, in a block that is no line of
 * text itself (a cell, an item of a list), in a line of its own that says
 * how it is aligned. Returns what the next piece of the line is added to.
 */
function place(
  element: HTMLElement,
  child: ChildNode,
  run: HTMLElement | null,
  style: string,
  look: Look,
  line: boolean,
): HTMLElement | null {
  const empty =
    (child.nodeType === Node.TEXT_NODE && !child.nodeValue?.trim()) ||
    (child instanceof HTMLElement && child.tagName === 'BR');
  // A line of text takes how it is aligned from the blocks around it, unless it says so itself.
  if (line && !empty && look.align && !element.style.textAlign) element.style.textAlign = look.align;
  const aligned = !line && look.align !== '';
  if (!style && !aligned) return null;
  if (empty && !run) return null;
  if (!run) {
    const document = element.ownerDocument;
    const span = style ? document.createElement('span') : null;
    span?.setAttribute('style', style);
    let outer: HTMLElement | null = span;
    if (aligned) {
      outer = document.createElement('div');
      outer.style.textAlign = look.align;
      if (span) outer.append(span);
    }
    if (!outer) return null;
    element.insertBefore(outer, child);
    run = span ?? outer;
  }
  run.append(child);
  return run;
}

/** The page as the editor is given it: with the looks of its blocks on the letters in them. */
export function withBlockStyles(html: string): string {
  if (!WORTH.test(html)) return html;
  const page = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  carry(page.body, NONE);
  return page.body.innerHTML;
}
