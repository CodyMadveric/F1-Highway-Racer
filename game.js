const $ = id => document.getElementById(id);
const RH = 9.5;
let best = Number(localStorage.getItem('f1_gl_best') || 0);
$('s-best').textContent = best | 0;

let ac = null, osc = null, gn = null, muted = false, camIdx = 0;
function initAudio() {
  if (ac) return;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    osc = ac.createOscillator();
    gn = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 65;
    gn.gain.value = muted ? 0 : 0.03;
    osc.connect(gn);
    gn.connect(ac.destination);
    osc.start();
  } catch (e) {}
}

function sfx(f, d, t = 'square', v = 0.07) {
  if (muted || !ac) return;
  try {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = t;
    o.frequency.setValueAtTime(f, ac.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, f * 0.5), ac.currentTime + d);
    g.gain.setValueAtTime(v, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + d);
    o.connect(g);
    g.connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + d);
  } catch (e) {}
}

$('sfx-btn').onclick = e => {
  muted = !muted;
  e.target.textContent = muted ? 'SFX: OFF' : 'SFX: ON';
  if (gn) gn.gain.value = muted ? 0 : 0.03;
};
$('cam-btn').onclick = e => {
  camIdx = (camIdx + 1) % 2;
  e.target.textContent = camIdx ? 'CAM: HIGH' : 'CAM: CHASE';
};

const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });

const ROUTES = [
  { name: 'SUNCOAST HWY', mult: 1.0, tier: 'TIER 1', max: 215, curve: 1.0, env: 'highway', signCol: [0.05, 0.45, 0.25] },
  { name: 'BAYWAY BRIDGE', mult: 1.5, tier: 'TIER 2', max: 245, curve: 1.3, env: 'bridge', signCol: [0.08, 0.35, 0.72] },
  { name: 'METRO TUNNEL', mult: 2.2, tier: 'TIER 3', max: 280, curve: 1.6, env: 'tunnel', signCol: [0.75, 0.38, 0.05] },
  { name: 'APEX EXPRESSWAY', mult: 3.0, tier: 'TIER 4', max: 320, curve: 1.9, env: 'city', signCol: [0.68, 0.12, 0.18] }
];

let st = null;
const toast = (t, c = '#facc15') => {
  if (!st) return;
  $('msg').textContent = t;
  $('msg').style.color = c;
  st.msgT = 1.5;
};

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// True 2D world spline architecture
const SPLINE_STEP = 4.5;
let splineCache = [{ s: 0, x: 0, y: 0, z: 0, theta: 0 }];
let splineEvents = [];

function resetSpline() {
  splineCache = [{ s: 0, x: 0, y: 0, z: 0, theta: 0 }];
  splineEvents = [];
}

function getSplineTargetState(s) {
  let baseTheta = 0, baseY = 0, flatMask = 1;
  for (const ev of splineEvents) {
    if (s >= ev.s1) {
      baseTheta = ev.th1;
      baseY = ev.y1;
      flatMask = Math.min(flatMask, ss(ev.s1 + 420, ev.s1 + 650, s));
    } else if (s > ev.s0) {
      const p = (s - ev.s0) / (ev.s1 - ev.s0);
      baseTheta = ev.th0 + p * (ev.th1 - ev.th0);
      const u = Math.min(1, p / ev.joinFrac);
      baseY = ev.y0 + ss(0, 1, u) * (ev.y1 - ev.y0);
      flatMask = 0;
    } else if (s > ev.s0 - 240) {
      flatMask = Math.min(flatMask, ss(ev.s0 - 120, ev.s0 - 240, s));
    }
  }
  if (st && st.exitOpen && !st.onRampBranch) {
    const dExit = Math.abs(s - (st.nextExit - 125));
    flatMask = Math.min(flatMask, ss(165, 275, dExit));
  }
  const env = ss(0.15, 0.42, Math.sin(s * 0.0014) + 0.25 * Math.cos(s * 0.00065));
  const cScale = ROUTES[st ? st.route : 0].curve;
  const bend = flatMask * env * (Math.sin(s * 0.0048) * 0.42 + Math.cos(s * 0.0021) * 0.30) * cScale;
  const hSin = Math.sin(s * 0.0042);
  const hill = flatMask * (hSin > 0.15 ? Math.pow((hSin - 0.15) / 0.85, 1.35) * 28 : 0);
  return { theta: baseTheta + bend, y: baseY + hill };
}

