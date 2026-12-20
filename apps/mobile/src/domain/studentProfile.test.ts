import { describe, expect, it } from 'vitest';

import { calculateApproximateAge, formatTrainingDuration } from './studentProfile';

describe('informação central do perfil', () => {
  const reference = new Date(2026, 7, 24, 12, 0, 0);

  it('calcula uma idade aproximada apenas a partir do ano', () => {
    expect(calculateApproximateAge(2016, reference)).toBe(10);
    expect(calculateApproximateAge(null, reference)).toBeNull();
  });

  it('apresenta o tempo de jiu-jitsu em anos e meses', () => {
    expect(formatTrainingDuration('2024-02-10', reference)).toBe('2 anos e 6 meses');
    expect(formatTrainingDuration('2026-08-01', reference)).toBe('0 meses');
    expect(formatTrainingDuration(null, reference)).toBe('Por indicar');
  });

  it('atualiza a estimativa na mudança do ano sem guardar idade', () => {
    expect(calculateApproximateAge(2018, new Date(2026, 11, 31, 12))).toBe(8);
    expect(calculateApproximateAge(2018, new Date(2027, 0, 1, 12))).toBe(9);
  });
});
