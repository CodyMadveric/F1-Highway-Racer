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

// Connected 3D Road Graph Architecture (True Open-World Interchanges)
const SEG_STEP = 4.5;
const RAMP_R = 175.0;
const RAMP_ARC_LEN = RAMP_R * (Math.PI * 0.5);
let roadSegments = [];
let nextSegId = 1;

function createSegment({ pts, routeIdx, kind = 'highway', exitDir = 0, parentSeg = null, branchDist = 0 }) {
  const seg = {
    id: nextSegId++,
    pts,
    len: (pts.length - 1) * SEG_STEP,
    routeIdx,
    kind, // 'highway' | 'ramp'
    exitDir,
    parentSeg,
    branchDist,
    next: [],
    branches: [], // { startDist, seg, dir }
    expanded: false
  };
  roadSegments.push(seg);
  return seg;
}

function sampleSeg(seg, d) {
  if (!seg || !seg.pts.length) return { x: 0, y: 0, z: d, theta: 0, width: RH };
  const clamped = Math.max(0, Math.min(seg.len, d));
  const idx = Math.min(seg.pts.length - 2, Math.floor(clamped / SEG_STEP));
  const frac = (clamped - idx * SEG_STEP) / SEG_STEP;
  const a = seg.pts[idx], b = seg.pts[idx + 1] || a;
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    z: a.z + (b.z - a.z) * frac,
    theta: a.theta + (b.theta - a.theta) * frac,
    width: a.width + (b.width - a.width) * frac
  };
}

const segSlope = (seg, d) => Math.atan2(sampleSeg(seg, d + 3.5).y - sampleSeg(seg, d - 3.5).y, 7);
const segCurvature = (seg, d) => (sampleSeg(seg, d + 4).theta - sampleSeg(seg, d - 4).theta) / 8;

function buildHighwayPoints(startPose, length, routeIdx, totalDistOffset, flattenStart = false, flattenEnd = false) {
  const pts = [];
  const steps = Math.ceil(length / SEG_STEP);
  const cScale = ROUTES[routeIdx].curve;
  let x = startPose.x, y = startPose.y, z = startPose.z, th = startPose.theta;
  const baseTh = startPose.theta, baseY = startPose.y;

  for (let i = 0; i <= steps; i++) {
    const localD = i * SEG_STEP;
    const globalS = totalDistOffset + localD;
    let flatMask = 1;
    if (flattenStart) flatMask = Math.min(flatMask, ss(0, 220, localD));
    if (flattenEnd) flatMask = Math.min(flatMask, ss(length, length - 280, localD));

    const env = ss(0.15, 0.42, Math.sin(globalS * 0.0014) + 0.25 * Math.cos(globalS * 0.00065));
    const bend = flatMask * env * (Math.sin(globalS * 0.0048) * 0.42 + Math.cos(globalS * 0.0021) * 0.30) * cScale;
    const hSin = Math.sin(globalS * 0.0042);
    const hill = flatMask * (hSin > 0.15 ? Math.pow((hSin - 0.15) / 0.85, 1.35) * 28 : 0);

    const targetTh = baseTh + bend;
    const targetY = baseY + hill;
    if (i > 0) {
      const midTh = (th + targetTh) * 0.5;
      x += Math.sin(midTh) * SEG_STEP;
      z += Math.cos(midTh) * SEG_STEP;
    }
    th = targetTh;
    y = targetY;
    pts.push({ x, y, z, theta: th, width: RH });
  }
  return pts;
}

