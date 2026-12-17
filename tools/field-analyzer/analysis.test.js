// npm test — checks src/analysis.js on deterministic synthetic PeakPing CSVs.
import test from 'node:test';
import assert from 'node:assert';
import * as FA from './src/analysis.js';
import { FIX_HEADER, iso, demoFiles } from './src/demo.js';

const T0 = Date.parse('2026-12-08T10:00:00+07:00');

// Due east at 20 m/s for 120 s, altitude 20 → 40 m; altBias shifts one device.
function fix(i, altBias, device) {
  const lat = -6.25, lon = 106.9 + (20 * i) / (111195.08 * Math.cos(lat * Math.PI / 180));
  const msl = 20 + i / 6 + altBias, N = 18.5;
  return [lat.toFixed(7), lon.toFixed(7), (msl + N).toFixed(2), msl.toFixed(2), '', 3, 4, 72, 1, 90, 2, 18, '1005.00', 0, '', 'fused',
    30, 8, 4, 4, 2, 0, 0, 3, 36, 44, 1.5, 0.8, 1.3, 1, (msl + 0.4).toFixed(2), 18.3,
    lat.toFixed(7), lon.toFixed(7), (msl + N).toFixed(2), 4, 5, 0.2, `"${device}"`].join(',');
}
const traj = (bias, device, offsetMs) => ['time,' + FIX_HEADER,
  ...Array.from({ length: 121 }, (_, i) => iso(T0 + i * 1000 + offsetMs) + ',' + fix(i, bias, device))].join('\n');
const recordsCsv = device => ['record_time,trajectory,ruas,km,patok,arah,catatan,fix_time,fix_age_s,' + FIX_HEADER,
  [iso(T0 + 60500), 'trajectory_x.csv', 'MBZ', '12', '+100', 'Bandung', '"catatan, dengan ""kutip"""', iso(T0 + 60000), 0.5, fix(60, 0, device)].join(','),
  [iso(T0 + 90500), '', 'Japek', '12', '+400', 'Jakarta', '', iso(T0 + 85000), 5.5, fix(90, 0, device).replace(/,0,,fused,/, ',1,,fused,')].join(','),
].join('\n');

const opt = { altSource: 'egm96', dropNetwork: true };
const A = FA.parseCsv(traj(0, 'samsung SM-A235F', 0), 'a.csv');
const B = FA.parseCsv(traj(2, 'Xiaomi 2201117TY', 300), 'b.csv');
const R = FA.parseCsv(recordsCsv('samsung SM-A235F'), 'records.csv');
const pa = FA.prepare(A, opt), pb = FA.prepare(B, opt), pr = FA.prepare(R, opt);

test('parse', () => {
  assert.strictEqual(A.type, 'trajectory');
  assert.strictEqual(A.rows.length, 121);
  assert.strictEqual(A.device, 'samsung SM-A235F');
  assert.strictEqual(R.type, 'records');
  assert.strictEqual(R.rows[0].catatan, 'catatan, dengan "kutip"');
  assert.strictEqual(R.rows[0].chainage, 12100);
  assert.strictEqual(FA.chainage('12', '-50'), 11950);
  assert.throws(() => FA.parseCsv('a,b\n1,2', 'x.csv'));
});

test('summary: distance, altitude, heading', () => {
  const s = FA.summary(A, pa);
  assert.ok(Math.abs(s.distanceM - 2400) < 2, `distance ${s.distanceM}`);
  assert.ok(Math.abs(s.altRange - 20) < 0.02);
  assert.ok(Math.abs(s.climb - 20) < 1.5 && s.descent === 0, `climb ${s.climb}`); // moving median trims the ends
  assert.ok(Math.abs(s.bearingCircMean - 90) < 1e-6 && s.bearingR > 0.999);
  assert.ok(s.courseDiffMedianAbs < 0.1);
  assert.ok(Math.abs(s.dNmeaMean - 0.4) < 0.01);
  assert.ok(Math.abs(pa.P[100].grade - 100 / 6 / 20) < 0.05, `grade ${pa.P[100].grade}`);
  assert.strictEqual(s.goodAltPct, 100);
  assert.strictEqual(pr.drop.mock, 1);
});