function ensureSplineUpTo(targetS) {
  while (splineCache[splineCache.length - 1].s < targetS + 800) {
    const prev = splineCache[splineCache.length - 1];
    const ns = prev.s + SPLINE_STEP;
    const mid = getSplineTargetState(prev.s + SPLINE_STEP * 0.5);
    const end = getSplineTargetState(ns);
    splineCache.push({
      s: ns,
      x: prev.x + Math.sin(mid.theta) * SPLINE_STEP,
      y: end.y,
      z: prev.z + Math.cos(mid.theta) * SPLINE_STEP,
      theta: end.theta
    });
  }
}

function invalidateSplineFrom(fromS) {
  const keepIdx = Math.max(0, Math.floor(fromS / SPLINE_STEP));
  splineCache.length = Math.min(splineCache.length, keepIdx + 1);
}

function roadPose(s) {
  if (s <= 0) return { s: 0, x: 0, y: 0, z: s, theta: 0 };
  ensureSplineUpTo(s);
  const idx = Math.floor(s / SPLINE_STEP);
  const frac = (s - idx * SPLINE_STEP) / SPLINE_STEP;
  const a = splineCache[idx], b = splineCache[idx + 1] || a;
  return {
    s,
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    z: a.z + (b.z - a.z) * frac,
    theta: a.theta + (b.theta - a.theta) * frac
  };
}

const roadSlope = s => Math.atan2(roadPose(s + 3.5).y - roadPose(s - 3.5).y, 7);
const roadCurvature = s => (roadPose(s + 4).theta - roadPose(s - 4).theta) / 8;

const RAMP_R = 175.0;
const APRON_LEN = 100.0;
const RAMP_ARC_LEN = RAMP_R * (Math.PI * 0.5);
const TH_JOIN = Math.asin((RAMP_R - RH) / RAMP_R);

function start() {
  initAudio();
  if (ac && ac.state === 'suspended') ac.resume();
  resetSpline();
  st = {
    run: true, s: 0, score: 0, route: 0, prevRoute: 0, speed: 115,
    lat: 0, vlat: 0, steer: 0, drift: 0, camTheta: 0,
    y: 0, vy: 0, air: false, pitch: 0, roll: 0, flipS: 0, rollS: 0,
    boost: 0, draft: 0, combo: 1, comboT: 0, msgT: 0, tod: 0,
    traffic: [], hazards: [], pads: [], ops: [], ups: [], parts: [],
    nextExit: 980, exitOpen: false, exitDir: 1, nextRoute: 1,
    exitTargetY: 12.0, exitCarX: -240, onRampBranch: false, rampEndS: 0, rampEntrySpd: 180,
    sceneryBlend: 1,
    spCd: 0.3, hzCd: 2.6, opCd: 850, upCd: 200
  };
  $('overlay').style.display = 'none';
  $('exit-sign').style.display = 'none';
  $('msg').textContent = '';
  if (gn && !muted) gn.gain.value = 0.03;
}
$('play').onclick = start;

function crash(why) {
  st.run = false;
  sfx(95, 0.55, 'sawtooth', 0.14);
  if (gn) gn.gain.value = 0;
  if (st.score > best) {
    best = st.score | 0;
    localStorage.setItem('f1_gl_best', best);
    $('s-best').textContent = best;
  }
  $('overlay').innerHTML = `<h1>WRECKED!</h1><p>${why}<br><br><b>SCORE:</b> ${st.score | 0} &nbsp;|&nbsp; <b>BEST:</b> ${best}</p><button id="re" style="background:#ef4444;color:#fff;border:none;border-radius:8px;padding:14px 36px;font-size:20px;font-weight:800;cursor:pointer">RACE AGAIN</button>`;
  $('overlay').style.display = 'flex';
  $('re').onclick = start;
}

