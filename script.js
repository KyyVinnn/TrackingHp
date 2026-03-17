/* ════════════════════════════════════════════════════════════
   GPS TRACKER PRIBADI — Full Featured Script
   Features: Live Tracking, History, Export, Compass, Dark/Light
   ════════════════════════════════════════════════════════════ */

'use strict';

// ─── STATE ──────────────────────────────────────────────────
const state = {
  map: null,
  marker: null,
  accuracyCircle: null,
  watchId: null,
  isLive: false,
  history: [],
  heading: null,
  historyCollapsed: false,
  lastPos: null,
};

// ─── DOM REFS ────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const elLat    = $('lat');
const elLon    = $('lon');
const elAcc    = $('acc');
const elTime   = $('time');
const elStatus = $('status');
const elDot    = document.querySelector('.status-dot');
const btnGet   = $('btnGet');
const btnLive  = $('btnLive');
const btnClear = $('btnClear');

// ─── MAP INIT ────────────────────────────────────────────────
function initMap() {
  state.map = L.map('map', {
    zoomControl: true,
    attributionControl: true,
    tap: true,
  }).setView([-5.1477, 119.4327], 13); // Default: Makassar

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap',
    maxZoom: 19,
  }).addTo(state.map);

  // scale control
  L.control.scale({ imperial: false, metric: true }).addTo(state.map);
}

// ─── CUSTOM MARKER ───────────────────────────────────────────
function buildMarkerIcon() {
  return L.divIcon({
    className: '',
    html: '<div class="pulse-ring"></div>',
    iconSize:   [18, 18],
    iconAnchor: [9, 9],
    popupAnchor:[0, -12],
  });
}

// ─── SET STATUS ──────────────────────────────────────────────
function setStatus(msg, type = '') {
  elStatus.textContent = msg;
  elStatus.className = 'status-bar' + (type ? ' ' + type : '');
  const dot = elStatus.querySelector('.status-dot');
  // dot already in DOM via HTML, just update class
}

// ─── UPDATE UI ───────────────────────────────────────────────
function updateUI(pos) {
  const { latitude: lat, longitude: lon, accuracy: acc, altitude, speed, heading } = pos.coords;
  const now = new Date(pos.timestamp);

  // format
  const fmt = v => v != null ? v.toFixed(6) : '--';
  elLat.textContent  = fmt(lat);
  elLon.textContent  = fmt(lon);
  elAcc.textContent  = acc != null ? acc.toFixed(0) + ' m' : '-- m';
  elTime.textContent = now.toLocaleTimeString('id-ID');

  // accuracy color
  if (acc <= 20)       elAcc.className = 'value good';
  else if (acc <= 100) elAcc.className = 'value warn';
  else                 elAcc.className = 'value error';

  // speed
  const elSpeed = $('speed');
  if (elSpeed) {
    const kmh = speed != null ? (speed * 3.6).toFixed(1) : '0.0';
    elSpeed.textContent = kmh + ' km/h';
  }

  // altitude
  const elAlt = $('alt');
  if (elAlt) {
    elAlt.textContent = altitude != null ? altitude.toFixed(1) + ' m' : '-- m';
  }

  // compass
  updateCompass(heading);

  // map
  const latlng = [lat, lon];
  if (!state.marker) {
    state.marker = L.marker(latlng, { icon: buildMarkerIcon() }).addTo(state.map);
  } else {
    state.marker.setLatLng(latlng);
  }
  state.marker.bindPopup(
    `<b>${fmt(lat)}, ${fmt(lon)}</b><br>Akurasi: ${acc ? acc.toFixed(0) + ' m' : '?'}<br>${now.toLocaleString('id-ID')}`
  );

  if (!state.accuracyCircle) {
    state.accuracyCircle = L.circle(latlng, {
      radius: acc, color: 'var(--neon, #00ffe7)',
      fillColor: '#00ffe7', fillOpacity: 0.08,
      weight: 1, dashArray: '4 4',
    }).addTo(state.map);
  } else {
    state.accuracyCircle.setLatLng(latlng).setRadius(acc);
  }

  state.map.setView(latlng, state.map.getZoom() < 15 ? 16 : state.map.getZoom());

  // save to history
  const entry = {
    lat, lon, acc,
    alt: altitude,
    speed: speed ? (speed * 3.6) : 0,
    heading,
    time: now.toLocaleTimeString('id-ID'),
    timestamp: pos.timestamp,
  };
  state.history.unshift(entry);
  if (state.history.length > 200) state.history.pop();
  renderHistory();
  state.lastPos = entry;
}

// ─── COMPASS ─────────────────────────────────────────────────
function updateCompass(heading) {
  const elDeg = $('compassDeg');
  const elDir = $('compassDir');
  const needle = document.querySelector('.compass-needle');
  if (!elDeg) return;

  // Try device orientation heading first, fallback to GPS heading
  const deg = state.heading != null ? state.heading : (heading != null ? heading : null);

  if (deg != null) {
    const directions = ['U','TL','T','TG','S','BD','B','BL'];
    const idx = Math.round(deg / 45) % 8;
    elDeg.textContent = Math.round(deg) + '°';
    elDir.textContent = directions[idx] + ' (' + compassLabel(deg) + ')';
    if (needle) {
      needle.style.transform = `translate(-50%, -100%) rotate(${deg}deg)`;
    }
  } else {
    elDeg.textContent = '--°';
    elDir.textContent = 'Gerakkan perangkat';
  }
}

