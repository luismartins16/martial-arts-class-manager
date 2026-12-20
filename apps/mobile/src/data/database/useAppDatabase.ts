import { useSQLiteContext } from 'expo-sqlite';
import { serializeDatabase } from './serializedDatabase';

export function useAppDatabase() {
  return serializeDatabase(useSQLiteContext());
}
