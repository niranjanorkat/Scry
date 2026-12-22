/* Capture before opening the selection page; do not inject into restricted PDFs. */
const captures = new Map();
const pending = new Set();
const MENU_ID = 'still-ocr-region';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Extract text (OCR)',
      contexts: ['all']
    }, () => {
      if (chrome.runtime.lastError) console.error(chrome.runtime.lastError.message);
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID) startCapture(tab);
});

chrome.action.onClicked.addListener(startCapture);

async function startCapture(tab) {
  if (!tab || tab.id == null || tab.windowId == null || pending.has(tab.windowId)) return;
  if (tab.url?.startsWith(chrome.runtime.getURL('select.html'))) return;
  pending.add(tab.windowId);
  let payload = { sourceTab: tab.id };
  try {
    const [active] = await chrome.tabs.query({active: true, windowId: tab.windowId});
    if (active?.id !== tab.id) throw new Error('The active tab changed. Return to your PDF and try again.');
    payload.image = await chrome.tabs.captureVisibleTab(tab.windowId, {format: 'png'});
    const [after] = await chrome.tabs.query({active: true, windowId: tab.windowId});
    if (after?.id !== tab.id) throw new Error('The active tab changed during capture. Please try again.');
  } catch (error) {
    payload = {
      sourceTab: tab.id,
      error: String(error.message || error)
    };
  }
  const id = crypto.randomUUID();
  captures.set(id, payload);
  // Only transient process memory; no screenshots or OCR text are saved to disk.
  setTimeout(() => captures.delete(id), 60000);
  try {
    await chrome.tabs.create({
      windowId: tab.windowId,
      index: tab.index + 1,
      openerTabId: tab.id,
      active: true,
      url: chrome.runtime.getURL('select.html') + '#' + id
    });
  } catch (error) {
    captures.delete(id);
    console.error('Could not open OCR selection:', error);
  } finally {
    pending.delete(tab.windowId);
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'get-capture' || sender.id !== chrome.runtime.id ||
      sender.url?.split('#')[0] !== chrome.runtime.getURL('select.html')) return;
  const id = message.id;
  if (typeof id !== 'string') return;
  const payload = captures.get(id);
  captures.delete(id);
  respond(payload || {error: 'This capture has expired. Close this tab and launch OCR again.'});
});
