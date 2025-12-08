import { Elysia, t } from "elysia";
import { prisma } from "../../prisma/prisma";

const alerts = new Elysia({ prefix: "/api/alerts" })

  // GET /api/alerts
  .get("/", async ({ query }) => {
    const { userId, isActive } = query;

    const alerts = await prisma.alert.findMany({
      where: {
        ...(userId && { userId }),
        ...(isActive !== undefined && { isActive: isActive === "true" })
      },
      orderBy: { createdAt: "desc" },
      include: {
        notifications: {
          orderBy: { sentAt: "desc" },
          take: 1
        }
      }
    });

    return alerts;
  })

  // GET /api/alerts/:id
  .get("/:id", async ({ params }) => {
    const alert = await prisma.alert.findUnique({
      where: { id: params.id },
      include: { notifications: true }
    });

    if (!alert) {
      return new Response(JSON.stringify({ error: "Alerta não encontrado" }), {
        status: 404
      });
    }

    return alert;
  })

  // POST /api/alerts
  .post(
    "/",
    async ({ body, set }) => {
      const {
        userId,
        channelId,
        tokenAddress,
        tokenSymbol,
        targetPrice,
        alertType
      } = body;

      const alert = await prisma.alert.create({
        data: {
          userId,
          channelId,
          tokenAddress: tokenAddress.toLowerCase(),
          tokenSymbol,
          targetPrice: Number(targetPrice),
          alertType,
          isActive: true
        }
      });

      set.status = 201;
      return alert;
    },
    {
      body: t.Object({
        userId: t.String(),
        channelId: t.String(),
        tokenAddress: t.String(),
        tokenSymbol: t.Optional(t.String()),
        targetPrice: t.Number(),
        alertType: t.String()
      })
    }
  )

  // PATCH /api/alerts/:id
  .patch("/:id", async ({ params, body }) => {
    const alert = await prisma.alert.update({
      where: { id: params.id },
      data: body
    });

    return alert;
  })

  // DELETE /api/alerts/:id
  .delete("/:id", async ({ params }) => {
    await prisma.alert.delete({ where: { id: params.id } });

    return { message: "Alerta deletado com sucesso" };
  })

  // POST /api/alerts/:id/deactivate
  .post("/:id/deactivate", async ({ params }) => {
    const alert = await prisma.alert.update({
      where: { id: params.id },
      data: { isActive: false }
    });

    return alert;
  });

export default alerts;
