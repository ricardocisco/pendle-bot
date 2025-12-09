import { Elysia, t } from "elysia";
import { prisma } from "../../prisma/prisma";

const notifications = new Elysia({ prefix: "/api/notifications" })

  // GET /api/notifications
  .get("/", async ({ query }) => {
    const { userId, alertId } = query;

    return prisma.notification.findMany({
      where: {
        ...(alertId && { alertId }),
        ...(userId && { alert: { userId } })
      },
      include: {
        alert: {
          include: {
            market: true
          }
        }
      },
      orderBy: { sentAt: "desc" },
      take: 100
    });
  })

  // POST /api/notifications
  .post(
    "/",
    async ({ body, set }) => {
      const notification = await prisma.notification.create({
        data: {
          alertId: body.alertId,
          triggeredApy: Number(body.triggeredApy)
        }
      });

      set.status = 201;
      return notification;
    },
    {
      body: t.Object({
        alertId: t.String(),
        triggeredApy: t.Number()
      })
    }
  );

export default notifications;
