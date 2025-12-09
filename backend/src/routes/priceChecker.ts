import { Elysia, t } from "elysia";
import { prisma } from "../../prisma/prisma";

const PENDLE_MARKETS_API = "https://api-v2.pendle.finance/core/v1/markets/all";

interface PendleMarket {
  name: string;
  address: string;
  expiry: string;
  chainId: number;
  details: {
    impliedApy: number;
    liquidity: number;
  };
}

interface PendleMarketsResponse {
  markets: PendleMarket[];
}

interface TriggeredAlert {
  alertId: string;
  userId: string;
  channelId: string;
  guildId: string | null;
  marketAddress: string;
  marketName: string | null;
  targetApy: number;
  currentApy: number;
  alertType: string;
}

const priceChecker = new Elysia({ prefix: "/api/price-checker" })

  // GET /stats - Estatísticas
  .get("/stats", async () => {
    const [totalAlerts, activeAlerts, inactiveAlerts, totalNotifications, totalMarkets] =
      await Promise.all([
        prisma.alert.count(),
        prisma.alert.count({ where: { isActive: true } }),
        prisma.alert.count({ where: { isActive: false } }),
        prisma.notification.count(),
        prisma.market.count()
      ]);

    return {
      totalAlerts,
      activeAlerts,
      inactiveAlerts,
      totalNotifications,
      totalMarkets,
      timestamp: new Date().toISOString()
    };
  })

  // POST /check - Verifica APYs, dispara alertas E reativa alertas que voltaram
  .post(
    "/check",
    async ({ headers }) => {
      // Validação de API Key (opcional)
      const apiKey = headers["x-api-key"];
      const expectedKey = process.env.PRICE_CHECKER_API_KEY;

      if (expectedKey && apiKey !== expectedKey) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401
        });
      }

      // 1️⃣ Busca TODOS os mercados que têm alertas (ativos OU inativos)
      const markets = await prisma.market.findMany({
        where: {
          alerts: { some: {} } // Qualquer alerta
        },
        include: {
          alerts: {
            select: {
              id: true,
              userId: true,
              channelId: true,
              guildId: true,
              targetApy: true,
              alertType: true,
              isActive: true
            }
          }
        }
      });

      if (markets.length === 0) {
        return {
          success: true,
          message: "Nenhum mercado com alertas",
          checked: 0,
          triggered: [],
          reactivated: 0
        };
      }

      console.log(`[PriceChecker] 🔍 Verificando ${markets.length} mercados...`);

      // 2️⃣ Agrupa mercados por chainId
      const marketsByChain = markets.reduce((acc, m) => {
        const chain = m.chainId;
        if (!acc[chain]) acc[chain] = [];
        acc[chain].push(m);
        return acc;
      }, {} as Record<number, typeof markets>);

      const triggeredAlerts: TriggeredAlert[] = [];
      const alertsToDeactivate: string[] = [];
      const alertsToReactivate: string[] = [];
      const apyUpdates: { id: string; apy: number }[] = [];

      // 3️⃣ Busca APYs de cada chain
      for (const [chainId, chainMarkets] of Object.entries(marketsByChain)) {
        const addresses = chainMarkets.map((m) => m.address);
        const idsParam = addresses.map((addr) => `${chainId}-${addr}`).join(",");

        try {
          const response = await fetch(
            `${PENDLE_MARKETS_API}?chainId=${chainId}&ids=${encodeURIComponent(idsParam)}`,
            {
              method: "GET",
              headers: { "Content-Type": "application/json" },
              signal: AbortSignal.timeout(15000)
            }
          );

          if (!response.ok) {
            console.error(`[PriceChecker] ❌ Erro API Pendle chain ${chainId}: ${response.status}`);
            continue;
          }

          const data = (await response.json()) as PendleMarketsResponse;
          const pendleMarkets = data.markets || [];

          console.log(`[PriceChecker] ✅ Chain ${chainId}: ${pendleMarkets.length} mercados`);

          // Cria mapa de APYs
          const apyMap = new Map<string, number>();
          for (const pm of pendleMarkets) {
            apyMap.set(pm.address.toLowerCase(), pm.details?.impliedApy || 0);
          }

          // 4️⃣ Verifica cada alerta de cada mercado
          for (const market of chainMarkets) {
            const currentApy = apyMap.get(market.address.toLowerCase());

            if (currentApy === undefined || currentApy === null) {
              console.log(`[PriceChecker] ⚠️ APY não disponível: ${market.address}`);
              continue;
            }

            // Atualiza último APY do mercado
            apyUpdates.push({ id: market.id, apy: currentApy });

            for (const alert of market.alerts) {
              // Verifica se a condição do alerta foi atingida
              const conditionMet =
                (alert.alertType === "ACIMA" && currentApy >= alert.targetApy) ||
                (alert.alertType === "ABAIXO" && currentApy <= alert.targetApy);

              if (alert.isActive && conditionMet) {
                // 🔔 Alerta ATIVO e condição atingida → DISPARAR e desativar
                triggeredAlerts.push({
                  alertId: alert.id,
                  userId: alert.userId,
                  channelId: alert.channelId,
                  guildId: alert.guildId,
                  marketAddress: market.address,
                  marketName: market.name,
                  targetApy: alert.targetApy,
                  currentApy,
                  alertType: alert.alertType
                });
                alertsToDeactivate.push(alert.id);
              } else if (!alert.isActive && !conditionMet) {
                // 🔄 Alerta INATIVO e condição NÃO mais atingida → REATIVAR
                alertsToReactivate.push(alert.id);
              }
            }
          }
        } catch (error) {
          console.error(`[PriceChecker] ❌ Erro ao buscar chain ${chainId}:`, error);
        }
      }

      // 5️⃣ Atualiza APYs dos mercados
      if (apyUpdates.length > 0) {
        await Promise.all(
          apyUpdates.map((u) =>
            prisma.market.update({
              where: { id: u.id },
              data: { lastImpliedApy: u.apy }
            })
          )
        );
      }

      // 6️⃣ Desativa alertas disparados e cria notificações
      if (alertsToDeactivate.length > 0) {
        await prisma.alert.updateMany({
          where: { id: { in: alertsToDeactivate } },
          data: { isActive: false }
        });

        await prisma.notification.createMany({
          data: triggeredAlerts.map((a) => ({
            alertId: a.alertId,
            triggeredApy: a.currentApy
          }))
        });

        console.log(`[PriceChecker] 🔔 ${alertsToDeactivate.length} alertas disparados!`);
      }

      // 7️⃣ Reativa alertas que voltaram para fora do target
      if (alertsToReactivate.length > 0) {
        await prisma.alert.updateMany({
          where: { id: { in: alertsToReactivate } },
          data: { isActive: true }
        });

        console.log(`[PriceChecker] 🔄 ${alertsToReactivate.length} alertas reativados!`);
      }

      return {
        success: true,
        checked: markets.length,
        apysUpdated: apyUpdates.length,
        triggered: triggeredAlerts,
        reactivated: alertsToReactivate.length,
        timestamp: new Date().toISOString()
      };
    },
    {
      body: t.Optional(
        t.Object({
          chainId: t.Optional(t.Number())
        })
      )
    }
  );

export default priceChecker;
