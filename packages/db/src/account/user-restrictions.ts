import { runAsSystem } from "../database/row-security.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";

/** A restriction is in force until it is lifted or its end passes. */
export const restrictionInForce = (now: Date): Prisma.UserRestrictionWhereInput => ({
  liftedAt: null,
  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
});

/** The restriction an account is under right now, if any. Reads as system: the table has no Space. */
export function activeUserRestriction(
  prisma: Pick<PrismaClient, "userRestriction">,
  userId: string,
) {
  return runAsSystem("read the restriction on an account", () =>
    prisma.userRestriction.findFirst({
      where: { userId, ...restrictionInForce(new Date()) },
      orderBy: { createdAt: "desc" },
    }),
  );
}
