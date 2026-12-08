// js/budget.js — Monthly budgets with fuzzy category matching & auto-savings
'use strict';

// ── Fuzzy budget category matcher ───────────────────
// Maps expense category keywords → canonical budget categories
// Budget set as "Hotel" should catch "PG / Room Rent", "Hotel › PG Room" etc.
const BUDGET_ALIAS = {
  'Hotel':      ['Hotel','PG / Room Rent','PG Room','Room Rent','Hostel','Airbnb','Hotel Room','Stay','OYO','Treebo'],
  'Food':       ['Food','Restaurant','Cafe','Breakfast','Lunch','Dinner','Snacks','Coffee','Tea','Starbucks','Cafe Coffee Day','Costa Coffee','Third Wave Coffee','Blue Tokai'],
  'Fast Food':  ['Fast Food','KFC','McDonald\'s','Domino\'s','Pizza Hut','Burger King','Subway','Taco Bell','Wendy\'s'],
  'Food Delivery':['Food Delivery','Swiggy','Zomato','Blinkit','Zepto','Dunzo'],
  'Travel':     ['Travel','Bus','Train','Flight','Metro / Bus','Auto','Toll','Parking','Fuel'],
  'Taxi / Cab': ['Taxi / Cab','Taxi','Uber','Ola','Rapido','BluSmart','Namma Yatri','InDrive'],
  'Shopping':   ['Shopping','Clothes','Footwear','Electronics','Books','Accessories','H&M','Zara','Uniqlo','Nike','Adidas','Puma','Reebok','Woodland','Allen Solly','Van Heusen'],
  'Bills':      ['Bills','Electricity','Water','Gas','Internet','Mobile Recharge'],
  'Health':     ['Health','Medicine','Doctor Visit','Medical Test','Hospital','Gym / Fitness','Mental Health','Cult.fit','Gold\'s Gym','Anytime Fitness'],
  'Entertainment':['Entertainment','Movies','Events','Vacations','Sports','OTT Streaming','Concert','PVR','INOX','Cinepolis','MakeMyTrip','Goibibo','Yatra'],
  'Education':  ['Education','Books','Courses','Tuition','Stationery','Exam Fees','Udemy','Coursera','upGrad'],
  'Personal Care':['Personal Care','Haircut','Salon','Spa','Salon / Haircut','Body Care'],
  'Family':     ['Family','Parents','Kids','Spouse','Household','Pet'],
  'Insurance':  ['Insurance','Health','Life','Vehicle','Home'],
  'Loan EMI':   ['Loan EMI','Home Loan','Car Loan','Personal Loan','Education Loan'],
  'Subscriptions':['Subscriptions','Netflix','Hotstar','Prime Video','Spotify','YouTube Premium','JioCinema','Apple One','Apple Music','Audible','Google One'],
  'Vehicle':    ['Vehicle','Service','Repair','Spare Parts','Car Wash','RC / Registration','Vehicle Accessories'],
  'Pets':       ['Pets','Pet Food','Vet / Healthcare','Grooming','Pet Accessories','Pet Insurance','Boarding'],
  'Taxes':      ['Taxes','Income Tax','Property Tax','GST Payment','Professional Tax','TDS'],
  'Legal Fees': ['Legal Fees','Lawyer Fees','Notary','Court Fees','Documentation'],
  'Investments':['Investments','Mutual Fund SIP','Stocks Purchase','Fixed Deposit','Gold / Silver','Crypto Purchase','Bonds','Real Estate'],
};

// Build reverse lookup: alias → budget category
const _aliasMap = {};
Object.entries(BUDGET_ALIAS).forEach(([budgetCat, aliases]) => {
  aliases.forEach(a => {
    const key = a.toLowerCase();
    if (!_aliasMap[key]) _aliasMap[key] = budgetCat;
  });
});

