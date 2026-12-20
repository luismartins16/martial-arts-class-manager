import { useEffect } from 'react';

export function useFocusEffect(effect: () => void | Promise<void>): void {
  useEffect(() => {
    void effect();
  }, [effect]);
}
