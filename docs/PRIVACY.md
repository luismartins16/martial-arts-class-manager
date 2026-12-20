# Privacy boundaries

Use fictional entries only. The local demo opens without authentication. Anyone with access to the browser profile or device may be able to inspect its data. It does not provide application-level encryption, remote revocation or secure erasure. Reset replaces local demo rows. Exports and operating system copies can survive it.

The repository excludes the original deployment configuration, logos, spreadsheets, database files, backups, user-derived fixtures, credentials and Git history. Fixtures are generated from counters, relative dates and group rules. Profiles use an optional birth year for approximate age. Contact details and exact birthdays are unnecessary. Free text and exported files can still disclose whatever a user enters. CSV cells are quoted and formula-like prefixes are escaped. JSON preserves stored values.

The personal system checked teacher status after authentication and cached an offline authorization for up to 14 days. The [retained expiry logic](../apps/mobile/src/auth/offlineAuthorization.ts) has parsing, age and timer tests. It is disconnected from the demo UI. A cached offline grant inherently delays revocation and depends on the device clock. No live sessions were accessed.

The reference PostgreSQL schema enables RLS on ten tables. Authenticated users require active teacher status and share a single roster. Direct profile writes are revoked. The guarded RPC restricts fields and versions. Student change payloads exclude names, but still include potentially identifying attributes and notes. No journal from an existing database is included. Tests use actual PostgreSQL role and policy enforcement with a simulated identity. They do not prove hosted security, legal compliance or multi-tenant isolation.

Generated bundles may embed machine paths. Keep builds, local state, credentials and dependency trees out of source control. Review third-party notices and choose a license for original contributions before offering reuse.