function update(dt) {
  if (!st || !st.run) return;
  const rt = ROUTES[st.route];
  if (st.msgT > 0 && (st.msgT -= dt) <= 0) $('msg').textContent = '';
  if (st.comboT > 0 && (st.comboT -= dt) <= 0) st.combo = 1;
  st.tod = Math.min(1, st.s / 7500);

  if (st.sceneryBlend < 1) {
    st.sceneryBlend = Math.min(1, st.sceneryBlend + dt * 0.13);
  }

  const L = keys['ArrowLeft'] || keys['KeyA'];
  const R = keys['ArrowRight'] || keys['KeyD'];
  const U = keys['ArrowUp'] || keys['KeyW'];
  const D = keys['ArrowDown'] || keys['KeyS'];
  // Left = +lat (screen left), Right = -lat (screen right)
  const sIn = (L ? 1 : 0) - (R ? 1 : 0);
  const pIn = (D ? 1 : 0) - (U ? 1 : 0);

  if (st.boost > 0) st.boost -= dt;
  const maxS = rt.max + (st.boost > 0 ? 75 : 0);

  if (!st.air) {
    if (st.onRampBranch) {
      const rem = Math.max(0, st.rampEndS - st.s);
      const prog = 1 - Math.min(1, rem / RAMP_ARC_LEN);
      const apexMin = U ? 118 : (D ? 62 : 92);
      const targetSpd = st.rampEntrySpd * (1 - prog * 0.52) + apexMin * (prog * 0.52);
      st.speed += (targetSpd - st.speed) * Math.min(1, dt * 3.8);
      if (D) st.speed = Math.max(60, st.speed - 90 * dt);
    } else {
      if (U || st.boost > 0) st.speed += (st.boost > 0 ? 150 : 62) * dt;
      else if (D) st.speed -= 105 * dt;
      else st.speed += 28 * dt;
      st.speed = Math.max(60, Math.min(maxS, st.speed));
    }
  }

  const oldS = st.s;
  st.s += st.speed * dt * 0.54;

  if (st.s >= st.opCd && rt.env !== 'tunnel') {
    const sPos = st.s + 620;
    const pTest = roadPose(sPos);
    const baseY = splineEvents.length ? splineEvents[splineEvents.length - 1].y1 : 0;
    if ((pTest.y - baseY) < 2.0 && (!st.exitOpen || Math.abs(sPos - st.nextExit) > 380)) {
      st.ops.push({ s: sPos, carX: -320 });
      st.opCd = st.s + 980 + Math.random() * 320;
    } else {
      st.opCd = st.s + 140;
    }
  }
  for (let i = st.ops.length - 1; i >= 0; i--) {
    st.ops[i].carX += 48 * dt;
    if (st.ops[i].carX > 320) st.ops[i].carX = -320;
    if (st.ops[i].s < st.s - 35) st.ops.splice(i, 1);
  }

  if (st.s >= st.upCd && rt.env !== 'tunnel') {
    const sPos = st.s + 620;
    const pTest = roadPose(sPos);
    const baseY = splineEvents.length ? splineEvents[splineEvents.length - 1].y1 : 0;
    if ((pTest.y - baseY) > 16.5 && (!st.exitOpen || Math.abs(sPos - st.nextExit) > 380)) {
      st.ups.push({ s: sPos, carX: -320 });
      st.upCd = st.s + 480;
    } else {
      st.upCd = st.s + 100;
    }
  }
  for (let i = st.ups.length - 1; i >= 0; i--) {
    st.ups[i].carX += 52 * dt;
    if (st.ups[i].carX > 320) st.ups[i].carX = -320;
    if (st.ups[i].s < st.s - 35) st.ups.splice(i, 1);
  }

  if (!st.exitOpen && !st.onRampBranch && st.s >= st.nextExit - 680) {
    st.exitOpen = true;
    st.exitDir = Math.random() < 0.5 ? 1 : -1; // +1 = Left (+lat), -1 = Right (-lat)
    st.nextRoute = (st.route + 1) % ROUTES.length;
    const pEx = roadPose(st.nextExit);
    const baseY = splineEvents.length ? splineEvents[splineEvents.length - 1].y1 : 0;
    st.exitTargetY = (pEx.y - baseY) > 12 ? -(pEx.y - baseY) - 5.75 : 12.0;
    const nr = ROUTES[st.nextRoute];
    const kindLbl = st.exitTargetY > 0 ? 'OVERPASS' : 'UNDERPASS';
    $('exit-sign').innerHTML = `EXIT ${st.exitDir > 0 ? '&larr; LEFT' : 'RIGHT &rarr;'} TO ${kindLbl}: ${nr.name} (${nr.tier} | ${nr.mult.toFixed(1)}x)`;
    $('exit-sign').style.display = 'block';
    invalidateSplineFrom(st.s + 10);
  }

  if (st.exitOpen) {
    st.exitCarX += 50 * dt;
    if (st.exitCarX > 320) st.exitCarX = -320;
  }

  // Detect steering into the exit lane (+lat = Left, -lat = Right)
  const rampStartS = st.nextExit - RAMP_R;
  const rampEntryS = rampStartS - APRON_LEN;
  if (st.exitOpen && !st.onRampBranch && st.s >= rampStartS - 18 && st.s <= st.nextExit) {
    if ((st.exitDir > 0 && st.lat > RH - 1.5) || (st.exitDir < 0 && st.lat < -RH + 1.5)) {
      st.onRampBranch = true;
      st.rampEntrySpd = st.speed;
      const p0 = roadPose(st.s);
      const endS = st.s + RAMP_ARC_LEN;
      st.rampEndS = endS;
      splineEvents.push({
        s0: st.s,
        s1: endS,
        y0: p0.y,
        y1: p0.y + st.exitTargetY,
        th0: p0.theta,
        th1: p0.theta + st.exitDir * (Math.PI * 0.5),
        joinFrac: TH_JOIN / (Math.PI * 0.5)
      });
      invalidateSplineFrom(st.s);
      st.lat = 0;
      st.vlat = 0;
      toast(`EXITING ONTO ${ROUTES[st.nextRoute].name} RAMP!`, '#2dd4bf');
    }
  }

  if (st.onRampBranch && st.s >= st.rampEndS) {
    st.onRampBranch = false;
    st.exitOpen = false;
    st.prevRoute = st.route;
    st.route = st.nextRoute;
    st.sceneryBlend = 0.02;
    $('exit-sign').style.display = 'none';
    st.nextExit = st.s + 1250;
    const pts = 1000 * ROUTES[st.route].mult;
    st.score += pts;
    sfx(540, 0.35, 'triangle', 0.11);
    toast(`JOINED ${ROUTES[st.route].name}! +${pts | 0}`, '#34d399');
  }

  if (st.exitOpen && !st.onRampBranch && st.s > st.nextExit + 15) {
    st.exitOpen = false;
    $('exit-sign').style.display = 'none';
    st.nextExit = st.s + 1150;
    invalidateSplineFrom(st.s + 10);
  }

  const poseNow = roadPose(st.s);
  const poseOld = roadPose(oldS);
  const roadY = poseNow.y;
  const rPitch = -roadSlope(st.s) * 1.45;
  const slp = (poseNow.y - poseOld.y) / Math.max(0.01, st.s - oldS);
   const ds = Math.max(0.01, st.s - oldS);
  const roadVy = Math.max(-25, Math.min(16, ((roadY - poseOld.y) / ds) * (st.speed * 0.54)));

  if (!st.air) {
    // Carry upward momentum slightly over rounded crests while snapping down into dips
    if (roadVy > st.vy) {
      st.vy = roadVy;
    } else {
      st.vy = Math.max(roadVy, st.vy - 28 * dt);
    }

    if (!st.onRampBranch && st.vy > roadVy + 0.65 && st.speed > 145) {
      st.air = true;
      st.vy = Math.min(st.vy, 14.0);
      st.y += st.vy * dt;
      st.flipS = 0;
      st.rollS = 0;
      toast('CREST AIRTIME!', '#38bdf8');
    } else {
      st.y = roadY;
      st.pitch += (rPitch - st.pitch) * Math.min(1, dt * 16);
      st.roll += (0 - st.roll) * Math.min(1, dt * 12);
    }
  } else {



    st.vy -= 28 * dt;
    st.y += st.vy * dt;
    st.pitch += pIn * 5.6 * dt;
    st.roll += sIn * 6.2 * dt;
    st.flipS += Math.abs(pIn * 5.6 * dt);
    st.rollS += Math.abs(sIn * 6.2 * dt);
    st.lat += sIn * 9 * dt;
    if (st.y <= roadY) {
      st.y = roadY;
      st.air = false;
      const pN = ((st.pitch % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const rN = ((st.roll % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if ((pN > 0.85 && pN < Math.PI * 2 - 0.85) || (rN > 0.85 && rN < Math.PI * 2 - 0.85)) {
        crash('Landed upside down!');
        return;
      }
      const sn = Math.floor((st.flipS + 0.65) / (Math.PI * 1.7)) + Math.floor((st.rollS + 0.65) / (Math.PI * 1.7));
      if (sn > 0) {
        const pts = sn * 500 * rt.mult;
        st.score += pts;
        st.combo += sn;
        st.comboT = 4;
        sfx(680, 0.3, 'square', 0.1);
        toast(`STUNT LANDING x${sn}! +${pts | 0}`, '#34d399');
      }
      st.pitch = rPitch;
      st.roll = 0;
st.vy = roadVy;
    }
  }

  st.camTheta += (poseNow.theta - st.camTheta) * Math.min(1, dt * 8.5);

  if (!st.air) {
    st.steer += (sIn - st.steer) * Math.min(1, dt * 6.5);
    const fwdSpeed = st.speed * 0.54;
    const roadTurnRate = st.onRampBranch ? 0 : roadCurvature(st.s) * fwdSpeed;
    // Subtract road turn rate from vlat so the car continues straight in world space until steered
    st.vlat -= roadTurnRate * fwdSpeed * dt;
    st.vlat += st.steer * 58.0 * dt;
    st.vlat *= Math.pow(0.18, dt);
    st.lat += st.vlat * dt;
    st.drift = st.steer * 0.45 - st.vlat * 0.025;


    if (Math.abs(st.drift) > 0.22 && st.speed > 85) {
      st.score += Math.abs(st.drift) * 45 * dt * rt.mult * st.combo;
      if (Math.random() < 0.6) {
        const rX = -Math.cos(poseNow.theta), rZ = Math.sin(poseNow.theta);
        st.parts.push({
          wx: poseNow.x + rX * (st.lat + (Math.random() - 0.5) * 1.6),
          wz: poseNow.z + rZ * (st.lat + (Math.random() - 0.5) * 1.6),
          y: st.y + 0.3,
          life: 0.35,
          col: rt.env === 'bridge' && st.tod > 0.35 ? [0.55, 0.88, 0.98] : [0.85, 0.85, 0.85]
        });
      }
    }
  }

  // Guardrail bounds (+lat = Left side, -lat = Right side): hitting the guardrail triggers crash!
  let lLim = RH - 0.2, rLim = RH - 0.2;
  if (st.exitOpen && !st.onRampBranch && st.s > rampEntryS) {
    const p = Math.min(1, (st.s - rampEntryS) / APRON_LEN);
    const extra = p * (RH * 2.0);
    if (st.exitDir > 0) lLim += extra;
    else rLim += extra;
  }
  if (!st.air && (st.lat > lLim || st.lat < -rLim)) {
    if (st.lat > lLim + 0.9 || st.lat < -rLim - 0.9) {
      crash('Slammed into the highway guardrail!');
      return;
    } else {
      st.speed *= Math.pow(0.35, dt);
      sfx(160, 0.08, 'sawtooth', 0.05);
    }
  }

  if ((st.spCd -= dt) <= 0 && !st.onRampBranch) {
    const s = st.s + 620, lane = [-6.2, 0, 6.2][Math.random() * 3 | 0], r = Math.random();
    if (r < 0.20) st.traffic.push({ kind: 'school_bus', lat: lane, s, spd: 66 + Math.random() * 16, w: 3.1, h: 3.5, len: 14.2, col: [0.98, 0.74, 0.04], top: [0.98, 0.82, 0.12], nm: false });
    else if (r < 0.38) st.traffic.push({ kind: 'semi', lat: lane, s, spd: 72 + Math.random() * 18, w: 3.2, h: 4.2, len: 16, col: [0.85, 0.16, 0.16], top: [0.95, 0.5, 0.05], nm: false });
    else if (r < 0.50) st.traffic.push({ kind: 'limo', lat: lane, s, spd: 82 + Math.random() * 18, w: 2.7, h: 1.8, len: 13, col: [0.1, 0.12, 0.18], top: [0.25, 0.75, 0.95], nm: false });
    else if (r < 0.62) st.traffic.push({ kind: 'ramp', lat: lane, s, spd: 68 + Math.random() * 14, w: 3.2, h: 2.2, len: 12, col: [0.96, 0.5, 0.05], top: [0.99, 0.78, 0.15], nm: false });
    else {
      const cols = [[0.22, 0.52, 0.98], [0.98, 0.75, 0.05], [0.52, 0.22, 0.92], [0.04, 0.84, 0.62], [0.98, 0.34, 0.04]];
      st.traffic.push({ kind: 'car', lat: lane, s, spd: 80 + Math.random() * 28, w: 2.5, h: 1.8, len: 6.2, col: cols[Math.random() * cols.length | 0], top: [0.85, 0.95, 1], nm: false });
    }
    if (Math.random() < 0.32) st.pads.push({ lat: [-6, 0, 6][Math.random() * 3 | 0], s: st.s + 620, used: false });
    st.spCd = Math.max(0.55, 1.3 - st.route * 0.16);
  }

  if ((st.hzCd -= dt) <= 0 && st.s > 300 && !st.onRampBranch) {
    const s = st.s + 620, r = Math.random();
    if (r < 0.34) st.hazards.push({ kind: 'stopped_bus', lat: -7.6, s, w: 4.8, h: 3.5, len: 14.2 });
    else if (r < 0.60) st.hazards.push({ kind: 'flipped_semi', lat: Math.random() < 0.5 ? -3.2 : 3.2, s, w: 10, h: 3.2, len: 6.5 });
    else if (r < 0.82) st.hazards.push({ kind: 'pileup', lat: [-6, 0, 6][Math.random() * 3 | 0], s, w: 5.2, h: 2.2, len: 7.5 });
    else st.hazards.push({ kind: 'police', lat: Math.random() < 0.5 ? -8.2 : 8.2, s, w: 2.8, h: 2, len: 8.5 });
    st.hzCd = Math.max(2.5, 4.8 - st.route * 0.45);
  }

  for (let i = st.pads.length - 1; i >= 0; i--) {
    const p = st.pads[i];
    if (!p.used && !st.air && Math.abs(p.s - st.s) < 6 && Math.abs(p.lat - st.lat) < 2.8) {
      p.used = true;
      st.boost = 2;
      st.speed += 55;
      sfx(780, 0.28, 'sawtooth', 0.1);
      toast('BOOST PAD!', '#2dd4bf');
    }
    if (p.s < st.s - 30) st.pads.splice(i, 1);
  }

  let drafting = false;
  for (let i = st.traffic.length - 1; i >= 0; i--) {
    const t = st.traffic[i];
    t.s += t.spd * dt * 0.54;
    const ds = t.s - st.s, dlat = Math.abs(t.lat - st.lat);
    if ((t.kind === 'semi' || t.kind === 'school_bus') && !st.air && ds > 8 && ds < 40 && dlat < 2.3) {
      drafting = true;
      st.draft = Math.min(100, st.draft + 58 * dt);
    }
    if (!t.nm && ds < 0 && ds > -7 && dlat >= t.w * 0.5 + 1.1 && dlat < t.w * 0.5 + 3.4) {
      t.nm = true;
      st.combo++;
      st.comboT = 3.5;
      const pts = 150 * st.combo * rt.mult;
      st.score += pts;
      sfx(600, 0.15, 'square', 0.08);
      toast(`NEAR MISS x${st.combo}! +${pts | 0}`, '#fb923c');
    }
    if (Math.abs(ds) < t.len * 0.5 + 2 && dlat < t.w * 0.5 + 1 && st.y <= roadPose(t.s).y + t.h + 0.5) {
      if (t.kind === 'ramp') {
        st.air = true;
        st.vy = 16.5;
        st.flipS = 0;
        st.rollS = 0;
        st.y = roadPose(t.s).y + 2.8;
        sfx(460, 0.25, 'triangle', 0.1);
        toast('RAMP LAUNCH!', '#f97316');
      } else {
        crash(`Crashed into a ${t.kind.replace('_', ' ')}!`);
        return;
      }
    }
    if (t.s < st.s - 35) st.traffic.splice(i, 1);
  }

  if (!drafting) {
    if (st.draft >= 85) {
      st.boost = 1.8;
      st.speed += 48;
      st.score += 350 * rt.mult;
      sfx(720, 0.25, 'square', 0.1);
      toast('SLINGSHOT BOOST!', '#38bdf8');
    }
    st.draft = Math.max(0, st.draft - 42 * dt);
  }

  for (let i = st.hazards.length - 1; i >= 0; i--) {
    const h = st.hazards[i];
    if (Math.abs(h.s - st.s) < h.len * 0.5 + 1.8 && Math.abs(h.lat - st.lat) < h.w * 0.5 + 0.9 && st.y <= roadPose(h.s).y + h.h + 0.5) {
      crash(h.kind === 'stopped_bus' ? 'Hit a stopped School Bus with flashing stop-arm!' : `Hit a ${h.kind.replace('_', ' ')} hazard!`);
      return;
    }
    if (h.s < st.s - 35) st.hazards.splice(i, 1);
  }

  for (let i = st.parts.length - 1; i >= 0; i--) {
    st.parts[i].life -= dt;
    st.parts[i].y += 1.5 * dt;
    if (st.parts[i].life <= 0) st.parts.splice(i, 1);
  }

  st.score += st.speed * dt * 0.35 * rt.mult * st.combo;
  if (osc && !muted) {
    try { osc.frequency.setTargetAtTime(58 + st.speed * 0.78 + (st.air ? 42 : 0), ac.currentTime, 0.05); } catch (e) {}
  }

  $('s-score').textContent = st.score | 0;
  $('s-mult').textContent = `${rt.mult.toFixed(1)}x ${rt.tier}`;
  $('s-route').textContent = `ROUTE ${st.route + 1}: ${rt.name}`;
  $('s-speed').textContent = `${st.speed | 0} MPH`;
  $('s-draft').textContent = `SLIPSTREAM: ${st.draft | 0}%`;
  $('s-combo').textContent = `COMBO x${st.combo}`;
}

let prev = performance.now();
(function loop(now) {
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;
  update(dt);
  renderScene();
  requestAnimationFrame(loop);
})(prev);
