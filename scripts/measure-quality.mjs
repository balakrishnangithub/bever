// Measures the repository against what is reported to go wrong in code
// written with an AI: what is dead, repeated, swallowed, asserted without
// being checked, and said in comments of things that are not there.
// usage: node scripts/measure-quality.mjs . [section]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const [repo, only] = process.argv.slice(2);
const walk = (folder, keep, out = []) => {
  for (const name of readdirSync(folder)) {
    if (
      [
        'node_modules',
        'target',
        'dist',
        'gen',
        'release',
        'test-results',
        '.git',
        'public',
        'models',
      ].includes(name)
    )
      continue;
    const path = join(folder, name);
    if (statSync(path).isDirectory()) walk(path, keep, out);
    else if (keep(path)) out.push(path);
  }
  return out;
};
const rel = (path) => relative(repo, path).replaceAll('\\', '/');
const ts = walk(join(repo, 'src'), (path) => /\.(ts|tsx)$/.test(path));
const rust = [
  ...walk(join(repo, 'crates'), (path) => path.endsWith('.rs')),
  ...walk(join(repo, 'src-tauri', 'src'), (path) => path.endsWith('.rs')),
];
const scripts = [
  ...walk(join(repo, 'tests'), (path) => /\.(mjs|ts)$/.test(path)),
  ...walk(join(repo, 'scripts'), (path) => /\.(mjs|cjs)$/.test(path)),
];
const text = new Map([...ts, ...rust, ...scripts].map((path) => [path, readFileSync(path, 'utf8')]));
const isTest = (path) =>
  /\.test\.tsx?$/.test(path) ||
  /tests?\.rs$/.test(path) ||
  path.includes(`${join('crates', 'bever-core', 'tests')}`);
