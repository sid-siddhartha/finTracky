const E=require('../js/planengine.js');let f=0,n=0;
const ok=(name,c)=>{n++;if(!c){f++;console.log('FAIL',name)}else console.log('pass',name)};
const T=new Date(2026,10,10); // 10 Nov 2026
// --- credit card
let plan={ccTxns:[
 {id:'a',cardId:'H',date:'2026-11-02',amount:1500,category:'Shopping',allocs:E.allocate(1500,'single',[{p:'me'}])},
 {id:'b',cardId:'H',date:'2026-11-03',amount:3000,category:'Shopping',allocs:E.allocate(3000,'single',[{p:'A'}])},
 {id:'c',cardId:'H',date:'2026-11-04',amount:2000,category:'Shopping',allocs:E.allocate(2000,'single',[{p:'B'}])}],repayments:[]};
let s=E.ccSummary(plan,'H');
ok('CC1/2 liability 6500, personal 1500, recoverable 5000',s.liability===6500&&s.personal===1500&&s.recoverable===5000);
plan.repayments.push({personId:'A',amt:1000,date:'2026-11-05'});
s=E.ccSummary(plan,'H');ok('CC3 partial repay -> A owes 2000',s.byPerson.A.owed===2000&&s.byPerson.A.txns[0].status==='partial');
plan.repayments.push({personId:'A',amt:2000,date:'2026-11-06'});
s=E.ccSummary(plan,'H');ok('CC4 A fully settled',s.byPerson.A.owed===0&&s.byPerson.A.txns[0].status==='settled');
let al=E.allocate(6000,'custom',[{p:'A',v:2500},{p:'B',v:3500}]);ok('CC5 custom 6000',al[0].amt+al[1].amt===6000);
ok('equal split 100/3 sums',E.allocate(100,'equal',[{p:1},{p:2},{p:3}]).reduce((x,a)=>x+a.amt,0)===100);
ok('percent 33.33/66.67',E.allocate(1000,'percent',[{p:1,v:33.33},{p:2,v:66.67}]).reduce((x,a)=>x+a.amt,0)===1000);
let bad=false;try{E.allocate(100,'custom',[{p:1,v:40},{p:2,v:40}])}catch(e){bad=true};ok('invalid sum rejected',bad);
plan.ccTxns[1].refunds=[{amt:1000,date:'2026-11-08'}];plan.repayments=[];
s=E.ccSummary(plan,'H');ok('CC6 partial refund 1000 -> A owes 2000, liability 5500',s.byPerson.A.owed===2000&&s.liability===5500);
// bill payment is not an expense: engine has no bill-payment expense path
const m0=E.month({ccTxns:plan.ccTxns},[],'2026-11',T);ok('CC7 only personal 1500 counts as spend',m0.spent===1500);
// --- allocation
const ent=(type,amount,category,date='2026-11-01')=>({type,amount,category,date});
let p2={expectedIncome:0,commitments:[{id:'r',name:'Rent',amount:8000,category:'Rent',freq:'monthly',start:'2026-01'},{id:'o',name:'Other',amount:7000,category:'Fixed',freq:'monthly',start:'2026-01'}]};
let m=E.month(p2,[ent('credit',20000,'Salary')],'2026-11',T);ok('DA1 20000-15000=5000',m.available===5000);
p2.commitments[0].amount=9000;m=E.month(p2,[ent('credit',20000,'Salary')],'2026-11',T);ok('DA2 rent+1000 -> 4000',m.available===4000);
p2.paid={'2026-11':{r:true}};m=E.month(p2,[ent('credit',20000,'Salary')],'2026-11',T);ok('DA3 paid not subtracted twice',m.available===4000&&m.committedPaid===9000);
m=E.month(p2,[ent('credit',20000,'Salary'),ent('credit',3000,'Bonus')],'2026-11',T);ok('DA4 new income -> 7000',m.available===7000);
p2.commitments[1].active=false;m=E.month(p2,[ent('credit',20000,'Salary')],'2026-11',T);ok('DA5 paused -> 11000',m.available===11000);
m=E.month(p2,[ent('credit',20000,'Salary'),ent('debit',700,'Food')],'2026-11',T);ok('DA6 unexpected expense -> remaining 10300',m.remaining===10300);
m=E.month({...p2,repayments:[{personId:'A',amt:1000}]},[ent('credit',20000,'Salary')],'2026-11',T);ok('DA7 repayment not income',m.income===20000);
m=E.month({commitments:[{id:'x',amount:5000,category:'R',freq:'monthly',start:'2026-01'}]},[ent('credit',2000,'S')],'2026-11',T);ok('shortfall shown',m.shortfall===3000&&m.available===-3000);
m=E.month(p2,[ent('credit',20000,'S'),ent('debit',500,'Transfer to savings')],'2026-11',T);ok('transfer ignored',m.spent===0);
m=E.month({savings:2000,commitments:[]},[ent('credit',10000,'S')],'2026-11',T);ok('savings reduces available, not spent',m.available===8000&&m.spent===0);
m=E.month({commitments:[]},[ent('credit',3000,'S')],'2026-11',T);ok('daily limit 3000/21 days',m.daysLeft===21&&m.dailyLimit===142.85);
ok('leap Feb 2028 weekly count',E.occurrences({freq:'weekly',dow:2,start:'2028-01'},'2028-02')===5&&E.occurrences({freq:'weekly',dow:1,start:'2028-01'},'2028-02')===4);
ok('quarterly',E.occurrences({freq:'quarterly',start:'2026-01'},'2026-04')===1&&E.occurrences({freq:'quarterly',start:'2026-01'},'2026-05')===0);
// override only affects one month
p2.overrides={'2026-11':{r:9500}};ok('override this month only',E.month(p2,[],'2026-11',T).items[0].amount===9500&&E.month(p2,[],'2026-12',T).items[0].amount===9000);
console.log(`\n${n-f}/${n} passed`);process.exit(f?1:0);
