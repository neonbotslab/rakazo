import type { Run } from "../database/client.js";
import { Prisma } from "../database/client.js";

export async function linkRunRoutines(
  tx: Prisma.TransactionClient,
  run: Pick<Run, "id" | "spaceId" | "botId" | "userId">,
  routineIds: string[],
): Promise<void> {
  if (routineIds.length === 0) return;
  // A routine can be removed after the delivery matched it. Lock the surviving rows against deletion.
  await tx.$executeRaw`
    INSERT INTO "run_routines" ("routineId", "runId")
    SELECT "id", ${run.id} FROM "routines"
    WHERE "id" IN (${Prisma.join(routineIds)}) AND "spaceId" = ${run.spaceId}
      AND "botId" = ${run.botId} AND "userId" = ${run.userId}
    FOR KEY SHARE
    ON CONFLICT DO NOTHING
  `;
}
