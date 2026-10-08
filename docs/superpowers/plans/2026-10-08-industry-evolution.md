# Industry Guide Evolution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically create, reuse and improve local advisory industry guides from tender evidence and successful technical bid work.

**Architecture:** An independent Main service owns a versioned file store and model-assisted guide synthesis. Existing outline and content tasks consume the advisory result and record successful outcomes; failures fall back to built-in guidance.

**Tech Stack:** Electron Main CommonJS, Node test runner, JSON file store, existing AI service.

**Spec:** `docs/superpowers/specs/2026-10-08-industry-evolution-design.md`

## Global Constraints

- Tender and user-confirmed project data always outrank learned guidance.
- No database migration, online research dependency or raw bid content in guide storage.
- Learning failures never fail a business task.

## Review Focus

- Restart reuses a persisted guide without another model call.
- Ambiguous keyword matches fall back instead of choosing a wrong guide.
- Malformed or unsupported model evidence never persists.
- Duplicate completion and single-section retries do not change the guide.
- Paused, cancelled and partial tasks do not learn.

---

### Task 1: Persist and resolve industry guides

**Files:** Create `client/electron/services/industryGuideService.cjs` and its test; add a path in `client/electron/utils/paths.cjs`.

**Interfaces:** `createIndustryGuideService({ app })` returns `resolveGuidance({ projectOverview, technicalRequirements, aiService, signal })` and `recordOutcome({ projectOverview, technicalRequirements, sectionTitles, aiService, signal })`.

- [x] Write focused tests for creation, reuse, restart, weak evidence and duplicate fingerprints.
- [x] Implement atomic local persistence and model proposal validation.
- [x] Run focused tests green.

### Task 2: Wire guide resolution into generation

**Files:** Modify `client/electron/ipc/index.cjs`, `client/electron/services/taskService.cjs`, `client/electron/services/outlineGenerationTaskV2.cjs`, `client/electron/services/contentGenerationTask.cjs`.

- [x] Test task guidance selection and completion eligibility.
- [x] Pass the service through task runner context; resolve before prompt generation and log creation or reuse.
- [x] Call outcome recording only after a fully successful full-content task; isolate learning errors.
- [x] Run focused task tests and syntax checks.

### Task 3: Validate end to end

- [x] Run targeted tests, client build, Electron native smoke and `git diff --check`.
- [x] Review persistence schema, fallback, task cancellation and original-plan precedence against the spec.