function expandInterchange(seg) {
  if (seg.expanded) return;
  seg.expanded = true;

  const endPose = sampleSeg(seg, seg.len);
  const routeIdx = seg.routeIdx;
  const nextRouteIdx = (routeIdx + 1) % ROUTES.length;
  const exitDir = Math.random() < 0.5 ? 1 : -1; // +1 = Left (+X), -1 = Right (-X)
  const targetDeltaY = endPose.y > 12 ? -endPose.y - 5.75 : 12.0;

  // 1. Continuing Main Highway (straight ahead past the exit)
  const mainPts = buildHighwayPoints(endPose, 1250, routeIdx, seg.len, true, true);
  const mainNext = createSegment({ pts: mainPts, routeIdx, kind: 'highway' });
  seg.next.push(mainNext);

  // 2. Exit Ramp curving 90 degrees off the side of `seg` starting at `branchStart`
  const branchStart = Math.max(20, seg.len - RAMP_R);
  const pStart = sampleSeg(seg, branchStart);
  const fwdX = Math.sin(pStart.theta), fwdZ = Math.cos(pStart.theta);
  const lftX = Math.cos(pStart.theta), lftZ = -Math.sin(pStart.theta);

  const rampSteps = Math.ceil(RAMP_ARC_LEN / SEG_STEP);
  const rampPts = [];
  for (let i = 0; i <= rampSteps; i++) {
    const p = i / rampSteps;
    const th = p * (Math.PI * 0.5);
    const localFwd = RAMP_R * Math.sin(th);
    const localLat = exitDir * (RH * 2.0 + RAMP_R * (1 - Math.cos(th)));
    const u = Math.min(1, p / 0.88);
    const wy = pStart.y + ss(0, 1, u) * targetDeltaY;
    rampPts.push({
      x: pStart.x + fwdX * localFwd + lftX * localLat,
      y: wy,
      z: pStart.z + fwdZ * localFwd + lftZ * localLat,
      theta: pStart.theta + exitDir * th,
      width: RH
    });
  }
  const rampSeg = createSegment({
    pts: rampPts,
    routeIdx: nextRouteIdx,
    kind: 'ramp',
    exitDir,
    parentSeg: seg,
    branchDist: branchStart
  });
  seg.branches.push({ startDist: branchStart, seg: rampSeg, dir: exitDir });

  // 3. Real Intersecting Cross-Highway connected directly to the end of the ramp!
  const rampEndPose = sampleSeg(rampSeg, rampSeg.len);
  const crossFwdX = Math.sin(rampEndPose.theta), crossFwdZ = Math.cos(rampEndPose.theta);
  // Extend 450 units BEFORE the merge point so traffic & oncoming highway stretch into infinity
  const backStartPose = {
    x: rampEndPose.x - crossFwdX * 450,
    y: rampEndPose.y,
    z: rampEndPose.z - crossFwdZ * 450,
    theta: rampEndPose.theta
  };
  const approachPts = buildHighwayPoints(backStartPose, 450, nextRouteIdx, 0, true, true);
  const approachSeg = createSegment({ pts: approachPts, routeIdx: nextRouteIdx, kind: 'highway' });

  const forwardPts = buildHighwayPoints(rampEndPose, 1250, nextRouteIdx, 450, true, true);
  const forwardSeg = createSegment({ pts: forwardPts, routeIdx: nextRouteIdx, kind: 'highway' });

    approachSeg.next.push(forwardSeg);
  rampSeg.next.push(forwardSeg);

  // Populate the perpendicular highway with live ambient cross-traffic
  if (st && st.traffic) {
    const crossCols = [[0.22, 0.52, 0.98], [0.98, 0.75, 0.05], [0.04, 0.84, 0.62], [0.98, 0.34, 0.04]];
    for (let k = 0; k < 4; k++) {
      const spawnS = 60 + k * 95;
      const lane = [-6.2, 0, 6.2][Math.random() * 3 | 0];
      const isSemi = k === 1;
      st.traffic.push({
        seg: approachSeg,
        segS: spawnS,
        lat: lane,
        targetLat: lane,
        spd: isSemi ? 74 : (84 + Math.random() * 20),
        w: isSemi ? 3.2 : 2.5,
        h: isSemi ? 4.2 : 1.8,
        len: isSemi ? 16 : 6.2,
        col: isSemi ? [0.85, 0.16, 0.16] : crossCols[k % crossCols.length],
        top: isSemi ? [0.95, 0.5, 0.05] : [0.85, 0.95, 1],
        nm: false
      });
    }
  }


   // Only expand 1 level deep so it doesn't recurse infinitely!
}

function initRoadNetwork() {
  roadSegments = [];
  nextSegId = 1;
  const startPts = buildHighwayPoints({ x: 0, y: 0, z: 0, theta: 0 }, 980, 0, 0, true, true);
  const firstSeg = createSegment({ pts: startPts, routeIdx: 0, kind: 'highway' });
  expandInterchange(firstSeg);
  return firstSeg;
}


