import { describe, expect, it } from 'vitest';

import {
  assessmentInputSchema,
  sessionInputSchema,
  studentInputSchema,
} from './validation';

describe('studentInputSchema', () => {
  it('normaliza espaços e campos opcionais', () => {
    expect(
      studentInputSchema.parse({
        name: '  Atleta Demo  ',
        group: 'KIDS',
        notes: '  ',
      }),
    ).toEqual({
      name: 'Atleta Demo',
      group: 'KIDS',
      birthYear: null,
      startedAt: null,
      lastGraduatedAt: null,
      beltColor: null,
      beltDegrees: 0,
      notes: null,
    });
  });

  it('rejeita anos não numéricos', () => {
    expect(() =>
      studentInputSchema.parse({
        name: 'Atleta Demo',
        group: 'KIDS',
        birthYear: '2018',
      }),
    ).toThrow();
  });

  it('aceita e normaliza a data da última graduação', () => {
    expect(
      studentInputSchema.parse({
        name: 'Atleta Demo',
        group: 'KIDS',
        lastGraduatedAt: '2026-08-20',
      }).lastGraduatedAt,
    ).toBe('2026-08-20');
  });

  it('rejeita anos implausíveis ou futuros', () => {
    for (const birthYear of [1899, new Date().getFullYear() + 1]) {
      expect(() =>
        studentInputSchema.parse({
          name: 'Atleta Demo',
          group: 'KIDS',
          birthYear,
        }),
      ).toThrow();
    }
  });
});

describe('sessionInputSchema', () => {
  it('exige uma data ISO com fuso horário', () => {
    expect(() =>
      sessionInputSchema.parse({
        group: 'KIDS',
        startsAt: '2026-08-23T18:00:00',
        title: 'Kids',
      }),
    ).toThrow();
  });
});

describe('assessmentInputSchema', () => {
  it('aceita uma avaliação parcial', () => {
    expect(
      assessmentInputSchema.parse({
        behaviourScore: 4,
        technicalScore: null,
        notes: null,
      }),
    ).toMatchObject({ behaviourScore: 4 });
  });

  it('rejeita uma avaliação totalmente vazia', () => {
    expect(() =>
      assessmentInputSchema.parse({
        behaviourScore: null,
        technicalScore: null,
        notes: null,
      }),
    ).toThrow();
  });
});
