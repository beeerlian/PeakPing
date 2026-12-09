/* One component per tab. Each gets { D (prepared datasets), opt, altLabel, fitKey }. */
import { useState } from 'react';
import * as FA from './analysis.js';
import { picker, Card, Plot, MapView, Swatch, series, timeLayout, xyLayout, hline, has, get, fmt, fmtTime, dur, rgba, compass, COMPASS, viridis, cyclic } from './ui.jsx';

const TR = D => D.filter(d => d.type === 'trajectory');
const RC = D => D.filter(d => d.type === 'records');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cls = bad => bad ? 'bad' : undefined;

function popup(p, ds) {
  const rec = ds.type === 'records' ? `<b>${esc(p.ruas)} KM ${esc(p.km)} ${esc(p.patok)} → ${esc(p.arah)}</b><br>${esc(p.catatan)}<br>fix_age ${fmt(p.fix_age_s)} s<br>` : '';
  return `${rec}<b>${esc(ds.label)}</b><br>${fmtTime(p.t)}<br>alt <b>${fmt(p.alt, 2)} m</b> ± ${fmt(p.v_acc_m)} · h_acc ${fmt(p.h_acc_m)} m<br>` +
    `${fmt(p.speed_kmh)} km/j · bearing ${fmt(p.bearing_deg, 0)}°<br>sat ${p.sats_used ?? '—'} · C/N0 ${fmt(p.cn0_mean_used_dbhz)} · VDOP ${fmt(p.vdop, 2)}`;
}

// ---------------------------------------------------------------- Ringkasan
const ROWS = [
  ['Umum'],
  ['Baris total / dipakai', s => `${s.rowsTotal} / ${s.rowsKept}`],
  ['Dibuang: mock / tanpa satelit / h_acc / v_acc', s => `${s.drop.mock} / ${s.drop.network} / ${s.drop.hacc} / ${s.drop.vacc}`],
  ['Mulai', s => fmtTime(s.start)], ['Selesai', s => fmtTime(s.end)], ['Durasi', s => dur(s.durationS)],
  ['Jarak tempuh', s => s.distanceM == null ? '—' : `${fmt(s.distanceM / 1000, 2)} km`],
  ['Interval fix median / celah > 5 s / celah maks', s => `${fmt(s.dtMedian)} s / ${s.gaps5} / ${fmt(s.gapMax, 0)} s`],
  ['Altitude'],
  ['Rata-rata / median', s => `${fmt(s.altMean, 2)} / ${fmt(s.altMedian, 2)} m`],
  ['Min / maks / rentang', s => `${fmt(s.altMin, 2)} / ${fmt(s.altMax, 2)} / ${fmt(s.altRange, 2)} m`],
  ['Simpangan baku', s => `${fmt(s.altSd, 2)} m`],
  ['Total naik / turun (dihaluskan)', s => `${fmt(s.climb, 0)} / ${fmt(s.descent, 0)} m`],
  ['v_acc median / p95', s => `${fmt(s.vaccMedian)} / ${fmt(s.vaccP95)} m`],
  ['Fix dengan v_acc ≤ 5 m', s => `${fmt(s.vaccLe5, 0)} %`, s => s.vaccLe5 < 50],
  ['VDOP median', s => fmt(s.vdopMedian, 2), s => s.vdopMedian >= 3],
  ['Altitude layak (kriteria glosarium)', s => `${fmt(s.goodAltPct, 0)} %`, s => s.goodAltPct < 50],
  ['Android MSL − EGM96 (rata-rata)', s => `${fmt(s.dAndroidMean, 2)} m`],
  ['Chip NMEA MSL − EGM96 (rata-rata)', s => `${fmt(s.dNmeaMean, 2)} m`],
  ['GPS murni − fused (rata-rata)', s => `${fmt(s.dGpsMean, 2)} m`],
  ['Undulasi N EGM96 / beda geoid chip', s => `${fmt(s.geoidNMean, 2)} / ${fmt(s.geoidDiffMean, 2)} m`],
  ['Barometer tersedia / RMS GPS − baro', s => `${fmt(s.baroPct, 0)} % / ${fmt(s.baroRms, 2)} m`],
  ['Lokasi & sinyal'],
  ['h_acc median / p95', s => `${fmt(s.haccMedian)} / ${fmt(s.haccP95)} m`],
  ['HDOP / PDOP median', s => `${fmt(s.hdopMedian, 2)} / ${fmt(s.pdopMedian, 2)}`],
  ['Kecepatan rata-rata (≥ 5 km/j) / maks', s => `${fmt(s.speedMean)} / ${fmt(s.speedMax)} km/j`],
  ['Satelit dipakai / terlihat (rata-rata)', s => `${fmt(s.satsMean)} / ${fmt(s.satsVisibleMean)}`],
  ['C/N0 rata-rata', s => `${fmt(s.cn0Mean)} dB-Hz`, s => s.cn0Mean < 30],
  ['Fix dual-frequency (L5 > 0)', s => `${fmt(s.l5Pct, 0)} %`],
  ['GPS murni segar (≤ 2 s)', s => `${fmt(s.gpsFreshPct, 0)} %`, s => s.gpsFreshPct < 80],
  ['Jarak fused–GPS murni median', s => `${fmt(s.gpsOffsetMedian)} m`],
  ['Heading'],
  ['Fix dengan bearing / saat bergerak', s => `${fmt(s.bearingPct, 0)} % / ${fmt(s.bearingMovingPct, 0)} %`],
  ['Arah rata-rata (sirkular) / R', s => `${compass(s.bearingCircMean)} / ${fmt(s.bearingR, 2)}`],
  ['bearing_acc median', s => `${fmt(s.bearingAccMedian)}°`],
  ['|bearing − arah dari posisi| median', s => `${fmt(s.courseDiffMedianAbs)}°`],
  ['Laju belok p95', s => `${fmt(s.turnRateP95)}°/s`],
  ['Record'],
  ['fix_age maks / record > 2 s', (s, d) => d.type === 'records' ? `${fmt(s.fixAgeMax)} s / ${s.fixAgeOver2}` : '—', s => s.fixAgeOver2 > 0],
];

