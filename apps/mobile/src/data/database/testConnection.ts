import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
// Models Expo's separate transaction connection, with an async boundary at each
// statement. An uncoordinated root write while it owns the lock is rejected.
export function connection(sqlite: DatabaseSync): SQLiteDatabase {
  let writing = false;
  const sql = {
    execAsync: async (query: string) => { await Promise.resolve(); sqlite.exec(query); },
    runAsync: async (query: string, ...params: SQLInputValue[]) => {
      await Promise.resolve(); return sqlite.prepare(query).run(...params);
    },
    getFirstAsync: async (query: string, ...params: SQLInputValue[]) => sqlite.prepare(query).get(...params) ?? null,
    getAllAsync: async (query: string, ...params: SQLInputValue[]) => sqlite.prepare(query).all(...params),
  };
  return {
    ...sql,
    runAsync: async (...args: Parameters<typeof sql.runAsync>) => {
      if (writing) throw new Error('database is locked');
      return sql.runAsync(...args);
    },
    withExclusiveTransactionAsync: async (action: (transaction: SQLiteDatabase) => Promise<void>) => {
      if (writing) throw new Error('database is locked');
      writing = true;
      sqlite.exec('BEGIN');
      try { await action(sql as unknown as SQLiteDatabase); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
      finally { writing = false; }
    },
  } as unknown as SQLiteDatabase;
}

