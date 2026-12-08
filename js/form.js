// js/form.js — Form helpers, picker engine, merchant visibility
'use strict';

// ── Categories that need a merchant name ──────────────
const MERCHANT_NEEDED_CATS = new Set([
  'Food','Restaurant','Fast Food','Cafe','Groceries','Drinks',
  'Shopping','Clothes','Electronics','Accessories','Home & Furniture','Footwear',
  'Online Shopping','Fashion Brands','Pharmacy','Quick Commerce',
  'Health','Medicine','Doctor Visit','Gym / Fitness','Mental Health',
  'Entertainment','Movies','Events','Vacations','Sports',
  'Education','Books','Courses','Stationery',
  'Family','Kids','Parents','Gifts','Donations',
  'Office Expenses','Business','Personal Care','Salon / Haircut','Body Care',
  'Vehicle','Pets','Rent','Legal Fees',
]);

// Sub-cats that ARE the merchant — hide the text field
const MERCHANT_SKIP_SUBS = new Set([
  // Food delivery & quick commerce
  'Swiggy','Zomato','Blinkit','Zepto','Instamart','Instamart (Swiggy)','BigBasket Now',
  'Dunzo','Dunzo Daily','Magicpin','EatSure','JioMart','DMart Ready','Flipkart Minutes',
  // Online shopping
  'Amazon','Flipkart','Meesho','Myntra','Ajio','Nykaa','Snapdeal','Tata Cliq',
  'Reliance Digital','Croma','Nykaa Fashion','Urbanic',
  // Pharmacy
  'Apollo Pharmacy','MedPlus','1mg','PharmEasy','Netmeds',
  // Transport
  'Uber','Ola','Rapido','BluSmart','Namma Yatri','InDrive','Ola Auto','Uber Auto',
  'IRCTC',
  // OTT & subscriptions
  'Netflix','Hotstar','Prime Video','Spotify','YouTube Premium','JioCinema','Apple One',
  'Apple Music','Audible','Google One','LinkedIn','Zee5','SonyLIV',
  'Unacademy','Byju\'s','WhiteHat Jr','Headspace','Calm',
  // Transport
  'Bus','Train','Flight','Metro / Bus','Auto',
  // Stay
  'PG Room','Hotel Room','Hotel / Stay','Hostel','Airbnb','OYO','Treebo','Zostel',
  // Bills
  'Electricity','Water','Gas / LPG','Internet','Mobile Recharge',
  // Fast food chains
  'KFC','McDonald\'s','Domino\'s','Pizza Hut','Burger King','Subway','Taco Bell','Wendy\'s',
  'Wow! Momo','Haldiram\'s','Jumboking',
  // Cafe chains
  'Starbucks','Cafe Coffee Day','Costa Coffee','Third Wave Coffee','Blue Tokai','Chai Point','Barista',
  // Fashion brands
  'H&M','Zara','Uniqlo','Levi\'s','Nike','Adidas','Puma','Reebok','Bata','Liberty','Campus',
  'Woodland','Allen Solly','Van Heusen','U.S. Polo Assn.','Arrow','Peter England','Raymond',
  'Manyavar','FabIndia','W','BIBA',
  // Gyms
  'Cult.fit','Gold\'s Gym','Anytime Fitness',
  // Cinemas
  'PVR','INOX','Cinepolis','PVRINOX','BookMyShow',
  // Travel booking
  'MakeMyTrip','Goibibo','Yatra','Cleartrip',
  // Courses
  'Udemy','Coursera','upGrad',
  // Fuel brands
  'HP Petrol Pump','Indian Oil','Bharat Petroleum',
]);

// Income sub-cats that need "Received From"
const INC_NEEDS_MERCHANT = new Set([
  'Freelance','Consulting','Business Income','Service Income','Professional Fee Received','Contract Payment',
  'Gift Received','Refund','Reimbursement','Rental Income','Dividends',
  'Loan Received','Asset Sale','Vehicle Sale','Property Sale','Old Items Sold','Royalty Income',
  'Damage Compensation','Advance Returned',
]);

// ── Merchant visibility ───────────────────────────────
function updateMerchantVisibility() {
  const type        = STATE.entryType;
  const merchantWrap = document.getElementById('merchantWrap');
  if (!merchantWrap) return;

  if (type === 'group') { merchantWrap.style.display = 'block'; return; }

  if (type === 'income') {
    const sub = document.getElementById('incomeSubCategory').value;
    merchantWrap.style.display = (sub && sub !== 'NA' && INC_NEEDS_MERCHANT.has(sub)) ? 'block' : 'none';
    return;
  }

  // Expense
  const cat = document.getElementById('category').value;
  if (!cat || cat === 'NA') { merchantWrap.style.display = 'none'; return; }
  const sub = document.getElementById('subcategory').value;

  if (sub && sub !== 'NA' && MERCHANT_SKIP_SUBS.has(sub)) {
    merchantWrap.style.display = 'none';
  } else if (MERCHANT_NEEDED_CATS.has(cat)) {
    merchantWrap.style.display = 'block';
  } else {
    merchantWrap.style.display = (sub && sub !== 'NA' && !MERCHANT_SKIP_SUBS.has(sub)) ? 'block' : 'none';
  }
}

