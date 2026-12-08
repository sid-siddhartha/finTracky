# Real-browser integration test (Playwright + Chromium). Run from project root: python3 tests/browser.test.py
import subprocess,time,datetime,json
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8771'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
res=[]
def chk(n,c,x=''): res.append((n,bool(c))); print(('PASS ' if c else 'FAIL ')+n+('' if c else '  '+str(x)))
today=datetime.date.today().isoformat()
try:
 with sync_playwright() as p:
  b=p.chromium.launch(); ctx=b.new_context(viewport={'width':420,'height':900}); pg=ctx.new_page(); errs=[]
  pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.goto('http://localhost:8771/index.html'); pg.wait_for_timeout(1200)
  chk('B1 loads, no JS errors',not errs,errs)
  pg.evaluate("showSetupFromWelcome()"); pg.fill('#newPin','4829'); pg.fill('#confirmPin','4829'); pg.evaluate("savePin()"); pg.wait_for_timeout(2500)
  chk('B2 PIN created / unlocked',pg.evaluate("!!STATE.cryptoKey"))
  pg.wait_for_timeout(1500); pg.evaluate("typeof closeObPrompt==='function' && closeObPrompt()"); pg.wait_for_timeout(400)
  pg.evaluate("""async()=>{await saveCreditCards([{id:'H',name:'HDFC',dueDay:5}]);const t='%s';
   await saveData([{id:'inc',date:t,amount:'20000',category:'Salary',payment:'Bank Transfer',type:'credit',account:'default'},
    {id:'mine',date:t,amount:'800',category:'Food',payment:'Cash',merchant:'Lunch',type:'debit',account:'default'},
    {id:'rent',date:'2026-01-01',amount:'8000',category:'Rent',payment:'Online',merchant:'Rent',type:'debit',account:'default',recurring:true,reminderDay:'5'}]);
   await saveBudgets({Food:2000});await saveGoals([{id:'g1',name:'Phone',target:20000,saved:0,dueDate:'',monthly:2000}]);
   await renderBalance();}"""%today); pg.wait_for_timeout(800)
  chips=pg.evaluate("[...document.querySelectorAll('#balNet ~ *, .pot-strip .pot-chip-label')].map(e=>e.textContent.trim()).filter(Boolean)")
  chk('B3 original Reimbursed + Daily Avg kept, 3 new chips added',all(x in chips for x in ['Reimbursed','Daily Avg','Committed','Spendable','Daily Limit']),chips)
  chk('B4 chips use existing pot-chip class (same size as siblings)',pg.evaluate("(()=>{const w=[...document.querySelectorAll('.pot-chip')].map(c=>c.getBoundingClientRect().height).filter(h=>h>0);return Math.max(...w)-Math.min(...w)<3})()"))
  vals=pg.evaluate("['balCommit','balSpend','balDaily'].map(i=>document.getElementById(i).textContent)")
  chk('B5 chips show committed 8,000 / spendable (20000-8000-2000-800=9,200)',any('8,000' in v for v in vals[:1]) and '9,200' in vals[1],vals)
  pg.evaluate("openSpendableDialog()"); pg.wait_for_timeout(600); t=pg.inner_text('#planInfoModal')
  chk('B6 Spendable dialog explains full calculation',all(s in t for s in ['Monthly income','Committed expenses','Savings allocation','Flexible spending','Remaining spendable','Days left','Daily limit']),t[:200])
  chk('B7 dialog uses existing modal classes',pg.evaluate("document.querySelector('#planInfoModal.modal-overlay.show .modal-box .modal-title')!==null"))
  pg.evaluate("closePlanModal();openCommittedDialog()"); pg.wait_for_timeout(500); t=pg.inner_text('#planInfoModal')
  chk('B8 Committed dialog: breakdown, pending, due day, manage button',all(s in t for s in ['Rent','pending','Due on the 5th','Manage in Ledger']))
  pg.evaluate("closePlanModal();openDailyDialog()"); pg.wait_for_timeout(500); t=pg.inner_text('#planInfoModal')
  chk('B9 Daily dialog shows remaining, days, formula','Remaining spendable' in t and 'Days left' in t and '÷' in t)
  pg.evaluate("closePlanModal()")
  # --- Group split paid by credit card, through the real entry form
  pg.evaluate("document.querySelector('#bottomNav [onclick*=\"entries\"]').click()"); pg.wait_for_timeout(500)
  pg.evaluate("setType('group')"); pg.fill('#amount','5000'); pg.fill('#merchant','Phone')
  pg.evaluate("""()=>{const s=document.getElementById('paymentSub');s.innerHTML='<option value="Credit Card">Credit Card</option>';s.value='Credit Card';
    const m=document.getElementById('payment'); if(![...m.options].some(o=>o.value==='Online')) m.innerHTML+='<option value="Online">Online</option>'; m.value='Online'; STATE.selectedCreditCardId='H';}""")
  pg.evaluate("addPerson(false)"); inp=pg.query_selector_all('#personRows .person-row input'); inp[0].fill('  Asha  '); inp[1].fill('3000')
  pg.evaluate("submitEntry()"); pg.wait_for_timeout(1000)
  ents=pg.evaluate("getAllData()"); g=[e for e in ents if e.get('isGroup')]
  chk('B10 split saved via existing form as ONE record linked to the card',len(g)==1 and g[0].get('creditCardId')=='H' and g[0]['persons'][0]['share']==3000,[e.get('id') for e in ents])
  chk('B11 card outstanding 5000 (full charge), my spend counts only 2000',pg.evaluate("getData().then(d=>_calcCreditCardOutstanding(d).H)")==5000 and pg.evaluate("getData().then(d=>PlanEngine.personalAmount(d.find(e=>e.isGroup)))")==2000)
  pg.evaluate("renderBalance()"); pg.wait_for_timeout(600)
  chk('B12 Spendable updates automatically (9,200 - 2,000 = 7,200)','7,200' in pg.evaluate("document.getElementById('balSpend').textContent"),pg.evaluate("document.getElementById('balSpend').textContent"))
  # people registry
  pg.evaluate("document.getElementById('bnavEntry').click()"); pg.wait_for_timeout(400)
  pg.evaluate("setType('group')"); pg.evaluate("addPerson(false)"); i2=pg.query_selector_all('#personRows .person-row input[type=text]')[-1]; i2.click(); i2.type('as'); pg.wait_for_timeout(500)
  chk('B13 earlier person suggested in existing autocomplete dropdown',pg.evaluate("[...document.querySelectorAll('#personRows .ac-item')].map(e=>e.textContent.trim())").count('Asha')==1)
  pg.evaluate("resetForm()")
  pg.evaluate("async()=>{const l=await getPeople();const a=await ensurePerson('ASHA ',l);const b=await ensurePerson('  asha',l);return [l.length,a.id===b.id]}")
  chk('B14 "ASHA " / " asha" resolve to the same person (no duplicate)',pg.evaluate("async()=>{const l=await getPeople();await ensurePerson('ASHA ',l);await ensurePerson('  asha',l);return l.length}")==1)
  # card dialog
  pg.evaluate("document.getElementById('bnavBalance').click()"); pg.wait_for_timeout(500)
  pg.evaluate("renderCreditCards()"); pg.wait_for_timeout(500); pg.click('#creditCardsPanel .card'); pg.wait_for_timeout(700); t=pg.inner_text('#planInfoModal')
  chk('B15 clicking the Credit Cards card opens the dialog',all(s in t for s in ['Total outstanding','My personal expenses','Purchases for other people','Already repaid','Still to recover','Due 5th','Asha','Recent card transactions','Repayment history','View transactions']),t[:150])
  chk('B16 dialog numbers: 5,000 outstanding, 3,000 to recover, 2,000 mine',all(s in t for s in ['5,000','3,000','2,000']))
  pg.evaluate("window.showPromptDialog=async()=>'1000'"); pg.evaluate("getPeople().then(l=>cardRepay(l[0].id))"); pg.wait_for_timeout(900); t=pg.inner_text('#planInfoModal')
  ov=pg.evaluate("getData().then(d=>PlanEngine.cardOverview(d))")
  chk('B17 repayment 1000: owes 2000, history shows it, not income',ov['recoverable']==2000 and len(ov['history'])==1 and pg.evaluate("getData().then(d=>d.filter(e=>e.type==='credit').length)")==1,ov['recoverable'])
  pg.evaluate("window.showPromptDialog=async()=>'Aisha'"); pg.evaluate("getPeople().then(l=>cardRename(l[0].id))"); pg.wait_for_timeout(700)
  chk('B18 rename keeps history linked (name changed on past split, same personId)',pg.evaluate("getAllData().then(d=>d.find(e=>e.isGroup).persons[0].name)")=='Aisha' and pg.evaluate("getPeople().then(l=>l.length)")==1)
  pg.evaluate("closePlanModal()")
  pg.evaluate("""()=>{const s=document.getElementById('paymentSub');s.value='Credit Card';STATE.selectedCreditCardId='H';setType('group');document.getElementById('amount').value='1000';document.getElementById('merchant').value='X';addPerson(false);const i=document.querySelectorAll('#personRows .person-row input');i[0].value='Raj';i[1].value='1500';}""")
  pg.evaluate("submitEntry()"); pg.wait_for_timeout(600)
  chk('B19 shares above the amount are rejected',pg.evaluate("getAllData().then(d=>d.filter(e=>e.isGroup).length)")==1)
  pg.evaluate("resetForm()")
  # ordinary group split still works (cash, no card)
  pg.evaluate("""()=>{const s=document.getElementById('paymentSub');s.innerHTML='<option value="Cash">Cash</option>';s.value='Cash';STATE.selectedCreditCardId=null;setType('group');document.getElementById('amount').value='600';document.getElementById('merchant').value='Dinner';addPerson(false);const i=document.querySelectorAll('#personRows .person-row input');i[0].value='Ben';i[1].value='300';}""")
  pg.evaluate("submitEntry()"); pg.wait_for_timeout(900)
  chk('B20 ordinary (non-card) Group Split still saves',pg.evaluate("getAllData().then(d=>d.filter(e=>e.isGroup&&!e.creditCardId).length)")==1)
  # legacy migration from earlier "shared" format
  pg.evaluate("""async()=>{const a=await getAllData();a.push({id:'leg',date:'%s',amount:'3000',category:'Shopping',type:'debit',creditCardId:'H',payment:'Credit Card',shared:{allocs:[{p:'q1',amt:3000}]}});await saveData(a);
    const p=await getPlan();p.people=[{id:'q1',name:'Meera'}];p.repayments=[{personId:'q1',amt:1000,date:'%s'}];await savePlan(p);_migrated=false;await planMetrics();}"""%(today,today))
  leg=pg.evaluate("getAllData().then(d=>d.find(e=>e.id==='leg'))")
  chk('B21 legacy shared entry migrated to Group Split with repayment kept, no data lost',leg.get('isGroup') and not leg.get('shared') and leg['persons'][0]['name']=='Meera' and leg['persons'][0]['partialReceived']==1000,leg)
  # backup / restore / old backups
  pl=pg.evaluate("_buildBackupPayload()"); chk('B22 backup includes people registry',len(pl.get('people') or [])>=2 and 'plan' in pl)
  pg.evaluate("async()=>{await savePeople([])}"); pg.evaluate("p=>_applyRestorePayload(p)",pl); pg.wait_for_timeout(800)
  chk('B23 restore brings people back',pg.evaluate("getPeople().then(l=>l.length)")>=2)
  old=dict(pl); old.pop('people'); old.pop('plan'); ok=True
  try: pg.evaluate("p=>_applyRestorePayload(p)",old); pg.wait_for_timeout(600)
  except Exception: ok=False
  chk('B24 old backup (no people/plan) restores',ok and pg.evaluate("getAllData().then(d=>d.length)")>=4)
  # refresh / lock / offline
  pg.evaluate("async()=>{await savePeople((await getPeople()).concat([{id:'zz',name:'Zed',key:'zed'}]))}"); pg.reload(); pg.wait_for_timeout(1500)
  chk('B25 refresh re-locks the app',pg.evaluate("!STATE.cryptoKey"))
  for d in '4829': pg.evaluate("pinKey('%s')"%d)
  pg.evaluate("attemptUnlock('4829')"); pg.wait_for_timeout(3000)
  chk('B26 PIN unlock works, people data decrypts',pg.evaluate("!!STATE.cryptoKey") and any(x['name']=='Zed' for x in pg.evaluate("getPeople()")))
  pg.wait_for_timeout(1500); ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(1500)
  chk('B27 offline reload works (service worker)',pg.evaluate("typeof updatePlanChips")=='function' and pg.evaluate("typeof PlanEngine")=='object')
  ctx.set_offline(False)
  for d in '4829': pg.evaluate("pinKey('%s')"%d)
  pg.evaluate("attemptUnlock('4829')"); pg.wait_for_timeout(3000)
  pg.evaluate("clearSilent()"); pg.wait_for_timeout(500)
  chk('B28 Clear All Data removes plan and people',pg.evaluate("IDB.get('fl_plan')")in(None,'') and pg.evaluate("IDB.get('fl_people')")in(None,''))
  b.close()
finally: srv.terminate()
bad=[n for n,c in res if not c]; print('\n%d/%d passed'%(len(res)-len(bad),len(res))); raise SystemExit(1 if bad else 0)
