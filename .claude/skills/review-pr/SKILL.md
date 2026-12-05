---
name: review-pr
description: Review a change in this repo before it is committed or merged. Checks the diff for bugs, CLAUDE.md architecture and security rules, the job boards' terms, tests and docs; verifies every finding against the code; fixes must-fix issues inside the change; and reports (and posts to the PR, if one exists, with inline comments highlighting the key parts: major business logic, contract and security changes). Invoke on every finished change before committing or opening a PR (see "Reviews" in CLAUDE.md), or when the user runs /review-pr [PR number].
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
5. **Key parts to review:** the spots highlighted inline (step 6), one line each as `file:line`: what it is.

**If a PR exists for the branch** (`gh pr view --json number`), post the same report there as one comment that later reviews update in place:

```bash
# Write the report to <scratchpad>/review.md, starting with the marker line: <!-- claude-review -->
PR=$(gh pr view --json number --jq .number)
ID=$(gh api "repos/{owner}/{repo}/issues/$PR/comments" --paginate --jq '.[] | select(.body | startswith("<!-- claude-review -->")) | .id' | tail -1)
if [ -n "$ID" ]; then gh api -X PATCH "repos/{owner}/{repo}/issues/comments/$ID" -F body=@<scratchpad>/review.md >/dev/null
else gh pr comment "$PR" --body-file <scratchpad>/review.md; fi
```

If no PR exists yet, just report in chat. The next review after the PR is opened will post it.

## 6. Highlight the key parts on the PR

**If a PR exists**, also leave inline comments that point human reviewers to what matters most. These are signposts, not findings: they explain, they don't judge.

**Choose 3–8 spots**, most important first:
- **Proxy and server behavior:** the `ROUTES` allowlist, body limits and error handling in `src/backendProxy.js` and `src/app.js`.
- **Security guards:** `src/localOnly.js`, the CSP, and anything that renders job or resume data in `public/js/`.
- **API contract use:** where the frontend sends or reads fields of `/api/*` (search, resume upload, match scores).
- **User-visible flows with state:** search, paging and Load more, Refresh, resume upload and delete.
- Anything a reviewer must understand to approve the PR safely.

Skip mechanical changes: renames, formatting, docs, test boilerplate, `go.sum`/`package-lock.json` and generated files. A small PR may need only one or two highlights; never pad.

**Write each comment** as:

```
<!-- claude-highlight -->
📌 **Key change: <short title>**
<1–3 sentences: what this code does, why it matters, and what to check.>
```

If a finding from step 3 is on the same lines, say so in one clause ("see finding 2 in the review summary") rather than repeating it.

**Anchor** each comment on a line that is in the PR diff, on the new side (`"side": "RIGHT"`, `line` = the line number in the new file, read from the `@@` hunk headers of `gh pr diff`). For a block, add `start_line`. A line outside the diff makes GitHub reject the whole review with HTTP 422: re-check the line numbers and retry.

**Re-reviews add only new highlights.** Skip a spot when a highlight with the same path and title already exists:

```bash
PR=$(gh pr view --json number --jq .number)
SHA=$(gh pr view "$PR" --json headRefOid --jq .headRefOid)
# Existing highlights, as "path<TAB>title line", to skip:
gh api "repos/{owner}/{repo}/pulls/$PR/comments" --paginate \
  --jq '.[] | select(.body | startswith("<!-- claude-highlight -->")) | "\(.path)\t\(.body | split("\n")[1])"'
```

**Post them as one review** with `event: "COMMENT"`. Never `APPROVE` or `REQUEST_CHANGES`: the review never decides the merge. Write `<scratchpad>/highlights.json`:

```json
{
  "commit_id": "<SHA>",
  "event": "COMMENT",
  "body": "<!-- claude-highlight -->\n📌 Key parts of this PR are highlighted inline. Findings are in the review summary comment.",
  "comments": [
    { "path": "src/backendProxy.js", "line": 42, "side": "RIGHT",
      "body": "<!-- claude-highlight -->\n📌 **Key change: <title>**\n<explanation>" }
  ]
}
```

```bash
gh api -X POST "repos/{owner}/{repo}/pulls/$PR/reviews" --input <scratchpad>/highlights.json >/dev/null
```

If there are no new spots worth highlighting, post nothing. If no PR exists yet, skip this step; the next review after the PR is opened will post the highlights.
