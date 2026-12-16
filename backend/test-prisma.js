
require("dotenv").config();

const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DIRECT_URL,
    },
  },
  log: ["error", "warn"],
});

async function main() {
  console.log("Testing Prisma direct database connection...");

  await prisma.$connect();
  console.log("PRISMA CONNECTED SUCCESSFULLY");

  const result = await prisma.$queryRaw`SELECT NOW() AS current_time`;
  console.log(result);
}

main()
  .catch((error) => {
    console.error("PRISMA CONNECTION FAILED:");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });