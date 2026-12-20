---
name: prd
description: creates a PRD document for a feature following the project's standard structure; use it when the requirements for a new feature need to be written down before implementation.
---

## Skill behavior

The skill takes one argument, the feature's name or description, and creates a PRD from it. The file is saved to the `docs` folder; if the folder doesn't exist, it is created. The file name is generated automatically: the name is translated into English and converted to kebab-case (for example, `file-upload.md`).

## PRD structure

The document consists of the following sections:

1. **Title and metadata**
   - Feature name
   - Current date (to date the document)
   - Status: draft

2. **Goal**
   1–2 sentences: what the user needs and why. Describes the value the feature delivers, not how it is implemented.

3. **User scenarios**
   Each scenario follows this pattern:
   - **User**: who performs the action
   - **Action**: what they do
   - **Result**: what happens as a result

   Example: the user opens the file upload section → selects a file → the file is uploaded and shown in the interface.

4. **Scope**
   - **In scope**: a concrete list of what is included in this iteration.
   - **Out of scope**: an explicit list of what is not implemented in this iteration. For example: we don't build our own storage, we store files on disk. This section is critical for preventing uncontrolled feature growth.

5. **Technical constraints**
   Known constraints that must be taken into account. For example: deployment on a server with limited resources.

6. **Acceptance criteria**
   A list of verifiable conditions under which the feature is considered done. The criteria must be specific and easy to check: not abstract load scenarios, but clear statements that can be confirmed or refuted.

## Rules for the skill

To control the quality of the generated document, the skill follows explicit rules:

- Write concretely, without filler.
- Don't describe how to implement, only what and why.
- Acceptance criteria must be verifiable.
- If the feature description is incomplete, ask clarifying questions before creating the file.

## Why a PRD

An abstract statement ("I want files to upload") doesn't give the team enough information to work with. The skill turns such a description into a structured document that answers these questions:

- What exactly is the user scenario?
- What is part of the feature and what isn't?
- What are the constraints?
- By what criteria is the work accepted?

The document stays useful throughout the development cycle: during planning, implementation, and later when other team members study the feature.
