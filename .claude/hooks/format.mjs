#!/usr/bin/env node
// PostToolUse hook: formats the file Claude just wrote or edited.
//   frontend/**            -> Prettier (frontend/.prettierrc.json)
//   backend/**/*.java      -> Spotless with palantir-java-format (backend/pom.xml)
// Never blocks the edit: if formatting fails, the reason is passed back to Claude as context.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

const PRETTIER_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css', '.html', '.md', '.yml', '.yaml',
])

let raw = ''
for await (const chunk of process.stdin) raw += chunk

let filePath
try {
  const input = JSON.parse(raw)
  filePath = input.tool_input?.file_path ?? input.tool_response?.filePath
} catch {
  process.exit(0)
}
if (!filePath || !existsSync(filePath)) process.exit(0)

const root = process.env.CLAUDE_PROJECT_DIR ?? path.resolve(import.meta.dirname, '..', '..')
const abs = path.resolve(filePath)
const rel = path.relative(root, abs)
if (rel.startsWith('..') || path.isAbsolute(rel)) process.exit(0)

const parts = rel.split(path.sep)
const ext = path.extname(abs).toLowerCase()
const isWin = process.platform === 'win32'

function run(cmd, args, cwd) {
  // .cmd files can't be spawned directly on Windows; run them through cmd.exe instead of `shell: true`.
  if (isWin && cmd.endsWith('.cmd')) [cmd, args] = ['cmd.exe', ['/d', '/c', cmd, ...args]]
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 60_000 })
  if (r.status !== 0) {
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}`
      .trim()
      .split('\n')
      .filter((l) => !l.startsWith('WARNING:'))
      .slice(-15)
      .join('\n')
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PostToolUse',
          additionalContext: `Auto-format failed for ${rel} (the edit itself was saved):\n${out}`,
        },
      }),
    )
  }
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

if (parts[0] === 'frontend' && PRETTIER_EXT.has(ext) && !parts.includes('node_modules') && !parts.includes('dist')) {
  const frontend = path.join(root, 'frontend')
  const prettier = path.join(frontend, 'node_modules', 'prettier', 'bin', 'prettier.cjs')
  if (existsSync(prettier)) run(process.execPath, [prettier, '--write', '--log-level', 'warn', abs], frontend)
} else if (parts[0] === 'backend' && ext === '.java' && !parts.includes('target')) {
  const backend = path.join(root, 'backend')
  // -DspotlessFiles is a regex matched against absolute paths; accept either path separator.
  const pattern = '.*[\\\\/]' + parts.slice(1).map(escapeRegex).join('[\\\\/]')
  const mvnw = path.join(backend, isWin ? 'mvnw.cmd' : 'mvnw')
  run(mvnw, ['-q', '-B', '-o', 'spotless:apply', `-DspotlessFiles=${pattern}`], backend)
}
