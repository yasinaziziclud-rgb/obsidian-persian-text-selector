# Persian Select Helper

Better mouse selection for Persian and other right-to-left text in Obsidian, in both the editor and PDF files.

## Features
- Detects direction per line so that selection does not jump.
- Treats the zero-width non-joiner (ZWNJ) as part of a word.
- Floating toolbar: copy, cut, paste, select paragraph, bold, italic, strikethrough, highlight, code and internal link.
- Custom PDF selection engine that follows the visual reading order.

## Installation
1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put them in `<your vault>/.obsidian/plugins/persian-select-helper/`.
3. Restart Obsidian, then enable **Persian Select Helper** under Settings → Community plugins.

## Usage
- **Editor:** select text with the mouse and use the floating toolbar.
- **PDF:** drag to select, double-click for a word, triple-click for a paragraph, Shift+click to extend. Copy with Ctrl/Cmd+C.
- **Commands:** toggle the Persian selection fix, or select the whole paragraph.
- **Settings:** choose toolbar buttons, turn features on or off, and set a custom font.

## Privacy
The plugin reads the clipboard only when you press the paste button, and writes to it when you copy or cut. It makes no network requests.

## License
MIT

---

## فارسی
انتخاب بهتر متن فارسی با ماوس در ویرایشگر و فایل‌های PDF، با پشتیبانی از نیم‌فاصله و نوار ابزار شناور.
