const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

// Single auth hook. Auth is out of scope for now; returns null so created_by /
// actor_id stay nullable until real auth is wired in later.
function getActor(_req) {
  return null;
}

module.exports = { prisma, getActor };
