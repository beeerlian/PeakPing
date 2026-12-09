/* Shared UI pieces: formatting, Plotly wrapper, Leaflet map, trace helpers. */
import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import L from 'leaflet';

export const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777', '#4b5563', '#65a30d'];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (v, d = 1) => v == null || !Number.isFinite(v) ? '—' : v.toFixed(d);
export const fmtTime = ms => ms == null || !Number.isFinite(ms) ? '—' : new Date(ms).toLocaleString('id-ID', { hour12: false });
export function dur(s) {
  if (s == null) return '—';
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = Math.round(s % 60);
  return h ? `${h} j ${m} m` : m ? `${m} m ${sec} d` : `${sec} d`;
}
export function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
export const COMPASS = ['U', 'TL', 'T', 'Tg', 'S', 'BD', 'B', 'BL'];
export const compass = d => d == null ? '—' : `${fmt(d, 0)}° ${COMPASS[Math.round(d / 45) % 8]}`;

export function Card({ title, note, children, wide }) {
  return <div className={'card' + (wide ? ' wide' : '')}>{title && <h3>{title}</h3>}{note && <p className="note">{note}</p>}{children}</div>;
}
export const Swatch = ({ color }) => <span className="sw" style={{ background: color }} />;

const CONFIG = { responsive: true, displaylogo: false, modeBarButtonsToRemove: ['lasso2d', 'select2d'] };

export function Plot({ data, layout, height = 330, onClick }) {
  const ref = useRef(null), click = useRef(null);
  click.current = onClick;
  useEffect(() => {
    const base = {
      margin: { l: 55, r: 15, t: 10, b: 40 }, hovermode: 'closest', font: { size: 11, family: 'system-ui, sans-serif' },
      legend: { orientation: 'h', x: 0, y: 1.02, yanchor: 'bottom', font: { size: 10.5 } }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      xaxis: { gridcolor: '#eef0f3' }, yaxis: { gridcolor: '#eef0f3' },
    };
    const lay = { ...base, ...layout, xaxis: { ...base.xaxis, ...layout?.xaxis }, yaxis: { ...base.yaxis, ...layout?.yaxis } };
    if (!data.length) Object.assign(lay, { annotations: [{ text: 'Tidak ada data untuk grafik ini', showarrow: false, xref: 'paper', yref: 'paper', x: .5, y: .5, font: { color: '#98a2b3' } }], xaxis: { visible: false }, yaxis: { visible: false } });
    const el = ref.current;
    Plotly.react(el, data, lay, CONFIG).then(() => {
      if (!el._clickBound) { el.on('plotly_click', e => click.current?.(e.points[0])); el._clickBound = true; }
    });
  }, [data, layout]);
  useEffect(() => { const el = ref.current; return () => Plotly.purge(el); }, []);
  return <div ref={ref} style={{ height }} />;
}

// ---- trace helpers ----
export const has = (P, key) => P.some(p => (typeof key === 'function' ? key(p) : p[key]) != null);
export const get = (P, key) => P.map(typeof key === 'function' ? key : p => p[key] ?? null);

/** One trace per dataset of `key` against time (or o.x); datasets without the value are skipped. */
export function series(list, key, o = {}) {
  return list.filter(ds => has(ds.P, key)).map(ds => {
    const rec = ds.type === 'records', mode = o.mode || (rec ? 'markers' : 'lines');
    return {
      type: 'scatter', mode, name: (o.prefix || '') + ds.label, legendgroup: String(ds.id),
      x: o.x ? get(ds.P, o.x) : ds.P.map(p => new Date(p.t)), y: get(ds.P, key),
      line: { color: ds.color, width: 1.5, dash: o.dash },
      marker: { color: ds.color, size: rec ? 9 : mode === 'markers' ? 4 : 3, symbol: rec ? 'diamond' : 'circle', opacity: mode === 'markers' && !rec ? 0.55 : 1 },
    };
  });
}
export const timeLayout = (ytitle, extra = {}) => ({ xaxis: { type: 'date' }, yaxis: { title: { text: ytitle } }, ...extra });
export const xyLayout = (xt, yt, extra = {}) => ({ xaxis: { title: { text: xt } }, yaxis: { title: { text: yt } }, ...extra });
export const hline = (y, color = '#98a2b3') => ({ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: y, y1: y, line: { dash: 'dash', width: 1, color } });

// ---- colour scales for the map ----
const VIRIDIS = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'];
export function viridis(t) {
  t = Math.max(0, Math.min(1, t)) * (VIRIDIS.length - 1);
  const i = Math.min(Math.floor(t), VIRIDIS.length - 2), f = t - i;
  const a = parseInt(VIRIDIS[i].slice(1), 16), b = parseInt(VIRIDIS[i + 1].slice(1), 16);
  const ch = s => Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
export const cyclic = deg => `hsl(${deg},80%,45%)`;

const BASES = {
  'OpenStreetMap': () => L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
  'Satelit (Esri)': () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '© Esri' }),
  'Terang (Carto)': () => L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { maxZoom: 20, attribution: '© OpenStreetMap © CARTO' }),
};

/**
 * Leaflet map.
 * paths:  [{latlngs, color, weight, opacity, popupAt(latlng) → html}]
 * points: [{lat, lon, color, r, ring, opacity, popup}]   (canvas circles)
 * arrows: [{lat, lon, deg, color, stroke, size, popup}]  (rotated SVG markers, 0° = north), thinned to arrowMinPx on screen
 * legend: {title, min, max, scale(t), labels?}
 * fitKey: the view refits only when it changes, so pan/zoom survive filter changes.
 * onClick(latlng): click anywhere on the map.
 */
