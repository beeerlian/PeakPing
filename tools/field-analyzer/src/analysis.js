/* PeakPing field CSV analysis: pure functions, no DOM (tested by analysis.test.js). */

const TEXT = new Set(['time', 'record_time', 'fix_time', 'trajectory', 'ruas', 'km', 'patok', 'arah',
  'catatan', 'provider', 'device']);
const R_EARTH = 6371008.8;
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;

// Same rules as FieldLog.parseLine: "" escapes a quote, commas inside quotes are kept.
function parseLine(line) {
  const out = []; let sb = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted && c === '"' && line[i + 1] === '"') { sb += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === ',' && !quoted) { out.push(sb); sb = ''; }
    else sb += c;
  }
  out.push(sb);
  return out;
}

/** "12" + "+100" → 12100 m; null when KM is not a number. */
function chainage(km, patok) {
  const k = parseFloat(String(km ?? '').replace(',', '.'));
  if (!Number.isFinite(k)) return null;
  const p = parseFloat(String(patok ?? '').replace(/\s/g, ''));
  return k * 1000 + (Number.isFinite(p) ? p : 0);
}

function parseCsv(text, name) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) throw new Error(`${name}: file kosong`);
  const header = parseLine(lines[0]).map(h => h.trim());
  const type = header[0] === 'record_time' ? 'records' : header[0] === 'time' ? 'trajectory' : null;
  if (!type || !header.includes('lat') || !header.includes('lon'))
    throw new Error(`${name}: bukan CSV trajectory/record PeakPing (header tidak dikenal)`);
  const rows = []; let skipped = 0;
  for (let i = 1; i < lines.length; i++) {
    const f = parseLine(lines[i]), r = {};
    header.forEach((h, j) => {
      const v = (f[j] ?? '').trim();
      r[h] = TEXT.has(h) ? v : (v === '' || !Number.isFinite(+v) ? null : +v);
    });
    r.t = Date.parse(type === 'records' ? (r.fix_time || r.record_time) : r.time);
    if (type === 'records') { r.recT = Date.parse(r.record_time); r.chainage = chainage(r.km, r.patok); }
    if (Number.isFinite(r.t) && r.lat != null && r.lon != null) rows.push(r); else skipped++;
  }
  rows.sort((a, b) => a.t - b.t);
  const counts = {};
  rows.forEach(r => { if (r.device) counts[r.device] = (counts[r.device] || 0) + 1; });
  const device = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || '(device tidak tercatat)';
  return { name, type, header, rows, skipped, device };
}

