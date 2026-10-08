# Industry Guidance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Give technical bid generation restrained industry writing context based on the current tender.

**Architecture:** A deterministic Main-side classifier supplies a compact advisory string. Existing outline and content task prompts consume it without changing persistence or IPC.

**Tech Stack:** Electron Main CommonJS, Node test runner, React/Vite build.

**Spec:** `docs/superpowers/specs/2026-10-08-industry-guidance-design.md`

## Global Constraints

- Tender requirements, scoring mappings, confirmed outline, original draft and global facts outrank industry hints.
- No new online dependency, schema change, menu or fixed industry chapter template.

## Review Focus

- Mixed industry tender falls back to general guidance rather than forcing a category.
- Generic words alone do not classify.
- Existing plan expansion keeps the original draft as the primary content.
- Agent file mode receives the same guidance as ordinary model messages.
- No guidance can authorize unapproved outline changes.

---

### Task 1: Industry inference

**Files:** Create `client/electron/services/bidIndustryGuidance.cjs` and `client/electron/services/bidIndustryGuidance.test.cjs`.

**Interfaces:** `inferBidIndustry({ projectOverview, technicalRequirements })` returns `{ code, name, guidance }`; `formatBidIndustryGuidance(result)` returns an advisory string.

- [x] Write tests for clear categories, ambiguous evidence, generic terms and empty input.
- [x] Run the test and confirm it fails for the missing implementation.
- [x] Implement the pure classifier and formatter.
- [x] Run the test and confirm it passes.

### Task 2: Outline child guidance

**Files:** Modify `client/electron/services/outlineGenerationTaskV2.cjs` and its test.

**Interfaces:** `createChildrenPrompt` accepts optional `industryGuidance`; the task derives it from stored analysis and supplies it at the child stage.

- [x] Write a failing prompt test covering precedence and no guidance in initial roots.
- [x] Pass the advisory string into child generation only.
- [x] Run the prompt test and confirm it passes.

### Task 3: Content generation guidance

**Files:** Modify `client/electron/services/contentGenerationTask.cjs` and add focused prompt tests.

**Interfaces:** Planning, ordinary generation, restored generation and restored Agent files accept optional `industryGuidance`.

- [x] Write failing tests for advisory use in all generation paths and original draft precedence.
- [x] Thread the guidance through task call sites and prompt builders.
- [x] Run focused tests, syntax checks and `npm run build`.

### Task 4: Verify and review

- [x] Re-read spec against diff, run targeted tests and client build with fresh output.
- [x] Inspect `git diff --check` and working tree status; summarize limitations.
