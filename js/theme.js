// js/theme.js — Dark/light theme toggle
'use strict';

function toggleTheme() {
  const h    = document.documentElement;
  const dark = h.getAttribute('data-theme') === 'dark';
  const next = dark ? 'light' : 'dark';
  h.setAttribute('data-theme', next);
  const ti = document.getElementById('themeIcon'); if(ti) ti.className = dark ? 'bi bi-moon-fill' : 'bi bi-sun-fill';
  localStorage.setItem('fl_theme', next);
  // Update drawer label
  const themeEl = document.getElementById('drawerThemeLabel');
  if (themeEl) themeEl.textContent = next === 'dark' ? 'Dark' : 'Light';
  addLog('Theme ' + (dark ? 'Light' : 'Dark'), '🎨');
}

function applyTheme() {
  const t = localStorage.getItem('fl_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', t);
  const ti2 = document.getElementById('themeIcon'); if(ti2) ti2.className = t === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-fill';
}