function warnings(D) {
  const w = [];
  D.forEach(d => {
    const s = d.sum, n = d.label;
    if (s.skipped) w.push([n, `${s.skipped} baris tanpa waktu/posisi dilewati.`]);
    if (s.drop.mock) w.push([n, `${s.drop.mock} baris lokasi palsu (mock) dibuang.`]);
    if (s.drop.network) w.push([n, `${s.drop.network} fix tanpa satelit (WiFi/BTS) dibuang — altitudenya tidak bermakna.`]);
    if (s.vaccLe5 != null && s.vaccLe5 < 50) w.push([n, `hanya ${fmt(s.vaccLe5, 0)} % fix dengan v_acc ≤ 5 m — kurang bisa membedakan MBZ vs Japek.`]);
    if (s.gpsFreshPct != null && s.gpsFreshPct < 80) w.push([n, `GPS murni segar hanya ${fmt(s.gpsFreshPct, 0)} % — sebagian fix fused mungkin dari jaringan.`]);
    if (s.gaps5 && d.type === 'trajectory') w.push([n, `${s.gaps5} celah lebih dari 5 s (maks ${fmt(s.gapMax, 0)} s).`]);
    if (s.fixAgeOver2) w.push([n, `${s.fixAgeOver2} record dengan posisi basi (fix_age > 2 s).`]);
    if (s.l5Pct === 0) w.push([n, 'tidak pernah memakai dual-frequency (L5).']);
  });
  return w;
}

