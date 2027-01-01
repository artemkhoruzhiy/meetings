// Starts a Ralph chain by hand: switches to the phase's branch, resets the counter and runs the first iteration;
// the Stop hook runs the following ones. Usage: node .claude/ralph-start.js [branch]
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

process.chdir(path.resolve(__dirname, '..'))

const config = JSON.parse(fs.readFileSync('.claude/ralph.config.json', 'utf8'))
const phases = config.phases || [{ milestone: config.milestone, branch: config.branch }]

// Without an argument the chain starts from the first phase.
const requested = process.argv[2]
const phaseIndex = requested ? phases.findIndex((p) => p.branch === requested) : 0
const phase = phases[phaseIndex]

const fail = (message) => {
  console.error(message)
  process.exit(1)
}

if (!phase) fail(`No phase with branch "${requested}". Known: ${phases.map((p) => p.branch).join(', ')}`)
// The hook ignores an inactive loop, so the chain would stop after one iteration.
if (config.active !== true) fail('Set "active": true in .claude/ralph.config.json first.')

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

if (git('branch', '--show-current') !== phase.branch) {
  if (git('branch', '--list', phase.branch)) {
    git('checkout', phase.branch)
  } else if (git('branch', '--remotes', '--list', `origin/${phase.branch}`)) {
    git('checkout', '--track', `origin/${phase.branch}`)
  } else {
    git('fetch', 'origin', 'main')
    git('checkout', '--no-track', '-b', phase.branch, 'origin/main')
  }
}

fs.writeFileSync('.claude/ralph.iterations.json', JSON.stringify({ count: 1, phaseIndex }))

console.log(`🚀 Запускаем Ralph для milestone: ${phase.milestone} (ветка ${phase.branch})`)
const prompt = config.prompt.replace('{milestone}', phase.milestone).replace('{branch}', phase.branch)
execFileSync('claude', ['-p', prompt, '--max-turns', String(config.maxTurns)], { stdio: 'inherit' })
