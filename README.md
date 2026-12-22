# Scry

Offline, region-based text extraction for Chrome and Brave.

## Install

1. Extract the ZIP and keep the extracted folder on disk.
2. Open `brave://extensions/` or `chrome://extensions/`.
3. Enable **Developer mode**, select **Load unpacked**, and choose the **Scry** folder containing `manifest.json`.
4. To use downloaded PDFs, open the extension's **Details** and enable **Allow access to file URLs**.

## Use

1. Right-click a PDF or webpage and choose **Extract text (OCR)**.
2. Drag a box around the text.
3. Edit the result if needed, then select **Copy text**.

Uncheck **Join lines** to keep OCR line breaks. Select **Select again** to read another region of the same captured page. Press **Esc** or the close button to return to the original tab.

If the PDF viewer does not show the extension's context menu, use the Scry toolbar icon or press **Alt+Shift+O**. You can pin the icon from the extensions menu and change the shortcut at `brave://extensions/shortcuts` or `chrome://extensions/shortcuts`.

## Limits

- Scry captures only the visible page region. Zoom in first for small or blurred print.
- English is bundled; other languages and mathematical notation are not specifically supported.
- Select one contiguous text column at a time for best results.
- Selection and results appear in a temporary adjacent tab showing the captured page. Press **Esc** to return to the original tab.

## How it works

Scry captures the visible tab and opens a frozen screenshot for selection. It does not modify the original page or PDF viewer. OCR runs locally using Tesseract.js 7.0.0, Tesseract.js-core 7.0.0 (WASM/LSTM), and English trained data from Debian's tessdata_fast package. See `vendor/` for licenses.

Scry uses no API keys, remote services, analytics, runtime downloads, or generative AI. Screenshots and recognized text are not saved by the extension: the screenshot passes through memory to the selection page, and closing that page discards its image and text. The clipboard retains whatever you copy.

The extension requests three permissions:

- `activeTab` to capture on demand.
- `contextMenus` to provide the right-click entry.
- `clipboardWrite` to copy text.

It does not request blanket website access.
