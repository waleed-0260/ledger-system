// Run from backend with node ../docs/audit/mandi-uat/run.cjs.
// Only an embedded PGlite database is used. No application connection strings.
const path=require("node:path");
const fs=require("node:fs");
const req=require('node:module').createRequire(path.resolve('index.js'));
const root=process.env.UAT_PGLITE || path.join(process.env.TEMP,'bill-pg-check/node_modules/@electric-sql/pglite');
const {PGlite}=require(root);
const output=(file,content)=>fs.writeFileSync(path.join(__dirname,file),content);
const events=[];
const json=x=>JSON.stringify(x,(_,v)=>typeof v==="bigint"?String(v):v,2);
const record=(label,value)=>{if(process.env.UAT_UI==='yes')return; events.push({label,value}); output('evidence.json',json(events)); };
async function main(){
for(const key of ['DATABASE_URL','DIRECT_URL','TEST_DATABASE_URL'])process.env[key]='postgresql://disabled@127.0.0.1:1/disabled';
process.env.DOTENV_CONFIG_PATH='NUL';
const pg=new PGlite({extensions:require(root+'/dist/contrib/pg_trgm.cjs')});
const migrations=fs.readdirSync('db/migrations').filter(n=>n.endsWith('.sql')).sort();
for(const file of migrations)await pg.exec(fs.readFileSync('db/migrations/'+file,'utf8').trim());
const adapter=d=>({$queryRawUnsafe:async(sql,...v)=>(await d.query(sql,v)).rows,$executeRawUnsafe:async(sql,...v)=>(await d.query(sql,v)).affectedRows});
const prisma={...adapter(pg),$transaction:fn=>pg.transaction(t=>fn(adapter(t)))};
require.cache[req.resolve('./src/db')]={exports:{prisma,getActor:()=>null}};
const app=req('express')();app.use(req('cors')({origin:'http://127.0.0.1:43992'}));app.use(req('express').json());app.use('/api',req('./src/routes'));
app.use((e,_,res,next)=>{res.status(e.status||500).json({error:e.message,details:e.extra,at:e.stack?.split('\n')[1]})});
const server=app.listen(process.env.UAT_UI==='yes'?43991:0,'127.0.0.1');await require('node:events').once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/api';
const date=req('./src/lib/businessDate').businessToday();
const prev=n=>new Date(Date.parse(date)-86400000*n).toISOString().slice(0,10);
record('setup',{date,migrations});
const sql=async(label,q)=>{const result=await prisma.$queryRawUnsafe(q);record(label,result);return result};
async function call(label,url,body,method=body?'POST':'GET'){
 const res=await fetch(base+url,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const txt=await res.text();let data;try{data=JSON.parse(txt)}catch{data=txt}
 record(label,{url,method,body,status:res.status,data});
 if(res.status>=400)console.log(label,res.status,json(data).slice(0,160));
 return data;
}
const range='?from='+date+'&to='+date;
async function snapshot(stage){
 const totals={};
 for(const [name,url] of Object.entries({sales:'/reports/daily-sales'+range,cash:'/reports/daily-cash'+range,book:'/cash-book'+range+'&view=lines',dues:'/dues/summary',buyers:'/purchasers/summary',expenses:'/ledgers/expenses/daily-summary'+range,stock:'/stock/products',vehicles:'/reports/vehicle-expense-saafi'+range})){
  const result=await call(stage+' '+name,url);totals[name]=result.totals||result;
 }
 const accounts=await sql(stage+' GL',"select a.code,sum(l.debit-l.credit)::text net from journal_lines l join accounts a on a.id=l.account_id group by a.code order by a.code");
 const sub=await sql(stage+' buyer balances',"select purchaser_id,sum(debit-credit)::text net from purchaser_ledger_entries group by purchaser_id order by purchaser_id");
 console.log(stage,totals.sales.total_sales,totals.cash.closing_balance,totals.book.cash_in,accounts.find(x=>x.code==='1000')?.net,sub.map(x=>x.net));
}
const tr=await call('trader create','/traders',{name:'QA Tariq',marka:'T1',address:'QA Market',phone:'03000000001',opening_balance:'100'});
const trader_id=tr.id;
await call('trader edit','/traders/'+trader_id,{marka:'T2'},'PATCH');
await call('trader register','/traders');
const buyer=i=>call('buyer '+i,'/purchasers',{name:'QA Buyer '+i,address:'QA Stall '+i,phone:'0300000000'+i});
const A=await buyer(2),B=await buyer(3);
console.log('ids',trader_id,A.id,B.id);
const unit=(await sql('units',"select id::text from units where code='nag'"))[0].id;
const types=await sql('deduction types','select id::text,name,direction,is_active from deduction_types');
console.log('types',types.map(t=>t.name).join(','));
await sql('expense types','select code,is_active from expense_categories');
const product=async name=>await call('product '+name,'/stock/products',{name_en:name,default_unit_id:unit});
const apple=await product('Apples'),pea=await product('Peas');
const stockIn=q=>({trader_id,received_date:date,lines:[{product_id:apple.id,unit_id:unit,quantity:q}]});
await call('invalid stock','/stock/receivings',stockIn('0'));
await call('stock in','/stock/receivings',stockIn('8'));
await call('stock decrease','/stock/adjustments',{product_id:apple.id,entry_date:date,direction:'decrease',quantity:'3',reason:'QA quantity correction'});
const line=(p,q,r)=>({product_id:p.id,item_name:p.name_en,unit:'nag',quantity:String(q),rate:String(r)});
const arrive=(key,lines,day=date,other={})=>call(key,'/bills',{trader_id,bill_date:day,vehicle:{vehicle_number:'QA-701',arrival_date:day,incoming_items:lines},...other});
const getBill=(key,b)=>call(key,'/bills/'+b.id);
const confirm=(key,b,sales=[])=>call(key,'/bills/'+b.id+'/confirm',{sales});
const sale=(item,p,q,r)=>({bill_item_id:item.id,product_id:item.product_id,purchaser_id:p.id,quantity:String(q),rate:String(r)});
await snapshot('initial');
await call('negative rate','/bills',{trader_id,vehicle:{vehicle_number:'INVALID',incoming_items:[line(pea,1,-10)]}});
await call('too much stock out','/stock/adjustments',{product_id:apple.id,entry_date:date,direction:'decrease',quantity:'6',reason:'QA negative stock test'});
const old=await arrive('old arrival',[line(apple,3,100)],prev(7));
const olditem=(await getBill('old detail',old)).items[0];
await confirm('old credit',old,[sale(olditem,A,3,100)]);
await snapshot('prior');
const cash=await arrive('cash arrival',[line(apple,10,100)]);
await confirm('cash sale',cash);await snapshot('cash');
const cred=await arrive('credit arrival',[line(pea,5,200)]);
const ci=(await getBill('credit detail',cred)).items[0];
await confirm('credit sale',cred,[sale(ci,B,5,200)]);await snapshot('credit');
const mix=await arrive('mixed arrival',[line(apple,10,100),line(pea,4,250)],date,{laaga_enabled:true});
const view=await getBill('mixed draft',mix);
const [x,y]=view.items;
const incoming=view.vehicle_incoming_items.find(z=>z.bill_item_id===x.id);
const editQty=q=>call('change qty '+q,'/bills/'+mix.id+'/incoming-items/'+incoming.id,{quantity:String(q)},'PATCH');
await editQty(11);await editQty(10);
await call('custom laaga','/bills/'+mix.id,{laaga_rate:'12'},'PATCH');
for(const [match,value] of [[/commission/i,100],[/^mazdoori$/i,50],[/munsh/i,20],[/^local kiraya$/i,30]]){
 const type=types.find(t=>match.test(t.name)&&t.direction==='payable_to_trader'&&t.is_active);
 if(type)await call('deduction '+type.name,'/bills/'+mix.id+'/deductions',{deduction_type_id:type.id,calc_method:'fixed',value:String(value)});
}
const sales=[sale(x,A,3,110),sale(x,B,2,90),sale(y,A,2,250)];
await confirm('oversell',mix,[sale(x,A,11,100)]);
await confirm('zero rate',mix,[sale(x,A,1,0)]);
await call('preview','/bills/'+mix.id+'/posting-preview',{sales});
await confirm('mixed sale',mix,sales);
await confirm('repeat confirm',mix,sales);
const detail=await getBill('confirmed detail',mix);
await call('print','/bills/'+mix.id+'/print');
await snapshot('mixed');

const statement=(key,p,range='')=>call(key,'/ledgers/purchasers/'+p.id+'/statement'+range);
const khata=(key,range='')=>call(key,'/traders/'+trader_id+'/ledger'+range);
await khata('trader before');
await statement('A before',A);await statement('B before',B);
const receipt=(key,slip,amount,token=slip)=>call(key,'/ledgers/purchasers/'+A.id+'/receipt',{receipt_date:date,slip_no:slip,amount,notes:'QA reference '+slip,idempotency_key:'qa-receipt-'+token});
await receipt('recovery 1','33','300');
await receipt('same recovery','33','300');
await snapshot('recovered old');
await receipt('recovery 2','34','130');
await statement('A after',A);await statement('B after',B);
const pay={amount:'400',reference:'UAT-P1',payment_date:date,idempotency_key:'uat-payment-001'};
const payment=await call('payment','/bills/'+mix.id+'/payments',pay);
await call('repeat payment','/bills/'+mix.id+'/payments',pay);
await call('overpayment','/bills/'+mix.id+'/payments',{...pay,amount:'50000',idempotency_key:'uat-payment-002'});
await snapshot('paid');await khata('trader after');await call('register after','/traders');await call('buyers after','/purchasers');
await call('vehicle filter','/reports/vehicle-expense-saafi'+range+'&vehicle_number=NONEXISTENT');
const six='?from='+prev(5)+'&to='+date;
await khata('six trader',six);await statement('six A',A,six);
await call('week','/reports/daily-sales?from='+prev(6)+'&to='+date);
await call('cash expense','/ledgers/expenses',{category_code:'mazdoori',entry_date:date,amount:'75',payment_method:'cash',paid_to:'QA labour'});
await snapshot('expense');
await call('bank expense','/ledgers/expenses',{category_code:'munshiana',entry_date:date,amount:'40',payment_method:'bank',paid_to:'QA bank'});
await snapshot('bank');
await call('trial','/reports/trial-balance');
await call('trader details','/traders/'+trader_id);
await call('purchaser info','/purchasers/'+A.id+'/details');
await call('buyer register recovery path','/purchasers/'+A.id+'/statement');
await call('dashboard buyer count','/purchasers?active=true&page=1&limit=1');
await call('trader six excluding today','/traders/'+trader_id+'/ledger?from='+prev(6)+'&to='+prev(1));
await call('buyer six excluding today','/purchasers/'+A.id+'/statement?from='+prev(6)+'&to='+prev(1));
if(process.env.UAT_UI==='yes'){console.log('UAT UI ready');return}
const ts=req('../frontend/node_modules/typescript');
const front=require('node:module').createRequire(path.resolve('../frontend/lib/bill-pdf.ts'));
require.extensions['.ts']=(m,file)=>m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:7}}).outputText,file);
const pdf=front('./bill-pdf.ts');
const doc=pdf.buildBillPdf(detail);output('sample-trader.pdf',Buffer.from(doc.output('arraybuffer')));
const content=doc.output();
record('pdf',{pages:doc.getNumberOfPages(),tokens:Object.fromEntries(['QA Tariq','T2','QA-701','Apples','Peas','10.000','4.000','100.00','250.00','2,000.00','Commission','Mazdoori','Local Kiraya','Munshiana','1,800.00','Laaga','Inayat','QA Buyer'].map(k=>[k,content.includes(k)])),message:pdf.billWhatsAppMessage(detail),recipient:pdf.whatsappNumber(detail.trader.phone)});

