# Persistence and database relationships

[SQLite schema and migrations](../apps/mobile/src/data/database/migrations.ts) use schema version 11. The fresh schema stores only a birth year. Legacy migration tests cover conversion from synthetic older schemas. Do not point the demo at an existing database. Mobile text IDs and optional remote IDs are distinct. Web serializes a roster snapshot per session under `mat-club.demo.v1` in localStorage. Browser checks run in application code and provide no database isolation.

## Mobile SQLite

```mermaid
erDiagram
  students ||--o{ attendance : appears_in
  class_sessions ||--o{ attendance : records
  attendance ||--o| assessments : receives
  class_sessions ||--o| session_timers : tracks
  students {
    TEXT id PK
    TEXT source_key UK
    TEXT remote_id UK
    INTEGER birth_year
    TEXT class_group
    INTEGER has_team_kimono
  }
  attendance {
    TEXT session_id PK,FK
    TEXT student_id PK,FK
    TEXT status
  }
  assessments {
    TEXT session_id PK,FK
    TEXT student_id PK,FK
    INTEGER behaviour_score
    INTEGER technical_score
  }
  class_sessions {
    TEXT id PK
    TEXT starts_at
    TEXT status
  }
  session_timers {
    TEXT session_id PK,FK
    INTEGER completed_fights
  }
  extra_classes {
    TEXT id PK
    TEXT starts_at
  }
  app_metadata {
    TEXT metadata_key PK
    TEXT metadata_value
  }
```

The pair of session and student IDs prevents duplicate marks. An assessment references that pair and needs at least one score or note. Scores range from 1 to 5, belt degrees from 0 to 4. A referenced student cannot be hard-deleted when foreign keys are enabled. The UI archives students. Extra slots are schedule entries without a session foreign key. Metadata holds the seed marker. Timer state belongs to one class. SQLite foreign-key enforcement is connection-specific. The transaction adapter test models locking and does not establish native connection behavior.

## Optional PostgreSQL reference

[001_schema.sql](../database/001_schema.sql) is a fresh installation for an **empty, disposable** database with Supabase-compatible Auth. The apps do not connect to it. The same student, session, attendance, assessment and extra-class relationships use UUIDs. The server has no timer or app metadata table. The additional relationships are shown below. Audit columns on the five domain tables also reference teacher profiles.

```mermaid
erDiagram
  auth_users ||--o| teacher_profiles : creates
  teacher_profiles o|--o{ sync_changes : actor
  teacher_profiles ||--o{ sync_operations : owns
  teacher_profiles o|--o{ sync_devices : audits
  teacher_profiles o|--o{ backup_events : audits
  teacher_profiles o|--o{ students : audits
  teacher_profiles o|--o{ class_sessions : audits
  teacher_profiles o|--o{ extra_classes : audits
  teacher_profiles o|--o{ attendance : audits
  teacher_profiles o|--o{ assessments : audits
  students ||--o{ attendance : joins
  class_sessions ||--o{ attendance : includes
  attendance ||--o| assessments : receives
```

Teacher ID references auth.users.id. sync_changes uses an identity change_id, sync_operations an operation_id, sync_devices a device_id and backup_events an id. The change journal uses JSON keys without polymorphic foreign keys. A signup creates an inactive teacher. A trusted operator controls activation. RLS uses active teacher membership across one shared roster. Operation ownership also checks the actor ID. Profile updates require the guarded RPC and expected timestamp. See [privacy](PRIVACY.md).

### Reproduce the role tests

Use a **new disposable local PostgreSQL cluster** with no existing application schemas or roles. Connect with its local administrator and specify the test port explicitly. The example assumes an isolated cluster already listening on port 56479. Run from the repository root.

```sh
psql -X -h 127.0.0.1 -p 56479 -U demo -d postgres -v ON_ERROR_STOP=1 -f database/test-auth.sql -f database/001_schema.sql -f database/test-rls.sql
```

The first file creates test roles, an auth table and a caller-controlled identity shim. Never install it in a shared database. The test switches PostgreSQL roles, checks access, invalid legacy writes, version conflicts and journal minimization, then rolls back the fixtures. Discard the cluster after testing. In a separate fresh Supabase sandbox with its own Auth use only 001_schema.sql. Managed Auth, JWT validation and Data API exposure require independent integration checks. Connecting an application requires implementing a transport.
