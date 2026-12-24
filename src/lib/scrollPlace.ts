/**
 * Which of `total` rows is `share` of the way down them, counted from one:
 * the first at the top of a list, and the last at its end. The row at the
 * top of what is in view would never come to the last ones: at the end of
 * a list there are as many under it as fit in the window.
 */
export function rowAt(share: number, total: number): number {
  return Math.min(total, Math.max(1, 1 + Math.round(share * (total - 1))));
}

/**
 * Which of the headings of a page one is at, or -1 before the first.
 * `tops` are where the headings are, from the top of the window; `height`
 * is the window's, and `left` how far the page can still be scrolled.
 *
 * It is the last one that has come up to the top part of the window. Over
 * the last windowful of the page, which cannot come up that far, the line
 * a heading has to reach goes down as the end comes nearer, so that every
 * heading has its turn and the last one is the one at the end.
 */
export function headingAt(tops: number[], height: number, left: number): number {
  const upper = height * 0.25;
  const near = height > 0 ? 1 - Math.min(1, Math.max(0, left) / height) : 1;
  const line = upper + (height - upper) * near;
  let at = -1;
  for (const [index, top] of tops.entries()) if (top <= line) at = index;
  return at;
}
