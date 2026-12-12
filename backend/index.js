require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { prisma } = require("./src/db");
const apiRoutes = require("./src/routes");

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(cors());
app.use(express.json());

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "connected" });
  } catch (_err) {
    res.status(500).json({ status: "error", db: "disconnected" });
  }
});

app.get("/api/items", async (_req, res, next) => {
  try {
    const items = await prisma.item.findMany({ orderBy: { createdAt: "desc" } });
    res.json(items);
  } catch (err) {
    next(err);
  }
});

app.post("/api/items", async (req, res, next) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!name) return res.status(400).json({ error: "name is required" });

    const item = await prisma.item.create({ data: { name } });
    res.status(201).json(item);
  } catch (err) {
    next(err);
  }
});

app.patch("/api/items/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "invalid id" });
    }

    const data = {};
    if (typeof req.body?.name === "string") {
      const name = req.body.name.trim();
      if (!name) return res.status(400).json({ error: "name cannot be empty" });
      data.name = name;
    }
    if (typeof req.body?.done === "boolean") data.done = req.body.done;
    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: "no valid fields to update" });
    }

    const item = await prisma.item.update({ where: { id }, data });
    res.json(item);
  } catch (err) {
    if (err?.code === "P2025") return res.status(404).json({ error: "item not found" });
    next(err);
  }
});

app.delete("/api/items/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "invalid id" });
    }
    await prisma.item.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    if (err?.code === "P2025") return res.status(404).json({ error: "item not found" });
    next(err);
  }
});

app.use("/api", apiRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: "not found" });
});

app.use((err, _req, res, _next) => {
  const status = Number.isInteger(err?.status) ? err.status : 500;
  if (status >= 500) {
    const isExpectedTestFailure =
      err?.expectedTestFailure === true ||
      /TEST_HOOK_FAIL_AFTER_JOURNAL_INSERT/.test(String(err?.message ?? ""));
    if (isExpectedTestFailure) {
      console.error(`Expected injected failure: ${err.message}`);
    } else {
      console.error(err);
    }
    return res.status(500).json({ error: "internal server error" });
  }
  res.status(status).json({ error: err.message, ...(err.extra ?? {}) });
});

async function start() {
  try {
    await prisma.$connect();
    app.listen(PORT, () => {
      console.log(`Backend listening on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
}

// Vercel's zero-config Express runtime imports this module and uses the
// exported app. Only listen when run directly (local dev / node index.js).
module.exports = app;

if (require.main === module) {
  start();

  const shutdown = async () => {
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
