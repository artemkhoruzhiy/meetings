---
name: plan-phase
description: splits a PRD into independent implementation phases and saves the plan to a file; use it when a PRD is ready and a development plan is needed.
---

## Skill behavior

The skill takes one argument, the path to the PRD file (for example, `docs/file-upload.md`). It reads the PRD, creates an implementation plan from it, and saves the plan to a file next to the PRD, named after it with a `-plan` suffix (for example, `docs/file-upload-plan.md`). If no path is given, ask which PRD to use.

## Plan structure

The plan document contains:

1. **Title**: the feature name.
2. **PRD**: a link to the source PRD file, or its title.
3. **Date**: the current date.
4. **Phase blocks**, one per phase. Each phase has:
   - **Number and name** of the phase, as a subheading (for example, `## Phase 1: File storage`)
   - **Goal**: what this phase delivers
   - **Affects**: the parts of the system it touches (backend, frontend, database, and so on)
   - **Tasks**: a list of concrete tasks, no more than five
   - **Done when**: a concrete condition under which the phase is considered complete

## Rules for a good plan

- Every phase delivers a working result. A phase can't be finished while its code doesn't work.
- Phases are independent. Work can stop after any phase without losing the result of the earlier ones, and a later phase doesn't break an earlier one.
- The first phase is the minimal end-to-end path (a tracer bullet).
- No more than five tasks per phase. If a phase needs more, split it further.
- The backend and frontend of a feature go into separate phases: the API first, then the UI.

## Rules for the skill

- Read the PRD carefully.
- The plan must cover every acceptance criterion in the PRD.
- Don't add tasks that aren't in the PRD.
- If the PRD is incomplete, ask clarifying questions before creating the plan.
