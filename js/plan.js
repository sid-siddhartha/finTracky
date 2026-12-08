/* Monthly Plan + shared card usage UI. Data lives encrypted in IDB key 'fl_plan' (same _enc/_dec as the rest). */
const PLAN_VERSION = 1;
async function getPlan() {
  const p = await _dec(await IDB.get('fl_plan'), null) || {};
  // Versioned migration: fill missing structures, never drop existing keys.
  return Object.assign({ v: PLAN_VERSION, people: [], commitments: [], ccTxns: [], repayments: [], overrides: {}, paid: {}, expectedIncome: 0, savings: 0 }, p, { v: PLAN_VERSION });
}
async function savePlan(p) { const enc = await _enc(p); if (!enc) return; await IDB.set('fl_plan', enc); if (typeof updatePlanChips === 'function') updatePlanChips(); }

