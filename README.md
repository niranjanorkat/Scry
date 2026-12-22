# Still OCR

Offline, region-based text extraction for Chrome and Brave.

## Install

1. Extract the ZIP.
2. Open `brave://extensions/` or `chrome://extensions/`.
3. Enable **Developer mode**, choose **Load unpacked**, and select the extracted **StillOCR** folder (the folder containing `manifest.json`).
4. For downloaded PDFs, open the extension's **Details** and enable **Allow access to file URLs**.

Keep the extracted folder on disk while using the extension.

## Use

Right-click a PDF or webpage → **Extract text (OCR)** → drag a box around the text → **Copy text**.

The result is editable. Uncheck **Join lines** to keep OCR line breaks. Click **Select again** to OCR another region of the same captured page. Press **Esc** or the close button to return to the original tab.

If the PDF viewer does not expose the extension context menu, click the Still OCR toolbar icon (pin it in the extensions menu), or use **Alt+Shift+O**. Change the shortcut at `brave://extensions/shortcuts` or `chrome://extensions/shortcuts`.

## Implementation

- Manifest V3; screenshot via `chrome.tabs.captureVisibleTab`, followed by selection over an automatically opened frozen screenshot. The original viewer is not modified.
- Tesseract.js 7.0.0, Tesseract.js-core 7.0.0 (WASM/LSTM), and English trained data from Debian's tessdata_fast package, included locally; see `vendor/` for licenses.
- No API keys, remote services, analytics, downloads at runtime, or generative AI. Tesseract uses a local trained OCR recognition model.
- No screenshot/history storage by the extension. A screenshot is handed from the background worker to the selection page in memory; closing that page discards its image and text. The clipboard retains whatever you copy.
- Permissions: `activeTab` (capture on demand), `contextMenus` (right-click entry), `clipboardWrite` (copy). No blanket website access.

## Limits

Only the visible page region is captured. Zoom in first for small or blurred print. English is bundled; other languages and mathematical notation are not specifically supported. Select one contiguous text column at a time for best results. The PDF viewer itself cannot be modified by ordinary extension scripts, so the selection/result UI is a temporary adjacent tab displaying the captured pixels. Esc returns to the PDF.

## Validation

Tested locally: Tesseract engine, browser WebAssembly worker, rectangular selection and cropping, recognizing a three-line text sample, line joining, editable text, clipboard, reselect, return handler, and no outbound HTTP requests. Browser UI testing used headless Chromium 143 with mocked extension APIs. Background handlers were separately tested with mocked Chrome APIs. Native PDF capture, the browser's real context-menu entry, and Brave installation have not yet been verified end to end.
