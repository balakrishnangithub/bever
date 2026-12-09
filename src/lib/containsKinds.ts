/**
 * What a list of notes can be narrowed to by what the notes have in them:
 * the choices of the filter, in the order and under the headings they are
 * offered. Each `value` is what `contains:` takes in a search, and the core
 * says what makes a note of that kind.
 */
export interface ContainsKind {
  value: string;
  label: string;
}

export const CONTAINS_KINDS: { heading: string; kinds: ContainsKind[] }[] = [
  {
    heading: 'Written in the note',
    kinds: [
      { value: 'checklist', label: 'Checklists' },
      { value: 'table', label: 'Tables' },
      { value: 'code', label: 'Code blocks' },
      { value: 'links', label: 'Links' },
      { value: 'notelinks', label: 'Links to notes' },
      { value: 'weblinks', label: 'Links to the web' },
      { value: 'encrypted', label: 'Encrypted text' },
    ],
  },
  {
    heading: 'Attached to the note',
    kinds: [
      { value: 'files', label: 'Attachments of any kind' },
      { value: 'images', label: 'Images' },
      { value: 'audio', label: 'Audio' },
      { value: 'video', label: 'Video' },
      { value: 'pdf', label: 'PDF' },
      { value: 'word', label: 'Documents (Word)' },
      { value: 'excel', label: 'Spreadsheets (Excel)' },
      { value: 'powerpoint', label: 'Presentations (PowerPoint)' },
      { value: 'markdown', label: 'Markdown files' },
      { value: 'text', label: 'Text files' },
      { value: 'archive', label: 'Archives (zip)' },
    ],
  },
];
