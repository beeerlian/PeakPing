/*
 * Map tab with two sub-tabs (trajectory / manual records). Both offer the same display modes
 * (lokasi / altitude / bearing / kombinasi) and comparison of several data sources.
 * Trajectories are matched by time, manual records by spot (ruas / KM / patok / arah).
 */
import * as FA from './analysis.js';
import { gapped } from './PosTab.jsx';
import { Card, Plot, MapView, Swatch, COLORS, esc, fmt, fmtTime, viridis, cyclic, timeLayout, xyLayout, hline } from './ui.jsx';

const MODES = { lokasi: 'Lokasi', altitude: 'Altitude', bearing: 'Bearing', kombinasi: 'Kombinasi (titik)' };
const MODE_NOTE = {
  trajectory: {
    lokasi: 'Garis = jalur tiap sumber, warna = sumber.',
    altitude: 'Garis diwarnai menurut altitude (skala sama untuk semua sumber). Garis lebar transparan di bawahnya = warna sumber.',
    bearing: 'Garis diwarnai menurut bearing, panah = arah gerak. Garis lebar transparan di bawahnya = warna sumber.',
    kombinasi: 'Satu titik per fix: posisi = lokasi, warna isi = altitude, arah panah = bearing, tepi = warna sumber. Bulat = fix tanpa bearing (diam). Panah dijarangkan sesuai zoom; zoom in untuk melihat semua fix.',
  },
  records: {
    lokasi: 'Satu titik per record, warna = sumber.',
    altitude: 'Warna isi = altitude (skala sama untuk semua sumber), tepi = warna sumber.',
    bearing: 'Panah = bearing saat record disimpan, warna = arah, tepi = warna sumber.',
    kombinasi: 'Warna isi = altitude, arah panah = bearing, tepi = warna sumber. Bulat = record tanpa bearing.',
  },
};
const POS = { fused: 'Fused', gps: 'GPS murni' };
const ALT_SHORT = { egm96: 'MSL EGM96', android: 'MSL Android', nmea: 'MSL NMEA', gps: 'MSL GPS murni', raw: 'Elipsoid' };
const GAP_MS = 30000;
const POS_BIN_M = 50, POS_MAX_OFF_M = 50; // altitude-by-position chart  // don't draw a line across a signal gap longer than this
let nextKey = 1;

const spotKey = p => [p.ruas, p.km, p.patok, p.arah].map(s => String(s ?? '').trim().toLowerCase()).join('|');

/** Positions of one source: fused lat/lon or the hardware-only GPS fix logged next to it. */
function buildLayer(l, ds) {
  const getAlt = FA.ALT_SOURCES[l.alt].get, gps = l.pos === 'gps', pts = [];
  for (const p of ds.P) {
    const lat = gps ? p.gps_lat : p.lat, lon = gps ? p.gps_lon : p.lon;
    if (lat == null || lon == null) continue;
    if (gps && p.gpsT == null) continue; // stale hardware fix repeated on later rows
    pts.push({
      t: gps ? p.gpsT : p.t, lat, lon, alt: getAlt(p) ?? null, bearing_deg: p.bearing_deg,
      h_acc: gps ? p.gps_h_acc_m : p.h_acc_m, v_acc: gps ? p.gps_v_acc_m : p.v_acc_m, speed: p.speed_kmh,
      ...(ds.type === 'records' && { key: spotKey(p), place: `${p.ruas} KM ${p.km} ${p.patok} → ${p.arah}`, chainage: p.chainage, catatan: p.catatan, fixAge: p.fix_age_s }),
    });
  }
  pts.sort((a, b) => a.t - b.t);
  let dist = 0;
  pts.forEach((q, i) => { if (i) dist += FA.haversine(pts[i - 1], q); q.dist = dist; });
  return pts;
}

