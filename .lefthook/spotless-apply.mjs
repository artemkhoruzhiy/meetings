#!/usr/bin/env node
// Runs Spotless (backend/pom.xml) on just the Java files passed as arguments, relative to backend/.
// Called by the lefthook pre-commit job; exits non-zero if Spotless fails, which blocks the commit.
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const files = process.argv.slice(2)
if (files.length === 0) process.exit(0)

const backend = path.resolve(import.meta.dirname, '..', 'backend')
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// -DspotlessFiles takes comma-separated regexes matched against absolute paths; accept either separator.
// lefthook passes paths like ./src/..., so resolve them against backend/ first.
const patterns = files.map(
  (f) =>
    '.*[\\\\/]' +
    path
      .relative(backend, path.resolve(backend, f))
      .split(path.sep)
      .map(escapeRegex)
      .join('[\\\\/]'),
)

const isWin = process.platform === 'win32'
const [cmd, args] = isWin ? ['cmd.exe', ['/d', '/c', path.join(backend, 'mvnw.cmd')]] : [path.join(backend, 'mvnw'), []]
const r = spawnSync(cmd, [...args, '-q', '-B', 'spotless:apply', `-DspotlessFiles=${patterns.join(',')}`], {
  cwd: backend,
  stdio: 'inherit',
})
process.exit(r.status ?? 1)
