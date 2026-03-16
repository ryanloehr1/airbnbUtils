# Airbnb → Google Maps Extension

A lightweight Chrome/Edge browser extension that overlays a **"Open in Google Maps"** button on every Airbnb listing page. Clicking it opens the exact listing location in Google Maps so you can pan around, get directions, explore the neighbourhood, and more.

---

## Installation (Chrome / Edge)

1. **Unzip** this folder somewhere permanent on your computer (e.g. `~/extensions/airbnb-maps`).
2. Open Chrome and go to **chrome://extensions** (or Edge: **edge://extensions**).
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **"Load unpacked"** and select the unzipped folder.
5. The extension is now active. Open any Airbnb listing and scroll to the map — you'll see the button in the top-right corner of the map.

---

## How it works

- The content script (`content.js`) runs on `airbnb.com/rooms/*` pages.
- It extracts the listing's latitude and longitude from the page's embedded JSON data (`__NEXT_DATA__` or inline `<script>` tags).
- It then finds the Google Maps container on the page and appends a styled button.
- Clicking the button opens `https://www.google.com/maps?q=LAT,LNG` in a new tab.
- The script handles Airbnb's SPA navigation, so it re-injects automatically when you browse from listing to listing without a full page reload.

---

## Files

```
airbnb-maps-extension/
├── manifest.json   — Extension manifest (MV3)
├── content.js      — Main content script
├── styles.css      — Button styles
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Button doesn't appear | Scroll to the map section and wait a second; Airbnb lazy-loads it |
| Coordinates seem wrong | Airbnb sometimes shows a fuzzy pin for privacy; the coords extracted are what Airbnb itself shows |
| Doesn't work after a Chrome update | Go to `chrome://extensions`, find the extension, and click the refresh icon |

---

## Privacy

This extension:
- Reads page content only on `airbnb.com/rooms/*` URLs.
- Makes **no network requests** of its own.
- Sends no data anywhere — it just constructs a Google Maps URL and opens it.