export function Overview({ D }) {
  const w = warnings(D);
  return <>
    <div className="kpis">{D.map(d => { const s = d.sum; return (
      <div className="kpi" key={d.id} style={{ borderTopColor: d.color }}>
        <div className="kpi-title"><Swatch color={d.color} />{d.label}</div>
        <div className="kpi-grid">
          <div><small>{d.type === 'records' ? 'Record' : 'Durasi'}</small><b>{d.type === 'records' ? s.rowsKept : dur(s.durationS)}</b></div>
          <div><small>Jarak</small><b>{s.distanceM == null ? '—' : fmt(s.distanceM / 1000, 2) + ' km'}</b></div>
          <div><small>Altitude min–maks</small><b>{fmt(s.altMin, 1)}–{fmt(s.altMax, 1)} m</b></div>
          <div><small>v_acc median</small><b className={cls(s.vaccMedian > 5)}>{fmt(s.vaccMedian)} m</b></div>
          <div><small>Altitude layak</small><b className={cls(s.goodAltPct < 50)}>{fmt(s.goodAltPct, 0)} %</b></div>
          <div><small>Sat · C/N0</small><b>{fmt(s.satsMean, 0)} · {fmt(s.cn0Mean, 0)}</b></div>
        </div>
      </div>); })}</div>
    <Card title="Peringatan kualitas data">
      {w.length ? <ul className="warn">{w.map(([n, t], i) => <li key={i}><b>{n}</b>: {t}</li>)}</ul> : <p className="note">Tidak ada masalah yang terdeteksi.</p>}
    </Card>
    <Card title="Ringkasan per file" note={'Statistik setelah filter, altitude dari sumber yang dipilih. "Altitude layak" = v_acc ≤ 5 m, VDOP < 3, GPS murni ≤ 2 s, C/N0 > 30 (glosarium). Merah = perlu perhatian.'}>
      <div className="scroll"><table><thead><tr><th>Metrik</th>{D.map(d => <th key={d.id}><Swatch color={d.color} />{d.device}<br /><small>{d.name}</small></th>)}</tr></thead>
        <tbody>{ROWS.map(([label, f, bad]) => f
          ? <tr key={label}><td>{label}</td>{D.map(d => <td key={d.id} className={cls(bad && bad(d.sum))}>{f(d.sum, d)}</td>)}</tr>
          : <tr key={label} className="group"><td colSpan={D.length + 1}>{label}</td></tr>)}</tbody></table></div>
    </Card>
  </>;
}

// ---------------------------------------------------------------- Altitude
export function AltTab(ctx) {
  const { D, altLabel } = ctx;
  const [band, setBand] = useState(false), [relT, setRelT] = useState(false);
  const [timeD, timePick] = picker(ctx, 'altTime', D.filter(d => has(d.P, 'alt')));
  const [distD, distPick] = picker(ctx, 'altDist', TR(D).filter(d => has(d.P, 'alt')));
  const bands = band ? TR(timeD).filter(ds => has(ds.P, 'v_acc_m')).flatMap(ds => {
    const P = ds.P.filter(p => p.alt != null && p.v_acc_m != null), x = P.map(p => new Date(p.t));
    return [{ type: 'scatter', x, y: P.map(p => p.alt + p.v_acc_m), mode: 'lines', line: { width: 0 }, showlegend: false, hoverinfo: 'skip' },
      { type: 'scatter', x, y: P.map(p => p.alt - p.v_acc_m), mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: rgba(ds.color, 0.15), showlegend: false, hoverinfo: 'skip' }];
  }) : [];
  const withAlt = D.filter(d => has(d.P, 'alt'));
  const src = [['dAndroid', 'Android', 'solid'], ['dNmea', 'NMEA chip', 'dot'], ['dGps', 'GPS murni', 'dash']]
    .flatMap(([k, n, dash]) => series(D, k, { dash, prefix: n + ' · ' }));
  const baro = TR(D).filter(d => has(d.P, 'baroAlt')).flatMap(d => [...series([d], 'alt', { prefix: 'GPS · ' }), ...series([d], 'baroAlt', { dash: 'dot', prefix: 'Barometer · ' })]);
  const scatter = (key, x) => series(D, key, { x, mode: 'markers' });
  return <div className="grid">
    <Card wide title="Altitude terhadap waktu" note="Garis = trajectory, belah ketupat = record manual. Zoom: seret area pada grafik, klik dua kali untuk reset.">
      {timePick}
      <div className="controls inline">
        <label><input type="checkbox" checked={relT} onChange={e => setRelT(e.target.checked)} /> Waktu sejak awal file (menumpuk sesi berbeda, mis. mbz a vs japek a)</label>
        {!relT && <label><input type="checkbox" checked={band} onChange={e => setBand(e.target.checked)} /> Tampilkan pita ±v_acc</label>}
      </div>
      {relT
        ? <Plot data={timeD.flatMap(d => series([d], 'alt', { x: p => (p.t - d.P[0].t) / 60000 }))} layout={xyLayout('Menit sejak awal file', altLabel)} height={380} />
        : <Plot data={[...bands, ...series(timeD, 'alt')]} layout={timeLayout(altLabel)} height={380} />}</Card>
    <Card wide title="Profil altitude terhadap jarak" note="Jarak kumulatif dari awal tiap trajectory. Untuk membandingkan sesi berbeda di tempat yang sama, pakai tab Altitude per Posisi.">
      {distPick}<Plot data={series(distD, 'alt', { x: p => p.dist / 1000 })} layout={xyLayout('Jarak (km)', altLabel)} height={380} /></Card>
    <Card title="Sebaran altitude per file" note="Kotak = kuartil, garis putus = rata-rata ± SD.">
      <Plot data={withAlt.map(d => ({ type: 'box', name: d.label, y: get(d.P, 'alt'), marker: { color: d.color }, boxmean: 'sd' }))} layout={{ yaxis: { title: { text: altLabel } }, showlegend: false }} /></Card>
    <Card title="Histogram altitude"><Plot data={withAlt.map(d => ({ type: 'histogram', name: d.label, x: get(d.P, 'alt'), marker: { color: d.color }, opacity: 0.55, nbinsx: 60 }))} layout={xyLayout(altLabel, 'Jumlah fix', { barmode: 'overlay' })} /></Card>
    <Card title="Selisih sumber altitude terhadap MSL EGM96" note="Android MSL (garis), chip NMEA (titik-titik), GPS murni (putus) dikurangi alt_msl_egm96_m. Dekat 0 = sumber sepakat.">
      <Plot data={src} layout={timeLayout('Selisih (m)', { shapes: [hline(0)] })} /></Card>
    <Card title="Barometer vs GPS" note="Altitude barometrik relatif, digeser ke median GPS. Barometer jauh lebih halus untuk naik/turun ramp; kosong bila HP tanpa barometer.">
      <Plot data={baro} layout={timeLayout(altLabel)} /></Card>
    <Card title="Akurasi vertikal (v_acc)" note="Garis 5 m = batas untuk membedakan MBZ vs Japek."><Plot data={series(D, 'v_acc_m')} layout={timeLayout('v_acc (m)', { shapes: [hline(5, '#c2410c')] })} /></Card>
    <Card title="VDOP" note="< 2 sangat baik, 2–5 baik, > 5 buruk."><Plot data={series(D, 'vdop')} layout={timeLayout('VDOP', { shapes: [hline(3, '#c2410c')] })} /></Card>
    <Card title="Kemiringan (grade %) terhadap jarak" note="Δaltitude / Δjarak dengan jendela ≥ 30 m. Lonjakan besar biasanya noise GPS."><Plot data={series(TR(D), 'grade', { x: p => p.dist / 1000 })} layout={xyLayout('Jarak (km)', 'Grade (%)')} /></Card>
    <Card title="Laju vertikal"><Plot data={series(TR(D), 'vrate')} layout={timeLayout('m/s')} /></Card>
    <Card title="v_acc vs kekuatan sinyal" note="Sinyal lemah biasanya = akurasi vertikal buruk."><Plot data={scatter('v_acc_m', 'cn0_mean_used_dbhz')} layout={xyLayout('C/N0 rata-rata dipakai (dB-Hz)', 'v_acc (m)')} /></Card>
    <Card title="Undulasi geoid: chip vs EGM96" note="nmea_geoid_sep_m − (alt_raw_m − alt_msl_egm96_m): beda model geoid chip."><Plot data={series(D, 'geoidDiff')} layout={timeLayout('Selisih N (m)', { shapes: [hline(0)] })} /></Card>
  </div>;
}

// ---------------------------------------------------------------- Lokasi & Sinyal
const CONS = [['GPS', 'sats_used_gps'], ['GLONASS', 'sats_used_glonass'], ['Galileo', 'sats_used_galileo'], ['BeiDou', 'sats_used_beidou'], ['QZSS', 'sats_used_qzss'], ['Lain', 'sats_used_other'], ['L5 (dual-freq)', 'sats_used_l5']];