function matchBudgetCat(expenseCat, budgetKeys) {
  // expenseCat may be "Food › Lunch", "PG / Room Rent", or a custom value like "Pet Food"
  const parts = expenseCat.split(' › ').map(s => s.trim());
  const keys  = budgetKeys instanceof Set ? budgetKeys : new Set(budgetKeys || []);

  // 1. If the user has set a budget on the EXACT category (most specific
  //    part first, e.g. "Cafe"), that always wins — respecting their exact
  //    intent instead of silently rolling it up into a broader alias bucket
  //    like "Food". Without this check, a budget set literally on "Cafe"
  //    could never receive spend, because every Cafe transaction would get
  //    normalized to the coarser "Food" bucket below.
  for (const part of parts) {
    if (keys.has(part)) return part;
  }

  // 2. Otherwise fall back to the broader alias grouping (e.g. a budget set
  //    on "Food" should still catch "Cafe", "Restaurant", etc.)
  for (const part of parts) {
    const key = part.toLowerCase();
    if (_aliasMap[key]) return _aliasMap[key];
  }

  // 3. No match at all — custom/unknown category; return the most specific
  //    part as-is so it only matches a budget set for exactly this name.
  return parts[parts.length - 1];
}

async function setBudget() {
  const cat = document.getElementById('budgetCat').value;
  const amt = Number(document.getElementById('budgetAmt').value);
  if (!cat || cat === 'NA') { showToast('Please select a category', 'error'); return; }
  if (!amt || amt <= 0) { showToast('Enter a valid amount', 'error'); return; }
  const b = await getBudgets(); b[cat] = amt; await saveBudgets(b);
  document.getElementById('budgetAmt').value = '';
  // Reset budget picker
  if (typeof _setBudgetCat === 'function') _setBudgetCat('NA');
  renderBudget();
  showToast('Budget set for ' + cat, 'success');
}