function haversine(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial great-circle course a → b, 0–360° from true north (same convention as bearing_deg). */
function courseBetween(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

const wrap180 = d => ((d % 360) + 540) % 360 - 180;

const ALT_SOURCES = {
  egm96: { label: 'MSL EGM96 (alt_msl_egm96_m)', get: r => r.alt_msl_egm96_m },
  android: { label: 'MSL Android (alt_msl_android_m)', get: r => r.alt_msl_android_m },
  nmea: { label: 'MSL chip NMEA (nmea_alt_msl_m)', get: r => r.nmea_alt_msl_m },
  gps: {
    label: 'MSL GPS murni (gps_alt_raw_m − N)',
    get: r => r.gps_alt_raw_m != null && r.alt_raw_m != null && r.alt_msl_egm96_m != null
      ? r.gps_alt_raw_m - (r.alt_raw_m - r.alt_msl_egm96_m) : null,
  },
  raw: { label: 'Elipsoid WGS84 (alt_raw_m)', get: r => r.alt_raw_m },
};

const GRADE_WINDOW_M = 30;

/** Filters one dataset and adds derived fields (alt, dist, course, rates, offsets). */
function prepare(ds, opt) {
  const getAlt = ALT_SOURCES[opt.altSource || 'egm96'].get;
  const gpsPos = opt.posSource === 'gps', gpsAlt = opt.altSource === 'gps';
  const P = []; const drop = { mock: 0, network: 0, hacc: 0, vacc: 0, gps: 0 };
  let lastGpsT = null;
  for (const r0 of ds.rows) {
    // Hardware GPS fix is logged next to every fused row; older than 2 s it is a repeat of an earlier fix.
    const fresh = r0.gps_lat != null && r0.gps_lon != null && (r0.gps_age_s == null || Math.abs(r0.gps_age_s) <= 2);
    let r = { ...r0, gpsT: fresh ? r0.t - (r0.gps_age_s || 0) * 1000 : null };
    if (gpsPos) {
      if (!fresh || r.gpsT === lastGpsT) { drop.gps++; continue; }
      lastGpsT = r.gpsT;
      r = { ...r, lat: r.gps_lat, lon: r.gps_lon, h_acc_m: r.gps_h_acc_m, t: r.gpsT };
    }
    if (gpsAlt) r.v_acc_m = r.gps_v_acc_m;
    if (r.mock === 1) { drop.mock++; continue; }
    if (opt.dropNetwork && !(r.sats_used > 0)) { drop.network++; continue; }
    if (opt.maxHacc > 0 && r.h_acc_m != null && r.h_acc_m > opt.maxHacc) { drop.hacc++; continue; }
    if (opt.maxVacc > 0 && r.v_acc_m != null && r.v_acc_m > opt.maxVacc) { drop.vacc++; continue; }
    r.alt = getAlt(r) ?? null;
    P.push(r);
  }
  if (gpsPos) P.sort((a, b) => a.t - b.t);
  const track = ds.type === 'trajectory';
  let dist = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[i - 1];
    p.dt = q ? (p.t - q.t) / 1000 : null;
    const near = q && p.dt > 0 && p.dt <= 5;
    if (track && q) {
      const step = haversine(q, p);
      dist += step;
      p.course = step >= 3 ? courseBetween(q, p) : null; // below ~3 m the course is GPS noise
      p.vrate = near && p.alt != null && q.alt != null ? (p.alt - q.alt) / p.dt : null;
      p.turnRate = near && p.bearing_deg != null && q.bearing_deg != null
        ? wrap180(p.bearing_deg - q.bearing_deg) / p.dt : null;
    }
    p.dist = track ? dist : null;
    p.courseDiff = p.course != null && p.bearing_deg != null ? wrap180(p.bearing_deg - p.course) : null;
    p.gpsOffset = p.gps_lat != null && p.gps_lon != null && (p.gps_age_s == null || Math.abs(p.gps_age_s) <= 2)
      ? haversine(p, { lat: p.gps_lat, lon: p.gps_lon }) : null;
    p.geoidN = p.alt_raw_m != null && p.alt_msl_egm96_m != null ? p.alt_raw_m - p.alt_msl_egm96_m : null;
    p.geoidDiff = p.geoidN != null && p.nmea_geoid_sep_m != null ? p.nmea_geoid_sep_m - p.geoidN : null;
    const egm = p.alt_msl_egm96_m;
    p.dAndroid = p.alt_msl_android_m != null && egm != null ? p.alt_msl_android_m - egm : null;
    p.dNmea = p.nmea_alt_msl_m != null && egm != null ? p.nmea_alt_msl_m - egm : null;
    const g = ALT_SOURCES.gps.get(p);
    p.dGps = g != null && egm != null ? g - egm : null;
    p.baro = p.pressure_hpa > 0 ? 44330 * (1 - Math.pow(p.pressure_hpa / 1013.25, 0.190263)) : null;
    // Glossary: altitude is trustworthy when v_acc small, VDOP < 3, hardware GPS fresh and signal > 30 dB-Hz.
    p.goodAlt = p.v_acc_m != null && p.v_acc_m <= 5 && (p.vdop == null || p.vdop < 3) &&
      (p.gps_age_s == null || Math.abs(p.gps_age_s) <= 2) && (p.cn0_mean_used_dbhz == null || p.cn0_mean_used_dbhz > 30);
  }
  if (track) {
    let j = 0;
    for (let i = 0; i < P.length; i++) {
      while (j + 1 < i && P[i].dist - P[j + 1].dist >= GRADE_WINDOW_M) j++;
      const a = P[j], b = P[i], dd = b.dist - a.dist;
      P[i].grade = dd >= GRADE_WINDOW_M && a.alt != null && b.alt != null ? (b.alt - a.alt) / dd * 100 : null;
    }
  }
  // Barometer is relative only: shift it onto the GPS altitude by the median offset.
  const off = median(P.filter(p => p.baro != null && p.alt != null).map(p => p.alt - p.baro));
  P.forEach(p => { p.baroAlt = p.baro != null && off != null ? p.baro + off : null; });
  return { P, drop };
}

// ---- statistics ----
const vals = (P, f) => P.map(typeof f === 'function' ? f : p => p[f]).filter(v => v != null && Number.isFinite(v));
const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
function sd(a) { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); }
const rms = a => a.length ? Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) : null;
function quantile(a, q) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
}
const median = a => quantile(a, 0.5);
const min = a => a.length ? a.reduce((m, v) => v < m ? v : m) : null;
const max = a => a.length ? a.reduce((m, v) => v > m ? v : m) : null;
const pct = (n, d) => d ? n / d * 100 : null;

