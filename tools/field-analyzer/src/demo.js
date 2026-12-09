/* Synthetic PeakPing CSVs (two phones in one car) for the "Coba data demo" button. */

export const FIX_HEADER = 'lat,lon,alt_raw_m,alt_msl_egm96_m,alt_msl_android_m,h_acc_m,v_acc_m,speed_kmh,speed_acc_kmh,bearing_deg,bearing_acc_deg,sats_used,pressure_hpa,mock,alt_msl_android_acc_m,provider,sats_visible,sats_used_gps,sats_used_glonass,sats_used_galileo,sats_used_beidou,sats_used_qzss,sats_used_other,sats_used_l5,cn0_mean_used_dbhz,cn0_max_dbhz,pdop,hdop,vdop,nmea_fix_quality,nmea_alt_msl_m,nmea_geoid_sep_m,gps_lat,gps_lon,gps_alt_raw_m,gps_h_acc_m,gps_v_acc_m,gps_age_s,device';
export const iso = ms => new Date(ms + 7 * 3600e3).toISOString().replace('Z', '+07:00');

function rng(seed) { // mulberry32: same demo every time
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const T0 = Date.parse('2026-12-08T09:00:00+07:00');
const N = 18.6, M_PER_DEG = 111195.08;

/** Route: 900 s at ~80 km/h, heading east, a flyover (+18 m) in the middle, then a bend to the south-east. */
function truth(i) {
  const v = 22, heading = i < 500 ? 90 : Math.min(135, 90 + (i - 500) * 0.5);
  const up = i > 250 && i < 450 ? Math.min(18, (i - 250) * 0.6, (450 - i) * 0.6) : 0;
  return { v, heading, alt: 22 + i * 0.004 + up };
}

function trajectory(device, seed, o) {
  const r = rng(seed), g = () => (r() + r() + r() - 1.5) * 1.4; // ~N(0,1)
  let lat = -6.245, lon = 106.87;
  const rows = ['time,' + FIX_HEADER];
  for (let i = 0; i < 900; i++) {
    const tr = truth(i), under = i > 600 && i < 640; // under a deck: weak signal
    const vacc = (under ? 9 : o.vacc) + Math.abs(g()), hacc = (under ? 12 : o.hacc) + Math.abs(g());
    const alt = tr.alt + o.bias + g() * vacc * 0.5, bearing = (tr.heading + g() * 2 + 360) % 360;
    const elat = lat + g() * hacc * 0.4 / M_PER_DEG, elon = lon + g() * hacc * 0.4 / M_PER_DEG;
    const cn0 = (under ? 22 : 37) + g() * 2, used = under ? 7 : 20 + Math.round(g() * 2);
    rows.push([iso(T0 + i * 1000 + o.offsetMs), elat.toFixed(7), elon.toFixed(7), (alt + N).toFixed(2), alt.toFixed(2),
      o.android ? (alt + 0.3).toFixed(2) : '', hacc.toFixed(1), vacc.toFixed(1), (tr.v * 3.6 + g()).toFixed(1), '0.8',
      bearing.toFixed(1), '1.5', used, o.baro ? (1010.6 - tr.alt / 8.3 + g() * 0.02).toFixed(2) : '', 0, o.android ? '3.0' : '', 'fused',
      used + 10, Math.round(used * 0.4), Math.round(used * 0.2), Math.round(used * 0.2), Math.round(used * 0.2), 0, 0, o.l5 ? Math.round(used / 3) : 0,
      cn0.toFixed(1), (cn0 + 8).toFixed(1), (under ? 4.2 : 1.6).toFixed(2), (under ? 2.4 : 0.8).toFixed(2), (under ? 3.5 : 1.4).toFixed(2), 1,
      (alt + 0.5).toFixed(2), '18.40', (elat + g() * 2 / M_PER_DEG).toFixed(7), elon.toFixed(7), (alt + N + g()).toFixed(2), (hacc + 1).toFixed(1),
      (vacc + 1).toFixed(1), under ? '6.0' : '0.3', `"${device}"`].join(','));
    lat += tr.v * Math.cos(tr.heading * Math.PI / 180) / M_PER_DEG;
    lon += tr.v * Math.sin(tr.heading * Math.PI / 180) / (M_PER_DEG * Math.cos(lat * Math.PI / 180));
  }
  return rows;
}

function records(traj, device, picks) {
  const head = traj[0].replace(/^time,/, '');
  return ['record_time,trajectory,ruas,km,patok,arah,catatan,fix_time,fix_age_s,' + head, ...picks.map(([i, km, patok, note, age = 0.4]) => {
    const f = traj[i + 1].split(','), t = Date.parse(f[0]);
    return [iso(t + age * 1000), 'trajectory_20261208_090000.csv', 'Japek', km, patok, 'Cikampek', `"${note.replace(/"/g, '""')}"`, f[0], age, ...f.slice(1)].join(',');
  })].join('\n');
}

export function demoFiles() {
  const a = trajectory('samsung SM-A235F', 7, { bias: 0, vacc: 4, hacc: 3, offsetMs: 0 });
  const b = trajectory('Google Pixel 8', 11, { bias: 1.5, vacc: 2, hacc: 2, offsetMs: 400, baro: true, l5: true, android: true });
  const picks = [[100, '12', '+200', 'awal'], [350, '12', '+700', 'di atas flyover'], [620, '13', '+300', 'bawah jalan layang', 4.5], [800, '13', '+800', 'tikungan, "pelan"']];
  return [
    { name: 'trajectory_20261208_090000.csv', text: a.join('\n') },
    { name: 'trajectory_20261208_090000.csv', text: b.join('\n') },
    { name: 'records.csv', text: records(a, 'samsung SM-A235F', picks) },
    { name: 'records.csv', text: records(b, 'Google Pixel 8', picks.map(p => [p[0] + 1, ...p.slice(1, 4), 0.3])) },
  ];
}
