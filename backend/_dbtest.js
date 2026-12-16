require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
p.$queryRawUnsafe("SELECT 1 as ok")
  .then(async (r) => { console.log("ok", r); await p.$disconnect(); })
  .catch(async (e) => { console.error(e.code, e.message); await p.$disconnect().catch(()=>{}); process.exit(1); });