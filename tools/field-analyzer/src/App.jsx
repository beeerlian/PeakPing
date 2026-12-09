import { useEffect, useMemo, useState } from 'react';
import { parseCsv, prepare, summary, groupOf, ALT_SOURCES } from './analysis.js';
import { demoFiles } from './demo.js';
import { COLORS, Swatch } from './ui.jsx';
import { MapTab, defaultMapCfg } from './MapTab.jsx';
import { Overview, AltTab, LocTab, HeadTab, CmpTab, RecTab } from './tabs.jsx';
import { PosTab, defaultPosCfg } from './PosTab.jsx';

const TABS = [
  ['overview', 'Ringkasan', Overview], ['map', 'Peta', MapTab], ['pos', 'Altitude per Posisi', PosTab], ['alt', 'Altitude', AltTab], ['loc', 'Lokasi & Sinyal', LocTab],
  ['head', 'Heading / Bearing', HeadTab], ['cmp', 'Komparasi Device', CmpTab], ['rec', 'Record Manual', RecTab],
];
let nextId = 1;
const POS_SOURCES = { fused: 'Fused (lat/lon)', gps: 'GPS murni (gps_lat/gps_lon)' };
const withLabel = f => ({ ...f, label: `#${f.id} ${f.group === 'Tanpa grup' ? '' : f.group + ' · '}${f.device}${f.type === 'records' ? ' · record' : ''}` });

/** Files of a drop, folders included (read recursively); f.rel = path inside the dropped folder. */
async function droppedFiles(dt) {
  const entries = [...dt.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...dt.files];
  const out = [];
  const walk = async (e, dir) => {
    if (e.isFile) out.push(Object.assign(await new Promise((ok, no) => e.file(ok, no)), { rel: dir + e.name }));
    else if (e.isDirectory) {
      const reader = e.createReader();
      for (let batch; (batch = await new Promise((ok, no) => reader.readEntries(ok, no))).length;)
        for (const c of batch) await walk(c, dir + e.name + '/');
    }
  };
  for (const e of entries) await walk(e, '');
  return out;
}

