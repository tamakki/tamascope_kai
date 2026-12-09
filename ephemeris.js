import createModule from './.build/browser/ephemeris.mjs';
import wasmUrl from './.build/browser/ephemeris.wasm?url';

// Astrodienst's stationary-phase limits in arcseconds per day.
const stationLimits = new Map([
  ['Mercury', 300], ['Venus', 180], ['Mars', 90], ['Jupiter', 60],
  ['Saturn', 60], ['Uranus', 20], ['Neptune', 10], ['Pluto', 10],
]);

export function stationDirection(swe, jd, body, longitudeSpeed) {
  const limit = stationLimits.get(body.id);
  if (limit === undefined || !(Math.abs(longitudeSpeed) <= limit / 3600)) return undefined;

  function sample(time) {
    try {
      return swe.position(time, body.code).longitudeSpeed;
    } catch {
      // Use the current speed if the sample crosses the available ephemeris range.
      return longitudeSpeed;
    }
  }

  const before = sample(jd - 0.25);
  const after = sample(jd + 0.25);
  return Math.sign(after - before);
}

function centeredCampanus(cusps, ascendant, midheaven) {
  const radians = Math.PI / 180;
  const east = ascendant * radians;
  const zenith = midheaven * radians;
  const cusp12 = cusps[11] * radians;
  // Project the prime vertical onto the ecliptic. The standard 30° division
  // fixes the relative scale of its projected east and zenith vectors.
  const scale = Math.sin(cusp12 - east) / (Math.tan(30 * radians) * Math.sin(zenith - cusp12));
  return Array.from({ length: 12 }, (_, index) => {
    const elevation = (15 - 30 * index) * radians;
    const a = Math.cos(elevation);
    const b = scale * Math.sin(elevation);
    const x = a * Math.cos(east) + b * Math.cos(zenith);
    const y = a * Math.sin(east) + b * Math.sin(zenith);
    return (Math.atan2(y, x) / radians + 360) % 360;
  });
}

export async function createEphemeris(files, readFile) {
  const wasm = await createModule({ wasmBinary: await readFile(wasmUrl, '計算エンジン') });
  wasm.FS.mkdir('/ephe');
  const mount = (name, bytes) => wasm.FS.writeFile(`/ephe/${name}`, bytes);
  for (const [name, bytes] of Object.entries(files)) mount(name, bytes);

  const initialize = wasm.cwrap('ephemeris_init', null, []);
  initialize();
  const version = wasm.cwrap('ephemeris_version', 'string', [])();
  const julianDay = wasm.cwrap('ephemeris_julian_day', 'number', Array(4).fill('number'));
  const readError = wasm.cwrap('ephemeris_error', 'string', []);
  const position = wasm.cwrap('ephemeris_position', 'number', ['number', 'number']);
  const houses = wasm.cwrap('ephemeris_houses', 'number', Array(4).fill('number'));
  const daytime = wasm.cwrap('ephemeris_daytime', 'number', Array(3).fill('number'));

  return {
    version,
    mount,
    unmount(name) {
      wasm.FS.unlink(`/ephe/${name}`);
      initialize();
    },
    julianDay,
    isDay(jd, latitude, longitude) {
      const result = daytime(jd, latitude, longitude);
      if (result < 0) throw new Error(readError() || '昼夜を計算できません');
      return result === 1;
    },
    position(jd, body) {
      const address = position(jd, body);
      if (!address) throw new Error(readError() || 'Swiss Ephemeris形式の天体暦を使用できません');
      const offset = address / 8;
      const longitudeSpeed = wasm.HEAPF64[offset + 3];
      return { longitude: wasm.HEAPF64[offset], longitudeSpeed, retrograde: longitudeSpeed < 0 };
    },
    houses(jd, latitude, longitude, system) {
      const address = houses(jd, latitude, longitude, system.charCodeAt(0));
      if (!address) throw new Error(`ハウス方式 ${system} ではこの地点を計算できません`);
      const offset = address / 8;
      const cusps = Array.from(wasm.HEAPF64.subarray(offset, offset + 12));
      const ascendant = wasm.HEAPF64[offset + 12];
      const midheaven = wasm.HEAPF64[offset + 13];
      return {
        cusps: system === 'C' ? centeredCampanus(cusps, ascendant, midheaven) : cusps,
        ascendant,
        midheaven,
        vertex: wasm.HEAPF64[offset + 14],
      };
    },
  };
}
