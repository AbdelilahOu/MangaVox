import { z } from "zod";

export const DEFAULT_MONTHLY_CHAR_LIMIT = 50_000;
export const DEFAULT_MONTHLY_PAGE_LIMIT = 100;

export const userQuotaSchema = z
  .object({
    userId: z.string().min(1),
    monthlyCharLimit: z.number().int().nonnegative(),
    monthlyCharUsed: z.number().int().nonnegative(),
    monthlyCharRemaining: z.number().int().nonnegative(),
    monthlyPageLimit: z.number().int().nonnegative(),
    monthlyPageUsed: z.number().int().nonnegative(),
    monthlyPageRemaining: z.number().int().nonnegative(),
    periodStart: z.date(),
    nextResetAt: z.date(),
    hasByokKey: z.boolean(),
  })
  .strict();

export type UserQuotaSummary = z.infer<typeof userQuotaSchema>;

export const consumeTtsCharsInputSchema = z
  .object({
    chars: z.number().int().nonnegative(),
  })
  .strict();

export type ConsumeTtsCharsInput = z.infer<typeof consumeTtsCharsInputSchema>;

export const consumeParsedPagesInputSchema = z
  .object({
    pages: z.number().int().nonnegative(),
  })
  .strict();

export type ConsumeParsedPagesInput = z.infer<typeof consumeParsedPagesInputSchema>;