/** Circular mean (deg), resultant length R (0 spread … 1 one direction) and circular SD. */
function circStats(angles) {
  if (!angles.length) return { mean: null, R: null, sd: null };
  let s = 0, c = 0;
  angles.forEach(a => { s += Math.sin(rad(a)); c += Math.cos(rad(a)); });
  s /= angles.length; c /= angles.length;
  const R = Math.hypot(s, c);
  return { mean: (deg(Math.atan2(s, c)) + 360) % 360, R, sd: R > 0 ? deg(Math.sqrt(-2 * Math.log(R))) : null };
}

/** Counts per sector, sectors centred on 0°, 360/n, … */
function rose(angles, n = 16) {
  const w = 360 / n, out = new Array(n).fill(0);
  angles.forEach(a => { out[Math.floor((((a + w / 2) % 360) + 360) % 360 / w)]++; });
  return out;
}

function summary(ds, prep) {
  const { P, drop } = prep, A = vals(P, 'alt');
  const dts = vals(P, 'dt'), bearings = vals(P, 'bearing_deg');
  const moving = P.filter(p => p.speed_kmh != null && p.speed_kmh >= 5);
  const withV = vals(P, 'v_acc_m');
  const cs = circStats(bearings);
  const first = P[0], last = P[P.length - 1];
  return {
    rowsTotal: ds.rows.length, rowsKept: P.length, skipped: ds.skipped, drop,
    start: first ? first.t : null, end: last ? last.t : null,
    durationS: first ? (last.t - first.t) / 1000 : null,
    distanceM: ds.type === 'trajectory' && last ? last.dist : null,
    dtMedian: median(dts), gaps5: dts.filter(d => d > 5).length, gapMax: max(dts),
    altMean: mean(A), altMin: min(A), altMax: max(A), altSd: sd(A), altMedian: median(A),
    altRange: A.length ? max(A) - min(A) : null,
    ...(([climb, descent]) => ({ climb, descent }))(ds.type === 'trajectory' ? climbDescent(P) : [null, null]),
    vaccMedian: median(withV), vaccP95: quantile(withV, 0.95), vaccLe5: pct(withV.filter(v => v <= 5).length, withV.length),
    haccMedian: median(vals(P, 'h_acc_m')), haccP95: quantile(vals(P, 'h_acc_m'), 0.95),
    vdopMedian: median(vals(P, 'vdop')), hdopMedian: median(vals(P, 'hdop')), pdopMedian: median(vals(P, 'pdop')),
    goodAltPct: pct(P.filter(p => p.goodAlt).length, P.length),
    speedMean: mean(vals(moving, 'speed_kmh')), speedMax: max(vals(P, 'speed_kmh')),
    bearingPct: pct(bearings.length, P.length), bearingMovingPct: pct(moving.filter(p => p.bearing_deg != null).length, moving.length),
    bearingCircMean: cs.mean, bearingR: cs.R, bearingAccMedian: median(vals(P, 'bearing_acc_deg')),
    courseDiffMedianAbs: median(vals(P, 'courseDiff').map(Math.abs)),
    turnRateP95: quantile(vals(P, 'turnRate').map(Math.abs), 0.95),
    satsMean: mean(vals(P, 'sats_used')), satsVisibleMean: mean(vals(P, 'sats_visible')),
    cn0Mean: mean(vals(P, 'cn0_mean_used_dbhz')),
    l5Pct: pct(P.filter(p => p.sats_used_l5 > 0).length, P.filter(p => p.sats_used_l5 != null).length),
    gpsFreshPct: pct(P.filter(p => p.gps_age_s != null && Math.abs(p.gps_age_s) <= 2).length, P.length),
    gpsOffsetMedian: median(vals(P, 'gpsOffset')),
    dAndroidMean: mean(vals(P, 'dAndroid')), dNmeaMean: mean(vals(P, 'dNmea')), dGpsMean: mean(vals(P, 'dGps')),
    geoidNMean: mean(vals(P, 'geoidN')), geoidDiffMean: mean(vals(P, 'geoidDiff')),
    baroPct: pct(P.filter(p => p.baro != null).length, P.length),
    baroRms: rms(vals(P, p => p.baroAlt != null && p.alt != null ? p.alt - p.baroAlt : null)),
    fixAgeMax: max(vals(P, 'fix_age_s')), fixAgeOver2: P.filter(p => p.fix_age_s > 2).length,
  };
}

