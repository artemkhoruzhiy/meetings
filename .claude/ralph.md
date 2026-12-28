# Ralph Loop: rules for autonomous work

## How to take Issues

- Read the title, body and acceptance criteria.
- Check that the current phase's branch (given in the prompt; see `.claude/ralph.config.json`) exists. If not, create it from an up-to-date `main`.
- Work only in this branch. Don't create other branches.

## Commit naming

- Follow the rules in the `git-commit` skill.

## Implementation rules

- Tests first, then implementation (TDD).
- Run the tests after every final change.
- If the tests are still red after 5 attempts, stop and write a comment on the Issue describing the problem.

## Completion rules

- Make sure all tests are green.
- Make sure all requirements are met.
- Run the `code-review` skill to review the code.
- Close the Issue.
- Don't create a PR: the Stop hook does that.
