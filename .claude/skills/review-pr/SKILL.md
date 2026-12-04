---
name: review-pr
description: Review a change in this repo before it is committed or merged. Checks the diff for bugs, CLAUDE.md architecture and security rules, the job boards' terms, tests and docs; verifies every finding against the code; fixes must-fix issues inside the change; and reports (and posts to the PR, if one exists). Invoke on every finished change before committing or opening a PR (see "Reviews" in CLAUDE.md), or when the user runs /review-pr [PR number].
argument-hint: "[PR number]"
---

# Review a change

Review the change as a careful senior reviewer of this repo would. Every finding must be **verified in the code**. If you can't point to a line that proves it, drop it.

## 1. Collect the change

- **With a PR number** in `$ARGUMENTS` (use `gh`; if it isn't on the PATH, it's at `~/.local/bin/gh`): `gh pr view <n> --json title,body,headRefName,files` and `gh pr diff <n>`.
- **Without one** (the normal case: the change you just made): review everything that differs from `main`:
  ```bash
  git fetch -q origin main
  git diff origin/main...HEAD; git diff; git diff --cached; git ls-files --others --exclude-standard
  ```
  Read untracked files in full.

For each changed source file, read enough of the surrounding code (callers, the proxy, the frontend's API calls) to judge the change. Don't review only the diff lines.

Job search logic (boards, filters, ranking, caching) lives in `claude-poc-backend`. If the change re-implements any of it here, that's a must-fix: move it to the backend.

## 2. Check

Work through these in order. Skip what clearly doesn't apply.

**Correctness**
- Logic errors, off-by-ones, wrong conditions, inverted checks.
- `null`, `undefined` or empty values from the API, e.g. a job with no company, no date or `ageDays: null`.
- Async mistakes: missing `await`, unhandled rejections, and stale responses overwriting newer ones in the UI.
- The `??` / `||` / falsy trap. It already caused a bug here, when "Any time" (`null`) fell back to the default.
- API contract: the frontend uses only fields the backend actually returns (see the backend README).

**Architecture (CLAUDE.md)**
- This repo stays a frontend plus a thin proxy: no job data, no business rules, no calls to job boards.
- The proxy forwards only the `ROUTES` allowlist in `src/backendProxy.js`. Each new route has a test.
- Config is read only in `config.js`, and `BACKEND_URL` stays on loopback.
- The frontend calls relative `/api/...` URLs only, never the backend port.
- Files stay at about 200 lines or fewer. No dead or commented-out code.
- New packages are justified. Node 24 only, with `.nvmrc`, `engines` and CI in sync.

**Security (CLAUDE.md)**
- `localOnly.js` still guards every route, including the proxy. No CORS headers. No GET request that changes state.
- The proxy target is never built from request data, redirects aren't followed, `Host` and cookies aren't forwarded, and upstream errors are a generic 502.
- Frontend: `textContent` / `createElement` only, no `innerHTML`, no inline script or style. The CSP is untouched.
- No secrets or personal data: `.env` and `data/` aren't staged or committed. Check `git status`.

**Source terms**
- Every board is credited by name in the UI and linked to its original posting. No board logos.

**Tests**
- New behavior has a test, and tests stay hermetic (a fake backend on `127.0.0.1`, no real data).
- If the change meets the **large change** rule (CLAUDE.md → Testing defaults) and `run-tests` hasn't been run since the last edit, invoke the `run-tests` skill now.

**Docs**
- README and CLAUDE.md match the change: new rules, endpoints, settings, boards, defaults.

## 3. Classify

- **Must-fix:** a bug, a security or CLAUDE.md rule violation, data loss, a broken test or build, or a committed secret.
- **Should-fix:** missing tests or docs, a maintainability problem, a likely edge-case bug.
- **Nit:** naming, wording, small cleanups.

Give each finding its `file:line`, one sentence on the problem, and one on the fix.

## 4. Act

- **Fix must-fix findings** that are inside the change being reviewed. Then re-check the lines you touched. If the fixes make the change large, follow the `run-tests` rule.
- **Don't fix should-fix findings or nits on your own initiative, and don't expand scope.** List them for the user.
- **Never merge** as part of a review.

## 5. Report

Reply with:

1. **Verdict:** ✅ Ready, ⚠️ Ready after the listed fixes, or ❌ Needs changes.
2. **Fixed during review:** each must-fix, and what was changed.
3. **Remaining findings**, ordered most severe first.
4. **Checks run:** e.g. "run-tests: 89/89 (large change, rule 3)" or "tests not run (small change)".

**If a PR exists for the branch** (`gh pr view --json number`), post the same report there as one comment that later reviews update in place:

```bash
# Write the report to <scratchpad>/review.md, starting with the marker line: <!-- claude-review -->
PR=$(gh pr view --json number --jq .number)
ID=$(gh api "repos/{owner}/{repo}/issues/$PR/comments" --paginate --jq '.[] | select(.body | startswith("<!-- claude-review -->")) | .id' | tail -1)
if [ -n "$ID" ]; then gh api -X PATCH "repos/{owner}/{repo}/issues/comments/$ID" -F body=@<scratchpad>/review.md >/dev/null
else gh pr comment "$PR" --body-file <scratchpad>/review.md; fi
```

If no PR exists yet, just report in chat. The next review after the PR is opened will post it.
