import type { SQLiteDatabase } from 'expo-sqlite';
import { migrateDatabase } from './migrations';
import { serializeDatabase } from './serializedDatabase';

export async function initializeDatabase(db: SQLiteDatabase) {
  const local = serializeDatabase(db);
  await migrateDatabase(local);
  if (!(await local.getFirstAsync("SELECT 1 FROM app_metadata WHERE metadata_key='demo-v1'"))) {
    await resetDemo(local);
  }
}

export async function resetDemo(db: SQLiteDatabase) {
  await db.withExclusiveTransactionAsync(async (tx) => {
    await tx.execAsync(
      'DELETE FROM assessments; DELETE FROM attendance; DELETE FROM session_timers; DELETE FROM class_sessions; DELETE FROM extra_classes; DELETE FROM students; DELETE FROM app_metadata;',
    );
    const now = new Date().toISOString();
    for (const [index, group] of ['KIDS_1', 'KIDS_2', 'ADULTS'].entries()) {
      const legacy = index === 2 ? 'ADULTS' : 'KIDS';
      for (let i = 0; i < 6; i++) {
        const id = 'demo-' + index + '-' + i;
        await tx.runAsync(
          `INSERT INTO students
          (id,name,student_group,class_group,birth_year,belt_color,belt_degrees,has_team_kimono,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?)`,
          id,
          'Atleta ' + (index * 6 + i + 1),
          legacy,
          group,
          new Date().getFullYear() - [5, 10, 26][index] - (i % 3),
          i % 2 ? 'WHITE' : index === 2 ? 'BLUE' : 'GREY',
          i % 5,
          i % 2,
          now,
          now,
        );
      }
      for (let week = 1; week <= 4; week++) {
        const date = new Date();
        date.setDate(date.getDate() - week * 7);
        date.setHours(18 + index, 0, 0, 0);
        const start = date.toISOString();
        const sid = group + '-' + week;
        await tx.runAsync(
          `INSERT INTO class_sessions
          (id,student_group,class_group,starts_at,title,status,completed_at,created_at,updated_at)
          VALUES (?,?,?,?,?,'COMPLETED',?,?,?)`,
          sid,
          legacy,
          group,
          start,
          'Treino demo',
          start,
          start,
          start,
        );
        for (let i = 0; i < 6; i++) {
          const id = 'demo-' + index + '-' + i;
          const present = (week + i + index) % 5 !== 0;
          await tx.runAsync(
            'INSERT INTO attendance(session_id,student_id,status,marked_at,updated_at) VALUES(?,?,?,?,?)',
            sid,
            id,
            present ? 'PRESENT' : 'ABSENT',
            start,
            start,
          );
          if (present && index < 2)
            await tx.runAsync(
              'INSERT INTO assessments(session_id,student_id,behaviour_score,technical_score,created_at,updated_at) VALUES(?,?,?,?,?,?)',
              sid,
              id,
              3 + (i % 3),
              2 + ((week + i) % 4),
              start,
              start,
            );
        }
      }
    }
    await tx.runAsync("INSERT INTO app_metadata VALUES ('demo-v1','1',?)", now);
  });
}