export function LocTab({ D }) {
  return <div className="grid">
    <Card title="Akurasi horizontal (h_acc)"><Plot data={series(D, 'h_acc_m')} layout={timeLayout('h_acc (m)')} /></Card>
    <Card title="Sebaran h_acc per file"><Plot data={D.filter(d => has(d.P, 'h_acc_m')).map(d => ({ type: 'box', name: d.label, y: get(d.P, 'h_acc_m'), marker: { color: d.color } }))} layout={{ yaxis: { title: { text: 'h_acc (m)' } }, showlegend: false }} /></Card>
    <Card title="HDOP (garis) / PDOP (titik-titik)"><Plot data={[...series(D, 'hdop', { prefix: 'HDOP · ' }), ...series(D, 'pdop', { dash: 'dot', prefix: 'PDOP · ' })]} layout={timeLayout('DOP')} /></Card>
    <Card title="Jarak fused vs GPS murni" note="Jarak lat/lon fused ke gps_lat/gps_lon bila GPS murni ≤ 2 s. Besar = fused dibantu jaringan atau GPS memantul."><Plot data={series(D, 'gpsOffset')} layout={timeLayout('Jarak (m)')} /></Card>
    <Card title="Kecepatan"><Plot data={series(D, 'speed_kmh')} layout={timeLayout('km/j')} /></Card>
    <Card title="Jarak kumulatif"><Plot data={series(TR(D), p => p.dist / 1000)} layout={timeLayout('Jarak (km)')} /></Card>
    <Card title="Satelit dipakai (garis) / terlihat (titik-titik)"><Plot data={[...series(D, 'sats_used', { prefix: 'dipakai · ' }), ...series(D, 'sats_visible', { dash: 'dot', prefix: 'terlihat · ' })]} layout={timeLayout('Satelit')} /></Card>
    <Card title="Rata-rata satelit per konstelasi"><Plot data={D.filter(d => has(d.P, 'sats_used_gps')).map(d => ({ type: 'bar', name: d.label, marker: { color: d.color }, x: CONS.map(c => c[0]), y: CONS.map(c => FA.mean(FA.vals(d.P, c[1]))) }))} layout={{ barmode: 'group', yaxis: { title: { text: 'Satelit rata-rata' } } }} /></Card>
    <Card title="Kekuatan sinyal C/N0" note="> 35 bagus, 25–35 terhalang sebagian, < 25 lemah (bawah jalan layang?)."><Plot data={series(D, 'cn0_mean_used_dbhz')} layout={timeLayout('C/N0 (dB-Hz)', { shapes: [hline(25, '#c2410c'), hline(35, '#16a34a')] })} /></Card>
    <Card title="Interval antar-fix" note="Idealnya = interval update. Ekor panjang = sinyal hilang. Sumbu Y logaritmik.">
      <Plot data={TR(D).map(d => ({ type: 'histogram', name: d.label, x: FA.vals(d.P, 'dt').map(v => Math.min(v, 30)), marker: { color: d.color }, opacity: 0.55, xbins: { start: 0, end: 30.5, size: 0.5 } }))} layout={{ barmode: 'overlay', xaxis: { title: { text: 'Interval (s, ≥ 30 digabung)' } }, yaxis: { title: { text: 'Jumlah' }, type: 'log' } }} /></Card>
  </div>;
}