// ── Category read helpers ─────────────────────────────
function getExpCat() {
  const catEl = _el('category');
  const cat   = catEl ? catEl.value : 'NA';
  if (!cat || cat === 'NA') return 'Expense';
  if (cat === 'Other') { const oi = _el('otherInput'); return (oi && oi.value.trim()) || 'Other'; }
  const subEl = _el('subcategory');
  const sub   = subEl ? subEl.value : 'NA';
  if (!sub || sub === 'NA') return cat;
  const sub2El = _el('subcategory2');
  const sub2   = sub2El ? sub2El.value : 'NA';
  return (sub2 && sub2 !== 'NA') ? `${cat} › ${sub} › ${sub2}` : `${cat} › ${sub}`;
}

function getIncCat() {
  const typeEl = _el('incomeType');
  const type   = typeEl ? typeEl.value : 'NA';
  if (!type || type === 'NA') return 'Income';
  const subEl = _el('incomeSubCategory');
  const sub   = subEl ? subEl.value : 'NA';
  return (sub && sub !== 'NA') ? `${type} › ${sub}` : type;
}

function getPay() {
  const payEl = _el('payment');
  const pay   = payEl ? payEl.value : 'NA';
  if (!pay || pay === 'NA') return 'NA';
  const subEl = _el('paymentSub');
  const sub   = subEl ? subEl.value : 'NA';
  return (sub && sub !== 'NA') ? `${pay} › ${sub}` : pay;
}

// ── Quick amounts ─────────────────────────────────────
function setAmt(v) { document.getElementById('amount').value = v; onAmt(); }

function onAmt() {
  const v = parseFloat(document.getElementById('amount').value) || 0;
  document.querySelectorAll('.q-chip').forEach(c => c.classList.toggle('on', Number(c.textContent.replace(/[^0-9]/g,'')) === v));
  // If split rows exist, re-run auto-split to keep shares in sync
  if (document.getElementById('personRows')?.children.length > 0) updateGrpSummary();
}

// ── Merchant autocomplete ─────────────────────────────
function onMerchant() {
  const q   = document.getElementById('merchant').value.trim().toLowerCase();
  const drop = document.getElementById('acDrop');
  drop.innerHTML = '';
  if (!q || q.length < 1) { drop.style.display='none'; return; }
  const matches = (STATE.merchantCache||[]).filter(m => m.toLowerCase().includes(q)).slice(0,6);
  if (!matches.length) { drop.style.display='none'; return; }
  matches.forEach(m => {
    const d = document.createElement('div');
    d.className = 'ac-item'; d.textContent = m;
    d.onclick = () => { document.getElementById('merchant').value = m; drop.style.display='none'; };
    drop.appendChild(d);
  });
  drop.style.display = 'block';
}

document.addEventListener('click', e => {
  if (!e.target.closest('.ac-wrap')) {
    const d = document.getElementById('acDrop');
    if (d) d.style.display = 'none';
  }
});

// ── Recurring toggle ──────────────────────────────────
function toggleRec() {
  STATE.isRec = !STATE.isRec;
  const rtb  = document.getElementById('recToggle');
  const lbl  = document.getElementById('recLabel');
  const box  = document.getElementById('recExpandBox');
  if (rtb) rtb.classList.toggle('on', STATE.isRec);
  if (lbl) { lbl.textContent = STATE.isRec ? 'On' : 'Off'; lbl.style.color = STATE.isRec ? 'var(--purple)' : 'var(--muted)'; }
  if (box) box.style.display = STATE.isRec ? 'block' : 'none';
  // Default to monthly when first enabled
  if (STATE.isRec) { STATE.recFreq = STATE.recFreq || 'monthly'; setRecFreq(STATE.recFreq); }
  syncExtrasDots();
}

function setRecFreq(freq) {
  STATE.recFreq = freq;
  ['daily','monthly','yearly'].forEach(f => {
    const b = document.getElementById('recFreq' + f.charAt(0).toUpperCase() + f.slice(1));
    if (b) b.classList.toggle('active', f === freq);
  });
  const dayRow = document.getElementById('recMonthlyDay');
  if (dayRow) dayRow.style.display = freq === 'monthly' ? 'block' : 'none';
}

function setRecEnd(type) {
  ['forever','count','date'].forEach(t => {
    const b = document.getElementById('recEnd' + t.charAt(0).toUpperCase() + t.slice(1));
    if (b) b.classList.toggle('active', t === type);
  });
  const countBox = document.getElementById('recEndCountBox');
  const dateBox  = document.getElementById('recEndDateBox');
  if (countBox) countBox.style.display = type === 'count' ? 'block' : 'none';
  if (dateBox)  dateBox.style.display  = type === 'date'  ? 'block' : 'none';
  STATE.recEndType = type;
}

// ── Note char count ───────────────────────────────────
function onNote() {
  const n = document.getElementById('note').value.length;
  const el = document.getElementById('noteCount'); if (el) el.textContent = n + '/120';
}

