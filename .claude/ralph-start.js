// Starts a Ralph chain by hand: resets the counter and runs the first iteration; the Stop hook runs the following ones.
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

process.chdir(path.resolve(__dirname, '..'))

const config = JSON.parse(fs.readFileSync('.claude/ralph.config.json', 'utf8'))
const phase = config.phases ? config.phases[0] : { milestone: config.milestone, branch: config.branch }
const branch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim()

// The hook ignores an inactive loop and other branches, so the chain would stop after one iteration.
if (config.active !== true || branch !== phase.branch) {
  console.error(`Set "active": true in .claude/ralph.config.json and check out ${phase.branch} first.`)
  process.exit(1)
}

fs.writeFileSync('.claude/ralph.iterations.json', JSON.stringify({ count: 0, phaseIndex: 0 }))

console.log(`🚀 Запускаем Ralph для milestone: ${phase.milestone}`)
const prompt = config.prompt.replace('{milestone}', phase.milestone).replace('{branch}', phase.branch)
execFileSync('claude', ['-p', prompt, '--max-turns', String(config.maxTurns)], { stdio: 'inherit' })
