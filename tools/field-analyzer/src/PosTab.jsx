/*
 * Altitude by position: every trajectory is projected onto one reference route, so altitudes of
 * different files / groups (e.g. MBZ vs Japek) line up by place instead of by time.
 * The signed lateral offset from the reference (+ = left of travel) is profiled the same way: MBZ and Japek
 * run side by side, and phones agree far better on horizontal position than on altitude.
 * A point lookup (click the map or chart, or type lat, lon) lists the altitude of every file there.
 */
import { useMemo } from 'react';
import * as FA from './analysis.js';
import { picker, Card, Plot, MapView, Swatch, COLORS, fmt, rgba, xyLayout, hline } from './ui.jsx';

const AMB_LAT_M = 5, AMB_ALT_M = 8; // rough GNSS noise between phones (lateral ~2–4 m, altitude ~5–8 m)

export const defaultPosCfg = () => ({ refId: null, maxOff: 50, bin: 50, by: 'group', base: null, radius: 25, at: null });

const parseLatLon = t => {
  const m = String(t).match(/(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)/);
  return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 ? { lat: +m[1], lon: +m[2] } : null;
};

/** Trace x/y of a bin profile with null where bins are missing, so the line breaks across gaps. */
export function gapped(bins, key) {
  const x = [], y = [];
  bins.forEach((b, i) => {
    if (i && b.bin - bins[i - 1].bin > 1) { x.push(null); y.push(null); }
    x.push(b.s / 1000); y.push(b[key]);
  });
  return { x, y };
}

