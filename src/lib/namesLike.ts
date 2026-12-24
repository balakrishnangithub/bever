/** Names offered at a time; typing brings the others up. */
const MOST = 60;

/**
 * The names that have `typed` in them, those that begin with it first, and
 * how many more there are than are offered.
 */
export function namesLike(names: string[], typed: string, most = MOST): { names: string[]; more: number } {
  const wanted = typed.trim().toLowerCase();
  if (!wanted) return { names: names.slice(0, most), more: Math.max(0, names.length - most) };
  const begin: string[] = [];
  const have: string[] = [];
  for (const name of names) {
    const at = name.toLowerCase().indexOf(wanted);
    if (at === 0) begin.push(name);
    else if (at > 0) have.push(name);
  }
  const all = [...begin, ...have];
  return { names: all.slice(0, most), more: Math.max(0, all.length - most) };
}