// ── Reset form ────────────────────────────────────────
function _el(id) { return document.getElementById(id); }

// ── Extras chip row (Note / Tags / Receipt / Recurring) ──
// Each panel is independent — tapping a chip only shows/hides its own
// section, others stay as they were, so more than one can be open at once.
function toggleExtraSection(name) {
  const panelId = 'panel' + name.charAt(0).toUpperCase() + name.slice(1);
  const chipId  = 'chip'  + name.charAt(0).toUpperCase() + name.slice(1);
  const panel = document.getElementById(panelId);
  const chip  = document.getElementById(chipId);
  if (!panel) return;
  const willOpen = panel.style.display === 'none';
  panel.style.display = willOpen ? '' : 'none';
  if (chip) chip.classList.toggle('open', willOpen);
}

// Small filled-dot indicator on each chip so collapsed sections still show
// at a glance whether they have something in them.
function syncExtrasDots() {
  const note = document.getElementById('note');
  const tags = document.getElementById('entryLabels');
  const dotNote = document.getElementById('dotNote');
  const dotTags = document.getElementById('dotTags');
  if (dotNote) dotNote.classList.toggle('show', !!(note && note.value.trim()));
  if (dotTags) dotTags.classList.toggle('show', !!(tags && tags.value.trim()));
  const dotReceipt = document.getElementById('dotReceipt');
  if (dotReceipt) dotReceipt.classList.toggle('show', !!(typeof STATE !== 'undefined' && STATE.pendingReceipt));
  const dotRec = document.getElementById('dotRecurring');
  const recToggle = document.getElementById('recToggle');
  if (dotRec) dotRec.classList.toggle('show', !!(recToggle && recToggle.classList.contains('on')));
}

function resetForm() {
  ['amount','merchant','note','otherInput','entryLabels'].forEach(id => { const e = _el(id); if(e) e.value = ''; });
  const dateEl = _el('entryDate'); if(dateEl) dateEl.value = new Date().toISOString().slice(0,10);
  ['otherBox','reminderBox'].forEach(id => { const e = _el(id); if(e) e.style.display = 'none'; });
  if (typeof resetReceiptField === 'function') resetReceiptField();
  STATE.selectedCreditCardId = null;
  const ccWrap = _el('creditCardBadgeWrap'); if (ccWrap) ccWrap.style.display = 'none';

  // Collapse all extras panels back to their default (closed) state
  ['panelNote','panelTags','panelReceipt','panelRecurring'].forEach(id => {
    const e = _el(id); if (e) e.style.display = 'none';
  });
  ['chipNote','chipTags','chipReceipt','chipRecurring'].forEach(id => {
    const e = _el(id); if (e) e.classList.remove('open');
  });
  if (typeof syncExtrasDots === 'function') syncExtrasDots();

  // Reset pickers
  resetPickers();

  // Clear hidden selects safely
  ['category','subcategory','subcategory2','incomeType','incomeSubCategory','payment','paymentSub'].forEach(id => {
    const el = _el(id);
    if (!el) return;
    el.innerHTML = '';
    const o = document.createElement('option'); o.value='NA'; o.text='NA';
    el.appendChild(o); el.value='NA';
  });

  // Reset recurring — always default to Off
  if (STATE.isRec) {
    STATE.isRec = false;
    const rtb = _el('recToggle'); if (rtb) rtb.classList.remove('on');
    const lbl = _el('recLabel'); if (lbl) { lbl.textContent = 'Off'; lbl.style.color = 'var(--muted)'; }
    const box = _el('recExpandBox'); if (box) box.style.display = 'none';
  }
  STATE.recFreq   = 'monthly';
  STATE.recEndType = 'forever';
  const rd = _el('reminderDay');    if (rd) rd.value = '';
  const rc = _el('recCount');       if (rc) rc.value = '';
  const re = _el('recEndDateVal');  if (re) re.value = '';
  // Reset freq buttons to monthly default
  ['daily','monthly','yearly'].forEach(f => {
    const b = _el('recFreq' + f.charAt(0).toUpperCase() + f.slice(1));
    if (b) b.classList.toggle('active', f === 'monthly');
  });
  setRecEnd('forever');
  document.querySelectorAll('.q-chip').forEach(c => c.classList.remove('on'));
  const pr = _el('personRows'); if(pr) pr.innerHTML = '';
  const gs = _el('grpSum'); if(gs) gs.style.display = 'none';
  setType('expense');
}

function cancelEdit() {
  STATE.editIndex = null;
  document.getElementById('editBanner').classList.remove('show');
  resetForm();
}

// ══════════════════════════════════════════════════════
// PICKER BOTTOM-SHEET ENGINE
// ══════════════════════════════════════════════════════

