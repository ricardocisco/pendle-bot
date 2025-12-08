import { Elysia, t } from "elysia";
import { prisma } from "../../prisma/prisma";

const priceChecker = new Elysia({ prefix: "/api/price-checker" })

  // GET /stats
  .get("/stats", async () => {
    const [totalAlerts, activeAlerts, totalNotifications, recentNotifications] =
      await Promise.all([
        prisma.alert.count(),
        prisma.alert.count({ where: { isActive: true } }),
        prisma.notification.count(),
        prisma.notification.count({
          where: {
            sentAt: {
              gte: new Date(Date.now() - 24 * 60 * 60 * 1000)
            }
          }
        })
      ]);

    return {
      totalAlerts,
      activeAlerts,
      totalNotifications,
      recentNotifications,
      timestamp: new Date().toISOString()
    };
  });

export default priceChecker;
