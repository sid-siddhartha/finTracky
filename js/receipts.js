// js/receipts.js — Receipt photo attachment: capture, compress, preview, view
'use strict';

// Holds the compressed dataURL for the receipt currently being attached to
// the entry form, until the entry is actually saved (submitEntry() persists
// it keyed to the new/edited entry's id).
STATE.pendingReceipt = null;   // dataURL string, or null
STATE.pendingReceiptRemoved = false; // true if user removed an existing receipt while editing

// Max dimension + quality kept modest — these are receipts for reference,
// not archival photography, and everything is stored locally on-device.
const RECEIPT_MAX_DIM = 900;
const RECEIPT_QUALITY = 0.6;

function _compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not load image'));
      img.onload = () => {
        let { width, height } = img;
        if (width > RECEIPT_MAX_DIM || height > RECEIPT_MAX_DIM) {
          if (width >= height) { height = Math.round(height * RECEIPT_MAX_DIM / width); width = RECEIPT_MAX_DIM; }
          else                 { width  = Math.round(width  * RECEIPT_MAX_DIM / height); height = RECEIPT_MAX_DIM; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', RECEIPT_QUALITY));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleReceiptSelect(inputEl) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;
  try {
    const dataUrl = await _compressImageFile(file);
    STATE.pendingReceipt = dataUrl;
    STATE.pendingReceiptRemoved = false;
    const thumb = document.getElementById('receiptThumb');
    const box   = document.getElementById('receiptPreviewBox');
    const btn   = document.getElementById('receiptAttachBtn');
    if (thumb) thumb.src = dataUrl;
    if (box)   box.style.display = 'flex';
    if (btn)   btn.style.display = 'none';
    if (typeof syncExtrasDots === 'function') syncExtrasDots();
  } catch (e) {
    showToast('Could not read that photo — try a different one', 'error');
  } finally {
    inputEl.value = '';
  }
}

function clearReceiptSelection() {
  STATE.pendingReceipt = null;
  STATE.pendingReceiptRemoved = true; // signals removal if editing an entry that had one
  const box = document.getElementById('receiptPreviewBox');
  const btn = document.getElementById('receiptAttachBtn');
  if (box) box.style.display = 'none';
  if (btn) btn.style.display = '';
  if (typeof syncExtrasDots === 'function') syncExtrasDots();
}

// Called by resetForm() after a successful save, and when switching entry type
function resetReceiptField() {
  STATE.pendingReceipt = null;
  STATE.pendingReceiptRemoved = false;
  const box = document.getElementById('receiptPreviewBox');
  const btn = document.getElementById('receiptAttachBtn');
  if (box) box.style.display = 'none';
  if (btn) btn.style.display = '';
  if (typeof syncExtrasDots === 'function') syncExtrasDots();
}

// Called from editData() to preload an existing receipt thumbnail
async function loadReceiptForEdit(entryId) {
  resetReceiptField();
  const existing = await getReceipt(entryId);
  if (existing) {
    STATE.pendingReceipt = existing; // unchanged unless user removes/replaces it
    const thumb = document.getElementById('receiptThumb');
    const box   = document.getElementById('receiptPreviewBox');
    const btn   = document.getElementById('receiptAttachBtn');
    if (thumb) thumb.src = existing;
    if (box)   box.style.display = 'flex';
    if (btn)   btn.style.display = 'none';
    if (typeof toggleExtraSection === 'function') {
      const panel = document.getElementById('panelReceipt');
      if (panel && panel.style.display === 'none') toggleExtraSection('receipt');
    }
  }
  if (typeof syncExtrasDots === 'function') syncExtrasDots();
}

// ── Lightbox viewer for saved receipts (from the transaction list) ──
async function openReceiptViewer(entryId) {
  const dataUrl = await getReceipt(entryId);
  if (!dataUrl) { showToast('Receipt not found', 'error'); return; }
  document.getElementById('receiptViewerImg').src = dataUrl;
  document.getElementById('receiptViewerModal').classList.add('show');
}
function closeReceiptViewer() {
  document.getElementById('receiptViewerModal').classList.remove('show');
}
