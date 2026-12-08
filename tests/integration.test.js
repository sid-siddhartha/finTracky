const E=require('../js/planengine.js');let f=0,n=0;const ok=(k,c)=>{n++;if(!c){f++;console.log('FAIL',k)}else console.log('pass',k)};
const T=new Date(2026,10,10),ym='2026-11';
const me=(id,amt,cat,extra={})=>({id,type:'debit',amount:String(amt),category:cat,date:'2026-11-03',...extra});
const inc=a=>({id:'i',type:'credit',amount:String(a),category:'Salary',date:'2026-11-01'});
const alloc=(a,m,p)=>({allocs:E.allocate(a,m,p)});
// existing entries + shared
let ents=[inc(20000),me('p1',1500,'Shopping',{creditCardId:'H'}),
 me('f1',3000,'Shopping',{creditCardId:'H',shared:alloc(3000,'single',[{p:'A'}])})];
const ctx={budgets:{Shopping:2000},match:c=>c,goals:[]};
let s=E.ccSummary({},null,ents),m=E.month({},ents,ym,T,ctx);
ok('IT1 card outstanding = 4500 (liability includes friend share)',E.cardOutstanding(ents).H===4500);
ok('IT2 personal 1500, friend 3000 recoverable, friend share not my expense',s.personal===1500&&s.recoverable===3000&&m.spent===1500);
ok('IT3 shopping budget only counts my 1500 -> remaining 500',m.budgets[0].spent===1500&&m.budgets[0].remaining===500);
ents.push(me('b1',4500,'Credit Card Payment',{creditCardPaymentFor:'H'}));
m=E.month({},ents,ym,T,ctx);ok('IT4 bill payment: outstanding 0, no new expense',E.cardOutstanding(ents).H===0&&m.spent===1500);
const pl={repayments:[{personId:'A',amt:1000,date:'2026-11-05'}]};
s=E.ccSummary(pl,null,ents);m=E.month(pl,ents,ym,T,ctx);ok('IT5 repayment: owes 2000, income unchanged',s.byPerson.A.owed===2000&&m.income===20000);
// refund on existing entry reduces outstanding and share
ents[2].refunds=[{amt:1000,date:'2026-11-08'}];
ok('IT6 refund lowers outstanding by 1000 & friend share to 2000',E.cardOutstanding(ents.slice(0,3)).H===3500&&E.ccSummary({},null,ents).recoverable===2000);
ok('IT7 legacy entries without shared stay 100% mine',E.personalAmount(me('x',99,'Food',{creditCardId:'H'}))===99);
ok('IT8 non-card expense unchanged',E.personalAmount(me('y',50,'Food'))===50);
// plan + budget (spec example)
const base=[inc(20000)],pp={commitments:[{id:'r',amount:15000,category:'Rent',freq:'monthly',start:'2026-01'}]};
const g=[{id:'g1',name:'Phone',target:20000,saved:0,monthly:2000,contribs:[]}];
m=E.month(pp,base,ym,T,{goals:g,budgets:{Food:2000},match:c=>c});
ok('PB1 20000-15000-2000 = 3000 flexible; food budget 2000 not an expense',m.available===3000&&m.spent===0&&m.budgets[0].remaining===2000);
m=E.month(pp,base.concat(me('fd',500,'Food')),ym,T,{goals:g,budgets:{Food:2000},match:c=>c});
ok('PB2 spend 500 food -> food 1500 left, flexible 2500 left, spend +500 once',m.budgets[0].remaining===1500&&m.remaining===2500&&m.spent===500);
m=E.month(pp,base.concat(me('c',800,'Food',{creditCardId:'H',shared:alloc(800,'single',[{p:'A'}])})),ym,T,{goals:g,budgets:{Food:2000},match:c=>c});
ok('PB3 friend food purchase does not consume my food budget',m.budgets[0].spent===0&&m.remaining===3000);
// savings
g[0].saved=2000;g[0].contribs=[{amt:2000,date:'2026-11-04'}];
m=E.month(pp,base,ym,T,{goals:g});ok('SV1 10% progress; contribution is not spend and not subtracted twice',g[0].saved/g[0].target===0.1&&m.spent===0&&m.available===3000&&m.savingsActual===2000);
g[0].saved=1500;g[0].contribs.push({amt:-500,date:'2026-11-09'});
m=E.month(pp,base,ym,T,{goals:g});ok('SV2 withdraw 500 -> actual 1500, plan unchanged',m.savingsActual===1500&&m.savings===2000);
g[0].monthly=3000;m=E.month(pp,base,ym,T,{goals:g});ok('SV3 changing plan updates available (2000)',m.available===2000);
g[0].saved=20000;m=E.month(pp,base,ym,T,{goals:g});ok('SV4 completed goal stops reserving',m.available===5000);
console.log(`\n${n-f}/${n} passed`);process.exit(f?1:0);