function compassLabel(deg) {
  const dirs = ['Utara','Timur Laut','Timur','Tenggara','Selatan','Barat Daya','Barat','Barat Laut'];
  return dirs[Math.round(deg / 45) % 8];
}

// ─── DEVICE ORIENTATION (compass) ────────────────────────────
function initCompass() {
  if (typeof DeviceOrientationEvent === 'undefined') return;

  // iOS 13+ requires permission
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    document.addEventListener('click', async () => {
      try {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm === 'granted') listenOrientation();
      } catch(e) {}
    }, { once: true });
  } else {
    listenOrientation();
  }
}

function listenOrientation() {
  window.addEventListener('deviceorientationabsolute', handleOrientation, true);
  window.addEventListener('deviceorientation', handleOrientation, true);
}

function handleOrientation(e) {
  let heading = null;
  if (e.webkitCompassHeading != null) {
    heading = e.webkitCompassHeading; // iOS
  } else if (e.absolute && e.alpha != null) {
    heading = (360 - e.alpha) % 360;
  } else if (e.alpha != null) {
    heading = (360 - e.alpha) % 360;
  }
  if (heading != null) {
    state.heading = heading;
    updateCompass(heading);
  }
}

// ─── GET LOCATION (ONCE) ─────────────────────────────────────
btnGet.addEventListener('click', () => {
  if (!navigator.geolocation) {
    setStatus('❌ Geolocation tidak didukung', 'error'); return;
  }
  setStatus('⏳ Mengambil lokasi…', 'loading');
  navigator.geolocation.getCurrentPosition(
    pos => {
      updateUI(pos);
      setStatus('✅ Lokasi diperoleh • Akurasi: ' + pos.coords.accuracy.toFixed(0) + ' m', 'active');
      showToast('📍 Lokasi diperbarui!');
    },
    err => handleGeoError(err),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );
});

// ─── LIVE TRACKING ───────────────────────────────────────────
btnLive.addEventListener('click', () => {
  if (!navigator.geolocation) {
    setStatus('❌ Geolocation tidak didukung', 'error'); return;
  }

  if (state.isLive) {
    // STOP
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
    state.isLive = false;
    btnLive.textContent = '🔴 Live Tracking';
    btnLive.classList.remove('active');
    setStatus('⏸ Live tracking dihentikan', '');
    showToast('⏹ Tracking berhenti');
  } else {
    // START
    state.isLive = true;
    btnLive.textContent = '⏹ Stop Tracking';
    btnLive.classList.add('active');
    setStatus('📡 Memulai live tracking…', 'loading');

    state.watchId = navigator.geolocation.watchPosition(
      pos => {
        updateUI(pos);
        setStatus(`📡 LIVE • ±${pos.coords.accuracy.toFixed(0)} m • ${new Date(pos.timestamp).toLocaleTimeString('id-ID')}`, 'active');
      },
      err => {
        handleGeoError(err);
        // auto-stop on error
        state.isLive = false;
        btnLive.textContent = '🔴 Live Tracking';
        btnLive.classList.remove('active');
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 1000 }
    );
  }
});

// ─── ERROR HANDLER ───────────────────────────────────────────
function handleGeoError(err) {
  const msgs = {
    1: '🔒 Izin lokasi ditolak',
    2: '📡 Sinyal GPS tidak tersedia',
    3: '⏱ Timeout — coba lagi',
  };
  const msg = msgs[err.code] || '❌ Error: ' + err.message;
  setStatus(msg, 'error');
  showToast(msg);
}

// ─── RESET ───────────────────────────────────────────────────
btnClear.addEventListener('click', () => {
  if (state.isLive) btnLive.click(); // stop live first
  if (state.marker)        { state.map.removeLayer(state.marker); state.marker = null; }
  if (state.accuracyCircle){ state.map.removeLayer(state.accuracyCircle); state.accuracyCircle = null; }
  state.history = [];
  state.lastPos = null;

  elLat.textContent  = '--';
  elLon.textContent  = '--';
  elAcc.textContent  = '-- m';
  elAcc.className    = 'value';
  elTime.textContent = '--:--:--';
  const elSpeed = $('speed');
  const elAlt   = $('alt');
  if (elSpeed) elSpeed.textContent = '0.0 km/h';
  if (elAlt)   elAlt.textContent   = '-- m';

  renderHistory();
  setStatus('🗑️ Data direset', '');
  showToast('🗑️ Semua data dihapus');
  state.map.setView([-5.1477, 119.4327], 13);
  updateCompass(null);
});

