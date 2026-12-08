// js/labels.js — Free-form tags (separate from category), e.g. "Goa trip", "tax-deductible"
'use strict';

const MAX_LABELS = 6;
const MAX_LABEL_LEN = 24;

// Reads the comma-separated #entryLabels input and returns a clean array:
// trimmed, deduped (case-insensitive), capped at MAX_LABELS, each capped at
// MAX_LABEL_LEN chars. Empty entries are dropped.
function getEntryLabels() {
  const el = document.getElementById('entryLabels');
  if (!el || !el.value.trim()) return [];
  const seen = new Set();
  const out  = [];
  el.value.split(',').forEach(raw => {
    let t = raw.trim().slice(0, MAX_LABEL_LEN);
    if (!t) return;
    const key = t.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(t);
  });
  return out.slice(0, MAX_LABELS);
}

function setEntryLabelsInput(labels) {
  const el = document.getElementById('entryLabels');
  if (el) el.value = Array.isArray(labels) ? labels.join(', ') : '';
}
