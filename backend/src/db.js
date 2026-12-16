
require("dotenv").config();

const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");

// Application runtime uses Neon pooled connection.
const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({
  adapter,
});

// Single auth hook. Auth is out of scope for now.
function getActor(_req) {
  return null;
}

module.exports = { prisma, getActor };