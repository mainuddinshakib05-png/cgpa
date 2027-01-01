/* UIU Bus Tracking: verified driver + student live location on a live map.
   Driver identity = admin-issued code, checked on the server for every update.
   Student identity = name + UIU student ID check on the server.
   Locations are only shown while fresh (<2 minutes) and can be stopped anytime. */
(() => {
  "use strict";
  const UIU = { lat: 23.798038, lng: 90.449842, name: "UIU Campus" };
  /* Official UIU routes (uiu.ac.bd/uiu-transportation-service + latest transport notices) */
  const UIU_ROUTES = [
    { id: "Route-01", name: "Dhanmondi → UIU", stops: "Zigatola → Dhanmondi Keari Plaza → Shankar → Mohammadpur BRTC → Manik Mia Avenue → Farmgate → Kakoli → Gulshan 2 → Notun Bazar → UIU" },
    { id: "Route-02", name: "Palashi → UIU", stops: "Palashi → Azimpur → Dhaka College → City College → West Kalabagan → Panthapath → Farmgate → Kakoli → Gulshan 2 → Notun Bazar → UIU" },
    { id: "Route-03", name: "Mirpur → UIU", stops: "Technical → Mirpur 1 → Mirpur 2 → Mirpur 10 → Mirpur 11 → Mirpur 12 → ECB Chattar (Kalshi) → Kuril Flyover → Notun Bazar → UIU" },
    { id: "Route-04", name: "Signboard → UIU", stops: "Signboard Mor → Hanif Flyover → Manik Nagar → Mugdapara → Bashabo → Khilgaon Police Fari → Abul Hotel → Rampura Bridge → Aftab Nagar → Sunvally → UIU" },
    { id: "Route-05", name: "Jatrabari → UIU", stops: "Jatrabari Mor → Manik Nagar → Mugdapara → Bashabo → Khilgaon Police Fari → Abul Hotel → Rampura Bridge → Aftab Nagar → Sunvally → UIU" },
    { id: "Route-06", name: "Uttara → UIU", stops: "Abdullahpur → House Building → Azampur → Jashimuddin → Airport → Khilkhet → Kuril Flyover → 300 ft → Bashundhara → UIU" },
    { id: "Shuttle-Kuril", name: "Kuril Shuttle", stops: "UIU → Bashundhara → 300 ft Road → Kuril BRTC Bus Stand → UIU" },
    { id: "Shuttle-EWU", name: "EWU Shuttle", stops: "East West University Gate → Lohar Bridge → Bottola → UIU" }
  ];
  const routeLabel = r => `${r.id} · ${r.name}`;
  let selectedRoute = localStorage.getItem("uiuBusRoute") || "";
  const routeMatch = value => !selectedRoute || String(value || "").startsWith(selectedRoute);
  const config = window.UIU_SUPABASE_CONFIG || {};
  const client = (window.supabase?.createClient && config.url && config.anonKey)
    ? window.supabase.createClient(config.url, config.anonKey) : null;
  const el = id => document.getElementById(id);
  const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  let map = null, busLayer = null, studentLayer = null, myMarker = null;
  let pollTimer = null, myPos = null, buses = [], students = [];
  let driverWatch = null, studentWatch = null, wakeLock = null;
  let lastDriverSend = 0, lastStudentSend = 0, prevDriver = null, prevStudent = null;

  async function ensureSession() {
    if (!client) throw new Error("Bus service is not configured.");
    let { data } = await client.auth.getSession();
    if (!data.session) {
      const r = await client.auth.signInAnonymously();
      if (r.error) throw r.error;
    }
  }
  function haversineKm(a, b) {
    const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function etaText(distKm, speedKmh) {
    if (distKm < 0.05) return "pray pouche geche";
    if (speedKmh < 2) return "bus ekhon theme ache";
    const speed = speedKmh >= 5 ? speedKmh : 18; // Dhaka average when crawling
    const mins = Math.round(distKm / speed * 60);
    return mins <= 1 ? "~1 min" : `~${mins} min`;
  }
  function agoText(iso) {
    const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    return s < 60 ? `${s}s age` : `${Math.round(s / 60)} min age`;
  }
  function speedFrom(pos, prev) {
    const s = pos.coords.speed;
    if (Number.isFinite(s) && s >= 0) return s * 3.6;
    if (prev) {
      const dt = (pos.timestamp - prev.t) / 1000;
      if (dt >= 2) return haversineKm(prev, { lat: pos.coords.latitude, lng: pos.coords.longitude }) / dt * 3600;
    }
    return 0;
  }
  function setStatus(id, msg, ok) {
    const t = el(id); if (!t) return;
    t.textContent = msg;
    t.style.color = ok ? "#22c55e" : "var(--muted)";
  }

  function initMap() {
    if (map || !window.L || !el("busMap")) return;
    map = L.map("busMap").setView([UIU.lat, UIU.lng], 13);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: "© OpenStreetMap contributors"
    }).addTo(map);
    L.marker([UIU.lat, UIU.lng], { icon: L.divIcon({ className: "", html: '<div style="font-size:26px">🏫</div>', iconSize: [30, 30], iconAnchor: [15, 15] }) })
      .addTo(map).bindPopup("<b>UIU Campus</b><br>United City, Madani Avenue");
    busLayer = L.layerGroup().addTo(map);
    studentLayer = L.layerGroup().addTo(map);
  }

  function busInfoHtml(b) {
    const distUiu = haversineKm(b, UIU);
    let mine = "";
    if (myPos) {
      const d = haversineKm(b, myPos);
      mine = `<br>📍 Tomar theke: <b>${d.toFixed(1)} km</b> · aste lagbe <b>${etaText(d, b.speed_kmh)}</b>`;
    }
    return `<b>🚌 ${esc(b.bus_name)}</b>${b.route ? `<br>Route: ${esc(b.route)}` : ""}` +
      `<br>Speed: <b>${Math.round(b.speed_kmh)} km/h</b>` +
      `<br>🏫 UIU theke: <b>${distUiu.toFixed(1)} km</b> · pouchate <b>${etaText(distUiu, b.speed_kmh)}</b>` +
      mine + `<br><small>Updated ${agoText(b.updated_at)}</small>` +
      `<br><a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}">Google Maps-e dekho ↗</a>`;
  }

  function render() {
    initMap();
    const shownBuses = buses.filter(b => routeMatch(b.route));
    const shownStudents = students.filter(s2 => routeMatch(s2.route));
    if (busLayer) {
      busLayer.clearLayers();
      shownBuses.forEach(b => {
        L.marker([b.lat, b.lng], { icon: L.divIcon({ className: "", html: '<div style="font-size:28px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.5))">🚌</div>', iconSize: [34, 34], iconAnchor: [17, 17] }) })
          .addTo(busLayer).bindPopup(busInfoHtml(b));
        L.polyline([[b.lat, b.lng], [UIU.lat, UIU.lng]], { color: "#f58220", weight: 2, dashArray: "6 6", opacity: .7 }).addTo(busLayer);
      });
    }
    if (studentLayer) {
      studentLayer.clearLayers();
      shownStudents.forEach(s => {
        L.marker([s.lat, s.lng], { icon: L.divIcon({ className: "", html: '<div style="font-size:22px">🎓</div>', iconSize: [26, 26], iconAnchor: [13, 13] }) })
          .addTo(studentLayer).bindPopup(`<b>🎓 ${esc(s.name)}</b>${s.route ? '<br>' + esc(s.route) : ''}<br>Speed: ${Math.round(s.speed_kmh)} km/h<br><small>Updated ${agoText(s.updated_at)}</small>`);
      });
    }
    const list = el("busList");
    if (list) {
      list.innerHTML = shownBuses.length ? shownBuses.map(b => {
        const distUiu = haversineKm(b, UIU);
        const mine = myPos ? ` · 📍 tomar theke ${haversineKm(b, myPos).toFixed(1)} km, aste ${etaText(haversineKm(b, myPos), b.speed_kmh)}` : "";
        return `<div style="border:1px solid var(--border);border-radius:12px;padding:12px 14px;margin-bottom:10px">
          <strong>🚌 ${esc(b.bus_name)}</strong>${b.route ? ` <span style="color:var(--muted)">${esc(b.route)}</span>` : ""}
          <div style="font-size:.85rem;margin-top:4px">Speed <b>${Math.round(b.speed_kmh)} km/h</b> · 🏫 UIU ${distUiu.toFixed(1)} km, pouchate <b>${etaText(distUiu, b.speed_kmh)}</b>${mine}</div>
          <div style="font-size:.75rem;color:var(--muted);margin-top:2px">Updated ${agoText(b.updated_at)} ·
          <a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}">Google Maps ↗</a></div></div>`;
      }).join("")
        : '<div style="color:var(--muted);font-size:.88rem">Ekhon kono bus live nai. Driver location share shuru korle ekhane dekhabe.</div>';
    }
    setStatus("busMapStatus",
      `Live: ${shownBuses.length} bus · ${shownStudents.length} student location share korche${selectedRoute ? ' (' + selectedRoute + ')' : ''}`, shownBuses.length > 0);
  }

  async function refresh() {
    if (!client) { setStatus("busMapStatus", "Bus service configure kora nai."); return; }
    try {
      const { data, error } = await client.rpc("uiu_get_bus_map");
      if (error) throw error;
      buses = data?.buses || []; students = data?.students || [];
      render();
    } catch (e) {
      setStatus("busMapStatus", "Live bus load hocche na — ektu pore abar try koro. (" + (e.message || e) + ")");
    }
  }

  window.initBusTracking = () => {
    fillRouteSelects();
    initMap();
    if (map) setTimeout(() => map.invalidateSize(), 60);
    refresh();
    if (!pollTimer) pollTimer = setInterval(() => {
      if (el("busView")?.classList.contains("active")) refresh();
    }, 8000);
  };

  function fillRouteSelects() {
    const opts = UIU_ROUTES.map(r => `<option value="${r.id}">${routeLabel(r)}</option>`).join("");
    const filter = el("busRouteFilter");
    if (filter && !filter.options.length) {
      filter.innerHTML = '<option value="">🚌 Sob Route (All)</option>' + opts;
      filter.value = selectedRoute;
    }
    const student = el("busStudentRoute");
    if (student && !student.options.length) { student.innerHTML = opts; if (selectedRoute) student.value = selectedRoute; }
    const admin = el("adminBusRoute");
    if (admin && !admin.options.length) admin.innerHTML = opts;
    showRouteStops();
  }
  function showRouteStops() {
    const box = el("busRouteStops"); if (!box) return;
    const r = UIU_ROUTES.find(x => x.id === selectedRoute);
    box.innerHTML = r
      ? `<strong style="color:var(--text)">${routeLabel(r)}</strong><br>🛑 ${esc(r.stops)}`
      : "Sob route-er bus ek sathe dekhacche. Nijer route select korle shudhu oi route-er bus ar stop gula dekhabe.";
  }
  window.busRouteChanged = () => {
    selectedRoute = el("busRouteFilter").value;
    localStorage.setItem("uiuBusRoute", selectedRoute);
    const student = el("busStudentRoute");
    if (student && selectedRoute) student.value = selectedRoute;
    showRouteStops(); render();
  };

  window.busShowPanel = which => {
    el("busDriverPanel").style.display = which === "driver" ? "" : "none";
    el("busStudentPanel").style.display = which === "student" ? "" : "none";
    el("busTabDriver").classList.toggle("btn-primary", which === "driver");
    el("busTabStudent").classList.toggle("btn-primary", which === "student");
  };

  window.busLocateMe = () => {
    if (!navigator.geolocation) { setStatus("busMapStatus", "Ei browser-e location nai."); return; }
    navigator.geolocation.getCurrentPosition(pos => {
      myPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      initMap();
      if (map) {
        if (myMarker) myMarker.setLatLng([myPos.lat, myPos.lng]);
        else myMarker = L.marker([myPos.lat, myPos.lng], { icon: L.divIcon({ className: "", html: '<div style="font-size:24px">📍</div>', iconSize: [28, 28], iconAnchor: [14, 14] }) }).addTo(map).bindPopup("Tumi ekhane");
        map.setView([myPos.lat, myPos.lng], 14);
      }
      render();
    }, () => setStatus("busMapStatus", "Location permission dao, tahole bus tomar theke koto dure dekhabe."),
      { enableHighAccuracy: true, timeout: 10000 });
  };

  async function keepAwake(on) {
    try {
      if (on && navigator.wakeLock) wakeLock = await navigator.wakeLock.request("screen");
      else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (_) { /* optional */ }
  }

  window.busDriverStart = async () => {
    const code = el("busDriverCode").value.trim();
    if (!code) { setStatus("busDriverStatus", "Driver code dao. Code admin panel theke banano hoy."); return; }
    if (!navigator.geolocation) { setStatus("busDriverStatus", "Ei phone/browser-e GPS nai."); return; }
    setStatus("busDriverStatus", "Code verify hocche…");
    try { await ensureSession(); } catch (e) { setStatus("busDriverStatus", e.message); return; }
    localStorage.setItem("uiuBusDriverCode", code);
    prevDriver = null;
    driverWatch = navigator.geolocation.watchPosition(async pos => {
      const now = Date.now();
      if (now - lastDriverSend < 5000) return;
      lastDriverSend = now;
      const speed = speedFrom(pos, prevDriver);
      prevDriver = { lat: pos.coords.latitude, lng: pos.coords.longitude, t: pos.timestamp };
      const { data, error } = await client.rpc("uiu_driver_publish", {
        p_code: code, p_lat: pos.coords.latitude, p_lng: pos.coords.longitude,
        p_speed_kmh: speed, p_heading: pos.coords.heading, p_accuracy_m: pos.coords.accuracy
      });
      if (error) { setStatus("busDriverStatus", "❌ " + error.message); window.busDriverStop(false); return; }
      setStatus("busDriverStatus",
        `✅ Live: ${data.bus_name}${data.route ? " (" + data.route + ")" : ""} · speed ${Math.round(speed)} km/h · student-ra map-e dekhte pacche. Page khula rakho.`, true);
      refresh();
    }, err => setStatus("busDriverStatus", "GPS permission dao, na hole location share hobe na. (" + err.message + ")"),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
    el("busDriverStartBtn").style.display = "none";
    el("busDriverStopBtn").style.display = "";
    keepAwake(true);
  };
  window.busDriverStop = async (notify = true) => {
    if (driverWatch !== null) navigator.geolocation.clearWatch(driverWatch);
    driverWatch = null; keepAwake(false);
    const code = el("busDriverCode").value.trim() || localStorage.getItem("uiuBusDriverCode") || "";
    if (notify && client && code) { try { await ensureSession(); await client.rpc("uiu_driver_stop", { p_code: code }); } catch (_) {} }
    el("busDriverStartBtn").style.display = "";
    el("busDriverStopBtn").style.display = "none";
    if (notify) setStatus("busDriverStatus", "Location sharing bondho. Bus ekhon map-e dekhabe na.");
    refresh();
  };

  window.busStudentStart = async () => {
    const name = el("busStudentName").value.trim();
    const sid = el("busStudentId").value.trim();
    if (name.length < 2) { setStatus("busStudentStatus", "Tomar naam dao."); return; }
    if (!/^011[0-9]{7}$/.test(sid)) { setStatus("busStudentStatus", "Sothik UIU student ID dao (10 digit, 011 diye shuru)."); return; }
    if (!navigator.geolocation) { setStatus("busStudentStatus", "Ei phone/browser-e GPS nai."); return; }
    setStatus("busStudentStatus", "Verify hocche…");
    try { await ensureSession(); } catch (e) { setStatus("busStudentStatus", e.message); return; }
    localStorage.setItem("uiuBusStudent", JSON.stringify({ name, sid }));
    prevStudent = null;
    studentWatch = navigator.geolocation.watchPosition(async pos => {
      const now = Date.now();
      if (now - lastStudentSend < 5000) return;
      lastStudentSend = now;
      myPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const speed = speedFrom(pos, prevStudent);
      prevStudent = { ...myPos, t: pos.timestamp };
      const routeSel = el("busStudentRoute");
      const route = routeSel ? routeLabel(UIU_ROUTES.find(r => r.id === routeSel.value) || UIU_ROUTES[0]) : "";
      const { error } = await client.rpc("uiu_student_publish", {
        p_name: name, p_student_id: sid, p_lat: myPos.lat, p_lng: myPos.lng, p_speed_kmh: speed, p_route: route
      });
      if (error) { setStatus("busStudentStatus", "❌ " + error.message); window.busStudentStop(false); return; }
      setStatus("busStudentStatus", `✅ Tomar live location map-e ache · speed ${Math.round(speed)} km/h. Bondho korte Stop chap dao.`, true);
      refresh();
    }, err => setStatus("busStudentStatus", "GPS permission dao. (" + err.message + ")"),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
    el("busStudentStartBtn").style.display = "none";
    el("busStudentStopBtn").style.display = "";
  };
  window.busStudentStop = async (notify = true) => {
    if (studentWatch !== null) navigator.geolocation.clearWatch(studentWatch);
    studentWatch = null;
    if (notify && client) { try { await ensureSession(); await client.rpc("uiu_student_stop"); } catch (_) {} }
    el("busStudentStartBtn").style.display = "";
    el("busStudentStopBtn").style.display = "none";
    if (notify) setStatus("busStudentStatus", "Location sharing bondho.");
    refresh();
  };

  /* Admin: create/list/deactivate driver codes */
  window.adminCreateDriverCode = async () => {
    const bus = el("adminBusName").value.trim();
    const routeObj = UIU_ROUTES.find(r => r.id === el("adminBusRoute").value) || UIU_ROUTES[0];
    const route = routeLabel(routeObj);
    if (!bus) { setStatus("adminBusStatus", "Bus-er naam dao, jemon: Bus 1"); return; }
    const { data, error } = await client.rpc("uiu_admin_create_driver_code", { p_bus_name: bus, p_route: route });
    if (error) { setStatus("adminBusStatus", "❌ " + error.message); return; }
    el("adminBusStatus").innerHTML =
      `✅ <b>${esc(data.bus_name)}</b>${data.route ? " (" + esc(data.route) + ")" : ""} driver code: ` +
      `<b style="font-size:1.15rem;letter-spacing:.08em">${esc(data.code)}</b><br>` +
      `<small>Ei code ta driver-ke dao. Code ekbar-i dekhano hocche — hariye gele notun banate hobe.</small>`;
    el("adminBusName").value = "";
    window.adminListDrivers();
  };
  window.adminListDrivers = async () => {
    fillRouteSelects();
    const box = el("adminDriverList"); if (!box || !client) return;
    const { data, error } = await client.rpc("uiu_admin_list_drivers");
    if (error) { box.innerHTML = ""; return; }
    box.innerHTML = (data || []).length ? data.map(d =>
      `<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;border:1px solid var(--border);border-radius:10px;padding:9px 12px;margin-bottom:8px">
        <span>🚌 <b>${esc(d.bus_name)}</b>${d.route ? ` <span style="color:var(--muted)">${esc(d.route)}</span>` : ""}
        ${d.sharing ? ' · <span style="color:#22c55e">● live</span>' : ""}${d.active ? "" : ' · <span style="color:#f87171">off</span>'}</span>
        <button class="btn btn-ghost btn-sm" onclick="adminToggleDriver(${d.id},${!d.active})">${d.active ? "Off koro" : "On koro"}</button>
      </div>`).join("")
      : '<div style="color:var(--muted);font-size:.85rem">Ekhono kono driver code banano hoyni.</div>';
  };
  window.adminToggleDriver = async (id, active) => {
    const { error } = await client.rpc("uiu_admin_set_driver_active", { p_id: id, p_active: active });
    if (error) { setStatus("adminBusStatus", "❌ " + error.message); return; }
    window.adminListDrivers();
  };

  // Restore saved driver code / student info
  document.addEventListener("DOMContentLoaded", () => {
    fillRouteSelects();
    const code = localStorage.getItem("uiuBusDriverCode");
    if (code && el("busDriverCode")) el("busDriverCode").value = code;
    try {
      const s = JSON.parse(localStorage.getItem("uiuBusStudent") || "null");
      if (s) { el("busStudentName").value = s.name || ""; el("busStudentId").value = s.sid || ""; }
    } catch (_) {}
  });
})();
