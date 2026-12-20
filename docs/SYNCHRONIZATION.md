# Offline work and conflicts

The original workflow combined a SQLite copy with a hosted roster. The public mobile app writes locally, and the web app reads its own browser snapshot. There is no background upload, server address or runtime switch to online mode. SQLite pending flags remain part of the schema. They are never evidence of a successful upload.

[reconcileProfiles](../apps/mobile/src/services/supabase/reconcileProfiles.ts) keeps the original profile algorithm with an injected replica interface. Only tests provide a replica. It checks active-teacher status, matches the linked remote ID first, then eligible UUIDs or stable source keys, and preserves local IDs referenced by attendance.

| Local and remote state | Decision |
| --- | --- |
| Clean, matching baseline | No work |
| Clean, different remote version | Pull |
| Pending, baseline matches | Push with expected version |
| Pending, divergent version or missing linked profile | Hold for review |
| Legacy identity awaiting initial reconciliation | Pull a clean match or hold pending changes |

A stale device with a later wall clock could otherwise restore an old identity. [Protected decisions](../apps/mobile/src/services/supabase/studentSyncDecision.ts) compare versions directly. The server locks the row, checks the patch whitelist and rejects stale changes. Identical retries are harmless. An omitted uniform flag survives an older client update. Failed uploads remain pending. A local edit made while a response is in flight is protected by the conditional local update. The public UI has no live conflict queue.

[Operational decisions](../apps/mobile/src/services/supabase/operationalSyncDecision.ts) retain the separate timestamp policy for attendance and assessments. Clock skew can affect the outcome. The full operational transport is excluded. Roster uniqueness and transaction rollback are tested independently. The [queue](../apps/mobile/src/data/database/serializedDatabase.ts) serializes SQL calls per file and sets a busy timeout on exclusive transactions. It cannot coordinate unrelated processes or guarantee native lock freedom.

[SQLite reconciliation tests](../apps/mobile/src/data/database/demo.test.ts) exercise rejection, retry, stale changes and reset. The browser checks the last profile version before saving. Concurrent tabs can still race between reading and writing localStorage.