async function renderBudget() {
  const budgets = await getBudgets();
  const data    = await getData();
  const settings = await getBudgetSettings();
  const list    = document.getElementById('budgetList');
  if (!list) return; // Budget UI has been removed from this build; keep data-layer calls harmless.

  if (!Object.keys(budgets).length) {
    list.innerHTML = `<div class="empty-state"><i class="bi bi-speedometer2"></i><p>No budgets set yet</p></div>`;
    return;
  }

  const now  = new Date();
  const ym   = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const prev = new Date(now.getFullYear(), now.getMonth()-1, 1);
  const pym  = `${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,'0')}`;

  const spent = {}, spentPrev = {}, refunds = {}, refundsPrev = {};
  const budgetKeys = new Set(Object.keys(budgets));

  data.forEach(d => {
    const dp = new Date(d.date + 'T00:00:00'); if (isNaN(dp)) return;
    const dym = `${dp.getFullYear()}-${String(dp.getMonth()+1).padStart(2,'0')}`;
    const matchedCat = matchBudgetCat(d.category, budgetKeys);
    const amt = d.type === 'debit' && typeof PlanEngine !== 'undefined' ? PlanEngine.personalAmount(d) : Number(d.amount);

    if (d.type === 'debit') {
      if (dym === ym)  spent[matchedCat]     = (spent[matchedCat]     || 0) + amt;
      if (dym === pym) spentPrev[matchedCat] = (spentPrev[matchedCat] || 0) + amt;
    } else if (d.type === 'credit') {
      if (dym === ym)  refunds[matchedCat]     = (refunds[matchedCat]     || 0) + amt;
      if (dym === pym) refundsPrev[matchedCat] = (refundsPrev[matchedCat] || 0) + amt;
    }
  });

  // Auto-savings: for each budget, if under limit → potential savings
  let totalAutoSavings = 0;

  list.innerHTML = '';
  Object.entries(budgets).sort((a,b) => a[0].localeCompare(b[0])).forEach(([cat, limit]) => {
    const gross   = spent[cat]      || 0;
    const refund  = refunds[cat]    || 0;
    const s       = Math.max(gross - refund, 0);
    const prevGross  = spentPrev[cat]   || 0;
    const prevRefund = refundsPrev[cat] || 0;
    const prevNet    = Math.max(prevGross - prevRefund, 0);
    const cf         = prevNet > 0 ? Math.max(limit - prevNet, 0) : 0;

    const rollover    = !!settings[cat];
    const effLimit    = rollover ? limit + cf : limit;
    const pct     = Math.min((s / effLimit) * 100, 100);
    const cls     = pct >= 100 ? 'over' : pct >= 75 ? 'warn' : 'ok';
    const sc      = pct >= 100 ? 'var(--red)' : pct >= 75 ? 'var(--orange)' : 'var(--green)';
    const rem     = effLimit - s;

    // Auto-savings: remaining budget goes to savings (based on the limit the
    // user actually set, not the rolled-over effective limit, so rollover
    // headroom isn't double-counted as "savings")
    if (limit - s > 0) totalAutoSavings += (limit - s);

    const refundLine = refund > 0
      ? `<div style="font-size:10px;color:var(--teal);margin-top:2px;display:flex;align-items:center;gap:4px">
           <i class="bi bi-arrow-return-left"></i> Refund applied: -${fmt(refund)} (gross ${fmt(gross)})
         </div>`
      : '';

    const savingsLine = (limit - s) > 0 && pct < 100
      ? `<div style="font-size:10px;color:var(--accent);margin-top:2px;display:flex;align-items:center;gap:4px">
           <i class="bi bi-piggy-bank-fill"></i> Auto-savings: ${fmt(limit - s)} added to savings
         </div>`
      : '';

    const div = document.createElement('div');
    div.className = 'bgt-item';
    div.innerHTML = `
      <div class="bgt-top">
        <span class="bgt-cat">${cat}</span>
        <div style="display:flex;align-items:center;gap:9px">
          <span style="font-family:'DM Mono',monospace;font-size:11px">
            <b style="color:${sc}">${fmt(s)}</b> / ${fmt(effLimit)}
          </span>
          <button onclick="toggleBudgetRollover('${cat}')"
                  title="${rollover ? 'Rollover ON — tap to disable' : 'Tap to roll unused budget into next month'}"
                  style="background:none;border:none;color:${rollover ? 'var(--accent)' : 'var(--muted)'};cursor:pointer;font-size:13px">
            <i class="bi bi-arrow-repeat"></i>
          </button>
          <button onclick="deleteBudget('${cat}')"
                  style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:13px">
            <i class="bi bi-x"></i>
          </button>
        </div>
      </div>
      <div class="bgt-track"><div class="bgt-fill ${cls}" style="width:${pct}%"></div></div>
      <div class="bgt-pct" style="color:${sc}">
        ${pct.toFixed(0)}% used
        ${pct>=100?' — <b>Over budget!</b>':pct>=75?' — Almost there':' — '+fmt(rem)+' remaining'}
      </div>
      ${refundLine}
      ${savingsLine}
      ${rollover
        ? (cf > 0
            ? `<div class="carry"><i class="bi bi-arrow-repeat"></i> Rollover active — +${fmt(cf)} carried in from last month (limit ${fmt(limit)} → ${fmt(effLimit)})</div>`
            : `<div class="carry"><i class="bi bi-arrow-repeat"></i> Rollover on — nothing unused last month to carry in</div>`)
        : (cf > 0 ? `<div class="carry"><i class="bi bi-arrow-counterclockwise"></i> ${fmt(cf)} was unused last month — tap <i class="bi bi-arrow-repeat"></i> to roll it into this month</div>` : '')}`;
    list.appendChild(div);
  });

  // Push leftover into the permanent Budget Savings goal
  if (totalAutoSavings > 0 && typeof updateBudgetSavingsGoal === 'function') {
    updateBudgetSavingsGoal(totalAutoSavings);
  }

  // Show total auto-savings summary
  if (totalAutoSavings > 0) {
    const summaryDiv = document.createElement('div');
    summaryDiv.className = 'bgt-item';
    summaryDiv.style.cssText = 'border:1px solid rgba(240,192,64,.3);background:rgba(240,192,64,.05);margin-top:8px;cursor:pointer';
    summaryDiv.onclick = () => {
      switchTab('stats', document.getElementById('bnavStats'));
      setTimeout(() => switchStatsSub('goals', document.getElementById('subTabGoals')), 100);
    };
    summaryDiv.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:var(--accent)">
        <i class="bi bi-piggy-bank-fill" style="font-size:16px"></i>
        Budget Savings This Month: ${fmt(totalAutoSavings)}
      </div>
      <div style="font-size:10px;color:var(--muted);margin-top:4px">
        Added to your Budget Savings goal. Tap to view →
      </div>`;
    list.appendChild(summaryDiv);
  }
}

async function toggleBudgetRollover(cat) {
  const settings = await getBudgetSettings();
  settings[cat] = !settings[cat];
  await saveBudgetSettings(settings);
  renderBudget();
  showToast(settings[cat] ? 'Rollover enabled for ' + cat : 'Rollover disabled for ' + cat, 'success');
}

async function deleteBudget(cat) {
  const b = await getBudgets(); delete b[cat]; await saveBudgets(b);
  const settings = await getBudgetSettings();
  if (cat in settings) { delete settings[cat]; await saveBudgetSettings(settings); }
  renderBudget();
  showToast('Budget removed for ' + cat, 'success');
}