// ── Data (mirrors state.js) ───────────────────────────
const CAT_GROUPS = [
  { label:'Food & Dining',    items:['Food','Restaurant','Fast Food','Cafe','Food Delivery','Drinks'] },
  { label:'Groceries',        items:['Groceries','Quick Commerce'] },
  { label:'Transport',        items:['Travel','Taxi / Cab','Fuel','Parking','Toll','Vehicle'] },
  { label:'Shopping',         items:['Shopping','Online Shopping','Fashion Brands','Clothes','Footwear','Electronics','Accessories','Home & Furniture'] },
  { label:'Bills & Finance',  items:['Bills','Rent','Loan EMI','Insurance','Subscriptions','Bank Charges','Taxes','Legal Fees','Investments'] },
  { label:'Health',           items:['Health','Medicine','Doctor Visit','Pharmacy','Gym / Fitness','Mental Health'] },
  { label:'Leisure',          items:['Entertainment','Movies','Events','Vacations','Sports'] },
  { label:'Growth',           items:['Education','Books','Courses','Stationery'] },
  { label:'Personal',         items:['Personal Care','Body Care','Salon / Haircut'] },
  { label:'Family',           items:['Family','Kids','Parents','Gifts','Donations','Pets'] },
  { label:'Stay',             items:['Hotel','PG / Room Rent'] },
  { label:'Work',             items:['Office Expenses','Business'] },
  { label:'Other',            items:['Other (Custom)'] },
];

const INC_GROUPS = [
  { label:'Employment',    items:['Salary','Bonus','Overtime','Arrears','Incentive','Performance Pay','Commission','Gratuity','Leave Encashment','Medical Allowance','HRA','Travel Allowance','Joining Bonus','Severance Pay'] },
  { label:'Self-Employed', items:['Freelance','Consulting','Business Income','Project Payment','Retainer','Stipend','Service Income','Professional Fee Received','Contract Payment'] },
  { label:'Investments',   items:['Interest Income','FD Interest','RD Interest','Savings Account Interest','Dividends','Capital Gains','Rental Income','Mutual Fund Returns','Stock Sale','Crypto','Royalty Income','Bond Interest','PF Withdrawal','Insurance Maturity','PPF Maturity','NPS Withdrawal','ELSS Returns','Gold Returns'] },
  { label:'Side Income',   items:['Tuition / Teaching','Content Creation','Referral Bonus','Cashback','Rewards','Survey Income','Affiliate Income','Reselling','Social Media Income','Part-Time Work'] },
  { label:'Transfers',     items:['Transfer In','Received from Family','Received from Friend','Pocket Money','Spouse Transfer'] },
  { label:'Loans & Sale',  items:['Loan Received','Asset Sale','Vehicle Sale','Property Sale','Old Items Sold'] },
  { label:'Other',         items:['Gift Received','Refund','Reimbursement','Pension','Scholarship','Bursary','Insurance Claim','Lottery','Tax Refund','Advance Returned','Damage Compensation','Other Income'] },
];

const PAY_GROUPS = [
  { label:'Digital',    items:['UPI','Wallet','Bank App','Bank Transfer'] },
  { label:'Physical',   items:['Cash','Card','Cheque'] },
  { label:'Auto',       items:['Auto Debit'] },
  { label:'Other',      items:['Other (Custom)'] },
];

// PAY_SUB_MAP is in state.js — used directly

// ── State ─────────────────────────────────────────────
// ── CUSTOM DATE PICKER (replaces native OS calendar popup) ──
let _dpTargetId = null;
let _dpViewYear  = null;
let _dpViewMonth = null; // 0-indexed

function openDatePicker(inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  _dpTargetId = inputId;

  const cur = input.value ? new Date(input.value + 'T00:00:00') : new Date();
  _dpViewYear  = cur.getFullYear();
  _dpViewMonth = cur.getMonth();

  _activePicker = 'date';
  document.getElementById('pickerSheetTitle').textContent = 'Select Date';
  _renderDatePickerBody();

  const overlay = document.getElementById('pickerOverlay');
  overlay.classList.add('show');
}

function _dpNavMonth(delta) {
  _dpViewMonth += delta;
  if (_dpViewMonth < 0)  { _dpViewMonth = 11; _dpViewYear--; }
  if (_dpViewMonth > 11) { _dpViewMonth = 0;  _dpViewYear++; }
  _renderDatePickerBody();
}

