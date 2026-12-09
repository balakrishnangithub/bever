import type { TagMatch } from '../types';

/** How many chosen tags the heading of a list names one by one. */
export const NAMED_TAGS = 3;

export interface TagHeading {
  /** The tags named in the heading, or none when there are too many to name. */
  names: string[];
  /** The word between two names: every tag is asked for, or any one of them. */
  joint: 'and' | 'or';
  /** What the heading says in place of the names when there are too many. */
  summary: string | null;
  /** All of it in words, for a pointer that rests on the heading. */
  whole: string;
}

/**
 * The heading of a list of notes that is filtered by tags.
 *
 * A few tags are named, with a word between them that is set apart from the
 * names, since a name may have "or" or "+" in it. Many tags are counted
 * instead: the heading stays one line however many are chosen, and the names
 * are in the filter, where they were chosen.
 */
export function tagHeading(names: string[], match: TagMatch): TagHeading {
  const joint = match === 'any' ? 'or' : 'and';
  const many = names.length > NAMED_TAGS;
  return {
    names: many ? [] : names,
    joint,
    summary: many ? `${match === 'any' ? 'Any' : 'All'} of ${names.length} tags` : null,
    whole: names.join(` ${joint} `),
  };
}
