---
name: plan-to-issues
description: creates GitHub issues and milestones from a plan file; use it when a plan with phases is ready and the backlog needs to be created on GitHub.
---

## Skill behavior

The skill takes one argument, the path to the plan file (for example, `docs/meeting-file-upload-plan.md`), as written by the `plan-phase` skill. It creates one GitHub milestone per phase and one issue per task, and attaches each issue to its phase's milestone. If no path is given, ask which plan to use.

## Steps

1. **Read the plan file.** Find every phase (a `## Phase N: <name>` heading) and, in each phase, its goal, its "Done when" condition and its numbered tasks.
2. **Find the repository.** Run `gh auth status` to check that the GitHub CLI is logged in, then `gh repo view --json nameWithOwner --jq .nameWithOwner` to get `{owner}/{repo}`. If either fails, stop and tell the user.
3. **Show what will be created and ask for confirmation.** List the milestones and the issue titles under each one, with the repository name. Creating issues is visible to everyone with access to the repository, so don't create anything until the user agrees.
4. **Create a milestone for each phase**, in phase order:

   ```sh
   gh api repos/{owner}/{repo}/milestones --method POST \
     --field title="Phase 1: Store and download files (API)" \
     --field description="<the phase goal>"
   ```

   Before creating one, check the existing milestones (`gh api repos/{owner}/{repo}/milestones --paginate --field state=all --method GET --jq '.[].title'`). If a milestone with the same title already exists, reuse it instead of creating a duplicate.
5. **Create an issue for each task in the phase**, in task order:

   ```sh
   gh issue create --repo {owner}/{repo} \
     --title "<task title>" \
     --body-file <file with the issue body> \
     --milestone "<milestone title>"
   ```

   Write the body to a temporary file (in the scratchpad or system temp directory) and pass it with `--body-file`, so quotes, backticks and newlines in the text survive the shell. Before creating issues for a milestone, list its existing issues (`gh issue list --repo {owner}/{repo} --milestone "<milestone title>" --state all --limit 200 --json title --jq '.[].title'`) and skip any task whose title is already there.
6. **Report the result**: the milestones created or reused, the number of issues created and skipped, and a link to each milestone. If a command fails partway, report what was already created so the run can be resumed; rerunning the skill skips what exists.

## Issue format

- **Title**: the task's heading, that is the text of the task from the plan without the list marker (`1.`, `-`, `*`). If the task is a long paragraph, use its first sentence, without the closing period. Keep the code formatting (backticks) as it is in the plan.
- **Body**: the description of the task:
  - the full text of the task from the plan;
  - a **Phase** line with the phase name and its goal, for context;
  - a **Done when** line with the phase's completion condition;
  - a link to the plan file, as a path relative to the repository root.
- **Milestone**: the milestone of the phase the task belongs to.

## Rules

- Copy text from the plan as it is. Don't rewrite, shorten or add tasks that aren't in the plan.
- Keep the order of phases and tasks from the plan.
- Don't add labels, assignees or projects unless the user asks for them.
- If the plan has no phases or a phase has no tasks, say so and ask how to proceed instead of guessing.