// ---------------------------------------------------------------- Heading
export function HeadTab({ D }) {
  const n = 16, theta = [...Array(n)].map((_, i) => i * 360 / n);
  const rose = D.filter(d => has(d.P, 'bearing_deg')).map(d => {
    const b = FA.vals(d.P, 'bearing_deg');
    return { type: 'barpolar', name: d.label, theta, r: FA.rose(b, n).map(v => v / b.length * 100), marker: { color: d.color }, opacity: 0.6 };
  });
  return <div className="grid">
    <Card title="Mawar arah (rose) bearing" note="% fix per sektor 22.5°. 0° = utara sejati, searah jarum jam.">
      <Plot data={rose} height={480} layout={{ polar: { barmode: 'overlay', angularaxis: { rotation: 90, direction: 'clockwise', tickvals: [0, 45, 90, 135, 180, 225, 270, 315], ticktext: COMPASS.map((c, i) => `${c} ${i * 45}°`) }, radialaxis: { ticksuffix: '%' } } }} /></Card>
    <Card title="Statistik heading" note="R = 1: selalu satu arah; R ≈ 0: arah tersebar (putar balik / rute melingkar). |Δ course| = beda bearing dengan arah yang dihitung dari dua posisi berurutan.">
      <div className="scroll"><table><thead><tr><th>File</th><th>Fix ber-bearing</th><th>Arah rata-rata</th><th>R</th><th>SD sirkular</th><th>bearing_acc median</th><th>|Δ course| median</th><th>p95 laju belok</th></tr></thead>
        <tbody>{D.map(d => { const b = FA.vals(d.P, 'bearing_deg'), c = FA.circStats(b), s = d.sum; return (
          <tr key={d.id}><td><Swatch color={d.color} />{d.label}</td><td>{b.length} ({fmt(s.bearingPct, 0)}%)</td><td>{compass(c.mean)}</td><td>{fmt(c.R, 2)}</td><td>{fmt(c.sd)}°</td>
            <td>{fmt(s.bearingAccMedian)}°</td><td className={cls(s.courseDiffMedianAbs > 10)}>{fmt(s.courseDiffMedianAbs)}°</td><td>{fmt(s.turnRateP95)}°/s</td></tr>); })}</tbody></table></div></Card>
    <Card title="Bearing terhadap waktu"><Plot data={series(D, 'bearing_deg', { mode: 'markers' })} layout={timeLayout('Bearing (°)', { yaxis: { range: [0, 360], dtick: 45, title: { text: 'Bearing (°)' } } })} /></Card>
    <Card title="Akurasi bearing"><Plot data={series(D, 'bearing_acc_deg')} layout={timeLayout('bearing_acc (°)')} /></Card>
    <Card title="Bearing dilaporkan vs arah dari posisi" note="bearing_deg − course antar dua fix berurutan (≥ 3 m). Dekat 0 = bearing konsisten dengan lintasan.">
      <Plot data={TR(D).filter(d => has(d.P, 'courseDiff')).map(d => ({ type: 'histogram', name: d.label, x: get(d.P, 'courseDiff'), marker: { color: d.color }, opacity: 0.55, xbins: { start: -180, end: 180, size: 2 } }))} layout={xyLayout('bearing − course (°)', 'Jumlah', { barmode: 'overlay', xaxis: { range: [-60, 60], title: { text: 'bearing − course (°)' } } })} /></Card>
    <Card title="Laju belok" note="+ = belok kanan, − = belok kiri."><Plot data={series(TR(D), 'turnRate')} layout={timeLayout('°/s', { shapes: [hline(0)] })} /></Card>
    <Card title="Akurasi bearing vs kecepatan" note="Bearing tidak bisa dipercaya saat pelan / diam."><Plot data={series(D, 'bearing_acc_deg', { x: 'speed_kmh', mode: 'markers' })} layout={xyLayout('Kecepatan (km/j)', 'bearing_acc (°)')} /></Card>
    <Card title="Bearing vs arah dari posisi (sebar)" note="Titik di garis diagonal = cocok."><Plot data={series(TR(D), 'bearing_deg', { x: 'course', mode: 'markers' })} layout={xyLayout('Arah dari posisi (°)', 'bearing_deg (°)', { xaxis: { range: [0, 360], dtick: 45, title: { text: 'Arah dari posisi (°)' } }, yaxis: { range: [0, 360], dtick: 45, title: { text: 'bearing_deg (°)' } } })} /></Card>
  </div>;
}