// ─── HISTORY PANEL ───────────────────────────────────────────
function renderHistory() {
  const list = $('historyList');
  const badge = $('historyBadge');
  if (!list) return;
  if (badge) badge.textContent = state.history.length;

  if (state.history.length === 0) {
    list.innerHTML = '<div class="history-empty">Belum ada riwayat lokasi</div>';
    return;
  }

  list.innerHTML = state.history.map((h, i) => `
    <div class="history-item" onclick="flyToHistory(${h.lat},${h.lon})">
      <span class="h-idx">#${state.history.length - i}</span>
      <span class="h-coords">${h.lat.toFixed(5)}, ${h.lon.toFixed(5)}</span>
      <span class="h-acc">±${h.acc ? h.acc.toFixed(0) : '?'}m</span>
      <span class="h-time">${h.time}</span>
    </div>
  `).join('');
}

window.flyToHistory = function(lat, lon) {
  state.map.setView([lat, lon], 17);
  showToast(`📌 ${lat.toFixed(5)}, ${lon.toFixed(5)}`);
};

// ─── TOGGLE HISTORY ──────────────────────────────────────────
const historyPanel = document.querySelector('.history-panel');
const historyHeader = document.querySelector('.history-header');
if (historyHeader) {
  historyHeader.addEventListener('click', (e) => {
    // don't collapse when clicking buttons
    if (e.target.closest('.icon-btn')) return;
    state.historyCollapsed = !state.historyCollapsed;
    historyPanel.classList.toggle('collapsed', state.historyCollapsed);
    $('collapseIcon').textContent = state.historyCollapsed ? '▶' : '▼';
  });
}

// ─── EXPORT CSV ──────────────────────────────────────────────
window.exportCSV = function() {
  if (!state.history.length) { showToast('⚠️ Tidak ada data'); return; }
  const header = 'No,Latitude,Longitude,Akurasi(m),Ketinggian(m),Kecepatan(km/h),Arah,Waktu\n';
  const rows = state.history.map((h, i) =>
    `${state.history.length - i},${h.lat.toFixed(7)},${h.lon.toFixed(7)},${(h.acc||0).toFixed(1)},${h.alt!=null?h.alt.toFixed(1):''},${h.speed!=null?h.speed.toFixed(2):''},${h.heading!=null?h.heading.toFixed(1):''},${h.time}`
  ).join('\n');
  downloadText(header + rows, 'gps-track-' + dateStamp() + '.csv', 'text/csv');
  showToast('📥 CSV diunduh!');
};

// ─── EXPORT GPX ──────────────────────────────────────────────
window.exportGPX = function() {
  if (!state.history.length) { showToast('⚠️ Tidak ada data'); return; }
  const pts = [...state.history].reverse().map(h =>
    `  <trkpt lat="${h.lat.toFixed(7)}" lon="${h.lon.toFixed(7)}">
    ${h.alt != null ? `<ele>${h.alt.toFixed(1)}</ele>` : ''}
    <time>${new Date(h.timestamp).toISOString()}</time>
    <extensions><speed>${(h.speed||0).toFixed(2)}</speed></extensions>
  </trkpt>`
  ).join('\n');
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="GPS Tracker Pribadi">
  <trk><name>Track ${dateStamp()}</name><trkseg>
${pts}
  </trkseg></trk>
</gpx>`;
  downloadText(gpx, 'gps-track-' + dateStamp() + '.gpx', 'application/gpx+xml');
  showToast('📥 GPX diunduh!');
};

// ─── COPY COORDS ─────────────────────────────────────────────
window.copyCoords = function() {
  if (!state.lastPos) { showToast('⚠️ Ambil lokasi dulu'); return; }
  const txt = `${state.lastPos.lat.toFixed(7)},${state.lastPos.lon.toFixed(7)}`;
  navigator.clipboard.writeText(txt).then(() => {
    showToast('📋 Koordinat disalin!');
  }).catch(() => {
    prompt('Salin koordinat:', txt);
  });
};

// ─── HELPERS ─────────────────────────────────────────────────
function downloadText(content, filename, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function dateStamp() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

// ─── TOAST ───────────────────────────────────────────────────
let toastTimer;
function showToast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

// ─── THEME TOGGLE ────────────────────────────────────────────
const themeBtn = $('themeBtn');
if (themeBtn) {
  themeBtn.addEventListener('click', () => {
    document.body.classList.toggle('light');
    const isLight = document.body.classList.contains('light');
    themeBtn.textContent = isLight ? '🌙' : '☀️';
    localStorage.setItem('gps-theme', isLight ? 'light' : 'dark');
  });
  // restore
  if (localStorage.getItem('gps-theme') === 'light') {
    document.body.classList.add('light');
    themeBtn.textContent = '🌙';
  }
}

// ─── BOOT ────────────────────────────────────────────────────
initMap();
initCompass();
renderHistory();

// auto-request location on load after short delay
setTimeout(() => {
  if (navigator.geolocation) {
    setStatus('⏳ Mendapatkan lokasi awal…', 'loading');
    navigator.geolocation.getCurrentPosition(
      pos => {
        updateUI(pos);
        setStatus('✅ Siap • Akurasi: ' + pos.coords.accuracy.toFixed(0) + ' m', 'active');
      },
      err => setStatus('📍 Izinkan akses lokasi untuk mulai', ''),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }
}, 500);