test('compare: time-aligned bias and distance', () => {
  const cs = FA.compareStats(FA.compare(pa.P, pb.P));
  assert.strictEqual(cs.n, 120);
  assert.ok(Math.abs(cs.dAltMean - (2 - 0.3 / 6)) < 0.01, `dAlt ${cs.dAltMean}`); // B lags A by 0.3 s
  assert.ok(Math.abs(cs.dHMedian - 6) < 0.1, `dH ${cs.dHMedian}`);
});

test('circular helpers and record groups', () => {
  assert.deepStrictEqual(FA.rose([0, 359, 11, 12, 90], 16).slice(0, 5), [3, 1, 0, 0, 1]);
  assert.strictEqual(FA.wrap180(340), -20);
  const g = FA.recordGroups([...pr.P.map(r => ({ ds: R, r })), { ds: B, r: { ...pr.P[0], alt: pr.P[0].alt + 3 } }]);
  assert.strictEqual(g.length, 1);
  assert.ok(Math.abs(g[0].altSpread - 3) < 1e-9);
});

test('demo files parse and line up', () => {
  const D = demoFiles().map(f => FA.parseCsv(f.text, f.name));
  assert.deepStrictEqual(D.map(d => d.type), ['trajectory', 'trajectory', 'records', 'records']);
  const P = D.map(d => FA.prepare(d, opt).P);
  const cs = FA.compareStats(FA.compare(P[0], P[1]));
  assert.ok(cs.n > 800 && Math.abs(cs.dAltMean - 1.5) < 0.6, JSON.stringify(cs));
  assert.strictEqual(FA.recordGroups([...P[2], ...P[3]].map(r => ({ r }))).length, 4);
});

test('groups, GPS-only positions, altitude along a route', () => {
  assert.strictEqual(FA.groupOf('mbz a - samsung SM-F956B.csv'), 'mbz a');
  assert.strictEqual(FA.groupOf('trajectory_1.csv', 'Trajectory/japek b/trajectory_1.csv'), 'japek b');
  assert.strictEqual(FA.groupOf('trajectory_1.csv'), 'Tanpa grup');
  assert.strictEqual(FA.groupOf('traj_MBZA_samsung-SM-F956B.csv', 'arranged/trajectory/traj_MBZA_samsung-SM-F956B.csv'), 'MBZA');
  assert.strictEqual(FA.groupOf('records_samsung-SM-X110.csv', 'arranged/records/records_samsung-SM-X110.csv'), 'records');

  // gps_age_s 0.2 → GPS-only fix is 200 ms older than the fused row; altitude 'gps' takes the GPS v_acc
  const g = FA.prepare(A, { ...opt, posSource: 'gps', altSource: 'gps' });
  assert.strictEqual(g.P.length, 121);
  assert.strictEqual(g.P[0].t, A.rows[0].t - 200);
  assert.strictEqual(g.P[0].v_acc_m, 5);

  // B logs the same places as A (300 ms later, 2 m higher): by place the 2 m offset is exact
  const line = FA.routeLine(pa.P), proj = FA.projector(line, 30);
  assert.ok(Math.abs(line.at(-1).s - 2400) < 2);
  const r = proj(pb.P[60]);
  assert.ok(Math.abs(r.s - 1200) < 0.5 && r.off < 0.01, JSON.stringify(r));
  assert.strictEqual(proj({ lat: -6.25 + 0.001, lon: 106.905 }), null); // ~110 m off the line
  // signed offset: 10 m north of an eastbound line is left (+), 10 m south is right (−)
  const mid = line[Math.floor(line.length / 2)], east = line.at(-1).lon > line[0].lon ? 1 : -1;
  const n = proj({ lat: mid.lat + 10 / 110574, lon: mid.lon }), so = proj({ lat: mid.lat - 10 / 110574, lon: mid.lon });
  assert.ok(Math.abs(n.so - 10 * east) < 1.5 && Math.abs(so.so + 10 * east) < 1.5, JSON.stringify([n, so]));
  assert.strictEqual(FA.binProfile([{ s: 10, so: -4 }, { s: 20, so: -6 }], 100, 'so')[0].med, -5);
  const bins = P => FA.binProfile(P.map(p => ({ s: proj(p)?.s, alt: p.alt })).filter(x => x.s != null), 100);
  const a = bins(pa.P), b = bins(pb.P);
  assert.strictEqual(a.length, 24);
  assert.ok(Math.abs(b[10].med - a[10].med - 2) < 0.2);
  assert.deepStrictEqual(Object.keys(FA.pointAt(line, 1000)), ['lat', 'lon']);
});
