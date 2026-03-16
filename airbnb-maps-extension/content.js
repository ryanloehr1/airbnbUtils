(() => {
  // ── Extract coordinates from the map DOM ──────────────────────────────────
  // Airbnb lazy-loads the map section. Once rendered, coordinates appear in:
  //   1. <gmp-advanced-marker position="LAT,LNG">
  //   2. Google logo link: maps.google.com/maps?ll=LAT,LNG
  //   3. Report error link: google.com/maps/@LAT,LNG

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

  // ── Find the Google Maps container ────────────────────────────────────────

  function findMapContainer() {
    return document.querySelector('[data-testid="map/GoogleMap"]')
      || document.querySelector('[data-testid="universal-map-controlled"]')
      || null;
  }

  // ── Inject the button ─────────────────────────────────────────────────────

  let injected = false;

  function injectButton(coords) {
    if (injected) return true;
    const map = findMapContainer();
    if (!map) return false;

    if (window.getComputedStyle(map).position === "static") {
      map.style.position = "relative";
    }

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

    // ?q=LAT,LNG drops a red pin at the exact location
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      window.open(`https://www.google.com/maps?q=${coords.lat},${coords.lng}`, "_blank", "noopener,noreferrer");
    });

    map.appendChild(btn);
    injected = true;
    return true;
  }

  // ── Main: try immediately, then watch for the map to lazy-load ───────────

  function tryInject() {
    const coords = extractCoords();
    if (!coords) return false;
    return injectButton(coords);
  }

  if (!tryInject()) {
    // Map section hasn't scrolled into view yet — watch for it
    const observer = new MutationObserver(() => {
      if (tryInject()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const onScroll = () => {
      if (tryInject()) window.removeEventListener("scroll", onScroll);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  // ── SPA navigation: re-inject when browsing listing to listing ────────────

  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      injected = false;
      setTimeout(() => {
        if (!tryInject()) {
          const obs = new MutationObserver(() => { if (tryInject()) obs.disconnect(); });
          obs.observe(document.body, { childList: true, subtree: true });
        }
      }, 1500);
    }
  }).observe(document, { subtree: true, childList: true });

})();
