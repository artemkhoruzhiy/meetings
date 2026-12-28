// Stop hook (Ralph loop): works through the open Issues of a phase's milestone, then opens a PR and reviews it.
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

// The PR and review runs are `claude -p` too, so their own Stop hook must do nothing.
if (process.env.RALPH_REVIEW) process.exit(0)

// The hook may start in any folder of the repo.
process.chdir(path.resolve(__dirname, '..', '..'))

const config = JSON.parse(fs.readFileSync('.claude/ralph.config.json', 'utf8'))

// The on/off switch: anything but a JSON true turns the loop off.
if (config.active !== true) process.exit(0)

const counterFile = '.claude/ralph.iterations.json'
const counter = {
  count: 0,
  phaseIndex: 0,
  ...(fs.existsSync(counterFile) ? JSON.parse(fs.readFileSync(counterFile, 'utf8')) : {}),
}
const saveCounter = () => fs.writeFileSync(counterFile, JSON.stringify(counter))

const phaseAt = (index) => {
  if (config.phases) return config.phases[index]
  return index === 0 ? { milestone: config.milestone, branch: config.branch } : undefined
}

const output = (program, args) => execFileSync(program, args, { encoding: 'utf8' }).trim()

const claude = (prompt, extraArgs = [], env = process.env) =>
  execFileSync('claude', ['-p', prompt, '--max-turns', String(config.maxTurns), ...extraArgs], {
    stdio: 'inherit',
    env,
  })

const runIssue = (phase) =>
  claude(config.prompt.replace('{milestone}', phase.milestone).replace('{branch}', phase.branch))

const phase = phaseAt(counter.phaseIndex)

// Run the loop only on the phase's branch, so ordinary sessions are left alone.
if (!phase || output('git', ['branch', '--show-current']) !== phase.branch) process.exit(0)

if (counter.count >= config.maxIterations) {
  console.log(`⛔ Лимит итераций (${config.maxIterations}) достигнут.`)
  counter.count = 0
  saveCounter()
  process.exit(0)
}

const issues = JSON.parse(
  output('gh', ['issue', 'list', '--milestone', phase.milestone, '--state', 'open', '--json', 'number,title']),
)

if (issues.length > 0) {
  counter.count++
  saveCounter()

  const next = issues[0]
  console.log(
    `🔄 Фаза ${counter.phaseIndex + 1}, итерация ${counter.count}/${config.maxIterations}: Issue #${next.number} ${next.title}`,
  )
  console.log(`📋 Осталось: ${issues.length}`)
  runIssue(phase)
  process.exit(0)
}

const reviewModel = config.reviewModel || 'opus'
const reviewEnv = { ...process.env, RALPH_REVIEW: '1' }

// Closed, unmerged PRs don't count: the phase still needs one.
const hasPr = () =>
  JSON.parse(output('gh', ['pr', 'list', '--head', phase.branch, '--state', 'all', '--json', 'state'])).some(
    (pr) => pr.state !== 'CLOSED',
  )

if (!hasPr()) {
  console.log(`✅ Фаза ${counter.phaseIndex + 1} завершена. Создаём PR...`)
  claude(
    `Запушь ветку ${phase.branch} и создай из неё PR в main с названием 'feat: ${phase.milestone}'.`,
    ['--model', reviewModel],
    reviewEnv,
  )
  // claude can exit successfully without having created the PR; stay on this phase then.
  if (!hasPr()) {
    console.error(`PR для ветки ${phase.branch} не создан.`)
    process.exit(1)
  }
}

// The phase advances only after the review, so a failed review is retried by the next run.
console.log('🔍 Ревью PR...')
claude(
  `Проведи детальное code review открытого PR из ветки ${phase.branch}. Проверь архитектуру, безопасность, производительность и соответствие PRD. Оставь комментарии в PR через gh cli. Не изменяй файлы.`,
  ['--model', reviewModel],
  reviewEnv,
)

counter.phaseIndex++
counter.count = 0
saveCounter()

const nextPhase = phaseAt(counter.phaseIndex)
if (!nextPhase) {
  console.log('🎉 Все фазы завершены!')
  process.exit(0)
}

console.log(`➡️ Фаза ${counter.phaseIndex + 1}: ${nextPhase.milestone}`)
counter.count = 1
saveCounter()
runIssue(nextPhase)
