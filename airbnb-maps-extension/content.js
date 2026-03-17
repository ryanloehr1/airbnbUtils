/**
 * Better Airbnb — content.js v3
 * Search page: auto-paginate to accumulate listings, sort by price/rating, filter by min rating
 * Listing page: Google Maps pin button
 */

(() => {
  const LOG = (...a) => console.log("[BetterAirbnb]", ...a);

  const isSearchPage  = () => /\/s\//.test(location.pathname);
  const isListingPage = () => /\/rooms\//.test(location.pathname);

  // ─────────────────────────────────────────────────────────────────────────
  // ⚙️  CONFIGURATION — edit these values to tune behaviour
  // ─────────────────────────────────────────────────────────────────────────

  const CONFIG = {
    // Maximum number of ADDITIONAL pages to auto-load beyond the first.
    // Each page has ~18 listings, so:
    //   4  extra pages →  ~90 listings total
    //   9  extra pages → ~180 listings total
    //   19 extra pages → ~380 listings total
    MAX_EXTRA_PAGES: 4,

    // How long to wait after clicking "next page" before reading new cards (ms).
    // Increase if cards aren't fully loading on slower connections.
    PAGE_LOAD_WAIT_MS: 14400,

    // Delay between pagination clicks to avoid hammering Airbnb (ms).
    PAGE_CLICK_DELAY_MS: 500,
  };

  // ─────────────────────────────────────────────────────────────────────────
  // STATE
  // ─────────────────────────────────────────────────────────────────────────

  let allCards         = [];
  let gridContainer    = null;
  let panelBuilt       = false;
  let isPaginating     = false;
  let currentSort      = "default";
  let currentMinRating = 0;
  let searchObserver   = null;

  // ─────────────────────────────────────────────────────────────────────────
  // CARD DISCOVERY
  // ─────────────────────────────────────────────────────────────────────────

  function findCardElements() {
    const titleEls = document.querySelectorAll('[data-testid="listing-card-title"]');
    if (!titleEls.length) return [];

    const cards = Array.from(titleEls).map(titleEl => {
      let el = titleEl;
      for (let i = 0; i < 12; i++) {
        const parent = el.parentElement;
        if (!parent) break;
        if (parent.querySelectorAll('[data-testid="listing-card-title"]').length > 1) break;
        el = parent;
      }
      return el;
    });

    return [...new Set(cards)];
  }

  // ─────────────────────────────────────────────────────────────────────────
  // CARD PARSING
  // ─────────────────────────────────────────────────────────────────────────

  function parseCard(cardEl) {
    // --- Rating ---
    let rating = null;
    cardEl.querySelectorAll('span').forEach(s => {
      if (rating !== null) return;
      const lbl = s.getAttribute('aria-label') || '';
      const m = lbl.match(/([\d.]+)\s+out of 5/i);
      if (m) rating = parseFloat(m[1]);
    });
    if (rating === null) {
      cardEl.querySelectorAll('span[aria-hidden="true"]').forEach(s => {
        if (rating !== null) return;
        const m = s.textContent.trim().match(/^([45]\.\d{1,2})\s*\(/);
        if (m) rating = parseFloat(m[1]);
      });
    }

    // --- Price ---
    let price = null;
    cardEl.querySelectorAll('span').forEach(s => {
      if (price !== null) return;
      const lbl = (s.getAttribute('aria-label') || '').replace(/,/g, '');
      const m = lbl.match(/\$([\d]+)/);
      if (m) price = parseInt(m[1]);
    });
    if (price === null) {
      cardEl.querySelectorAll('span').forEach(s => {
        if (price !== null) return;
        const t = s.textContent.trim().replace(/,/g, '');
        const m = t.match(/^\$([\d]{2,6})\s+for\s+\d+\s+nights?$/i);
        if (m) price = parseInt(m[1]);
      });
    }
    if (price === null) {
      cardEl.querySelectorAll('span').forEach(s => {
        if (price !== null) return;
        const t = s.textContent.trim().replace(/,/g, '');
        const m = t.match(/^\$([\d]{2,6})$/);
        if (m) price = parseInt(m[1]);
      });
    }

    // --- Link for deduplication ---
    const link = cardEl.querySelector('a[href*="/rooms/"]');
    const href = link ? link.getAttribute('href').split('?')[0] : null;

    // --- Title ---
    const titleEl = cardEl.querySelector('[data-testid="listing-card-title"]');
    const title = titleEl ? titleEl.textContent.trim().slice(0, 50) : "(no title)";

    return { el: cardEl, price, rating, title, href };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // APPLY SORT + FILTER
  // ─────────────────────────────────────────────────────────────────────────

  function applyToGrid() {
    if (!allCards.length || !gridContainer) return;

    allCards = allCards.map(c => ({ ...parseCard(c.el), href: c.href }));

    // Filter
    allCards.forEach(c => {
      const hide = currentMinRating > 0 && c.rating !== null && c.rating < currentMinRating;
      c.el.style.display = hide ? "none" : "";
    });

    // Sort
    if (currentSort !== "default") {
      const visible = allCards.filter(c => c.el.style.display !== "none");
      visible.sort((a, b) => {
        if (currentSort === "price-asc")   return (a.price  ?? Infinity) - (b.price  ?? Infinity);
        if (currentSort === "price-desc")  return (b.price  ?? -1)       - (a.price  ?? -1);
        if (currentSort === "rating-desc") return (b.rating ?? -1)       - (a.rating ?? -1);
        return 0;
      });
      const hidden = allCards.filter(c => c.el.style.display === "none");
      [...visible, ...hidden].forEach(c => gridContainer.appendChild(c.el));
    }

    // Update count
    const countEl = document.getElementById("bnb-count");
    if (countEl) {
      const vis = allCards.filter(c => c.el.style.display !== "none").length;
      countEl.textContent = `${vis} / ${allCards.length} shown`;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // AUTO-PAGINATION
  // ─────────────────────────────────────────────────────────────────────────

  function findNextButton() {
    const byAria = document.querySelector('[aria-label="Next"]');
    if (byAria && !byAria.disabled) return byAria;

    const byTest = document.querySelector('[data-testid="pagination-next-btn"]');
    if (byTest && !byTest.disabled) return byTest;

    const all = [...document.querySelectorAll('button, a[role="button"]')];
    return all.find(el => {
      if (el.disabled) return false;
      const txt = el.textContent.trim();
      const lbl = el.getAttribute('aria-label') || '';
      return txt === 'Next' || lbl === 'Next' || txt.toLowerCase().includes('next page');
    }) || null;
  }

  function setStatus(msg) {
    const el = document.getElementById("bnb-status");
    if (!el) return;
    el.textContent = msg;
    el.style.display = msg ? "inline" : "none";
  }

  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function waitForNewCards(seenHrefs) {
    return new Promise(resolve => {
      const start = Date.now();
      const check = () => {
        const cards = findCardElements();
        const hasNew = cards.some(cardEl => {
          const link = cardEl.querySelector('a[href*="/rooms/"]');
          const href = link ? link.getAttribute('href').split('?')[0] : null;
          return href && !seenHrefs.has(href);
        });
        if (hasNew || Date.now() - start > 5000) resolve();
        else setTimeout(check, 200);
      };
      check();
    });
  }

  async function runPagination() {
    if (isPaginating) return;
    isPaginating = true;

    const loadBtn = document.getElementById("bnb-load-btn");
    if (loadBtn) { loadBtn.disabled = true; loadBtn.textContent = "Loading…"; }

    // Pause mutation observer while we drive pagination
    if (searchObserver) searchObserver.disconnect();

    const seenHrefs = new Set(allCards.map(c => c.href).filter(Boolean));
    let pagesLoaded = 0;

    for (let page = 0; page < CONFIG.MAX_EXTRA_PAGES; page++) {
      setStatus(`Loading page ${page + 2} of up to ${CONFIG.MAX_EXTRA_PAGES + 1}…`);

      const nextBtn = findNextButton();
      if (!nextBtn) {
        LOG("No next button — end of results");
        break;
      }

      await delay(CONFIG.PAGE_CLICK_DELAY_MS);
      nextBtn.click();
      LOG(`Clicked next → page ${page + 2}`);

      await waitForNewCards(seenHrefs);
      await delay(CONFIG.PAGE_LOAD_WAIT_MS);

      // Harvest new cards and move them into our grid container
      const freshCards = findCardElements();
      let newCount = 0;
      freshCards.forEach(cardEl => {
        const parsed = parseCard(cardEl);
        const id = parsed.href || parsed.title;
        if (!seenHrefs.has(id)) {
          seenHrefs.add(id);
          gridContainer.appendChild(cardEl);
          allCards.push(parsed);
          newCount++;
        }
      });

      pagesLoaded++;
      LOG(`Page ${page + 2}: +${newCount} new cards (total: ${allCards.length})`);

      // Hide Airbnb's own pagination nav since we've taken over
      document.querySelectorAll('nav[aria-label*="pagination" i], [data-testid*="pagination"]')
        .forEach(el => { el.style.display = "none"; });

      if (newCount === 0) {
        LOG("No new cards — stopping");
        break;
      }
    }

    isPaginating = false;

    if (loadBtn) {
      loadBtn.textContent = `✓ ${allCards.length} listings loaded`;
      loadBtn.style.background = "#e8f5e9";
      loadBtn.style.color = "#2e7d32";
      loadBtn.style.borderColor = "#a5d6a7";
    }

    setStatus(`${allCards.length} listings across ${pagesLoaded + 1} pages`);
    applyToGrid();
    LOG(`✅ Done — ${allCards.length} total cards from ${pagesLoaded + 1} pages`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // BUILD PANEL
  // ─────────────────────────────────────────────────────────────────────────

  function buildPanel() {
    if (panelBuilt || document.getElementById("bnb-panel")) return;

    const panel = document.createElement("div");
    panel.id = "bnb-panel";
    panel.innerHTML = `
      <span class="bnb-logo">✦ Better Airbnb</span>

      <div class="bnb-group">
        <label class="bnb-lbl" for="bnb-sort">Sort</label>
        <select id="bnb-sort" class="bnb-sel">
          <option value="default">Default</option>
          <option value="price-asc">Price ↑</option>
          <option value="price-desc">Price ↓</option>
          <option value="rating-desc">Rating ↓</option>
        </select>
      </div>

      <div class="bnb-group">
        <label class="bnb-lbl" for="bnb-rating">Min rating</label>
        <select id="bnb-rating" class="bnb-sel">
          <option value="0">Any</option>
          <option value="4.0">4.0 +</option>
          <option value="4.5">4.5 +</option>
          <option value="4.7">4.7 +</option>
          <option value="4.9">4.9 +</option>
        </select>
      </div>

      <button id="bnb-load-btn" class="bnb-load-btn">⬇ Load more pages 1</button>

      <span id="bnb-status" class="bnb-status"></span>
      <span id="bnb-count" class="bnb-count"></span>
    `;

    const insertTargets = [
      () => document.querySelector('[data-testid="stays-search-results"]'),
      () => document.querySelector('[data-testid="search-results"]'),
      () => document.querySelector('main section'),
      () => document.querySelector('main'),
    ];
    let inserted = false;
    for (const getTarget of insertTargets) {
      const t = getTarget();
      if (t) { t.insertAdjacentElement("beforebegin", panel); inserted = true; break; }
    }
    if (!inserted) document.body.insertAdjacentElement("afterbegin", panel);

    document.getElementById("bnb-sort").addEventListener("change", e => {
      currentSort = e.target.value;
      applyToGrid();
    });
    document.getElementById("bnb-rating").addEventListener("change", e => {
      currentMinRating = parseFloat(e.target.value);
      applyToGrid();
    });
    document.getElementById("bnb-load-btn").addEventListener("click", runPagination);

    panelBuilt = true;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // SEARCH INIT
  // ─────────────────────────────────────────────────────────────────────────

  function initSearch() {
    LOG("Search page — waiting for cards…");
    let attempts = 0;

    function tryDiscover() {
      attempts++;
      const cards = findCardElements();

      if (cards.length >= 2) {
        LOG(`✅ Found ${cards.length} initial cards`);
        gridContainer = cards[0].parentElement;
        allCards = cards.map(parseCard);
        buildPanel();
        applyToGrid();

        searchObserver = new MutationObserver(() => {
          if (isPaginating) return;
          const fresh = findCardElements();
          if (fresh.length && fresh.length !== allCards.length) {
            LOG(`Grid refreshed externally: ${allCards.length} → ${fresh.length}`);
            allCards = fresh.map(parseCard);
            gridContainer = fresh[0].parentElement;
            applyToGrid();
          }
        });
        searchObserver.observe(gridContainer, { childList: true });
        return;
      }

      if (attempts < 60) setTimeout(tryDiscover, 500);
      else LOG("❌ Gave up finding cards");
    }

    tryDiscover();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // LISTING PAGE — Google Maps pin (unchanged)
  // ─────────────────────────────────────────────────────────────────────────

  function extractCoords() {
    const marker = document.querySelector("gmp-advanced-marker[position]");
    if (marker) {
      const parts = marker.getAttribute("position").split(",");
      const lat = parseFloat(parts[0]), lng = parseFloat(parts[1]);
      if (!isNaN(lat) && !isNaN(lng)) return { lat, lng };
    }
    const logoLink = document.querySelector('a[href*="maps.google.com/maps?ll="]');
    if (logoLink) {
      const m = logoLink.getAttribute("href").match(/[?&]ll=(-?\d+\.?\d*),(-?\d+\.?\d*)/);
      if (m) return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
    }
    const atLink = document.querySelector('a[href*="google.com/maps/@"]');
    if (atLink) {
      const m = atLink.getAttribute("href").match(/@(-?\d+\.?\d*),(-?\d+\.?\d*)/);
      if (m) return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
    }
    return null;
  }

  function findMapContainer() {
    return document.querySelector('[data-testid="map/GoogleMap"]')
        || document.querySelector('[data-testid="universal-map-controlled"]')
        || null;
  }

  let mapBtnInjected = false;
  function tryInjectMapButton() {
    if (mapBtnInjected) return true;
    const coords = extractCoords();
    if (!coords) return false;
    const map = findMapContainer();
    if (!map) return false;
    if (window.getComputedStyle(map).position === "static") map.style.position = "relative";

    const btn = document.createElement("button");
    btn.id = "airbnb-gmaps-btn";
    btn.title = "Open in Google Maps";
    btn.setAttribute("aria-label", "Open in Google Maps");
    btn.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5S10.62 6.5 12 6.5s2.5 1.12 2.5 2.5S13.38 11.5 12 11.5z"/>
      </svg>
      <span>Open in Google Maps</span>
    `;
    btn.addEventListener("click", e => {
      e.stopPropagation();
      window.open(`https://www.google.com/maps?q=${coords.lat},${coords.lng}`, "_blank", "noopener,noreferrer");
    });
    map.appendChild(btn);
    mapBtnInjected = true;
    LOG("✅ Maps button injected");
    return true;
  }

  function initListing() {
    if (!tryInjectMapButton()) {
      const obs = new MutationObserver(() => { if (tryInjectMapButton()) obs.disconnect(); });
      obs.observe(document.body, { childList: true, subtree: true });
      window.addEventListener("scroll", function s() {
        if (tryInjectMapButton()) window.removeEventListener("scroll", s);
      }, { passive: true });
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // BOOT + SPA NAV
  // ─────────────────────────────────────────────────────────────────────────

  function boot() {
    if (isSearchPage())  initSearch();
    if (isListingPage()) initListing();
  }

  boot();

  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      mapBtnInjected = false;
      allCards = [];
      gridContainer = null;
      panelBuilt = false;
      isPaginating = false;
      currentSort = "default";
      currentMinRating = 0;
      if (searchObserver) { searchObserver.disconnect(); searchObserver = null; }
      setTimeout(boot, 1200);
    }
  }).observe(document, { subtree: true, childList: true });

})();