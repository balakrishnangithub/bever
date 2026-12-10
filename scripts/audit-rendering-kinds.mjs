// The differences that scripts/audit-rendering.mjs found, by kind, notes
// drawn in a frame apart from the others. Counts and places only.
// usage: node scripts/audit-rendering-kinds.mjs <out.json>
import { readFileSync } from 'node:fs';
const { records } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const clips = records.filter((record) => record.clip || record.framed);
const plain = records.filter((record) => !record.clip && !record.framed);
console.log(
  `${records.length} notes: ${clips.length} with a clipping or laid-out markup, ${plain.length} without`,
);
const kinds = new Set(
  records.flatMap((record) => [
    ...Object.keys(record.lost),
    ...Object.keys(record.gained).map((name) => `+${name}`),
  ]),
);
const row = (name, group) => {
  const key = name.replace('+', '');
  const side = name.startsWith('+') ? 'gained' : 'lost';
  const hit = group.filter((record) => record[side][key]);
  const letters = hit.reduce((sum, record) => sum + record[side][key], 0);
  // The notes where it weighs most, by their place and how many of their letters it is.
  const worst = hit
    .sort((a, b) => b[side][key] - a[side][key])
    .slice(0, 6)
    .map((record) => `${record.at}:${record[side][key]}/${record.letters}`);
  return `${String(hit.length).padStart(4)} notes ${String(letters).padStart(7)} letters  ${worst.join(' ')}`;
};
for (const name of [...kinds].sort()) {
  console.log(`${name.padEnd(13)} no clip: ${row(name, plain)}`);
  console.log(`${''.padEnd(13)}    clip: ${row(name, clips)}`);
}
const text = records.filter((record) => record.text !== 'same');
console.log(
  `text differs in ${text.length}: ${text.map((record) => `${record.at}${record.clip ? 'c' : ''}:${record.letters}>${record.drawnLetters}`).join(' ')}`,
);
for (const key of ['picturesFewer', 'filesFewer', 'boxesFewer', 'tickedFewer', 'shadedCellsFewer']) {
  const hit = records.filter((record) => record.objects[key]);
  console.log(
    `${key}: ${hit.length} notes (${hit.filter((record) => record.clip).length} with a clipping): ${hit
      .slice(0, 14)
      .map((record) => `${record.at}${record.clip ? 'c' : ''}:${record.objects[key]}`)
      .join(' ')}`,
  );
}