export function PosTab(ctx) {
  const { D, altLabel, fitKey, posCfg: cfg, setPosCfg } = ctx;
  const set = patch => setPosCfg(c => ({ ...c, ...patch }));
  const T = useMemo(() => D.filter(d => d.type === 'trajectory' && d.P.length > 1), [D]);
  const [S, pickEl] = picker(ctx, 'altPos', T), sKey = S.map(d => d.id).join(',');
  const ref = T.find(d => d.id === cfg.refId) || T.reduce((a, b) => (b.sum.distanceM ?? 0) > (a.sum.distanceM ?? 0) ? b : a, T[0]);
  const line = useMemo(() => ref ? FA.routeLine(ref.P) : [], [ref]);
  const proj = useMemo(() => FA.projector(line, cfg.maxOff), [line, cfg.maxOff]);

  // one series per file or per group; points carry s (m along the reference) and alt
  const series = useMemo(() => {
    const projected = S.map(d => ({ d, pts: d.P.flatMap(p => { const r = p.alt != null && proj(p); return r ? [{ s: r.s, off: r.off, so: r.so, alt: p.alt, lat: p.lat, lon: p.lon }] : []; }) }));
    const groups = [...new Set(S.map(d => d.group))];
    const list = cfg.by === 'group'
      ? groups.map((g, i) => ({ key: 'g:' + g, name: g, color: COLORS[i % COLORS.length], files: projected.filter(x => x.d.group === g) }))
      : projected.map(x => ({ key: 'f:' + x.d.id, name: x.d.label, color: x.d.color, files: [x] }));
    return list.map(s => { const pts = s.files.flatMap(f => f.pts); return { ...s, pts, bins: FA.binProfile(pts, cfg.bin), lat: FA.binProfile(pts, cfg.bin, 'so') }; }).filter(s => s.pts.length);
  }, [sKey, T, proj, cfg.by, cfg.bin]); // eslint-disable-line react-hooks/exhaustive-deps -- S is derived from T + sKey

  if (!T.length) return <Card><p className="note">Belum ada file trajectory yang dimuat.</p></Card>;

  const base = series.find(s => s.key === cfg.base) || series[0];
  const at = cfg.at, atProj = at && proj(at);
  const pick = ll => set({ at: { lat: ll.lat, lon: ll.lon ?? ll.lng } });

  // --- charts ---
  const altTraces = series.flatMap(s => {
    const med = { ...gapped(s.bins, 'med'), type: 'scatter', mode: 'lines', name: s.name, legendgroup: s.key, line: { color: s.color, width: 2 },
      customdata: s.bins.map(b => [b.n]), hovertemplate: `${s.name}<br>km %{x:.3f}<br>median %{y:.1f} m (n %{customdata[0]})<extra></extra>` };
    if (cfg.by === 'group') {
      const hi = { ...gapped(s.bins, 'p75'), type: 'scatter', mode: 'lines', line: { width: 0 }, legendgroup: s.key, showlegend: false, hoverinfo: 'skip' };
      const lo = { ...gapped(s.bins, 'p25'), type: 'scatter', mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: rgba(s.color, 0.18), legendgroup: s.key, showlegend: false, hoverinfo: 'skip' };
      return [hi, lo, med];
    }
    const raw = { type: 'scatter', mode: 'markers', x: s.pts.map(p => p.s / 1000), y: s.pts.map(p => p.alt), legendgroup: s.key, showlegend: false,
      marker: { color: s.color, size: 3, opacity: 0.35 }, customdata: s.pts.map(p => [p.lat, p.lon, p.off]),
      hovertemplate: `${s.name}<br>km %{x:.3f} · alt %{y:.1f} m<br>%{customdata[0]:.6f}, %{customdata[1]:.6f} · %{customdata[2]:.0f} m dari jalur<extra></extra>` };
    return [raw, med];
  });
  const vline = atProj ? [{ type: 'line', yref: 'paper', y0: 0, y1: 1, x0: atProj.s / 1000, x1: atProj.s / 1000, line: { color: '#111', width: 1, dash: 'dot' } }] : [];
  const onChartClick = pt => { if (pt?.x != null) pick(pt.customdata?.length >= 2 ? { lat: pt.customdata[0], lon: pt.customdata[1] } : FA.pointAt(line, pt.x * 1000)); };

  const latTraces = series.flatMap(s => {
    const med = { ...gapped(s.lat, 'med'), type: 'scatter', mode: 'lines', name: s.name, legendgroup: s.key, line: { color: s.color, width: 2 },
      hovertemplate: `${s.name}<br>km %{x:.3f}<br>lateral %{y:.1f} m<extra></extra>` };
    if (cfg.by !== 'group') return [med];
    const hi = { ...gapped(s.lat, 'p75'), type: 'scatter', mode: 'lines', line: { width: 0 }, legendgroup: s.key, showlegend: false, hoverinfo: 'skip' };
    const lo = { ...gapped(s.lat, 'p25'), type: 'scatter', mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: rgba(s.color, 0.18), legendgroup: s.key, showlegend: false, hoverinfo: 'skip' };
    return [hi, lo, med];
  });

  // per-bin Δ of each series against the comparison series, for altitude (bins) and lateral offset (lat)
  const delta = (s, prop) => { const by = new Map(base[prop].map(b => [b.bin, b.med])); return s[prop].filter(b => by.has(b.bin)).map(b => ({ ...b, d: b.med - by.get(b.bin) })); };
  const others = base ? series.filter(s => s !== base) : [];
  const diffTr = (prop, unit) => others.map(s => ({ ...gapped(delta(s, prop), 'd'), type: 'scatter', mode: 'lines', name: `${s.name} − ${base.name}`, line: { color: s.color, width: 1.8 },
    hovertemplate: `km %{x:.3f}<br>Δ %{y:.1f} ${unit}<extra>${s.name}</extra>` }));
  const diffTraces = diffTr('bins', 'm'), latDiffTraces = diffTr('lat', 'm');
  const q = d => ({ n: d.length, med: FA.median(d), p10: FA.quantile(d, 0.1), p90: FA.quantile(d, 0.9) });
  const diffStats = others.map(s => {
    const a = delta(s, 'bins'), l = new Map(delta(s, 'lat').map(b => [b.bin, b.d]));
    // a bin is ambiguous when neither cue separates the two series: lateral < AMB_LAT_M apart and altitude < AMB_ALT_M apart
    const both = a.filter(b => l.has(b.bin)), amb = both.filter(b => Math.abs(l.get(b.bin)) < AMB_LAT_M && Math.abs(b.d) < AMB_ALT_M);
    return { s, ...q(a.map(b => b.d)), lat: q([...l.values()]), latAbs: FA.median([...l.values()].map(Math.abs)), amb: both.length ? amb.length / both.length : null, ambKm: amb.map(b => b.s / 1000) };
  });

  // --- point lookup ---
  const lookup = at && S.map(d => {
    let near = null, nd = Infinity;
    const inR = [];
    for (const p of d.P) {
      if (p.alt == null) continue;
      const dist = FA.haversine(p, at);
      if (dist < nd) { nd = dist; near = p; }
      if (dist <= cfg.radius) inR.push(p.alt);
    }
    return { d, near, nd, A: inR, med: FA.median(inR), lo: FA.min(inR), hi: FA.max(inR) };
  });
  const lookupGroups = lookup && [...new Set(lookup.map(r => r.d.group))].map(g => {
    const A = lookup.filter(r => r.d.group === g).flatMap(r => r.A);
    return { g, A, med: FA.median(A), p25: FA.quantile(A, 0.25), p75: FA.quantile(A, 0.75), files: lookup.filter(r => r.d.group === g && r.A.length).length };
  });
  const baseG = lookupGroups?.find(x => x.A.length);

  // --- map ---
  const paths = [
    { latlngs: line.map(q => [q.lat, q.lon]), color: '#111', weight: 7, opacity: 0.18 },
    ...S.map(d => ({ latlngs: d.P.map(p => [p.lat, p.lon]), color: series.find(s => s.files.some(f => f.d === d))?.color || d.color, weight: 2, opacity: 0.8 })),
  ];
  const points = at ? [{ lat: at.lat, lon: at.lon, color: '#facc15', ring: '#111', r: 8, opacity: 1 }] : [];

  return <>
    <Card>
      <div className="controls inline">
        <label>Jalur referensi <select value={ref.id} onChange={e => set({ refId: +e.target.value })}>
          {T.map(d => <option key={d.id} value={d.id}>{d.label} ({fmt((d.sum.distanceM ?? 0) / 1000)} km)</option>)}</select></label>
        <span className="seg">
          <button className={cfg.by === 'group' ? 'on' : ''} onClick={() => set({ by: 'group', base: null })}>Per grup</button>
          <button className={cfg.by === 'file' ? 'on' : ''} onClick={() => set({ by: 'file', base: null })}>Per file</button>
        </span>
        <label>Bin <input type="number" min="5" step="5" value={cfg.bin} onChange={e => set({ bin: Math.max(5, +e.target.value || 50) })} /> m</label>
        <label>Maks jarak dari jalur <input type="number" min="5" step="5" value={cfg.maxOff} onChange={e => set({ maxOff: Math.max(5, +e.target.value || 50) })} /> m</label>
      </div>
      <p className="note">Setiap fix diproyeksikan ke jalur referensi, jadi sumbu X = jarak sepanjang jalur (km dari awal referensi), bukan waktu.
        Fix yang lebih jauh dari batas "maks jarak" diabaikan. Pakai satu arah perjalanan sebagai referensi; arah sebaliknya tetap terproyeksi ke titik yang sama.
        Grup diambil dari folder / nama file dan bisa diubah di daftar file di atas.
        Untuk membandingkan device tertentu (mis. Xiaomi di mbz a vs Samsung di japek a), pilih file-nya di bawah lalu pakai <b>Per file</b>.</p>
      {pickEl}
    </Card>

    <Card title="Altitude sepanjang jalur" note={`${cfg.by === 'group' ? 'Garis = median per bin, pita = kuartil 25–75 % dari semua file dalam grup.' : 'Titik = fix, garis = median per bin.'} Klik grafik untuk melihat altitude semua file di posisi itu.`}>
      <Plot height={420} data={altTraces} onClick={onChartClick}
        layout={xyLayout(`Jarak sepanjang ${ref.label} (km)`, altLabel, { shapes: vline })} />
    </Card>

    <Card title="Posisi lateral sepanjang jalur" note={`Jarak menyamping dari jalur referensi: + = kiri, − = kanan arah perjalanan referensi. ${cfg.by === 'group' ? 'Garis = median per bin, pita = kuartil 25–75 %.' : 'Garis = median per bin.'} Dua ruas yang berdampingan (mis. MBZ di atas / di samping Japek) terpisah di sini walau altitudenya bertumpuk; "Maks jarak dari jalur" membatasi seberapa jauh ruas lain masih terhitung.`}>
      <Plot height={340} data={latTraces} onClick={onChartClick}
        layout={xyLayout(`Jarak sepanjang ${ref.label} (km)`, 'Lateral (m, + = kiri)', { shapes: [hline(0), ...vline] })} />
    </Card>

    <div className="grid">
      <Card title="Peta posisi" note="Garis abu-abu tebal = jalur referensi. Klik di peta untuk memilih posisi (titik kuning).">
        <MapView paths={paths} points={points} fitKey={fitKey + '|' + ref.id} height={420} onClick={pick} />
      </Card>
      <Card title="Altitude di posisi tertentu">
        <div className="controls inline">
          <label>Lat, lon <input className="ll" key={at ? at.lat + ',' + at.lon : ''} defaultValue={at ? `${at.lat.toFixed(6)}, ${at.lon.toFixed(6)}` : ''} placeholder="-6.2580, 107.0039"
            onKeyDown={e => { if (e.key === 'Enter') { const p = parseLatLon(e.target.value); if (p) set({ at: p }); } }} /></label>
          <label>Radius <input type="number" min="1" value={cfg.radius} onChange={e => set({ radius: Math.max(1, +e.target.value || 25) })} /> m</label>
        </div>
        {!at ? <p className="note">Klik peta atau grafik, atau ketik "lat, lon" lalu Enter.</p> : <>
          <p className="note">{atProj ? `km ${fmt(atProj.s / 1000, 3)} pada jalur referensi (${fmt(atProj.off, 0)} m dari jalur).` : 'Posisi ini di luar jalur referensi.'} Median = semua fix dalam radius {cfg.radius} m.</p>
          <div className="scroll"><table>
            <thead><tr><th>Grup</th><th>n file</th><th>n fix</th><th>Median</th><th>p25 – p75</th><th>Δ vs {baseG?.g ?? '—'}</th></tr></thead>
            <tbody>{lookupGroups.map(x => <tr key={x.g}><td><b>{x.g}</b></td><td>{x.files}</td><td>{x.A.length}</td><td><b>{fmt(x.med)}</b></td>
              <td>{fmt(x.p25)} – {fmt(x.p75)}</td><td>{x.A.length && baseG && x !== baseG ? fmt(x.med - baseG.med) : '—'}</td></tr>)}</tbody>
          </table>
          <table style={{ marginTop: 10 }}>
            <thead><tr><th>File</th><th>n fix</th><th>Median</th><th>Min – maks</th><th>Fix terdekat</th><th>Jarak</th></tr></thead>
            <tbody>{lookup.map(r => <tr key={r.d.id}><td><Swatch color={r.d.color} />{r.d.label}</td><td>{r.A.length}</td><td><b>{fmt(r.med)}</b></td>
              <td>{fmt(r.lo)} – {fmt(r.hi)}</td><td>{fmt(r.near?.alt)}</td><td className={r.nd > cfg.radius ? 'bad' : ''}>{fmt(r.nd, 0)} m</td></tr>)}</tbody>
          </table></div>
        </>}
      </Card>
    </div>

    {series.length > 1 && <Card title="Selisih altitude & lateral per posisi" note={`Median tiap bin dikurangi median pembanding di bin yang sama. Bin ambigu = lateral < ${AMB_LAT_M} m DAN altitude < ${AMB_ALT_M} m dari pembanding: di situ kedua ruas tidak bisa dibedakan dengan GNSS.`}>
      <div className="controls inline">
        <label>Pembanding <select value={base.key} onChange={e => set({ base: e.target.value })}>
          {series.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
      </div>
      <Plot height={320} data={diffTraces} onClick={onChartClick}
        layout={xyLayout(`Jarak sepanjang ${ref.label} (km)`, `Δ altitude vs ${base.name} (m)`, { shapes: [hline(0), ...vline] })} />
      <Plot height={280} data={latDiffTraces} onClick={onChartClick}
        layout={xyLayout(`Jarak sepanjang ${ref.label} (km)`, `Δ lateral vs ${base.name} (m)`, { shapes: [hline(0), ...vline] })} />
      <div className="scroll"><table>
        <thead><tr><th rowSpan="2">Seri</th><th colSpan="4">Δ altitude (m)</th><th colSpan="4">Δ lateral (m)</th><th rowSpan="2">Bin ambigu</th></tr>
          <tr><th>Bin</th><th>Median</th><th>p10</th><th>p90</th><th>Median</th><th>|Median|</th><th>p10</th><th>p90</th></tr></thead>
        <tbody>{diffStats.map(x => <tr key={x.s.key}><td><Swatch color={x.s.color} />{x.s.name} − {base.name}</td><td>{x.n}</td><td><b>{fmt(x.med)}</b></td><td>{fmt(x.p10)}</td><td>{fmt(x.p90)}</td>
          <td><b>{fmt(x.lat.med)}</b></td><td>{fmt(x.latAbs)}</td><td>{fmt(x.lat.p10)}</td><td>{fmt(x.lat.p90)}</td>
          <td className={x.amb > 0.05 ? 'bad' : undefined} title={x.ambKm.length ? 'km: ' + x.ambKm.map(k => fmt(k, 1)).join(', ') : ''}>{x.amb == null ? '—' : fmt(100 * x.amb, 1) + ' %'}</td></tr>)}</tbody>
      </table></div>
    </Card>}
  </>;
}
