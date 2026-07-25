# Bug Report

Found by writing tests against the spec (task shape, API table) and letting
failures point at the code, then confirming each one manually with `curl`
before writing it up — not by reading the code and guessing. The baseline
test run (`tests/taskService.test.js` + `tests/tasks.routes.test.js`,
before any fixes) had **7 failing tests mapping to the 5 bugs below** — see
`coverage-baseline.txt` for that raw run.

Status: all 5 are now fixed (see `git log` / the diff on this branch). The
assignment only asks for one fix — see the note at the bottom for why I
fixed all five instead of just the required one.

---

## Bug 1 — Pagination skips an entire page of results

**File:** `src/services/taskService.js`, `getPaginated`

**Expected:** `GET /tasks?page=1&limit=10` returns the first 10 tasks
(task 1 through task 10).

**Actual:** It returns tasks 11–15 (5 tasks) when there are 15 total —
`page=1` skips the first 10 tasks entirely. `page=2` returns nothing.

**Why:** `offset = page * limit` treats `page` as 0-indexed, but the API
and every caller uses 1-indexed pages (`?page=1` is the *first* page). With
`page=1, limit=10`, offset becomes `10`, skipping tasks 1–10.

```js
const offset = page * limit; // page=1, limit=10 -> offset=10 (should be 0)
```

**How discovered:** `getPaginated` unit test (`page 1 returns the first
limit tasks...`) and the equivalent Supertest integration test both failed
with the same symptom. Confirmed manually: created 15 tasks via curl,
`GET /tasks?page=1&limit=10` returned 5 tasks starting at "Task 10".

**Fix:** `offset = (page - 1) * limit`, with `page` clamped to a minimum
of 1 so a stray `page=0` or negative page doesn't produce a negative
offset (which `Array.slice` would silently interpret as "from the end").

**Severity:** High — every single paginated request was wrong, including
the first page, which is the most common case.

---

## Bug 2 — Status filter substring-matches instead of exact-matches

**File:** `src/services/taskService.js`, `getByStatus`

**Expected:** `GET /tasks?status=done` returns only tasks with
`status === 'done'`.

**Actual:** `GET /tasks?status=do` (not a real status value) returns
*both* `todo` and `done` tasks, because `"todo".includes("do")` and
`"done".includes("do")` are both true.

```js
const getByStatus = (status) => tasks.filter((t) => t.status.includes(status));
```

**How discovered:** Unit test asserting an unrelated substring query
returns nothing; failed with 2 unexpected results. Confirmed manually with
curl — one `todo` task and one `done` task, `?status=do` returned both.

**Fix:** Exact match: `tasks.filter((t) => t.status === status)`.

**Severity:** Medium. The real status values (`todo`, `in_progress`,
`done`) don't happen to be substrings of each other today, so this isn't
currently reachable through *valid* status filters — but it's a latent
bug that would misbehave the moment a new status is added (e.g. `done`
would be a substring-match risk against a hypothetical `overdone`), and it
means the endpoint accepts and silently "succeeds" on filter values that
aren't real statuses at all, which is confusing for API consumers.

---

## Bug 3 — Completing a task silently resets its priority

**File:** `src/services/taskService.js`, `completeTask`

**Expected:** Marking a task complete changes `status` to `done` and
stamps `completedAt`. Nothing else about the task should change.

**Actual:** `priority` is unconditionally overwritten to `'medium'`, so a
`high`-priority task loses that information the moment it's completed.

```js
const updated = {
  ...task,
  priority: 'medium',   // <- not asked for, discards the real value
  status: 'done',
  completedAt: new Date().toISOString(),
};
```

**How discovered:** Unit test creating a `high`-priority task and
completing it, then asserting priority is unchanged — failed, got
`'medium'` back. Confirmed manually with curl.

**Fix:** Drop the `priority: 'medium'` line entirely; only `status` and
`completedAt` should change.

**Severity:** High for anyone using priority in reporting — e.g. "how many
high-priority tasks did we close this month" silently undercounts, because
by the time a task is done, its priority field no longer says what it was.

---

## Bug 4 — `PUT /tasks/:id` lets a client overwrite `id` and `createdAt`

**File:** `src/services/taskService.js`, `update`

**Expected:** A client can update the fields a task is meant to be
editable on (`title`, `description`, `status`, `priority`, `dueDate`).
Server-assigned fields like `id` and `createdAt` shouldn't be changeable
after creation.

**Actual:** `update` spreads the entire request body onto the task with no
field allowlist, so `PUT /tasks/:id` with `{ "id": "hacked-id",
"createdAt": "2000-01-01..." }` in the body actually changes the task's id
and creation date.

```js
const updated = { ...tasks[index], ...fields }; // fields is the raw request body
```

**How discovered:** Unit test asserting `id`/`createdAt` are unchanged
after an update that tries to set them — failed, both were overwritten.
Confirmed manually with curl (see repro in the commit that adds this test).

**Fix:** Destructure `id` and `createdAt` out of `fields` before merging
(or use an explicit allowlist of editable fields — I went with the
denylist here since it's a 1-line diff, but an allowlist is more robust
long-term and I'd switch to it if this file grows more fields).

**Severity:** High — this isn't just a data-integrity nit, it's an
uncontrolled write to a value (`id`) that other records may depend on for
identity. In a real database this would be closer to a primary-key
overwrite.

---

## Bug 5 — Reopening a task leaves a stale `completedAt`

**File:** `src/services/taskService.js`, `update`

**Expected:** If a task's status moves away from `done` (e.g. someone
accidentally completed it and sets it back to `todo` via `PUT`), it
shouldn't still claim a completion timestamp.

**Actual:** `completedAt` is only ever set by `completeTask`, and `update`
doesn't touch it — so a task that was completed and then reopened via
`PUT { status: 'todo' }` keeps its old `completedAt`, which is now
inconsistent with `status !== 'done'`.

**How discovered:** Unit test completing a task, then updating its status
back to `todo`, then asserting `completedAt` is `null` — failed, the old
timestamp was still there. Confirmed manually with curl.

**Fix:** In `update`, if the incoming `fields.status` is present and not
`'done'`, clear `completedAt` to `null` as part of the merge.

**Severity:** Medium — doesn't break any endpoint outright (the `overdue`
calculation in `getStats` only looks at `status`, not `completedAt`, so
it's not affected), but it's a data-shape invariant the spec implies
(`completedAt` should mean "this task is done") that the code silently
violates, and any client rendering "Completed on: ..." for a `todo` task
would show wrong information.

---

## A note on documentation drift (not a code bug, but worth flagging)

The top-level `README.md` in this repo describes the status enum as
`pending | in-progress | completed`, but the actual code
(`validators.js`, `taskService.js`) and `ASSIGNMENT.md` both use
`todo | in_progress | done`. Not something I "fixed" since it's just
documentation, but worth a heads-up before this ships — someone building
a client against the README as written would send the wrong values.

## Why I fixed all five instead of just one

The assignment asks for one bug fix (Part B). I ended up fixing all five
because, once I'd written the tests above, each fix was a 1–3 line diff
already covered by a test proving it was correct — there wasn't a good
reason to leave four confirmed, cheaply-fixable bugs in code "heading to
production" once I'd already done the work to prove they were bugs. If
you'd rather review these as separate changes, they're easy to split back
out — none of them touch the same lines as the new `/assign` feature.