function _dpPick(iso) {
  const input = document.getElementById(_dpTargetId);
  if (!input) return;
  input.value = iso;
  input.dispatchEvent(new Event('input',  { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  closePicker();
}

function _renderDatePickerBody() {
  const body  = document.getElementById('pickerSheetBody');
  const input = document.getElementById(_dpTargetId);
  const selectedIso = input?.value || '';
  const minIso = input?.min || '';
  const maxIso = input?.max || '';
  const todayIso = new Date().toISOString().slice(0, 10);

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const firstOfMonth = new Date(_dpViewYear, _dpViewMonth, 1);
  const startDow = firstOfMonth.getDay(); // 0=Sun
  const daysInMonth = new Date(_dpViewYear, _dpViewMonth + 1, 0).getDate();

  let cells = '';
  for (let i = 0; i < startDow; i++) cells += `<div class="dp-day dp-empty"></div>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${_dpViewYear}-${String(_dpViewMonth+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const disabled = (minIso && iso < minIso) || (maxIso && iso > maxIso);
    const cls = ['dp-day'];
    if (disabled)          cls.push('dp-disabled');
    if (iso === selectedIso) cls.push('dp-selected');
    else if (iso === todayIso) cls.push('dp-today');
    cells += `<div class="${cls.join(' ')}" ${disabled ? '' : `onclick="_dpPick('${iso}')"`}>${day}</div>`;
  }

  body.style.display = 'block';
  body.innerHTML = `
    <div class="dp-header">
      <button class="dp-nav-btn" onclick="_dpNavMonth(-1)"><i class="bi bi-chevron-left"></i></button>
      <div class="dp-title">${monthNames[_dpViewMonth]} ${_dpViewYear}</div>
      <button class="dp-nav-btn" onclick="_dpNavMonth(1)"><i class="bi bi-chevron-right"></i></button>
    </div>
    <div class="dp-weekdays">${['S','M','T','W','T','F','S'].map(d => `<div class="dp-weekday">${d}</div>`).join('')}</div>
    <div class="dp-grid">${cells}</div>
    <div class="dp-quick-row">
      <button class="dp-quick-btn" onclick="_dpPick('${todayIso}')">Today</button>
      <button class="dp-quick-btn" onclick="document.getElementById('${_dpTargetId}').value='';document.getElementById('${_dpTargetId}').dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('${_dpTargetId}').dispatchEvent(new Event('change',{bubbles:true}));closePicker();">Clear</button>
    </div>`;
}

let _activePicker = null;

// ── Open ──────────────────────────────────────────────
function openPicker(which) {
  _activePicker = which;
  const overlay = document.getElementById('pickerOverlay');
  const title   = document.getElementById('pickerSheetTitle');
  const body    = document.getElementById('pickerSheetBody');
  body.innerHTML = '';

  const eType = STATE.entryType;

  if (which === 'cat') {
    title.textContent = 'Select Category';
    const curVal = document.getElementById('category').value;
    // None / clear option
    body.appendChild(_makePill('None', !curVal || curVal === 'NA', 'muted', () => { _clearCat(); closePicker(); }));
    CAT_GROUPS.forEach(grp => {
      _addSheetHeader(body, grp.label);
      grp.items.forEach(item => {
        const p = _makePill(item, item === curVal, 'exp', () => { _pickCat(item); closePicker(); });
        body.appendChild(p);
      });
    });

  } else if (which === 'subCat') {
    const cat  = document.getElementById('category').value;
    const subs = SUB_CAT_MAP[cat] || [];
    title.textContent = cat + ' — Sub-category';
    const curSub = document.getElementById('subcategory').value;
    body.appendChild(_makePill('None', curSub === 'NA' || !curSub, 'muted', () => { _pickSubCat('NA'); closePicker(); }));
    subs.filter(s => s !== 'NA').forEach(s => {
      body.appendChild(_makePill(s, s === curSub, 'exp', () => { _pickSubCat(s); closePicker(); }));
    });

  } else if (which === 'subCat2') {
    const sub  = document.getElementById('subcategory').value;
    const opts = SUB_CAT2_MAP[sub] || [];
    title.textContent = sub + ' — Detail';
    const curSub2 = document.getElementById('subcategory2').value;
    body.appendChild(_makePill('None', curSub2 === 'NA' || !curSub2, 'muted', () => { _pickSubCat2('NA'); closePicker(); }));
    opts.forEach(s => {
      body.appendChild(_makePill(s, s === curSub2, 'exp', () => { _pickSubCat2(s); closePicker(); }));
    });

  } else if (which === 'incType') {
    title.textContent = 'Income Type';
    const curType = document.getElementById('incomeType').value;
    body.appendChild(_makePill('None', !curType || curType === 'NA', 'muted', () => { _clearIncType(); closePicker(); }));
    INC_GROUPS.forEach(grp => {
      body.appendChild(_makePill(grp.label, curType === grp.label, 'inc', () => { _pickIncType(grp.label); closePicker(); }));
    });

  } else if (which === 'incSub') {
    const topType = document.getElementById('incomeType').value;
    const subs    = INC_CAT_MAP[topType] || [];
    title.textContent = topType + ' — Detail';
    const curSub = document.getElementById('incomeSubCategory').value;
    body.appendChild(_makePill('None', !curSub || curSub === 'NA', 'muted', () => { _pickIncSub('NA'); closePicker(); }));
    subs.filter(s => s !== 'NA').forEach(s => {
      body.appendChild(_makePill(s, s === curSub, 'inc', () => { _pickIncSub(s); closePicker(); }));
    });

  } else if (which === 'pay') {
    title.textContent = 'Payment Mode';
    const curPay = document.getElementById('payment').value;
    body.appendChild(_makePill('None', !curPay || curPay === 'NA', 'muted', () => { _clearPay(); closePicker(); }));
    PAY_GROUPS.forEach(grp => {
      _addSheetHeader(body, grp.label);
      grp.items.forEach(item => {
        body.appendChild(_makePill(item, item === curPay, 'pay', () => { _pickPay(item); closePicker(); }));
      });
    });

  } else if (which === 'paySub') {
    const pay  = document.getElementById('payment').value;
    const subs = PAY_SUB_MAP[pay] || [];
    title.textContent = pay + ' — Via';
    const curSub = document.getElementById('paymentSub').value;
    body.appendChild(_makePill('None', !curSub || curSub === 'NA', 'muted', () => { _pickPaySub('NA'); closePicker(); }));
    subs.forEach(s => {
      body.appendChild(_makePill(s, s === curSub, 'pay', () => { _pickPaySub(s); closePicker(); }));
    });
  }

  overlay.classList.add('show');
  document.body.style.overflow = 'hidden';
}


function _clearCat() {
  _setHidden('category', 'NA');
  _setHidden('subcategory', 'NA');
  _setHidden('subcategory2', 'NA');
  document.getElementById('catPickerVal').textContent = 'Select category…';
  document.getElementById('catPickerBtn').className = 'picker-btn';
  document.getElementById('subCatPickerWrap').style.display = 'none';
  document.getElementById('subCat2PickerWrap').style.display = 'none';
  document.getElementById('otherBox').style.display = 'none';
  document.getElementById('subCatPickerVal').textContent = 'Select…';
  document.getElementById('subCatPickerBtn').className = 'picker-btn';
  document.getElementById('subCat2PickerVal').textContent = 'Select…';
  document.getElementById('subCat2PickerBtn').className = 'picker-btn';
  updateMerchantVisibility();
}

function _clearIncType() {
  _setHidden('incomeType', 'NA');
  _setHidden('incomeSubCategory', 'NA');
  document.getElementById('incTypePickerVal').textContent = 'Select type…';
  document.getElementById('incTypePickerBtn').className = 'picker-btn';
  document.getElementById('incSubPickerWrap').style.display = 'none';
  document.getElementById('incSubPickerVal').textContent = 'Select…';
  document.getElementById('incSubPickerBtn').className = 'picker-btn';
  updateMerchantVisibility();
}

function _clearPay() {
  _setHidden('payment', 'NA');
  _setHidden('paymentSub', 'NA');
  document.getElementById('payPickerVal').textContent = 'Select mode…';
  document.getElementById('payPickerBtn').className = 'picker-btn';
  document.getElementById('paySubPickerWrap').style.display = 'none';
  document.getElementById('paySubPickerVal').textContent = 'Select…';
  document.getElementById('paySubPickerBtn').className = 'picker-btn';
}

function closePicker() {
  document.getElementById('pickerOverlay').classList.remove('show');
  document.body.style.overflow = '';
}

function _addSheetHeader(body, label) {
  const h = document.createElement('div');
  h.className = 'sheet-section-hdr';
  h.textContent = label;
  body.appendChild(h);
}

function _makePill(label, isActive, colorType, onClick) {
  const span = document.createElement('span');
  span.className = 'sheet-pill' + (isActive ? ' sel-' + colorType : '');
  span.textContent = label;
  span.onclick = onClick;
  return span;
}

// ── Pick handlers ─────────────────────────────────────
function _pickCat(val) {
  const isCustom = val === 'Other (Custom)' || val === 'Other';
  const storeVal = isCustom ? 'Other' : val;
  _setHidden('category', storeVal);
  _setHidden('subcategory', 'NA');
  const btn = document.getElementById('catPickerBtn');
  const lbl = document.getElementById('catPickerVal');
  lbl.textContent = isCustom ? 'Other (custom)' : val;
  btn.className = 'picker-btn' + (val && val !== 'NA' ? ' exp-sel' : '');
  const _ob = document.getElementById('otherBox');
  if (_ob) { if (isCustom) _ob.style.display = 'block'; else _ob.style.display = 'none'; }
  // Show/hide sub-cat picker — look up by storeVal (the value we actually stored)
  const subs    = (SUB_CAT_MAP[storeVal] || []).filter(s => s !== 'NA');
  const subWrap = document.getElementById('subCatPickerWrap');
  subWrap.style.display = (!isCustom && subs.length) ? '' : 'none';
  document.getElementById('subCatPickerVal').textContent = 'Select…';
  document.getElementById('subCatPickerBtn').className = 'picker-btn';
  updateMerchantVisibility();
}

function _pickSubCat(val) {
  _setHidden('subcategory', val);
  _setHidden('subcategory2', 'NA');
  const lbl = document.getElementById('subCatPickerVal');
  const btn = document.getElementById('subCatPickerBtn');
  lbl.textContent = (!val || val === 'NA') ? 'Select…' : val;
  btn.className   = 'picker-btn' + (val && val !== 'NA' ? ' exp-sel' : '');

  // Optional 3rd tier (e.g. Uber → Bike/Car/Auto)
  const opts2 = SUB_CAT2_MAP[val] || [];
  const wrap2 = document.getElementById('subCat2PickerWrap');
  if (wrap2) wrap2.style.display = opts2.length ? '' : 'none';
  const lbl2 = document.getElementById('subCat2PickerVal');
  const btn2 = document.getElementById('subCat2PickerBtn');
  if (lbl2) lbl2.textContent = 'Select…';
  if (btn2) btn2.className   = 'picker-btn';

  // If the sub-cat IS the merchant (Zomato, Amazon etc.) — auto-fill the merchant field
  // so it shows in transactions without the user typing it
  if (val && val !== 'NA' && MERCHANT_SKIP_SUBS.has(val)) {
    const merchantEl = document.getElementById('merchant');
    if (merchantEl) merchantEl.value = val;
  }

  updateMerchantVisibility();
}

function _pickSubCat2(val) {
  _setHidden('subcategory2', val);
  const lbl = document.getElementById('subCat2PickerVal');
  const btn = document.getElementById('subCat2PickerBtn');
  lbl.textContent = (!val || val === 'NA') ? 'Select…' : val;
  btn.className   = 'picker-btn' + (val && val !== 'NA' ? ' exp-sel' : '');
}

function _pickIncType(groupLabel) {
  _setHidden('incomeType', groupLabel);
  _setHidden('incomeSubCategory', 'NA');
  document.getElementById('incTypePickerVal').textContent = groupLabel;
  document.getElementById('incTypePickerBtn').className   = 'picker-btn inc-sel';
  const subs = (INC_CAT_MAP[groupLabel] || []).filter(s => s !== 'NA');
  const subWrap = document.getElementById('incSubPickerWrap');
  subWrap.style.display = subs.length ? '' : 'none';
  document.getElementById('incSubPickerVal').textContent = 'Select…';
  document.getElementById('incSubPickerBtn').className   = 'picker-btn';
  // Clear and hide custom income input when type group changes
  const customBox = document.getElementById('incCustomBox');
  if (customBox) {
    customBox.classList.add('hidden-custom-box');
    const inp = document.getElementById('incCustomInput'); if (inp) inp.value = '';
  }
  updateMerchantVisibility();
}

function _pickIncSub_showCustom(val) {
  const customBox = document.getElementById('incCustomBox');
  if (customBox) customBox.style.display = (val === 'Other Income') ? 'block' : 'none';
}

function _pickIncSub(val) {
  _setHidden('incomeSubCategory', val);
  const lbl = document.getElementById('incSubPickerVal');
  const btn = document.getElementById('incSubPickerBtn');
  lbl.textContent = (!val || val === 'NA') ? 'Select…' : val;
  btn.className   = 'picker-btn' + (val && val !== 'NA' ? ' inc-sel' : '');
  // Show custom input if 'Other Income' sub selected
  const customBox = document.getElementById('incCustomBox');
  if (customBox) {
    const show = (val === 'Other Income');
    customBox.classList.toggle('hidden-custom-box', !show);
    const inp = document.getElementById('incCustomInput');
    if (!show && inp) inp.value = '';
    if (show && inp) { inp.value = ''; setTimeout(() => inp.focus(), 50); }
  }
  updateMerchantVisibility();
}

// Custom pay input box
function _pickPayCustom() {
  const box = document.getElementById('payCustomBox');
  if (box) { box.style.display = 'block'; box.querySelector('input')?.focus(); }
}

function _pickPay(val) {
  const isCustom = val === 'Other (Custom)';
  const storeVal = isCustom ? 'Other' : val;
  _setHidden('payment', storeVal);
  document.getElementById('payPickerVal').textContent = val === 'Other' ? 'Other (Custom)' : val;
  document.getElementById('payPickerBtn').className   = 'picker-btn pay-sel';
  const hasSubs = !!(PAY_SUB_MAP[val] && PAY_SUB_MAP[val].length);
  const subWrap = document.getElementById('paySubPickerWrap');
  subWrap.style.display = hasSubs ? '' : 'none';
  document.getElementById('paySubPickerVal').textContent = 'Select…';
  document.getElementById('paySubPickerBtn').className   = 'picker-btn';
  // Show custom payment input when 'Other (Custom)' is chosen
  const payCustomBox = document.getElementById('payCustomBox');
  if (payCustomBox) {
    payCustomBox.classList.toggle('hidden-custom-box', !isCustom);
    const inp = document.getElementById('payCustomInput');
    if (!isCustom && inp) inp.value = '';
    if (isCustom && inp) { inp.value = ''; setTimeout(() => inp.focus(), 50); }
  }
}

function _pickPaySub(val, isRestoring) {
  _setHidden('paymentSub', val);
  const lbl = document.getElementById('paySubPickerVal');
  const btn = document.getElementById('paySubPickerBtn');
  lbl.textContent = (!val || val === 'NA') ? 'Select…' : val;
  btn.className   = 'picker-btn' + (val && val !== 'NA' ? ' pay-sel' : '');

  const ccWrap = document.getElementById('creditCardBadgeWrap');
  if (val === 'Credit Card') {
    if (ccWrap) ccWrap.style.display = '';
    if (!isRestoring && typeof openCreditCardSelector === 'function') openCreditCardSelector();
  } else {
    if (ccWrap) ccWrap.style.display = 'none';
    if (!isRestoring) STATE.selectedCreditCardId = null;
  }
}

function _setHidden(id, val) {
  const sel = document.getElementById(id);
  if (!sel) return;
  let opt = [...sel.options].find(o => o.value === val);
  if (!opt) { opt = document.createElement('option'); opt.value = val; opt.text = val; sel.appendChild(opt); }
  sel.value = val;
}

// ── Reset / Restore ───────────────────────────────────
function resetPickers() {
  const pairs = [
    ['catPickerBtn',     'catPickerVal',     'Select category…'],
    ['subCatPickerBtn',  'subCatPickerVal',  'Select…'],
    ['subCat2PickerBtn', 'subCat2PickerVal', 'Select…'],
    ['incTypePickerBtn', 'incTypePickerVal', 'Select type…'],
    ['incSubPickerBtn',  'incSubPickerVal',  'Select…'],
    ['payPickerBtn',     'payPickerVal',     'Select mode…'],
    ['paySubPickerBtn',  'paySubPickerVal',  'Select…'],
  ];
  pairs.forEach(([btnId, lblId, placeholder]) => {
    const btn = document.getElementById(btnId);
    const lbl = document.getElementById(lblId);
    if (btn) btn.className = 'picker-btn';
    if (lbl) lbl.textContent = placeholder;
  });
  ['subCatPickerWrap','subCat2PickerWrap','incSubPickerWrap','paySubPickerWrap'].forEach(id => {
    const e = document.getElementById(id); if (e) e.style.display = 'none';
  });
  ['incCustomBox','payCustomBox'].forEach(id => {
    const e = document.getElementById(id); if (e) e.classList.add('hidden-custom-box');
  });
}

function restorePickerCat(cat, sub, sub2) {
  if (!cat || cat === 'NA') return;
  _pickCat(cat);
  if (sub && sub !== 'NA') setTimeout(() => {
    _pickSubCat(sub);
    if (sub2 && sub2 !== 'NA') setTimeout(() => _pickSubCat2(sub2), 30);
  }, 30);
}

function restorePickerIncType(groupLabel, sub) {
  if (!groupLabel || groupLabel === 'NA') return;
  _pickIncType(groupLabel);
  if (sub && sub !== 'NA') setTimeout(() => _pickIncSub(sub), 30);
}

function restorePickerPay(pay, sub, creditCardId) {
  if (!pay || pay === 'NA') return;
  _pickPay(pay);
  if (sub && sub !== 'NA') setTimeout(() => {
    _pickPaySub(sub, true); // true = restoring, don't auto-open the card selector
    if (sub === 'Credit Card' && creditCardId && typeof _setSelectedCreditCard === 'function') {
      _setSelectedCreditCard(creditCardId);
    }
  }, 30);
}

// Stub old functions so nothing else breaks
function selectCatBubble(){}
function selectSubCatBubble(){}
function selectIncTypeBubble(){}
function selectIncSubBubble(){}
function selectPayBubble(){}
function selectPaySubBubble(){}
function updateSubCat(){}
function updateIncSubCat(){}
function updatePaySub(){}

// ── Budget category picker ────────────────────────────
async function openBudgetPicker() {
  const overlay = document.getElementById('pickerOverlay');
  const title   = document.getElementById('pickerSheetTitle');
  const body    = document.getElementById('pickerSheetBody');
  body.innerHTML = '';
  title.textContent = 'Budget Category';
  _activePicker = 'budget';

  const curVal = document.getElementById('budgetCat').value;
  body.appendChild(_makePill('None', !curVal || curVal === 'NA', 'muted', () => {
    _setBudgetCat('NA'); closePicker();
  }));

  // Standard categories
  CAT_GROUPS.forEach(grp => {
    _addSheetHeader(body, grp.label);
    grp.items.filter(i => i !== 'Other' && i !== 'Other (Custom)').forEach(item => {
      body.appendChild(_makePill(item, item === curVal, 'pay', () => {
        _setBudgetCat(item); closePicker();
      }));
    });
  });

  // Custom categories from actual transaction data
  if (typeof getData === 'function') {
    const data = await getData();
    const known = new Set(CAT_GROUPS.flatMap(g => g.items));
    const customCats = [...new Set(
      data.filter(d => d.type === 'debit').map(d => {
        const top = d.category.split(' › ')[0].trim();
        return (!known.has(top) && top !== 'Other' && top !== 'Expense') ? top : null;
      }).filter(Boolean)
    )].sort();
    if (customCats.length) {
      _addSheetHeader(body, 'My Custom Categories');
      customCats.forEach(cat => {
        body.appendChild(_makePill(cat, cat === curVal, 'pay', () => {
          _setBudgetCat(cat); closePicker();
        }));
      });
    }
  }

  overlay.classList.add('show');
  document.body.style.overflow = 'hidden';
}

function _setBudgetCat(val) {
  _setHidden('budgetCat', val);
  const btn = document.getElementById('budgetCatBtn');
  const lbl = document.getElementById('budgetCatVal');
  if (lbl) lbl.textContent = (!val || val === 'NA') ? 'Select category…' : val;
  if (btn) btn.className = 'picker-btn' + (val && val !== 'NA' ? ' pay-sel' : '');
}
