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
    'features/japanese/lib/vocab.ts',
  ],
  { cwd: path.resolve(__dirname, '..') },
)
const { ALL_KANA: kana } = require(path.join(out, 'kana.js'))
const { PHRASES: phrases } = require(path.join(out, 'phrases.js'))
const { REGISTER: register } = require(path.join(out, 'audio.js'))
const { WORDS } = require(path.join(out, 'vocab.js'))
const vocab = WORDS.map((w) => ({ id: w.id, say: w.say ?? w.kanji ?? w.kana, ex: w.exSay ?? w.ex }))
const { words } = require(path.join(out, 'words.js'))
fs.writeFileSync('lines.json', JSON.stringify({ kana, phrases, register, words, vocab }, null, 2))
