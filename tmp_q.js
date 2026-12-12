require('dotenv').config();
const norm=(u)=>(u?u.trim().replace(/^['"]|['"]$/g,''):u);
const url = norm(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = url;
const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient({datasources:{db:{url}}});
(async()=>{
  const rows=await p.$queryRawUnsafe(`SELECT jl.trader_id::text, je.entry_date::text, je.entry_no, je.kind, je.source_id::text, b.bill_no, b.net_amount::text, jl.debit::text, jl.credit::text, (jl.credit-jl.debit)::text AS net, SUM(jl.credit-jl.debit) OVER (PARTITION BY jl.trader_id ORDER BY je.entry_date, je.id, jl.id)::text AS running FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id LEFT JOIN bills b ON b.id=je.source_id AND je.source_type='bill' WHERE jl.trader_id IS NOT NULL ORDER BY jl.trader_id, je.entry_date, je.id, jl.id`);
  console.log(JSON.stringify(rows,null,2));
  await p.$disconnect();
})().catch(e=>{console.error(e.message); process.exit(1);});
