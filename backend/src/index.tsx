import { Elysia } from "elysia";
import { node } from "@elysiajs/node";
import cors from "@elysiajs/cors";
import notifications from "./routes/notifications";
import alerts from "./routes/alerts";
import priceChecker from "./routes/priceChecker";
import markets from "./routes/markets";

const app = new Elysia({ adapter: node() })
  .use(cors())
  .use(notifications)
  .use(alerts)
  .use(priceChecker)
  .use(markets)
  .get("/health", () => ({
    status: "ok",
    timestamp: new Date().toISOString()
  }))
  .listen(3001, ({ hostname, port }) => {
    console.log(`🦊 Elysia is running at ${hostname}:${port}`);
  });

export default app;
