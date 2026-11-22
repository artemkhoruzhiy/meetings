#!/usr/bin/env node
// Stop hook: makes sure Claude closes the Playwright MCP browser before ending its turn.
// A hook can't call MCP tools itself, so when the transcript shows Playwright calls after the last
// browser_close, it blocks the stop and asks Claude to call mcp__playwright__browser_close.
// Closing only at the end of a turn (not after every call) keeps multi-step browser checks working.
// Never blocks twice in a row (stop_hook_active), so a failing close can't trap Claude in a loop.
import { readFileSync } from 'node:fs'

const PREFIX = 'mcp__playwright__'
const CLOSE = `${PREFIX}browser_close`

let raw = ''
for await (const chunk of process.stdin) raw += chunk

let input
try {
  input = JSON.parse(raw)
} catch {
  process.exit(0)
}
if (input.stop_hook_active || !input.transcript_path) process.exit(0)

let transcript
try {
  transcript = readFileSync(input.transcript_path, 'utf8')
} catch {
  process.exit(0)
}

// Walk tool calls in order; the browser is open if any Playwright call came after the last close.
let open = false
for (const line of transcript.split('\n')) {
  if (!line.includes(PREFIX)) continue
  let entry
  try {
    entry = JSON.parse(line)
  } catch {
    continue
  }
  const content = entry.message?.content
  if (entry.type !== 'assistant' || !Array.isArray(content)) continue
  for (const block of content) {
    if (block.type !== 'tool_use' || !block.name?.startsWith(PREFIX)) continue
    open = block.name !== CLOSE
  }
}

if (open) {
  process.stdout.write(
    JSON.stringify({
      decision: 'block',
      reason: `The Playwright browser is still open. Close it with ${CLOSE} before finishing.`,
    }),
  )
}