function nearestByTime(pts, t) {
  let lo = 0, hi = pts.length - 1;
  if (hi < 0) return null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].t <= t) lo = m; else hi = m; }
  return Math.abs(pts[lo].t - t) <= Math.abs(pts[hi].t - t) ? pts[lo] : pts[hi];
}
function nearestByPos(pts, ll) {
  let best = null, bd = Infinity;
  for (const q of pts) { const d = (q.lat - ll.lat) ** 2 + (q.lon - ll.lng) ** 2; if (d < bd) { bd = d; best = q; } }
  return best;
}
/** Record of `pts` at the same spot as q (closest in time when the spot was recorded more than once). */
function sameSpot(pts, q) {
  let best = null;
  for (const r of pts) if (r.key === q.key && (!best || Math.abs(r.t - q.t) < Math.abs(best.t - q.t))) best = r;
  return best;
}

/** Records of `pts` matched to `ref` by spot; same shape as FA.compare so FA.compareStats applies. */
function compareRecords(ref, pts) {
  return pts.flatMap(o => {
    const r = sameSpot(ref, o);
    if (!r) return [];
    return [{ t: o.t, place: o.place, chainage: o.chainage, lat: o.lat, lon: o.lon, dH: FA.haversine(r, o),
      dAlt: o.alt != null && r.alt != null ? o.alt - r.alt : null,
      dBearing: o.bearing_deg != null && r.bearing_deg != null ? FA.wrap180(o.bearing_deg - r.bearing_deg) : null }];
  });
}

/** Consecutive segments merged into runs of the same (bucketed) colour, so Leaflet draws few polylines. */
function coloredRuns(pts, colorOf, popupAt) {
  const out = []; let cur = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], c = colorOf(b);
    if (b.t - a.t > GAP_MS || c == null) { cur = null; continue; }
    if (cur && cur.color === c) cur.latlngs.push([b.lat, b.lon]);
    else { cur = { latlngs: [[a.lat, a.lon], [b.lat, b.lon]], color: c, weight: 4, opacity: 1, popupAt }; out.push(cur); }
  }
  return out;
}
const bucket = (t, n = 24) => Math.round(Math.max(0, Math.min(1, t)) * n) / n;

export const defaultMapCfg = () => ({ sub: 'trajectory', trajectory: { mode: 'lokasi', showRec: true, layers: null }, records: { mode: 'lokasi', layers: null } });

export function MapTab(props) {
  const { mapCfg, setMapCfg, D } = props;
  const nT = D.filter(d => d.type === 'trajectory').length, nR = D.filter(d => d.type === 'records').length;
  const sub = mapCfg.sub;
  return <>
    <div className="controls inline">
      <span className="seg big">
        <button className={sub === 'trajectory' ? 'on' : ''} onClick={() => setMapCfg(c => ({ ...c, sub: 'trajectory' }))}>Trajectory ({nT})</button>
        <button className={sub === 'records' ? 'on' : ''} onClick={() => setMapCfg(c => ({ ...c, sub: 'records' }))}>Manual ({nR})</button>
      </span>
    </div>
    <SourceMap key={sub} kind={sub} {...props} cfg={mapCfg[sub]} setCfg={patch => setMapCfg(c => ({ ...c, [sub]: { ...c[sub], ...patch } }))} />
  </>;
}