const CLIMB_HYSTERESIS_M = 3;

/** Total climb/descent: 15-fix moving median, then only moves > 3 m count, so GPS noise does not add up. */
function climbDescent(P) {
  const raw = P.map(p => p.alt).filter(v => v != null);
  const A = raw.map((_, i) => median(raw.slice(Math.max(0, i - 7), i + 8)));
  let up = 0, down = 0, anchor = A[0];
  for (const a of A) {
    if (a - anchor > CLIMB_HYSTERESIS_M) { up += a - anchor; anchor = a; }
    else if (anchor - a > CLIMB_HYSTERESIS_M) { down += a - anchor; anchor = a; }
  }
  const rest = A.length ? A[A.length - 1] - anchor : 0;
  return rest > 0 ? [up + rest, down] : [up, down + rest];
}

/**
 * Time-aligns `other` onto `ref`: for every fix of `other`, `ref` is interpolated at the same
 * instant (only between ref fixes at most maxGapS apart). Returns per-fix differences other − ref.
 */
function compare(ref, other, maxGapS = 5) {
  const out = [];
  if (ref.length < 2) return out;
  for (const o of other) {
    let lo = 0, hi = ref.length - 1;
    if (o.t < ref[0].t || o.t > ref[hi].t) continue;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ref[m].t <= o.t) lo = m; else hi = m; }
    const a = ref[lo], b = ref[hi], span = (b.t - a.t) / 1000;
    if (span > maxGapS) continue;
    const f = span > 0 ? (o.t - a.t) / (b.t - a.t) : 0;
    const lerp = (x, y) => x != null && y != null ? x + (y - x) * f : null;
    const at = { lat: lerp(a.lat, b.lat), lon: lerp(a.lon, b.lon), alt: lerp(a.alt, b.alt) };
    const nb = (f < 0.5 ? a : b).bearing_deg;
    out.push({
      t: o.t, lat: o.lat, lon: o.lon,
      dAlt: o.alt != null && at.alt != null ? o.alt - at.alt : null,
      dH: haversine(at, o),
      dBearing: o.bearing_deg != null && nb != null ? wrap180(o.bearing_deg - nb) : null,
    });
  }
  return out;
}

function compareStats(C) {
  const dA = vals(C, 'dAlt'), dH = vals(C, 'dH'), dB = vals(C, 'dBearing').map(Math.abs);
  return {
    n: C.length, dAltMean: mean(dA), dAltSd: sd(dA), dAltRms: rms(dA), dAltP95: quantile(dA.map(Math.abs), 0.95),
    dHMedian: median(dH), dHP95: quantile(dH, 0.95), dBearingMedian: median(dB),
  };
}

/** Groups manual records of all files by ruas/KM/patok/arah, so the same spot can be compared per device. */
function recordGroups(items) {
  const norm = s => String(s ?? '').trim().toLowerCase();
  const map = new Map();
  for (const it of items) {
    const r = it.r, key = [norm(r.ruas), norm(r.km), norm(r.patok), norm(r.arah)].join('|');
    if (!map.has(key)) map.set(key, { ruas: r.ruas, km: r.km, patok: r.patok, arah: r.arah, chainage: r.chainage, items: [] });
    map.get(key).items.push(it);
  }
  const groups = [...map.values()];
  groups.forEach(g => {
    const A = vals(g.items.map(i => i.r), 'alt');
    g.altMean = mean(A); g.altSpread = A.length ? max(A) - min(A) : null;
    let spread = 0;
    g.items.forEach((x, i) => g.items.slice(i + 1).forEach(y => { spread = Math.max(spread, haversine(x.r, y.r)); }));
    g.posSpread = g.items.length > 1 ? spread : null;
  });
  return groups.sort((a, b) => (a.chainage ?? Infinity) - (b.chainage ?? Infinity) || String(a.arah).localeCompare(String(b.arah)));
}

