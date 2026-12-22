'use strict';

const $ = id => document.getElementById(id);
const snapshot = $('snapshot');
const overlay = $('overlay');
const selection = $('selection');
const panel = $('panel');
const result = $('result');
const status = $('status');
const progress = $('progress');
const errorBox = $('error');
const again = $('again');
const copy = $('copy');
const joinLabel = $('joinLabel');
const joinLines = $('joinLines');
const hint = $('hint');

let sourceTab = null;
let anchor = null;
let bounds = null;
let rawText = '';
let worker = null;
let drag = null;
let busy = false;
let closing = false;
let runId = 0;

function alignOverlay() {
  const box = snapshot.getBoundingClientRect();
  Object.assign(overlay.style, {
    left: box.left + 'px', top: box.top + 'px',
    width: box.width + 'px', height: box.height + 'px'
  });
  // Store selection in normalized image coordinates so a resize does not change the crop.
  if (bounds) drawSelection(bounds);
  if (!panel.hidden) placePanel();
}

function point(event) {
  const box = overlay.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
    y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))
  };
}

function rect(start, end) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    w: Math.abs(start.x - end.x),
    h: Math.abs(start.y - end.y)
  };
}

function drawSelection(bounds) {
  selection.hidden = false;
  Object.assign(selection.style, {
    left: bounds.x * 100 + '%',
    top: bounds.y * 100 + '%',
    width: bounds.w * 100 + '%',
    height: bounds.h * 100 + '%'
  });
}

function placePanel() {
  const box = overlay.getBoundingClientRect();
  const margin = 12;
  const w = panel.offsetWidth, h = panel.offsetHeight;
  const vw = window.innerWidth, vh = window.innerHeight;
  let x = (vw - w) / 2, y = (vh - h) / 2;
  if (anchor) {
    const left = box.left + anchor.x * box.width;
    const top = box.top + anchor.y * box.height;
    const right = left + anchor.w * box.width, bottom = top + anchor.h * box.height;
    if (right + margin + w <= vw - margin) {
      x = right + margin; y = top;
    } else if (left - margin - w >= margin) {
      x = left - margin - w; y = top;
    } else if (bottom + margin + h <= vh - margin) {
      x = left; y = bottom + margin;
    } else if (top - margin - h >= margin) {
      x = left; y = top - margin - h;
    } else {
      x = right - w; y = bottom + margin;
    }
  }
  panel.style.left = Math.round(Math.max(margin, Math.min(vw - w - margin, x))) + 'px';
  panel.style.top = Math.round(Math.max(margin, Math.min(vh - h - margin, y))) + 'px';
}

function showError(message, canRetry) {
  panel.hidden = false;
  $('panelTitle').textContent = 'OCR unavailable';
  status.textContent = '';
  progress.hidden = true;
  result.hidden = true;
  errorBox.hidden = false;
  errorBox.textContent = message;
  joinLabel.hidden = true;
  copy.hidden = true;
  again.hidden = !canRetry;
  hint.hidden = true;
  placePanel();
}

function resetSelection() {
  runId++;
  drag = bounds = anchor = null;
  rawText = '';
  result.value = '';
  panel.hidden = true;
  selection.hidden = true;
  hint.hidden = false;
  $('hintText').textContent = 'Drag around the text you want to extract';
  busy = false;
}

function readText(text, join) {
  const normalized = text.normalize('NFC').replace(/\u00ad/g, '').replace(/\r\n?/g, '\n')
    .split('\n').map(line => line.trimEnd()).join('\n').trim();
  if (!join) return normalized;
  // Preserve blank-line paragraph breaks and retain actual hyphens rather than guessing.
  return normalized.split(/\n\s*\n/).map(para =>
    para.replace(/-\n\s*(?=\p{L})/gu, '-').replace(/\s*\n\s*/g, ' ')
  ).join('\n\n');
}

function crop(bounds) {
  const width = snapshot.naturalWidth;
  const height = snapshot.naturalHeight;
  const x = Math.floor(bounds.x * width);
  const y = Math.floor(bounds.y * height);
  const cropWidth = Math.max(1, Math.min(width - x, Math.ceil((bounds.x + bounds.w) * width) - x));
  const cropHeight = Math.max(1, Math.min(height - y, Math.ceil((bounds.y + bounds.h) * height) - y));
  // Modest upscaling for small screen fonts; cap memory use on high-DPI displays.
  const scale = Math.min(2, 4096 / Math.max(cropWidth, cropHeight), Math.sqrt(12000000 / (cropWidth * cropHeight)));
  const canvas = document.createElement('canvas');
  const pad = 12;
  canvas.width = Math.max(1, Math.round(cropWidth * scale)) + 2 * pad;
  canvas.height = Math.max(1, Math.round(cropHeight * scale)) + 2 * pad;
  const ctx = canvas.getContext('2d', {alpha: false});
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(snapshot, x, y, cropWidth, cropHeight, pad, pad,
    canvas.width - 2 * pad, canvas.height - 2 * pad);
  return canvas;
}

const local = path => chrome.runtime.getURL(path);

function onProgress(data) {
  if (!busy || closing) return;
  if (data.status === 'recognizing text') {
    status.textContent = 'Recognizing text… ' + Math.round(100 * data.progress) + '%';
    progress.value = data.progress;
  } else {
    status.textContent = 'Loading offline OCR…';
    progress.removeAttribute('value');
  }
}

async function makeWorker() {
  // All three paths must be explicit, otherwise Tesseract.js defaults to remote CDNs.
  return Tesseract.createWorker('eng', 1, {
    workerPath: local('vendor/core/worker.min.js'),
    corePath: local('vendor/core/tesseract-core-lstm.js'),
    langPath: local('vendor/lang'),
    workerBlobURL: false,
    cacheMethod: 'none',
    gzip: true,
    logger: onProgress
  });
}

