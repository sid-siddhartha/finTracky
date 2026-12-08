/* People registry – one record per person, reused by every Group Split. Stored encrypted in IDB 'fl_people'. */
const normName = s => String(s == null ? '' : s).trim().replace(/\s+/g, ' ').toLowerCase();
async function getPeople() { return (await _dec(await IDB.get('fl_people'), null)) || []; }
async function savePeople(a) { const enc = await _enc(a); if (enc) await IDB.set('fl_people', enc); }
async function ensurePerson(name, list) {
  const disp = String(name).trim().replace(/\s+/g, ' '), k = normName(disp);
  let p = list.find(x => x.key === k);
  if (!p) { p = { id: 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: disp, key: k }; list.push(p); }
  return p;
}
// Renaming changes the registry AND the name snapshot on past splits, so history stays linked.
async function renamePerson(id, newName) {
  const disp = String(newName).trim().replace(/\s+/g, ' '); if (!disp) throw new Error('Name is required');
  const ppl = await getPeople(), p = ppl.find(x => x.id === id); if (!p) throw new Error('Person not found');
  if (ppl.some(x => x.id !== id && x.key === normName(disp))) throw new Error('Someone with that name already exists');
  p.name = disp; p.key = normName(disp); await savePeople(ppl);
  const all = await getAllData(); let ch = false;
  all.forEach(e => (e.persons || []).forEach(q => { if (q.personId === id) { q.name = disp; ch = true; } }));
  if (ch) await saveData(all);
}
function decoratePersonRow(row) {
  const inp = row.querySelector('input[type="text"]'); if (!inp || inp.dataset.ac) return; inp.dataset.ac = 1;
  const w = document.createElement('div'); w.className = 'ac-wrap'; w.style.cssText = 'flex:1;min-width:0';
  inp.parentNode.insertBefore(w, inp); w.appendChild(inp); w.insertAdjacentHTML('afterbegin', '<i class="bi bi-person ac-icon"></i>');
  const dd = document.createElement('div'); dd.className = 'ac-drop'; w.appendChild(dd);
  const show = async () => {
    const q = normName(inp.value), used = new Set([...document.querySelectorAll('#personRows .person-row input[type="text"]')].filter(i => i !== inp).map(i => normName(i.value)));
    const list = (await getPeople()).filter(p => (!q || p.key.includes(q)) && p.key !== q && !used.has(p.key)).slice(0, 6);
    dd.innerHTML = list.map(p => `<div class="ac-item" data-n="${escHtml(p.name)}"><i class="bi bi-person"></i>${escHtml(p.name)}</div>`).join('');
    dd.style.display = list.length ? 'block' : 'none';
  };
  inp.addEventListener('input', show); inp.addEventListener('focus', show);
  dd.addEventListener('mousedown', e => { const it = e.target.closest('.ac-item'); if (it) { e.preventDefault(); inp.value = it.dataset.n; dd.style.display = 'none'; if (typeof updateGrpSummary === 'function') updateGrpSummary(); } });
  inp.addEventListener('blur', () => setTimeout(() => dd.style.display = 'none', 150));
}
// One-time conversion of the earlier "shared" field / plan people into Group Split records.
async function migrateLegacyShared() {
  const plan = await getPlan(), all = await getAllData();
  if (!all.some(e => e.shared) && !plan.people.length && !plan.repayments.length) return;
  const ppl = await getPeople(), nameOf = id => (plan.people.concat(plan.removedPeople || []).find(p => p.id === id) || { name: 'Unknown' }).name, rep = {};
  plan.repayments.forEach(r => rep[r.personId] = (rep[r.personId] || 0) + (+r.amt || 0));
  for (const e of all) {
    if (!e.shared) continue; const persons = [];
    for (const a of e.shared.allocs.filter(a => a.p !== 'me')) {
      const pr = await ensurePerson(nameOf(a.p), ppl), rc = Math.min(a.amt, rep[a.p] || 0); rep[a.p] = (rep[a.p] || 0) - rc;
      const done = rc >= a.amt - 0.01;
      persons.push({ name: pr.name, personId: pr.id, share: a.amt, status: done ? 'received' : rc > 0 ? 'partial' : 'pending', followUpDate: null, reimbursed: done, ...(rc > 0 ? { partialReceived: rc, receivedVia: 'Online' } : {}), payments: rc > 0 ? [{ amt: rc, date: e.date, via: 'Online' }] : [] });
    }
    if (persons.length) { e.isGroup = true; e.persons = persons; e.paidBy = 'me'; e.reimbursedTotal = 0; _applyReimbursedTotal(e); }
    delete e.shared;
  }
  await saveData(all); await savePeople(ppl);
  plan.people = []; plan.repayments = []; plan.removedPeople = []; await savePlan(plan);
}
