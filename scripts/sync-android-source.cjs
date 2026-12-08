// Keep maintained Android adapters separate from the machine-specific Tauri
// project. Every normal Android development/build command refreshes the copy.
const { cpSync, existsSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const source = resolve(__dirname, '../src-tauri/android/app/src/main');
const destination = resolve(__dirname, '../src-tauri/gen/android/app/src/main');
if (!existsSync(destination)) {
  throw new Error('Android project not found. Run npm run android:init first.');
}
cpSync(source, destination, { recursive: true });

// A package that is given to people is not open to a debugger: with
// -PbeverPublished the debug build, which is the one that is signed here,
// is made without the mark that lets a computer attached to the phone read
// the application's own files and step through it. Development builds keep
// the mark. See docs/reviews.md.
const gradle = resolve(__dirname, '../src-tauri/gen/android/app/build.gradle.kts');
const MARK = '// Bever: published packages are not debuggable.';
const build = readFileSync(gradle, 'utf8');
if (!build.includes(MARK)) {
  writeFileSync(
    gradle,
    build.replace(/\s*$/, '\n') +
      '\n' +
      MARK +
      '\n' +
      'if (project.hasProperty("beverPublished")) {\n' +
      '    android.buildTypes.getByName("debug") {\n' +
      '        isDebuggable = false\n' +
      '        isJniDebuggable = false\n' +
      '    }\n' +
      '}\n',
  );
}
console.log('Android native source synchronized.');
