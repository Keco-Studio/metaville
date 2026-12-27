import { z } from 'zod';

/** On one line, without what cannot be seen. */
const tidy = (s: string): string => s.normalize('NFC').replace(/\p{Cs}/gu, '').replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
const line = (least: number, most: number) => z.string().max(4000).transform(tidy).pipe(z.string().min(least).max(most));

/** Letters of any language; between them single spaces, ' and -. */
export const NameSchema = z.string().max(100).transform(s => s.normalize('NFC').replace(/^ +| +$/g, '')).pipe(z.string().min(2).max(20).regex(/^[\p{L}\p{M}]+(?:[ '-][\p{L}\p{M}]+)*$/u));
export const PersonalitySchema = line(20, 200);
export const GoalsSchema = z.array(line(1, 100)).min(1).max(3);
export const InstructionsSchema = z.string().max(4000).transform(s => s.normalize('NFC').trim()).pipe(z.string().max(1000));

export const JOBS = ['farmer', 'miller', 'baker', 'fisher', 'woodcutter', 'miner', 'carpenter', 'cook', 'healer', 'forager', 'hunter'] as const;
export const JobSchema = z.enum(JOBS);
const colour = z.string().regex(/^#[0-9a-f]{6}$/i);
export const LookSchema = z.strictObject({ hair: colour, shirt: colour });