function withTimeout(promise, ms = 90000) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => timer = setTimeout(() => reject(new Error('OCR timed out. Try a smaller region or reload the extension.')), ms))
  ]).finally(() => clearTimeout(timer));
}

async function recognize(bounds) {
  busy = true;
  const thisRun = ++runId;
  anchor = bounds;
  hint.hidden = true;
  panel.hidden = false;
  $('panelTitle').textContent = 'Reading selection';
  status.textContent = worker ? 'Recognizing text…' : 'Loading offline OCR…';
  result.hidden = errorBox.hidden = joinLabel.hidden = again.hidden = copy.hidden = true;
  progress.hidden = false;
  progress.removeAttribute('value');
  placePanel();
  try {
    const image = crop(bounds);
    if (!worker) {
      const boot = makeWorker();
      try { worker = await withTimeout(boot); }
      catch (err) {
        // If initialization eventually finishes after timeout, release that worker too.
        boot.then(w => w.terminate()).catch(() => {});
        throw err;
      }
    }
    // Closing while the worker starts must also release the newly created worker.
    if (closing || thisRun !== runId) {
      await worker.terminate();
      worker = null;
      return;
    }
    await withTimeout(worker.setParameters({tessedit_pageseg_mode: '6', user_defined_dpi: '180'}));
    const { data } = await withTimeout(worker.recognize(image));
    if (thisRun !== runId || closing) return;
    rawText = data.text || '';
    result.value = readText(rawText, joinLines.checked);
    $('panelTitle').textContent = 'Extracted text';
    status.textContent = result.value ? 'Edit or copy the text below.' : 'No text detected. Try a tighter region or zoom in.';
    progress.hidden = true;
    result.hidden = joinLabel.hidden = again.hidden = copy.hidden = false;
    copy.disabled = !result.value;
    copy.textContent = 'Copy text';
    placePanel();
    result.focus({preventScroll: true});
  } catch (error) {
    if (worker) {
      worker.terminate().catch(() => {});
      worker = null;
    }
    if (thisRun === runId && !closing) showError('Could not recognize text. ' + (error.message || error), true);
  } finally {
    if (thisRun === runId) busy = false;
  }
}

overlay.addEventListener('pointerdown', event => {
  if (busy || !panel.hidden || event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  overlay.setPointerCapture(event.pointerId);
  drag = { start: point(event), id: event.pointerId };
  bounds = rect(drag.start, drag.start);
  drawSelection(bounds);
});

overlay.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  bounds = rect(drag.start, point(event));
  drawSelection(bounds);
});

overlay.addEventListener('pointerup', event => {
  if (!drag || drag.id !== event.pointerId) return;
  bounds = rect(drag.start, point(event));
  drag = null;
  if (overlay.hasPointerCapture(event.pointerId)) overlay.releasePointerCapture(event.pointerId);
  if (bounds.w * overlay.clientWidth < 6 || bounds.h * overlay.clientHeight < 6) {
    bounds = null;
    selection.hidden = true;
    $('hintText').textContent = 'Draw a larger rectangle around the text';
    return;
  }
  drawSelection(bounds);
  recognize(bounds);
});

overlay.addEventListener('pointercancel', () => {
  if (!drag) return;
  drag = bounds = null;
  selection.hidden = true;
});

joinLines.addEventListener('change', () => {
  result.value = readText(rawText, joinLines.checked);
  copy.disabled = !result.value;
  copy.textContent = 'Copy text';
});
result.addEventListener('input', () => {
  copy.disabled = !result.value.trim();
  copy.textContent = 'Copy text';
});

copy.addEventListener('click', async () => {
  if (!result.value) return;
  try {
    await navigator.clipboard.writeText(result.value);
    status.textContent = 'Copied to clipboard';
    copy.textContent = 'Copied ✓';
  } catch {
    // A selected textarea still allows Ctrl+C if clipboard permissions are unavailable.
    result.focus();
    result.select();
    status.textContent = 'Press Ctrl+C (or Cmd+C) to copy the selected text.';
  }
});

again.addEventListener('click', resetSelection);

async function closeCapture() {
  if (closing) return;
  closing = true;
  runId++;
  if (worker) worker.terminate().catch(() => {});
  try {
    if (sourceTab != null) await chrome.tabs.update(sourceTab, {active: true});
  } catch {}
  try {
    const current = await chrome.tabs.getCurrent();
    if (current?.id != null) await chrome.tabs.remove(current.id);
    else window.close();
  } catch { window.close(); }
}

$('close').addEventListener('click', closeCapture);
$('leave').addEventListener('click', closeCapture);
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {event.preventDefault(); closeCapture();}
});
window.addEventListener('resize', alignOverlay);
new ResizeObserver(() => { if (!panel.hidden) placePanel(); }).observe(panel);

(async function init() {
  try {
    const id = location.hash.slice(1);
    const payload = await chrome.runtime.sendMessage({type: 'get-capture', id});
    sourceTab = payload?.sourceTab ?? null;
    if (!payload?.image) {
      const reason = payload?.error || 'No screenshot was received.';
      showError(reason + ' For a local file, enable “Allow access to file URLs” in the extension details. You can also launch OCR using the toolbar icon or Alt+Shift+O.', false);
      return;
    }
    snapshot.src = payload.image;
    await snapshot.decode();
    snapshot.hidden = false;
    overlay.hidden = false;
    hint.hidden = false;
    alignOverlay();
  } catch (error) {
    showError('Could not open the captured page. Close OCR and try again. ' + (error.message || error), false);
  }
})();
