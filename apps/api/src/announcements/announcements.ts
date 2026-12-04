import type { TransactionalEmailProvider } from "@rakazo/adapter-kit";
import type { ActiveAnnouncements, LocalizedText } from "@rakazo/contracts";
import { ClientError } from "@rakazo/core";
import type { PrismaClient, ThreadEvents } from "@rakazo/db";
import {
  accountAnnouncementsChangesScope,
  activeUserRestriction,
  announcementsChangesScope,
  restrictionInForce,
  runAsSystem,
} from "@rakazo/db";
import { getLogger } from "@rakazo/logging";

export interface AnnouncementsDeps {
  prisma: PrismaClient;
  events: Pick<ThreadEvents, "publishSpaceChange">;
  email?: TransactionalEmailProvider;
  adminEmails: string[];
  onEmailError?: (error: unknown) => void;
}

export interface TextInput {
  he?: string;
  en?: string;
}

export interface SendAnnouncementInput {
  title: TextInput;
  body: TextInput;
  /** One account; every account when absent. */
  userId?: string;
  endsAt?: Date;
}

export interface RestrictUserInput {
  userId: string;
  reason: TextInput;
  expiresAt?: Date;
}

const MAX_BANNERS = 3;

const text = (he: string | null, en: string | null): LocalizedText => ({ he, en });

/**
 * Operator announcements and account restrictions. Every read and write runs as system with the
 * account named in the query, because these tables belong to no Space.
 */
export function createAnnouncements(deps: AnnouncementsDeps) {
  const { prisma } = deps;
  const system = <T>(reason: string, work: () => Promise<T>) =>
    runAsSystem(`announcements: ${reason}`, work);
  const signal = (userId?: string) =>
    deps.events.publishSpaceChange?.(
      userId ? accountAnnouncementsChangesScope(userId) : announcementsChangesScope,
      "announcements",
    );

  const activeRestriction = (userId: string) => activeUserRestriction(prisma, userId);

  return {
    activeRestriction,

    /** Refuses a restricted account; the apps show the block on this code. */
    async assertNotRestricted(userId: string): Promise<void> {
      if (await activeRestriction(userId)) {
        throw new ClientError("FORBIDDEN", "This account is restricted", "ACCOUNT_RESTRICTED");
      }
    },

    async active(userId: string): Promise<ActiveAnnouncements> {
      const now = new Date();
      const [banners, restriction] = await Promise.all([
        system("read the banners for an account", () =>
          prisma.announcement.findMany({
            where: {
              kind: "banner",
              revokedAt: null,
              startsAt: { lte: now },
              AND: [
                { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
                { OR: [{ userId: null }, { userId }] },
              ],
              dismissals: { none: { userId } },
            },
            orderBy: { createdAt: "desc" },
            take: MAX_BANNERS,
          }),
        ),
        activeRestriction(userId),
      ]);
      return {
        banners: banners.map((banner) => ({
          id: banner.id,
          title: text(banner.titleHe, banner.titleEn),
          body: text(banner.bodyHe, banner.bodyEn),
        })),
        restriction: restriction && {
          reason: text(restriction.reasonHe, restriction.reasonEn),
          expiresAt: restriction.expiresAt?.toISOString() ?? null,
          appealed: restriction.appealedAt !== null,
        },
      };
    },

    /** The banners meant for every account, for the public announcements read. */
    forEveryone() {
      const now = new Date();
      return system("read the banners for everyone", () =>
        prisma.announcement.findMany({
          where: {
            kind: "banner",
            userId: null,
            revokedAt: null,
            startsAt: { lte: now },
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
          orderBy: { createdAt: "desc" },
          take: MAX_BANNERS,
        }),
      );
    },

    async dismiss(userId: string, announcementId: string): Promise<void> {
      await system("dismiss a banner", async () => {
        const banner = await prisma.announcement.findFirst({
          where: { id: announcementId, OR: [{ userId: null }, { userId }] },
          select: { id: true },
        });
        if (!banner) throw new ClientError("NOT_FOUND", "Announcement not found");
        await prisma.announcementDismissal.createMany({
          data: [{ announcementId, userId }],
          skipDuplicates: true,
        });
      });
    },

    async appeal(userId: string, appealText: string): Promise<void> {
      const restriction = await activeRestriction(userId);
      if (!restriction) throw new ClientError("NOT_FOUND", "This account is not restricted");
      if (restriction.appealedAt) {
        throw new ClientError("CONFLICT", "An appeal was already sent", "ALREADY_APPEALED");
      }
      await system("record an appeal", () =>
        prisma.userRestriction.update({
          where: { id: restriction.id },
          data: { appealText, appealedAt: new Date() },
        }),
      );
      getLogger().warn("account.restriction_appeal", { "user.id": userId });
      if (!deps.email) return;
      for (const to of deps.adminEmails) {
        void deps.email
          .send({ to, subject: "Account restriction appeal", text: `${userId}\n\n${appealText}` })
          .catch((error) => deps.onEmailError?.(error));
      }
    },

    async send(input: SendAnnouncementInput) {
      const created = await system("create a banner", () =>
        prisma.announcement.create({
          data: {
            titleHe: input.title.he,
            titleEn: input.title.en,
            bodyHe: input.body.he,
            bodyEn: input.body.en,
            userId: input.userId,
            endsAt: input.endsAt,
          },
        }),
      );
      await signal(input.userId);
      return created;
    },

    async revoke(announcementId: string): Promise<void> {
      const revoked = await system("revoke a banner", () =>
        prisma.announcement.update({
          where: { id: announcementId },
          data: { revokedAt: new Date() },
          select: { userId: true },
        }),
      );
      await signal(revoked.userId ?? undefined);
    },

    async restrict(input: RestrictUserInput) {
      const created = await system("restrict an account", () =>
        prisma.$transaction(async (tx) => {
          await tx.userRestriction.updateMany({
            where: { userId: input.userId, liftedAt: null },
            data: { liftedAt: new Date() },
          });
          return tx.userRestriction.create({
            data: {
              userId: input.userId,
              reasonHe: input.reason.he,
              reasonEn: input.reason.en,
              expiresAt: input.expiresAt,
            },
          });
        }),
      );
      await signal(input.userId);
      return created;
    },

    async lift(userId: string): Promise<number> {
      const { count } = await system("lift a restriction", () =>
        prisma.userRestriction.updateMany({
          where: { userId, liftedAt: null },
          data: { liftedAt: new Date() },
        }),
      );
      await signal(userId);
      return count;
    },

    async listActive() {
      const now = new Date();
      return system("list what is in force", async () => {
        const [announcements, restrictions] = await Promise.all([
          prisma.announcement.findMany({
            where: {
              revokedAt: null,
              OR: [{ endsAt: null }, { endsAt: { gt: now } }],
            },
            orderBy: { createdAt: "desc" },
            take: 100,
          }),
          prisma.userRestriction.findMany({
            where: restrictionInForce(now),
            orderBy: { createdAt: "desc" },
            take: 100,
          }),
        ]);
        return { announcements, restrictions };
      });
    },

    /** Resolves an account from its id or its email, for the operator's tools. */
    findUserId(identifier: string): Promise<string | null> {
      return system("find an account for the operator", async () => {
        const user = await prisma.user.findFirst({
          where: identifier.includes("@")
            ? { email: { equals: identifier, mode: "insensitive" } }
            : { id: identifier },
          select: { id: true },
        });
        return user?.id ?? null;
      });
    },
  };
}

export type Announcements = ReturnType<typeof createAnnouncements>;