function start() {
  initAudio();
  if (ac && ac.state === 'suspended') ac.resume();
  const startSeg = initRoadNetwork();
  st = {
    run: true, seg: startSeg, segS: 0, s: 0, score: 0, route: 0, prevRoute: 0, speed: 115,
    lat: 0, vlat: 0, steer: 0, drift: 0, camTheta: 0,
    y: 0, vy: 0, air: false, pitch: 0, roll: 0, flipS: 0, rollS: 0,
    boost: 0, draft: 0, combo: 1, comboT: 0, msgT: 0, tod: 0,
    traffic: [], hazards: [], pads: [], parts: [],
    sceneryBlend: 1, spCd: 0.3, hzCd: 2.6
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

function advanceAlongGraph(seg, segS, lat, dist, takeBranchDir = 0) {
  let curSeg = seg;
  let curS = segS + dist;
  let curLat = lat;
  let switchedToRamp = false;
  let joinedNewRoute = false;

  // Check if player (by lane position) or AI traffic (by takeBranchDir) enters an exit ramp
  for (const br of curSeg.branches) {
    if (curS >= br.startDist && curS <= br.startDist + 28) {
      const playerCommits = takeBranchDir === 0 && ((br.dir > 0 && curLat > RH - 1.5) || (br.dir < 0 && curLat < -RH + 1.5));
      const aiCommits = takeBranchDir !== 0 && takeBranchDir === br.dir && Math.abs(curLat - br.dir * 6.2) < 2.5;
      if (playerCommits || aiCommits) {
        curS = curS - br.startDist;
        curLat = curLat - br.dir * (RH * 2.0);
        curSeg = br.seg;
        switchedToRamp = true;
        break;
      }
    }
  } // <-- END OF for (const br of curSeg.branches)


  while (curS >= curSeg.len && curSeg.next.length > 0) {
    curS -= curSeg.len;
    const prevKind = curSeg.kind;
    curSeg = curSeg.next[0];
    if (prevKind === 'ramp') joinedNewRoute = true;
    expandInterchange(curSeg);
  }
  return { seg: curSeg, segS: curS, lat: curLat, switchedToRamp, joinedNewRoute };
}

function update(dt) {
  if (!st || !st.run) return;
  const rt = ROUTES[st.route];
  if (st.msgT > 0 && (st.msgT -= dt) <= 0) $('msg').textContent = '';
  if (st.comboT > 0 && (st.comboT -= dt) <= 0) st.combo = 1;
  st.tod = Math.min(1, st.s / 7500);

  if (st.sceneryBlend < 1) {
    st.sceneryBlend = Math.min(1, st.sceneryBlend + dt * 0.14);
  }

  const L = keys['ArrowLeft'] || keys['KeyA'];
  const R = keys['ArrowRight'] || keys['KeyD'];
  const U = keys['ArrowUp'] || keys['KeyW'];
  const D = keys['ArrowDown'] || keys['KeyS'];
  const sIn = (L ? 1 : 0) - (R ? 1 : 0);
  const pIn = (D ? 1 : 0) - (U ? 1 : 0);

  if (st.boost > 0) st.boost -= dt;
  const maxS = rt.max + (st.boost > 0 ? 75 : 0);

  if (!st.air) {
    if (st.seg.kind === 'ramp') {
      const prog = Math.min(1, st.segS / Math.max(1, st.seg.len));
      const apexMin = U ? 125 : (D ? 65 : 98);
      const targetSpd = 175 * (1 - prog * 0.45) + apexMin * (prog * 0.45);
      st.speed += (targetSpd - st.speed) * Math.min(1, dt * 3.5);
      if (D) st.speed = Math.max(60, st.speed - 90 * dt);
    } else {
      if (U || st.boost > 0) st.speed += (st.boost > 0 ? 150 : 62) * dt;
      else if (D) st.speed -= 105 * dt;
      else st.speed += 28 * dt;
      st.speed = Math.max(60, Math.min(maxS, st.speed));
    }
  }

  const poseOld = sampleSeg(st.seg, st.segS);
  const stepDist = st.speed * dt * 0.54;
  st.s += stepDist;

  const nav = advanceAlongGraph(st.seg, st.segS, st.lat, stepDist);
  st.seg = nav.seg;
  st.segS = nav.segS;
  st.lat = nav.lat;

  if (nav.switchedToRamp) {
    $('exit-sign').style.display = 'none';
    toast(`EXITING ONTO ${ROUTES[st.seg.routeIdx].name} RAMP!`, '#2dd4bf');
  }
  if (nav.joinedNewRoute) {
    st.prevRoute = st.route;
    st.route = st.seg.routeIdx;
    st.sceneryBlend = 0.02;
    const pts = 1000 * ROUTES[st.route].mult;
    st.score += pts;
    sfx(540, 0.35, 'triangle', 0.11);
    toast(`JOINED ${ROUTES[st.route].name}! +${pts | 0}`, '#34d399');
  }

  const activeBr = st.seg.branches.find(b => st.segS >= b.startDist - 520 && st.segS <= b.startDist + 180);
  if (activeBr && st.seg.kind === 'highway') {
    const nr = ROUTES[activeBr.seg.routeIdx];
    const endY = sampleSeg(activeBr.seg, activeBr.seg.len).y;
    const kindLbl = endY > poseOld.y ? 'OVERPASS' : 'UNDERPASS';
    $('exit-sign').innerHTML = `EXIT ${activeBr.dir > 0 ? '&larr; LEFT' : 'RIGHT &rarr;'} TO ${kindLbl}: ${nr.name} (${nr.tier} | ${nr.mult.toFixed(1)}x)`;
    $('exit-sign').style.display = 'block';
  } else {
    $('exit-sign').style.display = 'none';
  }

  if (roadSegments.length > 24) {
    const curPose = sampleSeg(st.seg, st.segS);
    roadSegments = roadSegments.filter(s => {
      if (s === st.seg || st.seg.next.includes(s)) return true;
      const mid = sampleSeg(s, s.len * 0.5);
      return Math.hypot(mid.x - curPose.x, mid.z - curPose.z) < 1800;
    });
  }

  const poseNow = sampleSeg(st.seg, st.segS);
  const roadY = poseNow.y;
  const rPitch = -segSlope(st.seg, st.segS) * 1.45;
  const ds = Math.max(0.01, stepDist);
  const roadVy = Math.max(-25, Math.min(16, ((roadY - poseOld.y) / ds) * (st.speed * 0.54)));

  if (!st.air) {
    if (roadVy > st.vy) st.vy = roadVy;
    else st.vy = Math.max(roadVy, st.vy - 28 * dt);

    if (st.seg.kind === 'highway' && st.vy > roadVy + 0.65 && st.speed > 145) {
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

  let dTheta = poseNow.theta - st.camTheta;
  while (dTheta > Math.PI) dTheta -= Math.PI * 2;
  while (dTheta < -Math.PI) dTheta += Math.PI * 2;
  st.camTheta += dTheta * Math.min(1, dt * 8.5);

  if (!st.air) {
    st.steer += (sIn - st.steer) * Math.min(1, dt * 7.5);
    const fwdSpeed = st.speed * 0.54;
    const roadTurnRate = segCurvature(st.seg, st.segS) * fwdSpeed;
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

  let lLim = RH - 0.2, rLim = RH - 0.2;
  for (const br of st.seg.branches) {
    if (st.segS > br.startDist - 100 && st.segS < br.startDist + 175) {
      const p = Math.min(1, Math.max(0, (st.segS - (br.startDist - 100)) / 100));
      const extra = p * (RH * 2.0);
      if (br.dir > 0) lLim += extra;
      else rLim += extra;
    }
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

  if ((st.spCd -= dt) <= 0) {
    const sp = advanceAlongGraph(st.seg, st.segS, 0, 560);
    const lane = [-6.2, 0, 6.2][Math.random() * 3 | 0], r = Math.random();
       const baseObj = { seg: sp.seg, segS: sp.segS, lat: lane, targetLat: lane, exitChoice: Math.random() < 0.25 ? (Math.random() < 0.5 ? 1 : -1) : 0, nm: false };

    if (r < 0.20) st.traffic.push({ ...baseObj, kind: 'school_bus', spd: 66 + Math.random() * 16, w: 3.1, h: 3.5, len: 14.2, col: [0.98, 0.74, 0.04], top: [0.98, 0.82, 0.12] });
    else if (r < 0.38) st.traffic.push({ ...baseObj, kind: 'semi', spd: 72 + Math.random() * 18, w: 3.2, h: 4.2, len: 16, col: [0.85, 0.16, 0.16], top: [0.95, 0.5, 0.05] });
    else if (r < 0.50) st.traffic.push({ ...baseObj, kind: 'limo', spd: 82 + Math.random() * 18, w: 2.7, h: 1.8, len: 13, col: [0.1, 0.12, 0.18], top: [0.25, 0.75, 0.95] });
    else if (r < 0.62) st.traffic.push({ ...baseObj, kind: 'ramp', spd: 68 + Math.random() * 14, w: 3.2, h: 2.2, len: 12, col: [0.96, 0.5, 0.05], top: [0.99, 0.78, 0.15] });
    else {
      const cols = [[0.22, 0.52, 0.98], [0.98, 0.75, 0.05], [0.52, 0.22, 0.92], [0.04, 0.84, 0.62], [0.98, 0.34, 0.04]];
      st.traffic.push({ ...baseObj, kind: 'car', spd: 80 + Math.random() * 28, w: 2.5, h: 1.8, len: 6.2, col: cols[Math.random() * cols.length | 0], top: [0.85, 0.95, 1] });
    }
    if (Math.random() < 0.32) st.pads.push({ seg: sp.seg, segS: sp.segS, lat: [-6, 0, 6][Math.random() * 3 | 0], used: false });
    st.spCd = Math.max(0.55, 1.3 - st.route * 0.16);
  }

     const drawCop = (wx, wy, wz, yaw, fl) => {
      box(wx, wy + 1, wz, 2.6, 1.8, 5.8, [.12, .22, .38], 0, yaw);
      box(wx, wy + 1.9, wz, 2.1, .3, 2.6, [.95, .96, .98], 0, yaw);
      const lX = Math.cos(yaw), lZ = -Math.sin(yaw);
      box(wx - lX * .55, wy + 2.15, wz - lZ * .55, .75, .35, .8, fl ? [1, .1, .1] : [.1, .4, 1], 0, yaw, 0, .95);
      box(wx + lX * .55, wy + 2.15, wz + lZ * .55, .75, .35, .8, fl ? [.1, .4, 1] : [1, .1, .1], 0, yaw, 0, .95);
    };

    for (const h of st.hazards) {
      const p = sampleSeg(h.seg, h.segS), lX = Math.cos(p.theta), lZ = -Math.sin(p.theta);
      const fX = Math.sin(p.theta), fZ = Math.cos(p.theta);
      const hx = p.x + lX * h.lat, hz = p.z + lZ * h.lat, cy = p.y, tp = -segSlope(h.seg, h.segS) * 1.4, yw = p.theta;
      const fl = Math.floor(Date.now() / 130) % 2 === 0;

      if (h.kind === 'stopped_bus') {
        drawBus(hx, cy, hz, 3.1, 14.2, tp, yw, true);
      } else if (h.kind === 'flipped_semi' || h.kind === 'pileup') {
        // Core wreckage (either overturned semi trailer or multi-car pileup)
        if (h.kind === 'flipped_semi') {
          box(hx, cy + 1.6, hz, h.w, h.h, 3.8, [.85, .16, .16], 0, yw + .08, .18);
          box(hx + lX * 4.2, cy + 1.2, hz + lZ * 4.2, 3.2, 2.4, 3.4, [.95, .96, .98], 0, yw - .25, .1);
        } else {
          box(hx - lX * 2.4, cy + 1, hz - lZ * 2.4, 2.7, 1.8, 5.6, [.96, .5, .05], 0, yw + .42);
          box(hx + lX * 1.8, cy + 1, hz + lZ * 1.8, 2.6, 1.7, 5.4, [.22, .52, .98], 0, yw - .55);
          box(hx, cy + 1.2, hz + fZ * 1.2, 2.8, 1.9, 5.2, [.92, .18, .22], 0, yw + 1.2, .15);
        }

        // Flanking police cruisers with flashing red/blue lights
        drawCop(hx - lX * 3.8 - fX * 8.5, cy, hz - lZ * 3.8 - fZ * 8.5, yw + 0.35, fl);
        drawCop(hx + lX * 3.8 + fX * 7.5, cy, hz + lZ * 3.8 + fZ * 7.5, yw - 0.4, !fl);

        // Stalled civilian cars stopped behind the wreck (leaving gapLat open if !hasRamp)
        const stallLat = h.hasRamp ? -h.lat : -h.gapLat * 0.4;
        box(p.x + lX * stallLat - fX * 16, cy + .95, p.z + lZ * stallLat - fZ * 16, 2.5, 1.8, 6.0, [.04, .84, .62], tp, yw + .08);
        box(p.x + lX * (stallLat * 0.6) - fX * 26, cy + .95, p.z + lZ * (stallLat * 0.6) - fZ * 26, 2.5, 1.8, 6.0, [.52, .22, .92], tp, yw - .05);
      } else {
        drawCop(hx, cy, hz, yw, fl);
      }
    }



  const carWX = poseNow.x + Math.cos(poseNow.theta) * st.lat;
  const carWZ = poseNow.z - Math.sin(poseNow.theta) * st.lat;

  for (let i = st.pads.length - 1; i >= 0; i--) {
    const p = st.pads[i];
    const pp = sampleSeg(p.seg, p.segS);
    const px = pp.x + Math.cos(pp.theta) * p.lat, pz = pp.z - Math.sin(pp.theta) * p.lat;
    const dist = Math.hypot(px - carWX, pz - carWZ);
    if (!p.used && !st.air && dist < 4.5 && Math.abs(pp.y - st.y) < 3) {
      p.used = true;
      st.boost = 2;
      st.speed += 55;
      sfx(780, 0.28, 'sawtooth', 0.1);
      toast('BOOST PAD!', '#2dd4bf');
    }
    if (dist > 700 && p.seg !== st.seg) st.pads.splice(i, 1);
  }

   let drafting = false;
  const LANES = [-6.2, 0, 6.2];
  for (let i = st.traffic.length - 1; i >= 0; i--) {
    const t = st.traffic[i];
    if (t.targetLat === undefined) t.targetLat = t.lat;

    // Check if blocked ahead on the same segment or immediate next segment
    let blocked = false;
    for (let j = 0; j < st.traffic.length; j++) {
      if (i === j) continue;
      const o = st.traffic[j];
      const sameOrNext = (o.seg === t.seg && o.segS > t.segS && o.segS - t.segS < 36) ||
                         (t.seg.next.includes(o.seg) && (t.seg.len - t.segS + o.segS) < 36);
      if (sameOrNext && Math.abs(o.lat - t.targetLat) < 3.2) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      for (const h of st.hazards) {
        const sameOrNext = (h.seg === t.seg && h.segS > t.segS && h.segS - t.segS < 42) ||
                           (t.seg.next.includes(h.seg) && (t.seg.len - t.segS + h.segS) < 42);
        if (sameOrNext && Math.abs(h.lat - t.targetLat) < h.w * 0.5 + 2.2) {
          blocked = true;
          break;
        }
      }
    }

    if (blocked) {
      // Pick an adjacent lane that isn't also blocked
      const candidates = LANES.filter(l => Math.abs(l - t.targetLat) > 1 && Math.abs(l - t.lat) < 7.5);
      for (const cand of candidates) {
        const candClear = !st.traffic.some((o, idx) => idx !== i && (o.seg === t.seg || t.seg.next.includes(o.seg)) && Math.abs(o.lat - cand) < 3.2 && Math.abs(o.segS - t.segS) < 32);
        if (candClear) {
          t.targetLat = cand;
          break;
        }
      }
    }
    // Slow down and queue up when pulling up to a pileup or overturned truck
    if (t.baseSpd === undefined) t.baseSpd = t.spd;
    let targetSpd = t.baseSpd;
    for (const h of st.hazards) {
      if (h.kind !== 'pileup' && h.kind !== 'flipped_semi') continue;
      const distToWreck = h.seg === t.seg ? (h.segS - t.segS) : (t.seg.next.includes(h.seg) ? (t.seg.len - t.segS + h.segS) : 999);
      if (distToWreck > 0 && distToWreck < 110) {
        // If this scene has a narrow slot and the car is aligned with it, creep through slowly; otherwise stop/stall
        const inNarrowSlot = !h.hasRamp && Math.abs(t.lat - h.gapLat) < 2.2;
        targetSpd = inNarrowSlot ? 26 : Math.max(8, (distToWreck / 110) * 38);
        break;
      }
    }
    t.spd += (targetSpd - t.spd) * Math.min(1, dt * 3.2);


    // Smoothly steer laterally toward targetLat
    t.lat += (t.targetLat - t.lat) * Math.min(1, dt * 3.8);

    if (t.exitChoice && t.seg.branches.length) {
      const br = t.seg.branches[0];
      if (br.dir === t.exitChoice && t.segS > br.startDist - 140 && t.segS < br.startDist + 20) {
        t.targetLat = br.dir * 6.2;
      }
    }

    const tNav = advanceAlongGraph(t.seg, t.segS, t.lat, t.spd * dt * 0.54, t.exitChoice || 0);
    t.seg = tNav.seg;
    t.segS = tNav.segS;
    t.lat = tNav.lat;


    const tp = sampleSeg(t.seg, t.segS);
    const tx = tp.x + Math.cos(tp.theta) * t.lat, tz = tp.z - Math.sin(tp.theta) * t.lat;
    const dx = tx - carWX, dz = tz - carWZ;
    const fwdDist = dx * Math.sin(poseNow.theta) + dz * Math.cos(poseNow.theta);
    const sideDist = Math.abs(dx * Math.cos(poseNow.theta) - dz * Math.sin(poseNow.theta));

    if ((t.kind === 'semi' || t.kind === 'school_bus') && !st.air && fwdDist > 8 && fwdDist < 40 && sideDist < 2.3 && Math.abs(tp.y - st.y) < 3) {
      drafting = true;
      st.draft = Math.min(100, st.draft + 58 * dt);
    }
    if (!t.nm && fwdDist < 0 && fwdDist > -7 && sideDist >= t.w * 0.5 + 1.1 && sideDist < t.w * 0.5 + 3.4 && Math.abs(tp.y - st.y) < 3) {
      t.nm = true;
      st.combo++;
      st.comboT = 3.5;
      const pts = 150 * st.combo * rt.mult;
      st.score += pts;
      sfx(600, 0.15, 'square', 0.08);
      toast(`NEAR MISS x${st.combo}! +${pts | 0}`, '#fb923c');
    }
    if (Math.abs(fwdDist) < t.len * 0.5 + 2 && sideDist < t.w * 0.5 + 1 && st.y <= tp.y + t.h + 0.5 && st.y >= tp.y - 2) {
      if (t.kind === 'ramp') {
        st.air = true;
        st.vy = 16.5;
        st.flipS = 0;
        st.rollS = 0;
        st.y = tp.y + 2.8;
        sfx(460, 0.25, 'triangle', 0.1);
        toast('RAMP LAUNCH!', '#f97316');
      } else {
        crash(`Crashed into a ${t.kind.replace('_', ' ')}!`);
        return;
      }
    }
    if (Math.hypot(dx, dz) > 750) st.traffic.splice(i, 1);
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
    const hp = sampleSeg(h.seg, h.segS);
    const hx = hp.x + Math.cos(hp.theta) * h.lat, hz = hp.z - Math.sin(hp.theta) * h.lat;
    const dx = hx - carWX, dz = hz - carWZ;
    const fwdDist = dx * Math.sin(poseNow.theta) + dz * Math.cos(poseNow.theta);
    const sideDist = Math.abs(dx * Math.cos(poseNow.theta) - dz * Math.sin(poseNow.theta));
    if (!h.sirenPlayed && (h.kind === 'pileup' || h.kind === 'flipped_semi') && Math.abs(fwdDist) < 120) {
      h.sirenPlayed = true;
      sfx(880, 0.22, 'sine', 0.06);
      setTimeout(() => sfx(660, 0.28, 'sine', 0.06), 230);
    }


    if (Math.abs(fwdDist) < h.len * 0.5 + 1.8 && sideDist < h.w * 0.5 + 0.9 && st.y <= hp.y + h.h + 0.5 && st.y >= hp.y - 2) {
      crash(h.kind === 'stopped_bus' ? 'Hit a stopped School Bus with flashing stop-arm!' : `Hit a ${h.kind.replace('_', ' ')} hazard!`);
      return;
    }
    if (Math.hypot(dx, dz) > 750) st.hazards.splice(i, 1);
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
