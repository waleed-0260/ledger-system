
require("dotenv").config();

const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient({
  log: ["error", "warn", "query"],
});

async function testConnection() {
  try {
    console.log("Connecting to Neon...");

    await prisma.$connect();
    console.log("Prisma engine initialized.");

    console.log("Executing SELECT 1...");

    const result = await prisma.$queryRaw`SELECT 1 AS connection_test`;

    console.log("DATABASE CONNECTION SUCCESSFUL!");
    console.log(result);
  } catch (error) {
    console.error("DATABASE TEST FAILED:");
    console.error(error);
  } finally {
    await prisma.$disconnect();
  }
}

testConnection();
