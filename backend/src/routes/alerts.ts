import { Elysia, t } from "elysia";
import { prisma } from "../../prisma/prisma";

const PENDLE_MARKETS_API = "https://api-v2.pendle.finance/core/v1/markets/all";

// Chains suportadas pelo Pendle
const SUPPORTED_CHAINS = [1, 42161, 56, 10, 8453]; // Ethereum, Arbitrum, BNB, Optimism, Base

interface PendleMarket {
  name: string;
  address: string;
  expiry: string;
  pt: string;
  yt: string;
  sy: string;
  chainId: number;
  details: {
    impliedApy: number;
  };
}

interface PendleMarketsResponse {
  markets: PendleMarket[];
}

// Busca mercado em todas as chains
async function findMarketInPendle(address: string): Promise<PendleMarket | null> {
  for (const chainId of SUPPORTED_CHAINS) {
    try {
      const response = await fetch(
        `${PENDLE_MARKETS_API}?chainId=${chainId}`,
        { signal: AbortSignal.timeout(10000) }
      );

      if (response.ok) {
        const data = (await response.json()) as PendleMarketsResponse;
        const found = data.markets?.find(
          (m) => m.address.toLowerCase() === address.toLowerCase()
        );
        if (found) {
          console.log(`[Alerts] ✅ Mercado encontrado na chain ${chainId}: ${found.name}`);
          return found;
        }
      }
    } catch (error) {
      console.error(`[Alerts] Erro ao buscar chain ${chainId}:`, error);
    }
  }
  return null;
}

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
        market: true,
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
      include: {
        market: true,
        notifications: true
      }
    });

    if (!alert) {
      return new Response(JSON.stringify({ error: "Alerta não encontrado" }), {
        status: 404
      });
    }

    return alert;
  })

  // POST /api/alerts - Cria alerta e busca/cria mercado automaticamente
  .post(
    "/",
    async ({ body, set }) => {
      const {
        userId,
        channelId,
        guildId,
        marketAddress,
        targetApy,
        alertType
      } = body;

      const normalizedAddress = marketAddress.toLowerCase();

      // Verifica se o mercado já existe
      let market = await prisma.market.findUnique({
        where: { address: normalizedAddress }
      });

      // Se não existe, busca na API da Pendle (todas as chains)
      if (!market) {
        const pendleMarket = await findMarketInPendle(normalizedAddress);

        if (pendleMarket) {
          market = await prisma.market.create({
            data: {
              address: normalizedAddress,
              name: pendleMarket.name,
              chainId: pendleMarket.chainId,
              expiry: new Date(pendleMarket.expiry),
              ptAddress: pendleMarket.pt,
              ytAddress: pendleMarket.yt,
              syAddress: pendleMarket.sy,
              lastImpliedApy: pendleMarket.details?.impliedApy
            }
          });
        } else {
          // Mercado não encontrado em nenhuma chain
          return new Response(
            JSON.stringify({
              error: "Mercado não encontrado",
              message: "Este endereço não corresponde a nenhum mercado Pendle ativo. Verifique o endereço e tente novamente."
            }),
            { status: 404 }
          );
        }
      }

      // Cria o alerta vinculado ao mercado
      const alert = await prisma.alert.create({
        data: {
          userId,
          channelId,
          guildId: guildId || null,
          marketId: market.id,
          targetApy: Number(targetApy),
          alertType,
          isActive: true
        },
        include: {
          market: true
        }
      });

      set.status = 201;
      return alert;
    },
    {
      body: t.Object({
        userId: t.String(),
        channelId: t.String(),
        guildId: t.Optional(t.Nullable(t.String())),
        marketAddress: t.String(),
        targetApy: t.Number(),
        alertType: t.String()
      })
    }
  )

  // PATCH /api/alerts/:id
  .patch("/:id", async ({ params, body }) => {
    const alert = await prisma.alert.update({
      where: { id: params.id },
      data: body as any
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
