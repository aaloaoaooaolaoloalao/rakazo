import * as z from "zod";

/** The code of the 403 every other procedure answers while the account is restricted. */
export const ACCOUNT_RESTRICTED = "ACCOUNT_RESTRICTED";

/** Text in each language an operator wrote it in; apps show their own and fall back to the other. */
export const LocalizedTextSchema = z.object({
  he: z.string().nullable(),
  en: z.string().nullable(),
});
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export const ActiveAnnouncementsSchema = z.object({
  banners: z.array(
    z.object({
      id: z.string(),
      title: LocalizedTextSchema,
      body: LocalizedTextSchema,
    }),
  ),
  restriction: z
    .object({
      reason: LocalizedTextSchema,
      expiresAt: z.string().nullable(),
      appealed: z.boolean(),
    })
    .nullable(),
});
export type ActiveAnnouncements = z.infer<typeof ActiveAnnouncementsSchema>;

export const AnnouncementDismissInputSchema = z.object({ id: z.string().min(1).max(64) });

export const MAX_APPEAL_LENGTH = 2000;
export const AnnouncementAppealInputSchema = z.object({
  text: z.string().trim().min(1).max(MAX_APPEAL_LENGTH),
});
