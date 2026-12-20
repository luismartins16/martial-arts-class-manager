import type { SQLiteDatabase } from 'expo-sqlite';

const wrappers = new WeakMap<SQLiteDatabase, SQLiteDatabase>();
const queues = new Map<string | SQLiteDatabase, Promise<unknown>>();
const queuedMethods = new Set(['execAsync', 'runAsync', 'getFirstAsync', 'getAllAsync', 'serializeAsync']);

/** One local operation at a time, including the full lifetime of a transaction.
 * Expo exclusive transactions open a separate connection; WAL alone does not
 * prevent that connection competing with attendance, sync and timer writes.
 */
export function serializeDatabase(database: SQLiteDatabase): SQLiteDatabase {
  const cached = wrappers.get(database);
  if (cached) return cached;
  const key = database.databasePath || database;
  const enqueue = <T>(action: () => Promise<T>): Promise<T> => {
    const result = (queues.get(key) ?? Promise.resolve()).then(action);
    const tail = result.then(() => undefined, () => undefined);
    queues.set(key, tail);
    void tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return result;
  };

  const wrapper = new Proxy(database, {
    get(target, property) {
      if (property === 'withExclusiveTransactionAsync') {
        return (action: Parameters<SQLiteDatabase['withExclusiveTransactionAsync']>[0]) =>
          enqueue(() => target.withExclusiveTransactionAsync(async (transaction) => {
            // Connection-local setting: it must also be set on each new transaction.
            await transaction.execAsync('PRAGMA busy_timeout = 5000;');
            await action(transaction);
          }));
      }
      const value = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;
      if (queuedMethods.has(String(property))) {
        return (...args: unknown[]) => enqueue(() => value.apply(target, args));
      }
      return value.bind(target);
    },
  });
  wrappers.set(database, wrapper);
  wrappers.set(wrapper, wrapper);
  return wrapper;
}