const section = (name, run) => {
  if (only && only !== name) return;
  console.log(`\n== ${name}`);
  run();
};
/** A Rust file without its tests: a module of tests at its end is left out, and a file of tests or an example is nothing. */
const shipped = (path) => {
  const source = text.get(path);
  if (!path.endsWith('.rs')) return source;
  if (/(_tests|[\\/]tests)\.rs$/.test(path) || path.includes('examples') || /[\\/]tests[\\/]/.test(path))
    return '';
  const at = source.search(/#\[cfg\(test\)\]\s*(pub(\([a-z]+\))? )?mod \w+ \{/);
  return at < 0 ? source : source.slice(0, at);
};

section('size', () => {
  const lines = (paths) => paths.reduce((sum, path) => sum + text.get(path).split('\n').length, 0);
  console.log(
    `interface: ${ts.filter((p) => !isTest(p)).length} files, ${lines(ts.filter((p) => !isTest(p)))} lines; its tests: ${ts.filter(isTest).length} files, ${lines(ts.filter(isTest))} lines`,
  );
  console.log(`rust: ${rust.length} files, ${lines(rust)} lines`);
  const longest = [...text.entries()]
    .filter(([path]) => !isTest(path))
    .map(([path, source]) => [source.split('\n').length, rel(path)])
    .sort((a, b) => b[0] - a[0])
    .slice(0, 12);
  for (const [count, path] of longest) console.log(`  ${String(count).padStart(5)} ${path}`);
});

section('unused exports', () => {
  // A name exported from one file of the interface and named in no other.
  const found = [];
  for (const path of ts.filter((p) => !isTest(p))) {
    const source = text.get(path);
    for (const match of source.matchAll(
      /^export (?:async )?(?:const|function|class|interface|type|enum) ([A-Za-z0-9_]+)/gm,
    )) {
      const name = match[1];
      const word = new RegExp(`\\b${name}\\b`);
      const elsewhere = ts.filter((other) => other !== path && word.test(text.get(other)));
      const inTestsOnly = elsewhere.length > 0 && elsewhere.every(isTest);
      const usedHere = source.split(word).length > 2;
      if (elsewhere.length === 0)
        found.push(`${usedHere ? 'only here ' : 'NOWHERE   '} ${name}  (${rel(path)})`);
      else if (inTestsOnly && !usedHere) found.push(`tests only ${name}  (${rel(path)})`);
    }
  }
  console.log(found.sort().join('\n') || 'none');
});

section('unused rust', () => {
  // A public function of the core named nowhere but where it is made.
  const all = rust.map((path) => [path, text.get(path)]);
  const found = [];
  for (const [path, source] of all) {
    if (!path.includes('bever-core')) continue;
    for (const match of source.matchAll(/^\s*pub(?:\((?:crate|super)\))? (?:async )?fn ([a-z0-9_]+)/gm)) {
      const name = match[1];
      const word = new RegExp(`\\b${name}\\b`, 'g');
      let uses = 0;
      let shippedUses = 0;
      for (const [other] of all) {
        uses += (text.get(other).match(word) ?? []).length;
        shippedUses += (shipped(other).match(word) ?? []).length;
      }
      const examples = (other) => other.includes('examples');
      const outsideExamples = all
        .filter(([other]) => !examples(other))
        .reduce((sum, [other]) => sum + (shipped(other).match(word) ?? []).length, 0);
      if (uses <= 1) found.push(`NOWHERE     ${name}  (${rel(path)})`);
      else if (shippedUses <= 1) found.push(`tests only  ${name}  (${rel(path)})`);
      else if (outsideExamples <= 1) found.push(`examples    ${name}  (${rel(path)})`);
    }
  }
  console.log(found.sort().join('\n') || 'none');
});

section('dependencies', () => {
  const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
  const allJs =
    [...ts, ...scripts].map((path) => text.get(path)).join('\n') +
    readFileSync(join(repo, 'vite.config.ts'), 'utf8') +
    readFileSync(join(repo, 'eslint.config.js'), 'utf8') +
    JSON.stringify(pkg.scripts);
  for (const [kind, names] of [
    ['dependency', Object.keys(pkg.dependencies)],
    ['dev', Object.keys(pkg.devDependencies)],
  ]) {
    for (const name of names)
      if (
        !allJs.includes(`'${name}`) &&
        !allJs.includes(`"${name}`) &&
        !allJs.includes(name.replace(/^@[^/]+\//, ''))
      )
        console.log(`npm ${kind} not named in any source: ${name}`);
  }
  for (const manifest of ['crates/bever-core/Cargo.toml', 'src-tauri/Cargo.toml']) {
    const toml = readFileSync(join(repo, manifest), 'utf8');
    const sources = rust
      .filter((path) => rel(path).startsWith(manifest.replace('/Cargo.toml', '')))
      .map((path) => text.get(path))
      .join('\n');
    const block = toml.slice(toml.indexOf('[dependencies]'));
    for (const match of block.matchAll(/^([a-z0-9_-]+)\s*=/gm)) {
      const crate = match[1].replaceAll('-', '_');
      if (!new RegExp(`\\b${crate}\\b`).test(sources))
        console.log(`cargo dependency not named in ${manifest.split('/')[1]}: ${match[1]}`);
    }
  }
});

section('errors', () => {
  const count = (paths, pattern) =>
    paths.reduce((sum, path) => sum + (shipped(path).match(pattern) ?? []).length, 0);
  const shippedTs = ts.filter((p) => !isTest(p));
  console.log(
    `interface: catch with nothing in it but a comment or nothing: ${count(shippedTs, /catch\s*(\([^)]*\))?\s*\{\s*(\/\/[^\n]*\n\s*)*\}/g)}; .catch(() => undefined): ${count(shippedTs, /\.catch\(\(\) => (undefined|\{\})\)/g)}; any: ${count(shippedTs, /: any\b|as any\b|<any>/g)}; "!" assertions: ${count(shippedTs, /[\w\])]!(\.|\[|;|,|\))/g)}; "as unknown as": ${count(shippedTs, /as unknown as/g)}; eslint-disable: ${count(shippedTs, /eslint-disable/g)}; @ts-: ${count(shippedTs, /@ts-(ignore|expect-error|nocheck)/g)}`,
  );
  console.log(
    `rust (without tests): unwrap(): ${count(rust, /\.unwrap\(\)/g)}; expect(: ${count(rust, /\.expect\(/g)}; let _ =: ${count(rust, /let _ = /g)}; .ok();: ${count(rust, /\.ok\(\);/g)}; unwrap_or_default: ${count(rust, /unwrap_or_default\(\)/g)}; panic!/unreachable!/todo!: ${count(rust, /\b(panic|unreachable|todo|unimplemented)!\(/g)}; unsafe: ${count(rust, /\bunsafe\b/g)}; allow(: ${count(rust, /#\[allow\(/g)}; clone(): ${count(rust, /\.clone\(\)/g)}`,
  );
  // An empty catch without a word of why.
  for (const path of shippedTs) {
    const source = text.get(path);
    for (const match of source.matchAll(/catch\s*(\([^)]*\))?\s*\{\s*\}/g))
      console.log(
        `  empty catch, no reason given: ${rel(path)}:${source.slice(0, match.index).split('\n').length}`,
      );
    for (const match of source.matchAll(/\.catch\(\(\) => (undefined|\{\})\)/g)) {
      const line = source.slice(0, match.index).split('\n').length;
      const around = source
        .split('\n')
        .slice(Math.max(0, line - 4), line + 1)
        .join('\n');
      if (!/\/\/|\/\*|\*/.test(around))
        console.log(`  failure dropped, no reason near it: ${rel(path)}:${line}`);
    }
  }
});

section('tests', () => {
  for (const path of ts.filter(isTest)) {
    const source = text.get(path);
    const tests = (source.match(/\bit\(/g) ?? []).length;
    const expects = (source.match(/\bexpect\(/g) ?? []).length;
    if (expects < tests)
      console.log(`fewer checks than tests: ${rel(path)} (${tests} tests, ${expects} checks)`);
    // A test whose body has no check at all.
    for (const match of source.matchAll(/\bit\(\s*(['"`])(.*?)\1,\s*(?:async )?\(\) => \{/g)) {
      let depth = 1;
      let at = match.index + match[0].length;
      while (depth > 0 && at < source.length) {
        if (source[at] === '{') depth += 1;
        if (source[at] === '}') depth -= 1;
        at += 1;
      }
      if (!/expect\(|rejects|toThrow|check\(/.test(source.slice(match.index, at)))
        console.log(`a test that checks nothing: ${rel(path)}: ${match[2]}`);
    }
  }
  let rustTests = 0;
  let without = [];
  for (const path of rust) {
    const source = text.get(path);
    for (const match of source.matchAll(/#\[test\]\s*(?:#\[[^\]]*\]\s*)*fn ([a-z0-9_]+)\(\)[^{]*\{/g)) {
      rustTests += 1;
      let depth = 1;
      let at = match.index + match[0].length;
      while (depth > 0 && at < source.length) {
        if (source[at] === '{') depth += 1;
        if (source[at] === '}') depth -= 1;
        at += 1;
      }
      if (!/assert|expect_err|should_panic|unwrap_err|panic!/.test(source.slice(match.index - 60, at)))
        without.push(`${rel(path)}: ${match[1]}`);
    }
  }
  console.log(`rust tests: ${rustTests}; without a check of their own: ${without.length}`);
  for (const line of without) console.log(`  ${line}`);
});

section('comments', () => {
  // Names in backticks in comments that are no longer anywhere in the code.
  const code = [...text.values()].join('\n') + readFileSync(join(repo, 'src', 'styles.css'), 'utf8');
  const identifiers = new Set(code.match(/[A-Za-z_][A-Za-z0-9_]{2,}/g));
  const missing = new Map();
  let comments = 0;
  let lines = 0;
  for (const [path, source] of text) {
    if (path.includes('visual-check') || path.includes('native-')) continue;
    for (const line of source.split('\n')) {
      lines += 1;
      const comment = /^\s*(\/\/|\/\*|\*|\/\/\/|\/\/!)/.test(line)
        ? line
        : (line.match(/\s\/\/ .*$/) ?? [''])[0];
      if (!comment) continue;
      comments += 1;
      for (const match of comment.matchAll(/`([A-Za-z_][A-Za-z0-9_.:]*)(\(\))?`/g)) {
        const name = match[1].split(/[.:]+/).filter(Boolean).at(-1);
        if (!name || name.length < 4 || identifiers.has(name)) continue;
        // A file is named by its name.
        if (/\.(rs|ts|tsx|mjs|css|json|md|kt|toml|yml|cjs|txt|enex|db|exe|apk)$/.test(match[1])) continue;
        missing.set(`${match[1]}  (${rel(path)})`, comment.trim().slice(0, 110));
      }
      // Files named in comments that do not exist.
      for (const match of comment.matchAll(/`([A-Za-z0-9_./-]+\.(?:rs|tsx?|mjs|cjs|kt))`/g)) {
        const name = match[1].split('/').at(-1);
        if (
          ![...text.keys()].some((known) => known.replaceAll('\\', '/').endsWith(`/${name}`)) &&
          !['MainActivity.kt', 'BeverSyncService.kt', 'SyncPlugin.kt'].includes(name)
        )
          missing.set(`FILE ${match[1]}  (${rel(path)})`, comment.trim().slice(0, 110));
      }
    }
  }
  console.log(`${comments} lines of comment in ${lines} lines (${Math.round((comments / lines) * 100)}%)`);
  for (const [name, where] of missing) console.log(`  not in the code: ${name}\n      ${where}`);
});

section('repeats', () => {
  // The same eight lines in a row in two places, spaces and comments aside.
  const WINDOW = 8;
  const seen = new Map();
  const reported = new Set();
  const found = [];
  for (const [path, source] of text) {
    if (
      isTest(path) ||
      path.includes('visual-check') ||
      path.includes('native-') ||
      path.includes('examples')
    )
      continue;
    const lines = source
      .split('\n')
      .map((line, at) => [line.trim(), at + 1])
      .filter(
        ([line]) =>
          line && !/^(\/\/|\*|\/\*|\}|\{|\)|\]|\);|\},|import |use |#\[)/.test(line) && line.length > 3,
      );
    for (let at = 0; at + WINDOW <= lines.length; at += 1) {
      const key = lines
        .slice(at, at + WINDOW)
        .map(([line]) => line)
        .join('\n');
      if (key.length < 220) continue;
      const before = seen.get(key);
      if (before && (before.path !== path || Math.abs(before.line - lines[at][1]) > WINDOW)) {
        const id = `${before.path}:${Math.floor(before.line / 12)}|${path}:${Math.floor(lines[at][1] / 12)}`;
        if (!reported.has(id)) {
          reported.add(id);
          found.push(`${rel(before.path)}:${before.line}  ==  ${rel(path)}:${lines[at][1]}`);
        }
      } else if (!before) seen.set(key, { path, line: lines[at][1] });
    }
  }
  console.log(found.join('\n') || 'none');
});

section('effects', () => {
  // An effect that waits for something and has nothing that says it was left.
  for (const path of ts.filter((p) => !isTest(p) && p.endsWith('.tsx'))) {
    const source = text.get(path);
    for (const match of source.matchAll(/useEffect\(\(\) => \{/g)) {
      let depth = 1;
      let at = match.index + match[0].length;
      while (depth > 0 && at < source.length) {
        if (source[at] === '{') depth += 1;
        if (source[at] === '}') depth -= 1;
        at += 1;
      }
      const body = source.slice(match.index, at);
      if (
        /\.then\(|await /.test(body) &&
        !/return \(\) =>|cancelled|current = false|gone = true|alive|sequence|stale|disposed|active = false|live = false/.test(
          body,
        )
      ) {
        console.log(
          `waits without a way to be left: ${rel(path)}:${source.slice(0, match.index).split('\n').length}`,
        );
      }
    }
  }
});
