// What a reader sees of a note, as numbers: for every letter how it looks
// (bold, slanted, underlined, struck, raised, of one width, coloured,
// highlighted, a link, its size, how it is aligned, in a list, in a table, a
// heading, set in), and how many pictures, files, boxes to tick, rules and
// tables there are. It reads what is drawn and changes nothing: no element
// is added, moved or given the keyboard.
//
// The same reading is taken of a note as Bever draws it, of the same note's
// own markup laid out plainly, and of a note in Evernote's window, so that
// the three can be held against each other letter by letter.
//
// This file is a function's text: it is given to a page to run.
(root, options) => {
  const view = root.ownerDocument.defaultView;
  const letters = [];
  const looks = [];
  const objects = {
    pictures: 0,
    files: 0,
    boxes: 0,
    ticked: 0,
    rules: 0,
    tables: 0,
    rows: 0,
    cells: 0,
    shadedCells: 0,
    frames: 0,
    secrets: 0,
  };
  const B = {
    bold: 1,
    slanted: 2,
    underlined: 4,
    struck: 8,
    raised: 16,
    oneWidth: 32,
    coloured: 64,
    highlighted: 128,
    link: 256,
    small: 512,
    large: 1024,
    larger: 2048,
    centred: 4096,
    right: 8192,
    list: 16384,
    numbered: 32768,
    table: 65536,
    heading: 131072,
    setIn: 262144,
    quoted: 524288,
    deepList: 1048576,
    listKnown: 2097152,
    shaded: 4194304,
  };
  const base = view.getComputedStyle(root);
  const baseSize = parseFloat(base.fontSize) || 16;
  const baseColour = base.color;
  const rootLeft = root.getBoundingClientRect().left;
  const clear = (colour) => !colour || colour === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(colour);
  const parts = (colour) => (colour.match(/[\d.]+/g) ?? []).map(Number);
  /** How far two colours are apart, as a reader sees it: near enough to nothing under thirty. */
  const apart = (a, b) => {
    const [r1, g1, b1] = parts(a);
    const [r2, g2, b2] = parts(b);
    return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
  };
  /** Colour behind letters that is seen as one: not none, not faint, and not the white of the page. */
  const seen = (colour) => {
    if (clear(colour)) return false;
    const [r, g, b, alpha = 1] = parts(colour);
    return alpha >= 0.4 && Math.hypot(255 - r, 255 - g, 255 - b) > 34;
  };
  const baseParts = base.color;
  const isBlock = (display) =>
    /^(block|list-item|table|table-cell|table-row|flex|grid|flow-root)/.test(display);
  /** What the letters directly in an element look like. */
  const lookOf = (element) => {
    const style = view.getComputedStyle(element);
    let look = 0;
    if (parseInt(style.fontWeight, 10) >= 600) look |= B.bold;
    if (style.fontStyle === 'italic' || style.fontStyle === 'oblique') look |= B.slanted;
    if (/mono|courier|consolas|menlo/i.test(style.fontFamily)) look |= B.oneWidth;
    if (style.verticalAlign === 'super' || style.verticalAlign === 'sub') look |= B.raised;
    const size = parseFloat(style.fontSize) / baseSize;
    if (size < 0.82) look |= B.small;
    else if (size > 1.75) look |= B.larger;
    else if (size > 1.18) look |= B.large;
    // A dark grey beside the page's own dark is no colour of its own to a reader.
    if (style.color !== baseColour && apart(style.color, baseParts) > 64) look |= B.coloured;
    // Lines drawn through or under, colour behind, links, and where the letters stand, are of the elements around.
    let quoted = false;
    let lists = 0;
    for (let up = element; up && up !== root.parentElement; up = up.parentElement) {
      const around = up === element ? style : view.getComputedStyle(up);
      const line = around.textDecorationLine || '';
      if (line.includes('underline') && up.tagName !== 'A') look |= B.underlined;
      if (line.includes('line-through')) look |= B.struck;
      const tag = up.tagName;
      if (tag === 'A' && up.hasAttribute('href')) look |= B.link;
      // Evernote writes a list inside a list beside the items, Bever inside one: both are a list in a list.
      if (tag === 'UL' || tag === 'OL') lists += 1;
      if (tag === 'LI') {
        look |= B.list;
        if (!(look & B.listKnown)) {
          look |= B.listKnown;
          if (up.parentElement?.tagName === 'OL') look |= B.numbered;
        }
      }
      if (tag === 'TD' || tag === 'TH') look |= B.table;
      if (/^H[1-6]$/.test(tag)) look |= B.heading;
      if (tag === 'BLOCKQUOTE') quoted = true;
      if (tag === 'PRE' || tag === 'CODE') look |= B.oneWidth;
      // Colour behind letters: of what is in the line, not of a cell or the page.
      if (seen(around.backgroundColor)) look |= isBlock(around.display) ? B.shaded : B.highlighted;
      if (up === root) break;
    }
    if (quoted) look |= B.quoted;
    if (lists > 1 && look & B.list) look |= B.deepList;
    look &= ~B.listKnown;
    // The nearest block: how it is aligned, and how far in it stands when it is no part of a list or a table.
    let block = element;
    while (block !== root && !isBlock(view.getComputedStyle(block).display)) block = block.parentElement;
    const blockStyle = view.getComputedStyle(block);
    if (blockStyle.textAlign === 'center' || blockStyle.textAlign === '-webkit-center') look |= B.centred;
    if (blockStyle.textAlign === 'right' || blockStyle.textAlign === 'end') look |= B.right;
    if (!(look & (B.list | B.table)) && block !== root) {
      const inset =
        block.getBoundingClientRect().left +
        parseFloat(blockStyle.paddingLeft || '0') -
        rootLeft -
        (options.inset ?? 0);
      if (inset > 18) look |= B.setIn;
    }
    return look;
  };
  const picture = (element) => {
    objects.pictures += 1;
  };
  const visit = (element) => {
    const tag = element.tagName;
    if (options.skip && element.matches(options.skip)) return;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE') return;
    const shown = view.getComputedStyle(element);
    if (shown.display === 'none') return;
    if (options.secret && element.matches(options.secret)) {
      objects.secrets += 1;
      return;
    }
    if (options.picture && element.matches(options.picture)) return picture(element);
    if (options.file && element.matches(options.file)) {
      objects.files += 1;
      return;
    }
    if (options.box && element.matches(options.box)) {
      objects.boxes += 1;
      if (options.ticked && element.matches(options.ticked)) objects.ticked += 1;
      if (!(options.boxHolds && element.matches(options.boxHolds))) return;
    }
    if (tag === 'IMG') return picture(element);
    if (tag === 'HR') {
      objects.rules += 1;
      return;
    }
    if (tag === 'TABLE') objects.tables += 1;
    if (tag === 'TR') objects.rows += 1;
    if (tag === 'TD' || tag === 'TH') {
      objects.cells += 1;
      if (!clear(shown.backgroundColor)) objects.shadedCells += 1;
    }
    if (tag === 'IFRAME') {
      objects.frames += 1;
      let inner = null;
      try {
        inner = element.contentDocument?.body ?? null;
      } catch {
        inner = null;
      }
      if (inner && options.frames) for (const child of inner.children) visit(child);
      return;
    }
    let look = -1;
    for (const child of element.childNodes) {
      if (child.nodeType === 3) {
        const text = child.nodeValue.replace(/[\s ​﻿]+/g, '');
        if (!text) continue;
        if (look < 0) look = lookOf(element);
        for (const letter of text) {
          letters.push(letter);
          looks.push(look);
        }
      } else if (child.nodeType === 1) visit(child);
    }
  };
  for (const child of root.childNodes) {
    if (child.nodeType === 1) visit(child);
    else if (child.nodeType === 3) {
      const text = child.nodeValue.replace(/[\s ​﻿]+/g, '');
      for (const letter of text) {
        letters.push(letter);
        looks.push(0);
      }
    }
  }
  return { text: letters.join(''), looks, objects, bits: B };
};