/** Group of a file: "mbz a - samsung SM-F956B.csv" → "mbz a", else its folder ("…/mbz a/x.csv"), else "Tanpa grup". */
function groupOf(name, relPath = '') {
  const m = String(name).match(/^(.+?)\s+-\s+/) || String(name).match(/^traj_([^_]+)_/i); // "mbz a - x.csv" / "traj_MBZA_x.csv"
  return m ? m[1].trim() : relPath.split('/').slice(0, -1).pop() || 'Tanpa grup';
}

// ---- altitude along a route ----
/** Route line of a track: fixes at least stepM apart (stops add no jitter distance), s = metres from the start. */
function routeLine(P, stepM = 10) {
  const out = [];
  for (const p of P) if (p.lat != null && (!out.length || haversine(out[out.length - 1], p) >= stepM)) out.push({ lat: p.lat, lon: p.lon });
  out.forEach((q, i) => { q.s = i ? out[i - 1].s + haversine(out[i - 1], q) : 0; });
  return out;
}

/** lat/lon at s metres along a route line. */
function pointAt(line, s) {
  let lo = 0, hi = line.length - 1;
  if (hi < 1) return line[0] || null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m].s <= s) lo = m; else hi = m; }
  const a = line[lo], b = line[hi], f = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
  return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
}

/**
 * Returns p → {s, off}: p projected onto the route (s = metres along it, off = lateral metres), or null when
 * farther than maxOffM. Segments are bucketed in a grid of cells ≥ maxOffM, so only 3×3 cells are searched.
 * shortcut: a route that doubles back on itself projects ambiguously; use a one-way reference track.
 */
function projector(line, maxOffM = 50) {
  if (line.length < 2) return () => null;
  const lat0 = line[0].lat, lon0 = line[0].lon, kx = 111320 * Math.cos(rad(lat0)), ky = 110574;
  const xy = p => [(p.lon - lon0) * kx, (p.lat - lat0) * ky]; // local metres; fine over a few tens of km
  const pts = line.map(xy), cell = Math.max(maxOffM, 50), grid = new Map();
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, ay] = pts[k], [bx, by] = pts[k + 1];
    if (Math.hypot(bx - ax, by - ay) > 2000) continue; // signal gap in the reference, not road
    for (let i = Math.floor(Math.min(ax, bx) / cell); i <= Math.floor(Math.max(ax, bx) / cell); i++)
      for (let j = Math.floor(Math.min(ay, by) / cell); j <= Math.floor(Math.max(ay, by) / cell); j++) {
        const key = i + ',' + j;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(k);
      }
  }
  return p => {
    const [x, y] = xy(p), ci = Math.floor(x / cell), cj = Math.floor(y / cell);
    let best = null;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const k of grid.get(i + ',' + j) || []) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const f = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
      const ex = x - ax - f * dx, ey = y - ay - f * dy, off = Math.hypot(ex, ey);
      // so = signed offset, + = left of the reference's direction of travel
      if (!best || off < best.off) best = { s: line[k].s + f * (line[k + 1].s - line[k].s), off, so: Math.sign(dx * ey - dy * ex) * off };
    }
    return best && best.off <= maxOffM ? best : null;
  };
}

/** Median / quartiles of it[key] (default alt) per binM metres of s, sorted by s. */
function binProfile(items, binM, key = 'alt') {
  const by = new Map();
  for (const it of items) if (it[key] != null) { const b = Math.floor(it.s / binM); if (!by.has(b)) by.set(b, []); by.get(b).push(it[key]); }
  return [...by].sort((a, b) => a[0] - b[0])
    .map(([bin, A]) => ({ bin, s: (bin + 0.5) * binM, n: A.length, med: median(A), p25: quantile(A, 0.25), p75: quantile(A, 0.75) }));
}

export { groupOf, routeLine, pointAt, projector, binProfile, parseLine, parseCsv, chainage, haversine, courseBetween, wrap180, ALT_SOURCES, prepare, summary,
compare, compareStats, recordGroups, circStats, rose, vals, mean, sd, rms, quantile, median, min, max };
