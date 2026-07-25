# Submission Notes

## What I'd test next with more time

- **Concurrent requests.** The store is a plain array with no locking. Two
  simultaneous `PUT`s to the same task, or a `DELETE` racing a `PATCH`,
  aren't tested here — fine for an in-memory single-process demo, but worth
  characterizing before this sits behind real concurrent traffic.
- **Large `limit` / negative `limit` on pagination.** I fixed the `page`
  off-by-one and clamped `page` to a minimum of 1, but `limit` isn't
  clamped at all — `limit=-5` or `limit=0` would currently produce odd
  `Array.slice` results. Same bug family as Bug 1, just not the specific
  case the spec's example hits.
- **`assignee` against a real identity system.** Right now it's any
  non-empty string up to 200 characters — no check that the name
  corresponds to a real user. Fine for a take-home; not fine once this
  API has a users table to validate against.
- **Response shape contract tests.** I tested status codes and specific
  fields throughout, but not "the response has exactly these keys and no
  others" — worth adding once the shape stabilizes, so an accidental leak
  of an internal field gets caught.
- **The error-handling middleware in `app.js`.** It's currently unreachable
  — nothing in the sync route handlers ever calls `next(err)` — so it has
  0% coverage and is, practically, untested dead code today. Worth a test
  once anything async (a real DB call) is introduced.

## What surprised me in the codebase

- The `README.md` documented a different status enum (`pending |
  in-progress | completed`) than the code actually uses (`todo |
  in_progress | done`). Small thing, but it's exactly the kind of drift
  that costs someone an hour of confused debugging against a real API —
  see BUGS.md.
- `completeTask` resetting `priority` to `'medium'` (Bug 3) reads like a
  copy-paste artifact — probably from a version where the object was
  rebuilt from scratch instead of spread from the existing task, and the
  default priority value never got removed once the spread was added. Not
  a wild guess I can prove from the code, but it's the kind of thing that
  happens when a "set defaults" helper gets reused as an "update" helper.
- The `_reset()` export in `taskService.js` — clearly meant for tests, but
  it's also just... exported in the normal module surface, callable by
  route code too. Harmless today since nothing calls it outside tests, but
  I'd want it namespaced or excluded from the production build if this
  package is ever bundled as a library.
- `PUT /tasks/:id` behaves like a partial update (`PATCH` semantics) —
  missing fields aren't required, and `validateUpdateTask` doesn't check
  that anything was actually provided, so an empty body `{}` is valid and
  just no-ops. Not a bug against this spec (which never describes it as a
  full-replace `PUT`), but the HTTP verb sets an expectation the code
  doesn't meet. I left this alone rather than fixing it, since "should PUT
  require the full task shape" is a product/API-contract decision, not a
  bug I can unilaterally decide the answer to.

## Questions I'd ask before shipping this to production

1. **Is `todo | in_progress | done` the final status enum**, or does the
   README's `pending / in-progress / completed` reflect where the product
   is actually headed? I fixed the doc to match the code, but if the doc
   was right and the code is what's stale, that's a bigger change.
2. **Should `PUT /tasks/:id` require the full task representation**, or is
   the current partial-update behavior intentional? Right now it's a `PUT`
   that behaves like a `PATCH`.
3. **What happens to `assignee` when a task is deleted or an org offboards
   someone?** Right now it's a free-text name with no referential
   integrity to anything — fine as a v1, but worth knowing if a `users`
   table is coming so `assignee` can become a real foreign key instead.
4. **Is silent 200 + empty array the right response for an invalid
   `?status=` filter value** (e.g. `?status=bogus`), or should that be a
   400? I left it as-is since it's arguably reasonable REST behavior and
   not something the spec calls out, but it's a judgment call worth a
   second opinion.
5. **Real persistence.** This is explicitly in-memory per the brief, but
   the concurrency and error-handling gaps noted above are the first
   things I'd want answers on before swapping in a real datastore.

## A note on AI usage (per the top-level README's request)

I worked through this with Claude directly, in an agentic coding session
with real command execution — not just generated-and-pasted code. Concretely:

- I had Claude clone and read the actual repo rather than working from the
  task description alone, specifically so bug-hunting would be based on
  the real code, not a guess at what a typical buggy task API might contain.
- Every bug in BUGS.md was confirmed two ways before being written up: a
  failing test against the behavior the spec implies, and a manual `curl`
  reproduction — not asserted from reading the code alone.
- I directed which bug was "the" required fix (pagination, as the most
  severe/customer-facing one). The decision to also fix the other four —
  rather than leaving them documented-but-broken — was mine, made because
  each was already a small, test-covered diff; that reasoning (and the
  option to revert any of them) is written up plainly in BUGS.md rather
  than left implicit.
- The validation design for `/assign` (trim, reject empty/non-string,
  200-char cap, silently allow reassignment rather than blocking it) was a
  judgment call I made and had written into BUGS.md/this file in my own
  words, not left as an unexplained default.
