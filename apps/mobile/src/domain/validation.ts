import { z } from 'zod';

import {
  ATTENDANCE_STATUSES,
  BELT_COLORS,
  SESSION_STATUSES,
  STUDENT_GROUPS,
  STUDENT_STATUSES,
} from './types';

const civilDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'A data deve usar o formato AAAA-MM-DD')
  .refine(isValidCivilDate, 'Indica uma data válida')
  .refine((value) => value <= todayCivilDate(), 'A data não pode ser futura');

const optionalText = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .optional()
  .transform((value) => value || null);

export const studentInputSchema = z.object({
  name: z.string().trim().min(2, 'Indica o nome do aluno').max(120),
  group: z.enum(STUDENT_GROUPS),
  hasTeamKimono: z.boolean().optional(),
  birthYear: z
    .number()
    .int('O ano de nascimento deve ser um número inteiro')
    .min(1901, 'Indica um ano de nascimento válido')
    .max(new Date().getFullYear(), 'O ano de nascimento não pode ser futuro')
    .nullable()
    .optional()
    .default(null),
  startedAt: civilDateSchema.nullable().optional().default(null),
  lastGraduatedAt: civilDateSchema.nullable().optional().default(null),
  beltColor: z.enum(BELT_COLORS).nullable().optional().default(null),
  beltDegrees: z.number().int().min(0).max(4).optional().default(0),
  notes: optionalText,
});

function isValidCivilDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().slice(0, 10) === value;
}

function todayCivilDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export const studentStatusSchema = z.enum(STUDENT_STATUSES);
export const attendanceStatusSchema = z.enum(ATTENDANCE_STATUSES);
export const sessionStatusSchema = z.enum(SESSION_STATUSES);

export const sessionInputSchema = z.object({
  group: z.enum(STUDENT_GROUPS),
  startsAt: z.iso.datetime({ offset: true }),
  title: z.string().trim().min(2).max(80),
});

export const assessmentInputSchema = z
  .object({
    behaviourScore: z.number().int().min(1).max(5).nullable(),
    technicalScore: z.number().int().min(1).max(5).nullable(),
    notes: optionalText,
  })
  .refine(
    (value) =>
      value.behaviourScore !== null ||
      value.technicalScore !== null ||
      value.notes !== null,
    'Indica pelo menos uma avaliação ou uma observação',
  );

export type StudentInput = z.infer<typeof studentInputSchema>;
export type SessionInput = z.infer<typeof sessionInputSchema>;
export type AssessmentInput = z.infer<typeof assessmentInputSchema>;
