import type { NoteFilter } from '../types';

/** How many things narrow a listing, beside its place and what is searched for. */
export const filterCount = (filter: NoteFilter) =>
  [filter.contains, filter.createdFrom, filter.createdTo, filter.updatedFrom, filter.updatedTo].filter(
    Boolean,
  ).length + filter.tagIds.length;