await call('edit posted','/bills/'+mix.id,{laaga_rate:'20'},'PATCH');
const pending=await arrive('inline product',[{create_product:true,product_code:'QA03',item_name:'Melons',unit:'nag',quantity:'4',rate:'50'}]);
await call('cancel','/bills/'+pending.id+'/cancel',{});
await confirm('cancelled confirm',pending);
await call('stock after','/stock/products/'+apple.id+'/ledger');
await call('void with payment','/bills/'+mix.id+'/void',{reason:'UAT paid bill'});
console.log('payment keys',Object.keys(payment));
const paymentId=payment.payment?.id||payment.id;
await call('reverse payment','/payments/'+paymentId+'/reverse',{reason:'QA reverse'});
await call('reverse again','/payments/'+paymentId+'/reverse',{reason:'QA replay'});
await snapshot('reversed');
await call('void credit','/bills/'+cred.id+'/void',{reason:'UAT return'});
await call('void again','/bills/'+cred.id+'/void',{reason:'UAT repeat'});
await snapshot('voided');await statement('B voided',B);
await receipt('same slip new key','34','130','repost');
await statement('A duplicate slip',A);
await call('void recovered sale','/bills/'+old.id+'/void',{reason:'QA previously recovered'});
await statement('A voided',A);
await snapshot('final');
await sql('reconstructed',"select id, purchaser_id, entry_date, closing_balance, sum(debit-credit) over(partition by purchaser_id order by entry_date,id) as expected from purchaser_ledger_entries order by purchaser_id,entry_date,id");
await call('manual vehicle cost','/ledgers/expenses',{category_code:'local_kiraaya',entry_date:date,amount:'45',payment_method:'cash',paid_to:'QA vehicle',vehicle_id:mix.vehicle_id});
await snapshot('linked');
const retry=await arrive('retry bill',[line(apple,1,99)],date,{laaga_enabled:true});
const same=await arrive('same request',[line(apple,1,99)],date,{laaga_enabled:true});
await confirm('retry confirm',retry);await confirm('same request confirm',same);
await snapshot('duplicate creation');
await statement('after duplicate B',B);
await call('before old sale stock','/stock/products/'+apple.id+'/ledger');
await call('bill filter absent','/bills?vehicle_number=NONEXISTENT');
await call('legacy expense rejected','/ledgers/expenses',{category_code:'bastoori',amount:'10',payment_method:'cash',entry_date:date});
await call('buyer receipt edit','/purchasers/'+A.id+'/receipt/1',{amount:'10'},'PATCH');
await call('payment edit','/payments/'+paymentId,{amount:'10'},'PATCH');
await call('buyer toggle','/purchasers/'+B.id+'/deactivate',{});
await call('buyer inactive receipt','/purchasers/'+B.id+'/receipt',{receipt_date:date,amount:'10'});
await call('buyer restore','/purchasers/'+B.id+'/reactivate',{});
const other=await arrive('different vehicle',[line(apple,2,100)],date,{vehicle:{vehicle_number:'QA-702',arrival_date:date,incoming_items:[line(apple,2,100)]}});
await confirm('other vehicle sale',other);
await call('vehicle filter real','/reports/vehicle-expense-saafi'+range+'&vehicle_number=QA-702');
await call('vehicle list real','/bills?vehicle_number=QA-702');
await call('backdated balance check','/purchasers/'+A.id+'/statement');
await sql('audit dates','select id::text, bill_date,vehicle_id::text,status from bills order by id');

await sql('imbalances','select entry_id,sum(debit-credit) as gap from journal_lines group by entry_id having sum(debit-credit)<>0');
await sql('audit','select entity_type,action,count(*) n,count(actor_id) actors from audit_log group by entity_type,action');
await sql('stock movements','select * from stock_ledger_entries order by id');
await sql('buyer movements','select * from purchaser_ledger_entries order by id');
server.close();await pg.close()
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;process.exit(1)});