function SourceMap({ kind, D, opt, fitKey, cfg, setCfg }) {
  const isRec = kind === 'records';
  const list = D.filter(d => d.type === kind), recs = D.filter(d => d.type === 'records');
  if (!list.length) return <Card><p className="note">{isRec ? 'Belum ada file record manual (records.csv) yang dimuat.' : 'Belum ada file trajectory yang dimuat.'}</p></Card>;

  const { mode } = cfg;
  const saved = (cfg.layers || []).filter(l => list.some(d => d.id === l.dsId));
  const layers = saved.length ? saved : list.map(d => ({ key: 'd' + d.id, dsId: d.id, pos: opt.posSource, alt: opt.altSource, color: d.color, visible: true }));
  const setLayers = f => setCfg({ layers: f(layers) });
  const upd = (i, patch) => setLayers(ls => ls.map((x, j) => j === i ? { ...x, ...patch } : x));
  const freeColor = used => COLORS.find(c => !used.includes(c)) || COLORS[used.length % COLORS.length];
  const mk = (ds, pos, alt, used) => ({ key: 'k' + nextKey++, dsId: ds.id, pos, alt, visible: true, color: used.includes(ds.color) ? freeColor(used) : ds.color });

  function preset(kindOf) {
    const out = [], used = () => out.map(l => l.color);
    if (kindOf === 'files') return setCfg({ layers: null });
    if (kindOf === 'gps') list.forEach(d => { out.push(mk(d, 'fused', opt.altSource, used())); if (d.P.some(p => p.gps_lat != null)) out.push(mk(d, 'gps', 'gps', used())); });
    if (kindOf === 'alt') {
      const d = list.find(x => x.id === layers.find(l => l.visible)?.dsId) || list[0];
      Object.keys(ALT_SHORT).filter(k => k !== 'raw' && d.P.some(p => FA.ALT_SOURCES[k].get(p) != null)).forEach(k => out.push(mk(d, 'fused', k, used())));
    }
    setCfg({ layers: out });
  }

  const built = layers.map(l => {
    const ds = list.find(d => d.id === l.dsId);
    return { ...l, ds, pts: buildLayer(l, ds), label: `${ds.label} · ${POS[l.pos]} · ${ALT_SHORT[l.alt]}` };
  });
  const V = built.filter(l => l.visible && l.pts.length);
  const ref = V[0];

  // shared altitude scale for every visible source (2–98 % so one spike does not flatten the colours)
  const alts = V.flatMap(l => FA.vals(l.pts, 'alt'));
  const aLo = FA.quantile(alts, 0.02), aHi = FA.quantile(alts, 0.98);
  const altT = a => a == null || aHi == null ? null : aHi > aLo ? (a - aLo) / (aHi - aLo) : 0.5;

  /** Popup listing every visible source at the same moment (trajectory) or the same spot (record). */
  function popupAt(q0) {
    const rows = V.map(l => {
      const q = isRec ? sameSpot(l.pts, q0) : nearestByTime(l.pts, q0.t), sw = `<span style="color:${l.color}">●</span>`;
      if (!q || (!isRec && Math.abs(q.t - q0.t) > 3000)) return `${sw} ${esc(l.label)}: <i>${isRec ? 'tidak ada record di titik ini' : 'tidak ada fix ±3 s'}</i>`;
      return `${sw} <b>${esc(l.label)}</b>${isRec ? ` · ${fmtTime(q.t)}` : ''}<br>&nbsp;&nbsp;&nbsp;alt <b>${fmt(q.alt, 2)} m</b> ± ${fmt(q.v_acc)} · bearing ${fmt(q.bearing_deg, 0)}° · h_acc ${fmt(q.h_acc)} m` +
        (q !== q0 ? ` · <b>${fmt(FA.haversine(q0, q))} m</b> dari titik ini` : '') + (isRec && q.fixAge > 2 ? ` · <span class="bad">fix_age ${fmt(q.fixAge)} s</span>` : '');
    });
    const head = isRec ? `<b>${esc(q0.place)}</b>${q0.catatan ? `<br>${esc(q0.catatan)}` : ''}` : `<b>${fmtTime(q0.t)}</b>`;
    return `<div class="pop">${head}<br>${rows.join('<br>')}</div>`;
  }
  const lineClick = l => ll => popupAt(nearestByPos(l.pts, ll));

  let paths = [], arrows = [], points = [], legend = null;
  const dot = (l, q, color, extra) => points.push({ lat: q.lat, lon: q.lon, r: isRec ? 7 : 4, color, ring: l.color, popup: () => popupAt(q), ...extra });
  const arrow = (l, q, color) => arrows.push({ lat: q.lat, lon: q.lon, deg: q.bearing_deg, color, stroke: l.color, size: isRec ? 22 : 18, popup: () => popupAt(q) });

  if (isRec) V.forEach(l => l.pts.forEach(q => {
    const t = altT(q.alt), altColor = t == null ? '#98a2b3' : viridis(t);
    if (mode === 'lokasi') dot(l, q, l.color, { ring: '#fff' });
    if (mode === 'altitude') dot(l, q, altColor);
    if (mode === 'bearing') q.bearing_deg != null ? arrow(l, q, cyclic(q.bearing_deg)) : dot(l, q, '#98a2b3');
    if (mode === 'kombinasi') q.bearing_deg != null ? arrow(l, q, altColor) : dot(l, q, altColor);
  }));
  else {
    if (mode === 'lokasi') paths = V.map(l => ({ latlngs: l.pts.map(q => [q.lat, q.lon]), color: l.color, weight: 3, popupAt: lineClick(l) }));
    if (mode === 'altitude' || mode === 'bearing') {
      paths = V.map(l => ({ latlngs: l.pts.map(q => [q.lat, q.lon]), color: l.color, weight: 10, opacity: 0.3, popupAt: lineClick(l) }));
      V.forEach(l => paths.push(...coloredRuns(l.pts, mode === 'altitude'
        ? q => { const t = altT(q.alt); return t == null ? null : viridis(bucket(t)); }
        : q => q.bearing_deg == null ? null : cyclic(Math.round(q.bearing_deg / 10) * 10), lineClick(l))));
    }
    if (mode === 'bearing') V.forEach(l => l.pts.forEach(q => { if (q.bearing_deg != null) arrow(l, q, cyclic(q.bearing_deg)); }));
    if (mode === 'kombinasi') V.forEach(l => l.pts.forEach(q => {
      const t = altT(q.alt), color = t == null ? '#98a2b3' : viridis(t);
      q.bearing_deg != null ? arrow(l, q, color) : dot(l, q, color);
    }));
    if (cfg.showRec) recs.forEach(ds => ds.P.forEach(p => points.push({ lat: p.lat, lon: p.lon, r: 8, color: ds.color, ring: '#fff',
      popup: () => `<b>${esc(p.ruas)} KM ${esc(p.km)} ${esc(p.patok)} → ${esc(p.arah)}</b><br>${esc(p.catatan)}<br>${esc(ds.label)} · fix_age ${fmt(p.fix_age_s)} s<hr>${popupAt({ t: p.t, lat: p.lat, lon: p.lon })}` })));
  }
  if (mode === 'altitude' || mode === 'kombinasi') legend = { title: 'Altitude (m)', scale: viridis, labels: [fmt(aLo), fmt((aLo + aHi) / 2), fmt(aHi)] };
  if (mode === 'bearing') legend = { title: 'Bearing', scale: t => cyclic(t * 360), labels: ['U', 'T', 'S', 'B', 'U'] };

  const C = ref ? V.slice(1).map(l => ({ l, C: isRec ? compareRecords(ref.pts, l.pts) : FA.compare(ref.pts, l.pts) })) : [];
  // records are plotted along the road (KM × 1000 + patok); trajectories against time
  const xOf = q => isRec ? q.chainage : new Date(q.t);
  const tr = (l, P, y) => ({ type: 'scatter', mode: isRec ? 'markers' : 'lines', name: l.label, x: P.map(xOf), y: P.map(y), text: isRec ? P.map(q => q.place) : undefined,
    line: { color: l.color, width: 1.5 }, marker: { color: l.color, size: 10, line: { color: '#fff', width: 1 } } });
  const lay = (yt, extra) => isRec ? xyLayout('KM × 1000 + patok (m)', yt, extra) : timeLayout(yt, extra);

  // Trajectories by place: every source projected onto the reference's route, median per bin, so sessions
  // recorded at different times (MBZ vs Japek) still line up.
  const pos = !isRec && ref ? (() => {
    const proj = FA.projector(FA.routeLine(ref.pts), POS_MAX_OFF_M);
    const S = V.map(l => ({ l, bins: FA.binProfile(l.pts.flatMap(q => { const r = q.alt != null && proj(q); return r ? [{ s: r.s, alt: q.alt }] : []; }), POS_BIN_M) }));
    const base = new Map(S[0].bins.map(b => [b.bin, b.med]));
    const posTr = (l, bins, key, name) => ({ ...gapped(bins, key), type: 'scatter', mode: 'lines', name, line: { color: l.color, width: 1.8 } });
    return {
      alt: S.map(({ l, bins }) => posTr(l, bins, 'med', l.label)),
      diff: S.slice(1).map(({ l, bins }) => {
        const d = bins.filter(b => base.has(b.bin)).map(b => ({ ...b, d: b.med - base.get(b.bin) }));
        return posTr(l, d, 'd', `${l.label} · median Δ ${fmt(FA.median(d.map(x => x.d)))} m`);
      }),
    };
  })() : null;
  const posLay = yt => xyLayout(`Jarak sepanjang jalur referensi (km)`, yt);

  return <div className="map-wrap">
    <div className="controls inline">
      <span>Tampilan {isRec ? 'record' : 'jalur'}</span>
      <span className="seg">{Object.entries(MODES).map(([k, v]) => <button key={k} className={k === mode ? 'on' : ''} onClick={() => setCfg({ mode: k })}>{v}</button>)}</span>
      {!isRec && <label><input type="checkbox" checked={cfg.showRec} onChange={e => setCfg({ showRec: e.target.checked })} /> Tampilkan record manual</label>}
      <span className="hint">{MODE_NOTE[kind][mode]} Klik {isRec ? 'titik' : 'jalur/titik'}: nilai semua sumber {isRec ? 'di titik (ruas/KM/patok/arah) yang sama' : 'pada waktu itu'}.</span>
    </div>

    <Card title="Sumber data" note={`Satu sumber = file + posisi (fused / GPS murni) + sumber altitude. Sumber pertama yang tampil = referensi untuk komparasi di bawah peta${isRec ? '; record dicocokkan menurut ruas/KM/patok/arah' : ''}.`}>
      <table className="layers"><tbody>{built.map((l, i) => (
        <tr key={l.key}>
          <td><input type="checkbox" checked={l.visible} onChange={e => upd(i, { visible: e.target.checked })} title="Tampilkan" /></td>
          <td><input type="color" value={l.color} onChange={e => upd(i, { color: e.target.value })} title="Warna" /></td>
          <td><select value={l.dsId} onChange={e => upd(i, { dsId: +e.target.value })}>{list.map(d => <option key={d.id} value={d.id}>{d.label} · {d.name}</option>)}</select></td>
          <td><select value={l.pos} onChange={e => upd(i, { pos: e.target.value })}>{Object.entries(POS).map(([k, v]) => <option key={k} value={k}>Posisi: {v}</option>)}</select></td>
          <td><select value={l.alt} onChange={e => upd(i, { alt: e.target.value })}>{Object.entries(ALT_SHORT).map(([k, v]) => <option key={k} value={k}>Altitude: {v}</option>)}</select></td>
          <td><small>{l.pts.length} {isRec ? 'record' : 'fix'}</small></td>
          <td>{l === ref ? <span className="tag">referensi</span> : l.visible && <button className="btn sm ghost" onClick={() => setLayers(ls => [ls[i], ...ls.filter((_, j) => j !== i)])}>Jadikan referensi</button>}</td>
          <td>{built.length > 1 && <button className="btn sm ghost" title="Hapus sumber" onClick={() => setLayers(ls => ls.filter((_, j) => j !== i))}>×</button>}</td>
        </tr>))}</tbody></table>
      <div className="controls inline" style={{ paddingTop: 8 }}>
        <button className="btn sm" onClick={() => setLayers(ls => [...ls, mk(list[0], 'fused', opt.altSource, ls.map(x => x.color))])}>+ Tambah sumber</button>
        <span className="hint">Preset:</span>
        <button className="btn sm" onClick={() => preset('files')}>Satu per file</button>
        <button className="btn sm" onClick={() => preset('gps')}>Fused vs GPS murni</button>
        <button className="btn sm" onClick={() => preset('alt')}>Semua sumber altitude (file referensi)</button>
      </div>
    </Card>

    <Card><MapView paths={paths} arrows={arrows} arrowMinPx={isRec ? 0 : mode === 'bearing' ? 45 : 24} points={points} legend={legend} fitKey={fitKey + kind} /></Card>

    {ref && <>
      <Card title={`Komparasi sumber terhadap referensi: ${ref.label}`}
        note={isRec ? 'Record tiap sumber dicocokkan dengan record referensi di ruas/KM/patok/arah yang sama. Δ = sumber − referensi.' : 'Tiap sumber diinterpolasi pada waktu yang sama dengan referensi (celah ≤ 5 s). Δ = sumber − referensi.'}>
        {C.length ? <div className="scroll"><table><thead><tr><th>Sumber</th><th>{isRec ? 'Titik cocok' : 'Fix cocok'}</th><th>Δalt rata-rata</th><th>SD Δalt</th><th>RMS Δalt</th><th>p95 |Δalt|</th><th>Jarak median</th><th>Jarak p95</th><th>|Δbearing| median</th></tr></thead>
          <tbody>{C.map(({ l, C }) => { const s = FA.compareStats(C); return (
            <tr key={l.key}><td><Swatch color={l.color} />{l.label}</td><td className={s.n ? undefined : 'bad'}>{s.n || (isRec ? '0 — tidak ada titik yang sama' : '0 — waktu tidak bertumpuk')}</td><td>{fmt(s.dAltMean, 2)} m</td><td>{fmt(s.dAltSd, 2)} m</td><td>{fmt(s.dAltRms, 2)} m</td>
              <td className={s.dAltP95 > 5 ? 'bad' : undefined}>{fmt(s.dAltP95, 2)} m</td><td>{fmt(s.dHMedian)} m</td><td>{fmt(s.dHP95)} m</td><td>{fmt(s.dBearingMedian)}°</td></tr>); })}</tbody></table></div>
          : <p className="note">Tambahkan sumber kedua (atau pakai preset) untuk membandingkan.</p>}
      </Card>
      <div className="grid">
        {pos && <>
          <Card wide title="Altitude per posisi" note={`Tiap sumber diproyeksikan ke jalur referensi (maks ${POS_MAX_OFF_M} m dari jalur), median per ${POS_BIN_M} m. Sumbu X = jarak dari awal referensi, jadi rekaman di waktu berbeda (mis. MBZ vs Japek) tetap sejajar menurut tempat. Atur bin & jarak di tab Altitude per Posisi.`}>
            <Plot data={pos.alt} layout={posLay('Altitude (m)')} height={340} /></Card>
          {pos.diff.length > 0 && <Card wide title="Selisih altitude per posisi terhadap referensi" note="Median sumber − median referensi di bin yang sama.">
            <Plot data={pos.diff} layout={{ ...posLay('Δ altitude (m)'), shapes: [hline(0)] }} height={300} /></Card>}
        </>}
        <Card wide title={isRec ? 'Altitude semua sumber per KM/patok' : 'Altitude semua sumber terhadap waktu'}><Plot data={V.map(l => tr(l, l.pts.filter(q => xOf(q) != null), q => q.alt))} layout={lay('Altitude (m)')} height={320} /></Card>
        <Card title="Selisih altitude terhadap referensi"><Plot data={C.filter(x => x.C.length).map(({ l, C }) => tr(l, C.filter(c => xOf(c) != null), c => c.dAlt))} layout={lay('Δ altitude (m)', { shapes: [hline(0)] })} /></Card>
        <Card title="Jarak horizontal terhadap referensi"><Plot data={C.filter(x => x.C.length).map(({ l, C }) => tr(l, C.filter(c => xOf(c) != null), c => c.dH))} layout={lay('Jarak (m)')} /></Card>
        <Card title="Bearing semua sumber"><Plot data={V.map(l => ({ ...tr(l, l.pts.filter(q => xOf(q) != null), q => q.bearing_deg), mode: 'markers', marker: { color: l.color, size: isRec ? 10 : 4 } }))} layout={lay('Bearing (°)', { yaxis: { range: [0, 360], dtick: 45, title: { text: 'Bearing (°)' } } })} /></Card>
        <Card title="Selisih bearing terhadap referensi"><Plot data={C.filter(x => x.C.length).map(({ l, C }) => ({ ...tr(l, C.filter(c => xOf(c) != null), c => c.dBearing), mode: 'markers', marker: { color: l.color, size: isRec ? 10 : 4 } }))} layout={lay('Δ bearing (°)', { shapes: [hline(0)] })} /></Card>
      </div>
    </>}
  </div>;
}
