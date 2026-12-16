
require("dotenv").config();

const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");

const adapter = new PrismaPg({
  connectionString: process.env.DIRECT_URL,
});

const prisma = new PrismaClient({
  adapter,
});

async function main() {
  console.log("Testing Prisma with PostgreSQL driver adapter...");

  await prisma.$connect();

  console.log("PRISMA ADAPTER CONNECTED!");

  const result = await prisma.$queryRaw`
    SELECT NOW() AS current_time
  `;

  console.log(result);
}

main()
  .catch((error) => {
    console.error("ADAPTER TEST FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });