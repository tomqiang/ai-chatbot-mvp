// Run from the offline VOICEVOX directory, using the project's TypeScript dependency.
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const out = path.resolve('course')
execFileSync(
  process.execPath,
  [
    require.resolve('typescript/bin/tsc'),
    '--skipLibCheck',
    '--target',
    'es2020',
    '--module',
    'commonjs',
    '--outDir',
    out,
    'features/japanese/lib/audio.ts',
  ],
  { cwd: path.resolve(__dirname, '..') },
)
const { ALL_KANA: kana } = require(path.join(out, 'kana.js'))
const { PHRASES: phrases } = require(path.join(out, 'phrases.js'))
const { REGISTER: register } = require(path.join(out, 'audio.js'))
fs.writeFileSync('lines.json', JSON.stringify({ kana, phrases, register }, null, 2))
