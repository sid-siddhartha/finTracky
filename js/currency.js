// js/currency.js — INR only (India-focused app)
'use strict';

const BASE_SYM  = '₹';

function S() { return BASE_SYM; }

// No-op rate: always 1:1 INR
function convert(inrAmount) { return Number(inrAmount); }

function fmt(inrAmount) {
  const val = convert(inrAmount);
  return BASE_SYM + val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function updateCsym() {
  document.querySelectorAll('.csym').forEach(el => el.textContent = BASE_SYM);
}

// Stub — no init needed for INR-only
async function initCurrencyRate() {}