export function MapView({ paths = [], points = [], arrows = [], arrowMinPx = 0, legend, fitKey, height = 620, onClick }) {
  const click = useRef(null);
  click.current = onClick;
  const el = useRef(null), map = useRef(null), group = useRef(null), arrowGroup = useRef(null), legendCtl = useRef(null), fitted = useRef(null);
  useEffect(() => {
    const m = L.map(el.current, { preferCanvas: true });
    const layers = Object.fromEntries(Object.entries(BASES).map(([k, f]) => [k, f()]));
    layers.OpenStreetMap.addTo(m);
    L.control.layers(layers).addTo(m);
    L.control.scale({ imperial: false }).addTo(m);
    group.current = L.featureGroup().addTo(m);
    arrowGroup.current = L.layerGroup().addTo(m);
    m.on('click', e => click.current?.(e.latlng));
    map.current = m;
    return () => m.remove();
  }, []);
  useEffect(() => {
    const g = group.current, m = map.current; g.clearLayers();
    paths.forEach(p => {
      const line = L.polyline(p.latlngs, { color: p.color, weight: p.weight || 3, opacity: p.opacity ?? 0.9 }).addTo(g);
      if (p.popupAt) line.on('click', e => L.popup().setLatLng(e.latlng).setContent(p.popupAt(e.latlng)).openOn(m));
    });
    points.forEach(p => {
      const c = L.circleMarker([p.lat, p.lon], { radius: p.r || 3, color: p.ring || p.color, weight: p.ring ? 2 : 0, fillColor: p.color, fillOpacity: p.opacity ?? 0.9 });
      if (p.popup) c.bindPopup(p.popup);
      c.addTo(g);
    });
    // Arrows closer than arrowMinPx on screen are skipped, and re-picked on every zoom, so zooming in shows every fix.
    const drawArrows = () => {
      arrowGroup.current.clearLayers();
      let last = null;
      arrows.forEach(a => {
        const px = m.latLngToLayerPoint([a.lat, a.lon]);
        if (arrowMinPx && last && px.distanceTo(last) < arrowMinPx) return;
        last = px;
        const s = a.size || 16;
        const html = `<svg width="${s}" height="${s}" viewBox="0 0 20 20" style="transform:rotate(${a.deg}deg)"><path d="M10 1 L17.5 18 L10 13.5 L2.5 18 Z" fill="${a.color}" stroke="${a.stroke || '#fff'}" stroke-width="1.1" stroke-linejoin="round"/></svg>`;
        const mk = L.marker([a.lat, a.lon], { icon: L.divIcon({ html, className: 'arrow-icon', iconSize: [s, s], iconAnchor: [s / 2, s / 2] }) });
        if (a.popup) mk.bindPopup(a.popup);
        mk.addTo(arrowGroup.current);
      });
    };
    if (legendCtl.current) legendCtl.current.remove();
    legendCtl.current = null;
    if (legend) {
      legendCtl.current = L.control({ position: 'bottomright' });
      legendCtl.current.onAdd = () => {
        const d = L.DomUtil.create('div', 'map-legend');
        const stops = [...Array(13)].map((_, i) => legend.scale(i / 12)).join(',');
        const labels = legend.labels || [fmt(legend.min), fmt(legend.max)];
        d.innerHTML = `<b>${legend.title}</b><div class="bar" style="background:linear-gradient(90deg,${stops})"></div><div class="ticks">${labels.map(t => `<span>${t}</span>`).join('')}</div>`;
        return d;
      };
      legendCtl.current.addTo(m);
    }
    if (fitted.current !== fitKey && (g.getLayers().length || arrows.length)) {
      const b = g.getBounds();
      arrows.forEach(a => b.extend([a.lat, a.lon]));
      m.fitBounds(b, { padding: [30, 30] }); fitted.current = fitKey;
    }
    drawArrows();
    m.on('zoomend', drawArrows);
    return () => { m.off('zoomend', drawArrows); };
  }, [paths, points, arrows, arrowMinPx, legend, fitKey]);
  return <div ref={el} className="map" style={{ height }} />;
}

/**
 * Per-chart file checklist. Returns [files shown in this chart, picker element]. The choice is kept in
 * App (picks[key] = hidden ids), so it survives tab switches and newly loaded files show up by default.
 */
export function picker({ picks, setPicks }, key, list) {
  const hidden = new Set(picks[key] || []);
  const setHidden = f => setPicks(p => ({ ...p, [key]: [...f(new Set(p[key] || []))] }));
  return [list.filter(d => !hidden.has(d.id)), <SeriesPicker key={'pick-' + key} items={list} hidden={hidden} setHidden={setHidden} />];
}

function SeriesPicker({ items, hidden, setHidden }) {
  if (items.length < 2) return null;
  const groups = [...new Set(items.map(d => d.group))];
  const toggle = ids => setHidden(h => { const show = ids.some(id => h.has(id)); ids.forEach(id => show ? h.delete(id) : h.add(id)); return h; });
  return <div className="picker">
    <span className="hint">Tampil di grafik ini:</span>
    {groups.map(g => {
      const G = items.filter(d => d.group === g);
      return <span key={g} className="pgroup">
        {groups.length > 1 && <button className="pg" title="Klik: tampilkan / sembunyikan seluruh grup" onClick={() => toggle(G.map(d => d.id))}>{g}</button>}
        {G.map(d => <button key={d.id} className={'pchip' + (hidden.has(d.id) ? ' off' : '')} title={d.label} onClick={() => toggle([d.id])}>
          <Swatch color={d.color} />{d.device}{d.type === 'records' ? ' · record' : ''}</button>)}
      </span>;
    })}
    <button className="link" onClick={() => setHidden(() => new Set())}>semua</button>
    <button className="link" onClick={() => setHidden(() => new Set(items.map(d => d.id)))}>kosongkan</button>
  </div>;
}
