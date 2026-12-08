# Browser tests: Budget/Savings sub-tabs in Stats, PIN removal / restore / change. Run from project root.
import subprocess,time,datetime
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8774'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
res=[]
def chk(n,c,x=''): res.append((n,bool(c))); print(('PASS ' if c else 'FAIL ')+n+('' if c else '  '+str(x)))
t=datetime.date.today().isoformat()
def unlock(pg,pin):
    pg.wait_for_timeout(1500)
    for d in pin: pg.evaluate("pinKey('%s')"%d)
    pg.evaluate("attemptUnlock('%s')"%pin); pg.wait_for_timeout(3000)
try:
 with sync_playwright() as p:
  b=p.chromium.launch(); ctx=b.new_context(viewport={'width':420,'height':900}); pg=ctx.new_page(); errs=[]
  pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.goto('http://localhost:8774/index.html'); pg.wait_for_timeout(1200)
  pg.evaluate("showSetupFromWelcome()"); pg.fill('#newPin','4829'); pg.fill('#confirmPin','4829'); pg.evaluate("savePin()"); pg.wait_for_timeout(2500)
  pg.evaluate("typeof closeObPrompt==='function' && closeObPrompt()")
  pg.evaluate("""async()=>{const t='%s';await saveData([{id:'i',date:t,amount:'20000',category:'Salary',payment:'Bank Transfer',type:'credit',account:'default'},{id:'f',date:t,amount:'500',category:'Food',payment:'Cash',type:'debit',account:'default',merchant:'Lunch'}]);
    await savePeople([{id:'p1',name:'Asha',key:'asha'}]); await savePlan({...await getPlan(),expectedIncome:20000}); await renderBalance();}"""%t)
  # ---- Budget + Savings sub-tabs
  pg.evaluate("document.getElementById('bnavStats').click()"); pg.wait_for_timeout(600)
  chk('S1 Stats shows Overview / Budget / Savings sub-tabs (existing sub-tab style)',pg.evaluate("[...document.querySelectorAll('#statsTab .sub-tab-btn')].map(b=>b.textContent.trim())")==['Overview','Budget','Savings'])
  chk('S2 original stats content still in Overview panel',pg.evaluate("!!document.querySelector('#statsOvPanel #statsGrid')") and pg.evaluate("getComputedStyle(document.getElementById('statsOvPanel')).display")!='none')
  pg.click('#subTabBudget'); pg.wait_for_timeout(500)
  n=pg.evaluate("document.querySelectorAll('#budgetCat option').length")
  chk('S3 Budget tab opens, categories listed',n>3 and pg.evaluate("getComputedStyle(document.getElementById('statsBudgetPanel')).display")=='block' and pg.evaluate("getComputedStyle(document.getElementById('statsOvPanel')).display")=='none',n)
  pg.select_option('#budgetCat','Food'); pg.fill('#budgetAmt','2000'); pg.click('#statsBudgetPanel .btn-inc'); pg.wait_for_timeout(800)
  txt=pg.inner_text('#budgetList')
  chk('S4 budget saved via UI and shows spent/remaining (Food 500 of 2000)','Food' in txt and ('500' in txt) and pg.evaluate("getBudgets().then(b=>b.Food)")==2000,txt[:160])
  pg.click('#subTabGoals'); pg.wait_for_timeout(400); pg.click('#statsGoalsPanel .btn-inc'); pg.wait_for_timeout(400)
  pg.fill('#goalName','Phone'); pg.fill('#goalTarget','20000'); pg.fill('#goalMonthly','2000'); pg.click('#goalModal .btn-inc'); pg.wait_for_timeout(800)
  g=[x for x in pg.evaluate("getGoals()") if x['name']=='Phone']
  chk('S5 savings goal created via the modal with planned monthly 2000',len(g)==1 and g[0]['monthly']==2000 and 'Phone' in pg.inner_text('#goalList'),g)
  pg.evaluate("document.getElementById('bnavBalance').click()"); pg.wait_for_timeout(1200)
  chk('S6 goal feeds Spendable: 20000-2000 savings-0 committed-500 spent = 17,500','17,500' in pg.evaluate("document.getElementById('balSpend').textContent"),pg.evaluate("document.getElementById('balSpend').textContent"))
  pg.evaluate("document.getElementById('bnavTransactions').click()"); pg.evaluate("switchSubTab('splits',document.getElementById('subTabSplits'))")
  chk('S7 ledger sub-tab switching no longer clears the Stats sub-tab highlight',pg.evaluate("document.querySelector('#statsTab .sub-tab-btn.active')!==null"))
  # ---- Change PIN keeps plan + people (previous bug)
  pg.evaluate("showSetup('change')"); pg.fill('#newPin','1357'); pg.fill('#confirmPin','1357'); pg.evaluate("savePin()"); pg.wait_for_timeout(3500)
  ok=pg.evaluate("getPlan().then(p=>p.expectedIncome)")==20000 and pg.evaluate("getPeople().then(l=>l.length)")==1 and pg.evaluate("getGoals().then(g=>g.some(x=>x.name=='Phone'))")==True
  chk('P1 Change PIN re-encrypts everything (data, goals, plan, people)',ok)
  pg.reload(); unlock(pg,'1357')
  chk('P2 after reload new PIN opens app and all data decrypts',pg.evaluate("!!STATE.cryptoKey") and pg.evaluate("getData().then(d=>d.length)")==2 and pg.evaluate("getPeople().then(l=>l.length)")==1)
  # ---- remove PIN
  pg.evaluate("window._sp=window.showPromptDialog;window.showPromptDialog=async()=>'0000'"); pg.evaluate("removePinLock()"); pg.wait_for_timeout(1500)
  chk('N1 wrong PIN: nothing changes',pg.evaluate("localStorage.getItem('fl_nopin')")is None and pg.evaluate("!!localStorage.getItem('fl_pin_salt')"))
  pg.evaluate("window.showPromptDialog=async()=>'1357'"); pg.evaluate("removePinLock()"); pg.wait_for_timeout(3000)
  chk('N2 PIN removed: flag set, PIN metadata gone',pg.evaluate("localStorage.getItem('fl_nopin')")=='1' and pg.evaluate("localStorage.getItem('fl_pin_salt')") is None)
  chk('N3 data still readable right after removal',pg.evaluate("getData().then(d=>d.length)")==2 and pg.evaluate("getPlan().then(p=>p.expectedIncome)")==20000)
  raw=pg.evaluate("IDB.get('fl_people')"); chk('N4 data is still stored encrypted at rest (not plain text)',isinstance(raw,dict) and 'iv' in raw and 'Asha' not in str(raw))
  pg.evaluate("document.getElementById('bnavProfile').click()"); 
  pg.reload(); pg.wait_for_timeout(3500)
  chk('N5 reload: opens with NO lock screen, NO PIN typed',pg.evaluate("!!STATE.cryptoKey") and pg.evaluate("document.getElementById('lockScreen').classList.contains('hidden')"))
  chk('N6 all data intact after reload without PIN',pg.evaluate("getData().then(d=>d.length)")==2 and pg.evaluate("getPeople().then(l=>l[0].name)")=='Asha' and pg.evaluate("getGoals().then(g=>g.some(x=>x.name=='Phone'))")==True)
  pg.evaluate("lockApp()"); pg.wait_for_timeout(500)
  chk('N7 lockApp (idle / lock button / tab switch) is a no-op while PIN is off',pg.evaluate("!!STATE.cryptoKey") and pg.evaluate("document.getElementById('lockScreen').classList.contains('hidden')"))
  chk('N8 Security tab card says PIN lock is off; PIN-only options hidden',pg.evaluate("document.getElementById('pinLockBtn').textContent")=='Turn PIN lock back on' and pg.evaluate("getComputedStyle(document.querySelector('[data-pinonly]')).display")=='none')
  pg.evaluate("renderBalance()"); pg.evaluate("saveData([...[]])") if False else None
  pg.wait_for_timeout(1500); ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(3500)
  chk('N9 offline reload also opens straight in',pg.evaluate("!!STATE.cryptoKey") and pg.evaluate("getData().then(d=>d.length)")==2)
  ctx.set_offline(False)
  # ---- turn PIN back on
  pg.evaluate("togglePinLock()"); pg.wait_for_timeout(400); pg.fill('#newPin','7351'); pg.fill('#confirmPin','7351'); pg.evaluate("savePin()"); pg.wait_for_timeout(3500)
  chk('N10 PIN lock back on: flags cleared, PIN metadata present',pg.evaluate("localStorage.getItem('fl_nopin')") is None and pg.evaluate("!!localStorage.getItem('fl_pin_salt')"))
  pg.reload(); pg.wait_for_timeout(2500)
  chk('N11 reload now shows lock again',pg.evaluate("!STATE.cryptoKey"))
  unlock(pg,'7351')
  chk('N12 new PIN unlocks and all data decrypts',pg.evaluate("!!STATE.cryptoKey") and pg.evaluate("getData().then(d=>d.length)")==2 and pg.evaluate("getPeople().then(l=>l.length)")==1)
  # ---- clear all while PIN off removes the flags (back to welcome)
  pg.evaluate("window.showPromptDialog=async()=>'7351'"); pg.evaluate("removePinLock()"); pg.wait_for_timeout(3000)
  pg.evaluate("clearSilent()"); pg.reload(); pg.wait_for_timeout(2500)
  chk('N13 Clear All Data in no-PIN mode returns to the welcome screen',pg.evaluate("localStorage.getItem('fl_nopin')") is None and pg.evaluate("!hasPinSet()"))
  chk('N14 no JS errors anywhere',not errs,errs)
  b.close()
finally: srv.terminate()
bad=[n for n,c in res if not c]; print('\n%d/%d passed'%(len(res)-len(bad),len(res))); raise SystemExit(1 if bad else 0)