// ---------------------------------------------------------------- Komparasi
export function CmpTab({ D, altLabel, fitKey }) {
  const trs = TR(D);
  const [refId, setRefId] = useState(null);
  const ref = trs.find(d => d.id === refId) || trs[0];
  if (!ref || D.length < 2) return <Card title="Komparasi device"><p className="note">Muat minimal satu trajectory (sebagai referensi) dan satu file lain, idealnya dari HP berbeda yang merekam di waktu yang sama (mis. di mobil yang sama).</p></Card>;
  const others = D.filter(d => d !== ref).map(d => ({ d, C: FA.compare(ref.P, d.P) }));
  const tr = (key, mode) => others.filter(x => x.C.some(c => c[key] != null)).map(({ d, C }) => ({
    type: 'scatter', mode: mode || (d.type === 'records' ? 'markers' : 'lines'), name: d.label, x: C.map(c => new Date(c.t)), y: C.map(c => c[key]),
    line: { color: d.color, width: 1.5 }, marker: { color: d.color, size: d.type === 'records' ? 9 : 4 } }));
  const pts = others.flatMap(({ d, C }) => C.map(c => ({ ...c, d })));
  const absMax = FA.max(FA.vals(pts, 'dAlt').map(Math.abs)) || 1;
  const scale = t => viridis(1 - t);
  return <>
    <div className="controls inline">
      <label>Referensi <select value={ref.id} onChange={e => setRefId(+e.target.value)}>{trs.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
      <span className="hint">File lain diinterpolasi pada waktu yang sama dengan referensi (celah ≤ 5 s). Δ = device − referensi.</span>
    </div>
    <Card title="Statistik selisih terhadap referensi" note="Δalt rata-rata = bias tetap antar HP; SD = seberapa goyang selisihnya; p95 = 95 % selisih di bawah nilai ini.">
      <div className="scroll"><table><thead><tr><th>File</th><th>Fix cocok</th><th>Δalt rata-rata</th><th>SD Δalt</th><th>RMS Δalt</th><th>p95 |Δalt|</th><th>Jarak median</th><th>Jarak p95</th><th>|Δbearing| median</th></tr></thead>
        <tbody>{others.map(({ d, C }) => { const s = FA.compareStats(C); return (
          <tr key={d.id}><td><Swatch color={d.color} />{d.label}</td><td className={cls(!s.n)}>{s.n || '0 — waktu tidak bertumpuk'}</td><td>{fmt(s.dAltMean, 2)} m</td><td>{fmt(s.dAltSd, 2)} m</td><td>{fmt(s.dAltRms, 2)} m</td>
            <td className={cls(s.dAltP95 > 5)}>{fmt(s.dAltP95, 2)} m</td><td>{fmt(s.dHMedian)} m</td><td>{fmt(s.dHP95)} m</td><td>{fmt(s.dBearingMedian)}°</td></tr>); })}</tbody></table></div></Card>
    <div className="grid">
      <Card wide title="Altitude bersama"><Plot data={series([ref, ...others.filter(x => x.C.length).map(x => x.d)], 'alt')} layout={timeLayout(altLabel)} height={360} /></Card>
      <Card title="Selisih altitude (device − referensi)"><Plot data={tr('dAlt')} layout={timeLayout('Δ altitude (m)', { shapes: [hline(0)] })} /></Card>
      <Card title="Histogram selisih altitude"><Plot data={others.filter(x => x.C.length).map(({ d, C }) => ({ type: 'histogram', name: d.label, x: FA.vals(C, 'dAlt'), marker: { color: d.color }, opacity: 0.55, nbinsx: 60 }))} layout={xyLayout('Δ altitude (m)', 'Jumlah', { barmode: 'overlay' })} /></Card>
      <Card title="Jarak horizontal antar device"><Plot data={tr('dH')} layout={timeLayout('Jarak (m)')} /></Card>
      <Card title="Selisih bearing"><Plot data={tr('dBearing', 'markers')} layout={timeLayout('Δ bearing (°)', { shapes: [hline(0)] })} /></Card>
      <Card wide title="Peta selisih altitude" note="Posisi device pembanding, warna = |Δ altitude| terhadap referensi. Cari lokasi di mana HP paling tidak sepakat.">
        <MapView height={480} fitKey={fitKey + ':cmp'} legend={{ title: '|Δ altitude| (m)', min: 0, max: absMax, scale }}
          points={pts.filter(c => c.dAlt != null).map(c => ({ lat: c.lat, lon: c.lon, r: 4, color: scale(Math.abs(c.dAlt) / absMax), popup: `${esc(c.d.label)}<br>${fmtTime(c.t)}<br>Δalt <b>${fmt(c.dAlt, 2)} m</b> · jarak ${fmt(c.dH)} m` }))} /></Card>
    </div>
  </>;
}

// ---------------------------------------------------------------- Record manual
const SYMBOLS = ['diamond', 'triangle-up', 'square', 'circle', 'triangle-down', 'star'];

export function RecTab({ D, altLabel }) {
  const recs = RC(D);
  if (!recs.length) return <Card title="Record manual"><p className="note">Belum ada file record (records.csv) yang dimuat.</p></Card>;
  const arahs = [...new Set(recs.flatMap(d => d.P.map(p => String(p.arah).trim().toLowerCase())))];
  const groups = FA.recordGroups(recs.flatMap(d => d.P.map(r => ({ ds: d, r }))));
  const all = recs.flatMap(d => d.P.map(p => ({ d, p }))).sort((a, b) => a.p.recT - b.p.recT);
  return <>
    <div className="grid">
      <Card title="Altitude record per KM/patok" note={`Sumbu X = KM × 1000 + patok (m). Garis galat = ±v_acc. Simbol per arah: ${arahs.map((a, i) => `${SYMBOLS[i % SYMBOLS.length]} = ${a || '(kosong)'}`).join(', ')}.`}>
        <Plot data={recs.filter(d => has(d.P, 'chainage')).map(d => {
          const P = d.P.filter(p => p.chainage != null);
          return { type: 'scatter', mode: 'markers', name: d.label, x: get(P, 'chainage'), y: get(P, 'alt'),
            error_y: { type: 'data', array: P.map(p => p.v_acc_m ?? 0), visible: true, color: rgba(d.color, 0.5), thickness: 1 },
            marker: { color: d.color, size: 11, symbol: P.map(p => SYMBOLS[arahs.indexOf(String(p.arah).trim().toLowerCase()) % SYMBOLS.length]) },
            text: P.map(p => `${p.ruas} KM ${p.km} ${p.patok} → ${p.arah}<br>${p.catatan}`), hovertemplate: '%{text}<br>alt %{y:.2f} m<extra></extra>' };
        })} layout={xyLayout('KM × 1000 + patok (m)', altLabel)} /></Card>
      <Card title="Usia fix saat simpan (fix_age_s)" note="> 2 s = posisi basi, record perlu dicurigai.">
        <Plot data={recs.map(d => ({ type: 'scatter', mode: 'markers', name: d.label, x: d.P.map(p => new Date(p.recT)), y: get(d.P, 'fix_age_s'), marker: { color: d.color, size: 9 } }))} layout={timeLayout('fix_age_s', { shapes: [hline(2, '#c2410c')] })} /></Card>
    </div>
    <Card title="Titik yang sama antar file (ruas / KM / patok / arah)" note="Selisih alt = maks − min semua record di titik itu (merah bila > 5 m). Sebaran posisi = jarak terjauh antar record (merah bila > 30 m).">
      <div className="scroll"><table><thead><tr><th>Ruas</th><th>KM</th><th>Patok</th><th className="l">Arah</th><th>n</th>{recs.map(d => <th key={d.id}><Swatch color={d.color} />{d.label.replace(" · record", "")}</th>)}<th>Rata-rata</th><th>Selisih alt</th><th>Sebaran posisi</th></tr></thead>
        <tbody>{groups.map((g, i) => <tr key={i}><td>{g.ruas}</td><td>{g.km}</td><td>{g.patok}</td><td className="l">{g.arah}</td><td>{g.items.length}</td>
          {recs.map(d => { const A = FA.vals(g.items.filter(x => x.ds.id === d.id).map(x => x.r), 'alt'); return <td key={d.id}>{A.length ? fmt(FA.mean(A), 2) + (A.length > 1 ? ` (${A.length}×)` : '') : '—'}</td>; })}
          <td>{fmt(g.altMean, 2)}</td><td className={cls(g.altSpread > 5)}>{fmt(g.altSpread, 2)} m</td><td className={cls(g.posSpread > 30)}>{fmt(g.posSpread)} m</td></tr>)}</tbody></table></div></Card>
    <Card title={`Semua record (${all.length})`}>
      <div className="scroll"><table><thead><tr><th>Device</th><th>Waktu simpan</th><th>Ruas</th><th>KM</th><th>Patok</th><th className="l">Arah</th><th className="l">Catatan</th><th>Alt</th><th>v_acc</th><th>h_acc</th><th>VDOP</th><th>Sat</th><th>C/N0</th><th>Bearing</th><th>fix_age</th><th className="l">Trajectory</th><th>Peta</th></tr></thead>
        <tbody>{all.map(({ d, p }, i) => <tr key={i}><td><Swatch color={d.color} />{d.device}</td><td>{fmtTime(p.recT)}</td><td>{p.ruas}</td><td>{p.km}</td><td>{p.patok}</td><td className="l">{p.arah}</td><td className="l">{p.catatan}</td>
          <td>{fmt(p.alt, 2)}</td><td className={cls(p.v_acc_m > 5)}>{fmt(p.v_acc_m)}</td><td>{fmt(p.h_acc_m)}</td><td className={cls(p.vdop >= 3)}>{fmt(p.vdop, 2)}</td><td>{p.sats_used ?? '—'}</td><td>{fmt(p.cn0_mean_used_dbhz)}</td><td>{fmt(p.bearing_deg, 0)}</td>
          <td className={cls(p.fix_age_s > 2)}>{fmt(p.fix_age_s)} s</td><td className="l">{p.trajectory}</td>
          <td><a target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=18/${p.lat}/${p.lon}`}>buka</a></td></tr>)}</tbody></table></div></Card>
  </>;
}