export default function App() {
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState([]);
  const [tab, setTab] = useState('overview');
  const [drag, setDrag] = useState(false);
  const [mapCfg, setMapCfg] = useState(defaultMapCfg);
  const [posCfg, setPosCfg] = useState(defaultPosCfg);
  const [picks, setPicks] = useState({}); // per chart: ids of files hidden in that chart only
  const [opt, setOpt] = useState({ posSource: 'fused', altSource: 'egm96', dropNetwork: true, maxHacc: '', maxVacc: '' });

  async function load(list) {
    const added = [], errs = [];
    for (const f of list.filter(f => /\.csv$/i.test(f.name))) {
      try {
        const ds = parseCsv(await f.text(), f.name);
        const id = nextId++;
        added.push(withLabel({ ...ds, id, group: groupOf(f.name, f.rel || f.webkitRelativePath || ''), color: COLORS[(id - 1) % COLORS.length], visible: true }));
      } catch (e) { errs.push(e.message); }
    }
    setErrors(errs);
    setFiles(fs => [...fs, ...added]);
  }

  useEffect(() => {
    const over = e => { e.preventDefault(); setDrag(true); };
    const leave = e => { e.preventDefault(); if (!e.relatedTarget) setDrag(false); };
    const drop = e => { e.preventDefault(); setDrag(false); droppedFiles(e.dataTransfer).then(load); };
    window.addEventListener('dragover', over); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, []);

  const D = useMemo(() => {
    const o = { ...opt, maxHacc: parseFloat(opt.maxHacc) || 0, maxVacc: parseFloat(opt.maxVacc) || 0 };
    return files.filter(f => f.visible).map(ds => { const prep = prepare(ds, o); return { ...ds, P: prep.P, prep, sum: summary(ds, prep) }; });
  }, [files, opt]);

  const set = (k, v) => setOpt(o => ({ ...o, [k]: v }));
  const groups = [...new Set(files.map(f => f.group))];
  const setVisible = (pick, v) => setFiles(fs => fs.map(x => pick(x) ? { ...x, visible: typeof v === 'function' ? v(x) : v } : x));
  const setGroup = (id, g) => setFiles(fs => fs.map(x => x.id === id && g.trim() && g.trim() !== x.group ? withLabel({ ...x, group: g.trim() }) : x));
  const Tab = TABS.find(t => t[0] === tab)[2];
  const ctx = { D, opt, altLabel: `Altitude (m) · ${ALT_SOURCES[opt.altSource].label.split(' (')[0]}`, fitKey: D.map(d => d.id).join(','), mapCfg, setMapCfg, posCfg, setPosCfg, picks, setPicks };

  return (
    <div className={drag ? 'dragging' : ''}>
      <header>
        <div className="brand"><b>PeakPing</b> Field Analyzer</div>
        <label className="btn primary">+ Muat CSV<input type="file" accept=".csv,text/csv" multiple hidden onChange={e => { load([...e.target.files]); e.target.value = ''; }} /></label>
        <label className="btn">+ Muat folder<input type="file" webkitdirectory="" multiple hidden onChange={e => { load([...e.target.files]); e.target.value = ''; }} /></label>
        <button className="btn" onClick={() => load(demoFiles().map(f => ({ name: f.name, text: async () => f.text })))}>Coba data demo</button>
        {files.length > 0 && <button className="btn ghost" onClick={() => setFiles([])}>Hapus semua</button>}
        <span className="hint">atau seret file / folder CSV ke jendela ini. Grup = nama folder, atau awalan nama file sebelum " - " (mis. "mbz a - samsung.csv")</span>
      </header>

      {errors.length > 0 && <div className="errors">{errors.map(e => <div key={e}>⚠ {e}</div>)}</div>}

      {files.length > 0 && <div className="files">
        <div className="gbar">
          <b>Grup</b>
          {groups.map(g => { const fs = files.filter(f => f.group === g), n = fs.filter(f => f.visible).length; return (
            <button key={g} className={'gpill' + (n === fs.length ? ' on' : n ? ' part' : '')} title={`${n}/${fs.length} file tampil · klik untuk ${n ? 'sembunyikan' : 'tampilkan'}`}
              onClick={() => setVisible(x => x.group === g, !n)}>
              <span className="tick">{n === fs.length ? '✓' : n ? '–' : ''}</span>{g} <small>{n}/{fs.length}</small></button>); })}
          <span className="gsep" />
          <button className="btn sm ghost" onClick={() => setVisible(() => true, true)}>Semua</button>
          <button className="btn sm ghost" onClick={() => setVisible(() => true, false)}>Tidak ada</button>
          <span className="hint">{D.length} dari {files.length} file tampil di semua tab</span>
        </div>
        <details className="flist" open={groups.length < 2}>
          <summary>Daftar file ({files.length}) — pilih file satu per satu, ganti grup, hapus</summary>
          <datalist id="groups">{groups.map(g => <option key={g} value={g} />)}</datalist>
          <table><tbody>{groups.flatMap(g => [
            <tr key={'g' + g} className="group"><td colSpan={5}>{g}
              <button className="btn sm ghost" onClick={() => setVisible(() => true, x => x.group === g)}>hanya grup ini</button></td></tr>,
            ...files.filter(f => f.group === g).map(f => (
              <tr key={f.id} className={f.visible ? '' : 'off'}>
                <td><label className="fname"><input type="checkbox" checked={f.visible} onChange={() => setVisible(x => x.id === f.id, !f.visible)} />
                  <Swatch color={f.color} /><b>{f.label}</b></label></td>
                <td className="l"><small>{f.name}</small></td><td><small>{f.rows.length} baris</small></td>
                <td className="l">grup <input className="grp" list="groups" defaultValue={f.group} title="Ketik nama grup lalu Enter"
                  onBlur={e => setGroup(f.id, e.target.value)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} /></td>
                <td><button className="x" title="Hapus file" onClick={() => setFiles(fs => fs.filter(x => x.id !== f.id))}>×</button></td>
              </tr>))])}</tbody></table>
        </details>
      </div>}

      <div className="controls">
        <label>Sumber posisi <select value={opt.posSource} onChange={e => set('posSource', e.target.value)}>
          {Object.entries(POS_SOURCES).map(([k, s]) => <option key={k} value={k}>{s}</option>)}</select></label>
        <label>Sumber altitude <select value={opt.altSource} onChange={e => set('altSource', e.target.value)}>
          {Object.entries(ALT_SOURCES).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select></label>
        <label><input type="checkbox" checked={opt.dropNetwork} onChange={e => set('dropNetwork', e.target.checked)} /> Buang fix tanpa satelit</label>
        <label>Maks h_acc <input type="number" min="0" value={opt.maxHacc} placeholder="—" onChange={e => set('maxHacc', e.target.value)} /> m</label>
        <label>Maks v_acc <input type="number" min="0" value={opt.maxVacc} placeholder="—" onChange={e => set('maxVacc', e.target.value)} /> m</label>
        <span className="hint">Baris mock = 1 selalu dibuang.</span>
      </div>

      <nav>{TABS.map(([k, label]) => <button key={k} className={k === tab ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}</nav>

      <main>
        {D.length ? <Tab {...ctx} /> : <div className="empty">
          <h2>Belum ada data</h2>
          <p>Export CSV dari PeakPing (menu <b>Data</b> → Bagikan / Export → CSV), lalu muat satu atau beberapa file di sini.<br />
            File dari HP berbeda bisa dimuat bersamaan untuk dibandingkan. Semua diproses di browser, tidak ada yang diunggah.</p>
        </div>}
      </main>
    </div>
  );
}
