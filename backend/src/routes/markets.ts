import { Elysia, t } from "elysia";
import { prisma } from "../../prisma/prisma";

const markets = new Elysia({ prefix: "/api/markets" })

  // GET /api/markets - Lista todos os mercados monitorados
  .get("/", async ({ query }) => {
    const { hasActiveAlerts, chainId } = query;

    const markets = await prisma.market.findMany({
      where: {
        ...(hasActiveAlerts === "true" && { alerts: { some: { isActive: true } } }),
        ...(chainId && { chainId: parseInt(chainId) })
      },
      include: {
        _count: {
          select: { alerts: true }
        }
      },
      orderBy: { updatedAt: "desc" }
    });

    return markets;
  })

  // GET /api/markets/:address - Busca mercado por endereço
  .get("/:address", async ({ params }) => {
    const market = await prisma.market.findUnique({
      where: { address: params.address.toLowerCase() },
      include: {
        alerts: {
          where: { isActive: true },
          select: {
            id: true,
            targetApy: true,
            alertType: true
          }
        }
      }
    });

    if (!market) {
      return new Response(JSON.stringify({ error: "Mercado não encontrado" }), {
        status: 404
      });
    }

    return market;
  })

  // POST /api/markets - Cria ou atualiza mercado
  .post(
    "/",
    async ({ body, set }) => {
      const { address, name, chainId, expiry, ptAddress, ytAddress, syAddress } = body;
      const normalizedAddress = address.toLowerCase();

      const market = await prisma.market.upsert({
        where: { address: normalizedAddress },
        update: {
          ...(name && { name }),
          ...(expiry && { expiry: new Date(expiry) }),
          ...(ptAddress && { ptAddress }),
          ...(ytAddress && { ytAddress }),
          ...(syAddress && { syAddress })
        },
        create: {
          address: normalizedAddress,
          name,
          chainId: chainId || 1,
          expiry: expiry ? new Date(expiry) : null,
          ptAddress,
          ytAddress,
          syAddress
        }
      });

      set.status = 201;
      return market;
    },
    {
      body: t.Object({
        address: t.String(),
        name: t.Optional(t.String()),
        chainId: t.Optional(t.Number()),
        expiry: t.Optional(t.String()),
        ptAddress: t.Optional(t.String()),
        ytAddress: t.Optional(t.String()),
        syAddress: t.Optional(t.String())
      })
    }
  )

  // PATCH /api/markets/:id - Atualiza mercado
  .patch(
    "/:id",
    async ({ params, body }) => {
      const market = await prisma.market.update({
        where: { id: params.id },
        data: body
      });

      return market;
    },
    {
      body: t.Object({
        lastImpliedApy: t.Optional(t.Number()),
        name: t.Optional(t.String())
      })
    }
  );

export default markets;
