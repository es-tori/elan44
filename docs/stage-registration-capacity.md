# Stage registration capacity

Public registration now uses a persistent mutex on the existing Stage record.
The conditional `Stage.updateMany` changes an absent/null/empty
`registration_lock` to a random owner token. Exactly one changed record is
required before reading capacity or creating an inscription. Release also
matches the owner token. This coordinates different serverless instances;
a JavaScript mutex in one process would not.

Pending and validated registrations consume places. The occupied-status query
is paginated, so the old 500-record limit cannot hide occupied places.
A contending request returns HTTP 409 with a retry message. A full session
returns HTTP 409 with "Session complète". Unlimited sessions still work.

## Verification

Run from the repository root with Node 22 or newer (no dependencies needed):

```sh
node --test tests/stageRegistration.test.mjs
```

The tests use independent handler instances and an in-memory database implementing
conditional single-record updates. They cover contention, capacity, pagination,
cancellations, independent sessions, error paths and the public endpoint.

Before publishing, verify the deployed Base44 `updateMany` operation on a test
Stage: concurrent updates with the empty-lock predicate must yield exactly one
`{ success: true, updated: 1 }`. The public function uses SDK 0.8.57, matching
the SDK resolved in this repository's package lock. No production data migration
is needed; absent locks work with existing records.

## Failures and recovery

Locks deliberately have no automatic expiry. A create request can time out
after committing; reopening its lock on a timer could allow a second request
while the first write is still running. The function keeps the lock on an
uncertain create or process crash. It logs the Stage ID for reconciliation.
A release failure does not turn a successfully saved dossier into a failed
response.

For recovery, close the session to public registrations, wait for all prior
function invocations and database writes to finish, then inspect its dossiers
and confirm the occupied count. An administrator can clear `registration_lock`
to an empty string in Base44 Data, and reopen the session if places remain.
Never clear a lock while a write may still be running.

This protects the public registration path. Direct administrative data edits,
capacity reductions and reactivation of rejected/cancelled dossiers remain
administrative operations and must respect capacity. All future automatic
creation paths must use the same helper. Deploy the Stage schema and helper
alongside the public function through the existing GitHub/Base44 publish flow.
