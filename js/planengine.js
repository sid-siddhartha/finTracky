/* PlanEngine – pure financial logic (no DOM, no storage). Money is handled in integer paise. */
const PlanEngine = (() => {
  const P = x => Math.round((+x || 0) * 100), R = p => p / 100;
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);

  // method: single | equal | custom | percent ; parts: [{p:'me'|personId, v:amountOrPercent}]
  function allocate(amount, method, parts) {
    const tot = P(amount);
    if (tot <= 0 || !parts || !parts.length) throw new Error('Invalid allocation');
    let a;
    if (method === 'single') a = [{ p: parts[0].p, c: tot }];
    else if (method === 'equal') {
      const n = parts.length, b = Math.floor(tot / n), rem = tot - b * n;
      a = parts.map((x, i) => ({ p: x.p, c: b + (i < rem ? 1 : 0) }));
    } else if (method === 'custom') a = parts.map(x => ({ p: x.p, c: P(x.v) }));
    else if (method === 'percent') {
      if (Math.abs(sum(parts, x => +x.v) - 100) > 1e-9) throw new Error('Percentages must total 100');
      let used = 0;
      a = parts.map((x, i) => { const c = i === parts.length - 1 ? tot - used : Math.round(tot * x.v / 100); used += c; return { p: x.p, c }; });
    } else throw new Error('Unknown method');
    if (a.some(x => x.c < 0)) throw new Error('Negative share');
    if (sum(a, x => x.c) !== tot) throw new Error('Allocations must equal the transaction amount');
    return a.map(x => ({ p: x.p, amt: R(x.c) }));
  }

  // Allocations after refunds, scaled proportionally; always sums to amount - refunded (paise).
  function netAllocs(t) {
    const tot = P(t.amount), ref = Math.min(tot, sum(t.refunds || [], r => P(r.amt))), net = tot - ref;
    let used = 0;
    return t.allocs.map((a, i) => {
      const c = i === t.allocs.length - 1 ? net - used : Math.floor(P(a.amt) * net / tot);
      used += c; return { p: a.p, c };
    });
  }

  // Existing card purchase entry -> txn shape. Entries without `shared` are 100% mine.
  const isCardBuy = e => e.type === 'debit' && e.creditCardId;
  function txnOf(e) {
    const amount = +e.amount, al = e.shared && e.shared.allocs && e.shared.allocs.length ? e.shared.allocs : [{ p: 'me', amt: amount }];
    return { id: e.id, cardId: e.creditCardId, date: e.date, amount, category: e.category, allocs: al, refunds: e.refunds || [], entry: true };
  }
  // What counts as MY spending: bill payments 0, card purchases = my net share, other debits = full amount.
  function personalAmount(e) {
    if (e.type !== 'debit' || e.creditCardPaymentFor) return 0;
    if (e.isGroup) return R(Math.max(0, P(e.amount) - sum(e.persons || [], p => P(p.share)))); // friends' shares are never mine
    if (!e.creditCardId) return +e.amount;
    return R(netAllocs(txnOf(e)).filter(a => a.p === 'me').reduce((s, a) => s + a.c, 0));
  }
  // Same rule as the app's card outstanding, plus refunds. Purchases (all shares) minus bill payments.
  function cardOutstanding(entries) {
    const o = {};
    entries.forEach(d => {
      if (d.type !== 'debit') return;
      const a = +d.amount - sum(d.refunds || [], r => +r.amt);
      if (d.creditCardId) o[d.creditCardId] = (o[d.creditCardId] || 0) + a;
      else if (d.creditCardPaymentFor) o[d.creditCardPaymentFor] = (o[d.creditCardPaymentFor] || 0) - +d.amount;
    });
    return o;
  }

  function ccSummary(plan, cardId, entries) {
    const tx = (entries || []).filter(isCardBuy).map(txnOf).concat(plan.ccTxns || []).filter(t => !cardId || t.cardId === cardId).sort((a, b) => a.date < b.date ? -1 : 1);
    const by = {}; let personal = 0, liability = 0;
    tx.forEach(t => netAllocs(t).forEach(a => {
      liability += a.c;
      if (a.p === 'me') { personal += a.c; return; }
      const b = by[a.p] = by[a.p] || { spent: 0, repaid: 0, credit: 0, txns: [] };
      b.spent += a.c; b.txns.push({ id: t.id, share: a.c, paid: 0 });
    }));
    const reps = (plan.repayments || []).slice().sort((a, b) => a.date < b.date ? -1 : 1);
    let others = 0, recovered = 0;
    Object.keys(by).forEach(pid => {
      const b = by[pid]; let pool = 0;
      reps.filter(r => r.personId === pid).forEach(r => {
        let amt = P(r.amt); b.repaid += amt;
        if (r.txnId) { const x = b.txns.find(x => x.id === r.txnId); if (x) { const u = Math.min(amt, x.share - x.paid); x.paid += u; amt -= u; } }
        pool += amt;
      });
      b.txns.forEach(x => { const u = Math.min(pool, x.share - x.paid); x.paid += u; pool -= u; });
      b.credit = pool;
      b.owed = b.spent - (b.repaid - b.credit);
      b.txns.forEach(x => x.status = x.paid === 0 ? 'pending' : x.paid < x.share ? 'partial' : 'settled');
      others += b.spent; recovered += b.repaid - b.credit;
    });
    const out = {};
    Object.keys(by).forEach(pid => { const b = by[pid]; out[pid] = { spent: R(b.spent), repaid: R(b.repaid), owed: R(b.owed), credit: R(b.credit), txns: b.txns.map(x => ({ id: x.id, share: R(x.share), paid: R(x.paid), status: x.status })) }; });
    return { byPerson: out, personal: R(personal), others: R(others), recovered: R(recovered), recoverable: R(others - recovered), liability: R(liability) };
  }

  function occurrences(c, ym) {
    const [y, m] = ym.split('-').map(Number), s = c.start || ym;
    if (ym < s) return 0;
    const [sy, sm] = s.split('-').map(Number), diff = (y - sy) * 12 + (m - sm);
    if (c.freq === 'weekly') {
      const dim = new Date(y, m, 0).getDate(), dow = c.dow == null ? 1 : c.dow; let n = 0;
      for (let d = 1; d <= dim; d++) if (new Date(y, m - 1, d).getDay() === dow) n++;
      return n;
    }
    if (c.freq === 'quarterly') return diff % 3 === 0 ? 1 : 0;
    if (c.freq === 'yearly') return diff % 12 === 0 ? 1 : 0;
    return 1;
  }

  const isTransfer = e => e.transfer || /transfer/i.test(e.category || '');

  // entries use the app's shape: type 'credit' = income, 'debit' = expense.
  function month(plan, entries, ym, today, ctx) {
    ctx = ctx || {};
    const [y, m] = ym.split('-').map(Number), dim = new Date(y, m, 0).getDate();
    const td = today || new Date(), tym = td.getFullYear() + '-' + String(td.getMonth() + 1).padStart(2, '0');
    const inM = e => (e.date || '').slice(0, 7) === ym && !isTransfer(e);
    const income = sum(entries.filter(e => e.type === 'credit' && inM(e)), e => P(e.amount));
    const cs = (plan.commitments || []).filter(c => c.active !== false);
    let paid = 0, pending = 0;
    let items = cs.map(c => {
      const n = occurrences(c, ym); if (!n) return null;
      const ov = plan.overrides && plan.overrides[ym] && plan.overrides[ym][c.id];
      const amt = P(ov != null ? ov : c.amount) * n, pd = !!(plan.paid && plan.paid[ym] && plan.paid[ym][c.id]);
      pd ? paid += amt : pending += amt;
      return { id: c.id, name: c.name, category: c.category, day: c.day, amount: R(amt), paid: pd, overridden: ov != null };
    }).filter(Boolean);
    // Expenses in a category used by a commitment count as paying it, never as flexible spend.
    // Commitments also come from the existing Recurring entries (template = recurring + reminderDay).
    const ccats = new Set(cs.map(c => c.category).filter(Boolean));
    entries.filter(t => t.recurring && t.reminderDay && t.type === 'debit' && !t.recPaused && ym >= (t.date || '').slice(0, 7)).forEach(t => {
      const pd = entries.some(x => (x.id === t.id || x.recurringFrom === t.id) && (x.date || '').slice(0, 7) === ym), a = P(t.amount);
      pd ? paid += a : pending += a; if (t.category) ccats.add(t.category);
      items.push({ id: t.id, name: t.merchant || t.category, category: t.category, day: +t.reminderDay, amount: R(a), paid: pd, recurring: true });
    });
    const flex = {};
    entries.filter(e => e.type === 'debit' && inM(e) && !ccats.has(e.category)).forEach(e => { const c = P(personalAmount(e)); if (c) flex[e.category || 'Other'] = (flex[e.category || 'Other'] || 0) + c; });
    (plan.ccTxns || []).filter(t => (t.date || '').slice(0, 7) === ym && !ccats.has(t.category)).forEach(t => {
      const me = netAllocs(t).filter(a => a.p === 'me').reduce((s, a) => s + a.c, 0);
      if (me) flex[t.category || 'Other'] = (flex[t.category || 'Other'] || 0) + me;
    });
    const spent = sum(Object.values(flex), x => x);
    const goals = (ctx.goals || []).filter(g => !(g.target > 0 && g.saved >= g.target));
    const basis = Math.max(income, P(plan.expectedIncome)), committed = paid + pending;
    const savings = P(plan.savings) + sum(goals, g => P(g.monthly));
    const savingsActual = sum(ctx.goals || [], g => sum((g.contribs || []).filter(c => (c.date || '').slice(0, 7) === ym), c => P(c.amt)));
    // Budgets are allocations, not transactions: progress uses the same personal-spend rule.
    const bsp = {}, keys = Object.keys(ctx.budgets || {});
    entries.filter(e => e.type === 'debit' && inM(e)).forEach(e => { const k = ctx.match ? ctx.match(e.category, new Set(keys)) : e.category; bsp[k] = (bsp[k] || 0) + P(personalAmount(e)); });
    const budgets = keys.map(k => { const b = P(ctx.budgets[k]), sp = bsp[k] || 0; return { cat: k, budget: R(b), spent: R(sp), remaining: R(b - sp), pct: b ? Math.round(sp / b * 100) : 0 }; });
    const available = basis - committed - savings, remaining = available - spent;
    const daysLeft = ym === tym ? dim - td.getDate() + 1 : ym < tym ? 0 : dim;
    return {
      income: R(income), incomeBasis: R(basis), committed: R(committed), committedPaid: R(paid), committedPending: R(pending),
      savings: R(savings), savingsActual: R(savingsActual), budgets, budgetedTotal: R(sum(budgets, b => P(b.budget))), available: R(available), spent: R(spent), remaining: R(remaining),
      shortfall: available < 0 ? R(-available) : 0, daysLeft, dailyLimit: daysLeft > 0 ? R(Math.floor(Math.max(0, remaining) / daysLeft)) : 0,
      byCategory: Object.fromEntries(Object.entries(flex).map(([k, v]) => [k, R(v)])), items
    };
  }

  const recv = p => p.partialReceived != null ? +p.partialReceived : (p.status === 'received' ? +p.share : 0);
  // Card overview built only from the app's own entries (group splits paid by card).
  function cardOverview(entries, cardId) {
    const recs = entries.filter(e => e.type === 'debit' && e.creditCardId && !e.creditCardPaymentFor && (!cardId || e.creditCardId === cardId));
    const ppl = {}, hist = [], tx = []; let personal = 0, others = 0, repaid = 0, waived = 0, liability = 0;
    recs.forEach(e => {
      const amt = P(e.amount); liability += amt; let fr = 0;
      (e.isGroup ? e.persons || [] : []).forEach(p => {
        const sh = P(p.share), rc = Math.min(sh, P(recv(p))), wv = Math.min(sh - rc, P(p.partialWaived || 0)), k = p.personId || (p.name || '').trim().replace(/\s+/g, ' ').toLowerCase();
        const b = ppl[k] = ppl[k] || { key: k, personId: p.personId, name: p.name, spent: 0, repaid: 0, waived: 0 };
        b.spent += sh; b.repaid += rc; b.waived += wv; fr += sh; others += sh; repaid += rc; waived += wv;
        const pays = p.payments && p.payments.length ? p.payments : (rc ? [{ amt: R(rc), date: e.date, via: p.receivedVia || '', approx: true }] : []);
        pays.forEach(y => hist.push({ name: p.name, amt: +y.amt, date: y.date, via: y.via }));
      });
      personal += amt - fr;
      tx.push({ id: e.id, cardId: e.creditCardId, date: e.date, label: e.merchant || e.note || e.category, amount: R(amt), mine: R(amt - fr), others: R(fr) });
    });
    const out = Object.values(ppl).map(b => ({ key: b.key, personId: b.personId, name: b.name, spent: R(b.spent), repaid: R(b.repaid), owed: R(b.spent - b.repaid - b.waived) }));
    return { liability: R(liability), personal: R(personal), others: R(others), repaid: R(repaid), recoverable: R(others - repaid - waived), people: out, history: hist.sort((a, b) => a.date < b.date ? 1 : -1), recent: tx.sort((a, b) => a.date < b.date ? 1 : -1) };
  }
  return { cardOverview, allocate, netAllocs, ccSummary, month, occurrences, personalAmount, cardOutstanding, txnOf, isCardBuy };
})();
if (typeof module !== 'undefined') module.exports = PlanEngine;
