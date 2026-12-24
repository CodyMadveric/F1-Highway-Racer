const cv = document.getElementById('gl'), gl = cv.getContext('webgl', { antialias: true });
const rs = () => { const d = Math.min(devicePixelRatio || 1, 2); cv.width = innerWidth * d | 0; cv.height = innerHeight * d | 0; gl.viewport(0, 0, cv.width, cv.height); };
addEventListener('resize', rs); rs();

const VS = `attribute vec3 aP,aN;uniform mat4 uP,uV,uM;varying vec3 vN,vW;void main(){vec4 w=uM*vec4(aP,1.0);vW=w.xyz;vN=mat3(uM)*aN;gl_Position=uP*uV*w;}`;
const FS = `precision mediump float;varying vec3 vN,vW;uniform vec3 uC,uL,uF,uCam;uniform float uFD,uE;void main(){vec3 n=normalize(vN);float d=max(dot(n,normalize(uL)),0.0),r=pow(1.0-max(dot(n,vec3(0.0,0.4,-0.9)),0.0),2.0)*0.22;vec3 lit=uC*(0.48+0.16*n.y+d*0.66+r)+uC*uE;vec2 dXZ=vW.xz-uCam.xz;gl_FragColor=vec4(mix(lit,uF,clamp(1.0-exp(-uFD*dot(dXZ,dXZ)),0.0,1.0)),1.0);}`;
const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
const prg = gl.createProgram();
gl.attachShader(prg, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prg, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prg); gl.useProgram(prg);

const aP = gl.getAttribLocation(prg, 'aP'), aN = gl.getAttribLocation(prg, 'aN');
const uP = gl.getUniformLocation(prg, 'uP'), uV = gl.getUniformLocation(prg, 'uV'), uM = gl.getUniformLocation(prg, 'uM');
const uC = gl.getUniformLocation(prg, 'uC'), uL = gl.getUniformLocation(prg, 'uL'), uF = gl.getUniformLocation(prg, 'uF');
const uCam = gl.getUniformLocation(prg, 'uCam'), uFD = gl.getUniformLocation(prg, 'uFD'), uE = gl.getUniformLocation(prg, 'uE');

const V = new Float32Array([
  -0.5,-0.5,0.5,0,0,1, 0.5,-0.5,0.5,0,0,1, 0.5,0.5,0.5,0,0,1, -0.5,-0.5,0.5,0,0,1, 0.5,0.5,0.5,0,0,1, -0.5,0.5,0.5,0,0,1,
  0.5,-0.5,-0.5,0,0,-1, -0.5,-0.5,-0.5,0,0,-1, -0.5,0.5,-0.5,0,0,-1, 0.5,-0.5,-0.5,0,0,-1, -0.5,0.5,-0.5,0,0,-1, 0.5,0.5,-0.5,0,0,-1,
  0.5,-0.5,0.5,1,0,0, 0.5,-0.5,-0.5,1,0,0, 0.5,0.5,-0.5,1,0,0, 0.5,-0.5,0.5,1,0,0, 0.5,0.5,-0.5,1,0,0, 0.5,0.5,0.5,1,0,0,
  -0.5,-0.5,-0.5,-1,0,0, -0.5,-0.5,0.5,-1,0,0, -0.5,0.5,0.5,-1,0,0, -0.5,-0.5,-0.5,-1,0,0, -0.5,0.5,0.5,-1,0,0, -0.5,0.5,-0.5,-1,0,0,
  -0.5,0.5,0.5,0,1,0, 0.5,0.5,0.5,0,1,0, 0.5,0.5,-0.5,0,1,0, -0.5,0.5,0.5,0,1,0, 0.5,0.5,-0.5,0,1,0, -0.5,0.5,-0.5,0,1,0,
  -0.5,-0.5,-0.5,0,-1,0, 0.5,-0.5,-0.5,0,-1,0, 0.5,-0.5,0.5,0,-1,0, -0.5,-0.5,-0.5,0,-1,0, 0.5,-0.5,0.5,0,-1,0, -0.5,-0.5,0.5,0,-1,0
]);
const buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, V, gl.STATIC_DRAW);
gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 24, 0);
gl.enableVertexAttribArray(aN); gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 24, 12);
gl.enable(gl.DEPTH_TEST);

const persp = (f, a, n, fa) => { const t = 1 / Math.tan(f * .5), nf = 1 / (n - fa); return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) * nf, -1, 0, 0, 2 * fa * n * nf, 0]); };
const lookAt = (e, c, u) => {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;
  let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  return new Float32Array([xx, zy * xz - zz * xy, zx, 0, xy, zz * xx - zx * xz, zy, 0, xz, zx * xy - zy * xx, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -((zy * xz - zz * xy) * e[0] + (zz * xx - zx * xz) * e[1] + (zx * xy - zy * xx) * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
};

function pbox(px, py, pz, ox, oy, oz, sx, sy, sz, col, rx = 0, ry = 0, rz = 0, em = 0) {
  const cx = Math.cos(rx), sxr = Math.sin(rx), cy = Math.cos(ry), syr = Math.sin(ry), cz = Math.cos(rz), szr = Math.sin(rz);
  const m00 = cy * cz + syr * sxr * szr, m01 = cx * szr, m02 = -syr * cz + cy * sxr * szr;
  const m10 = -cy * szr + syr * sxr * cz, m11 = cx * cz, m12 = syr * szr + cy * sxr * cz;
  const m20 = syr * cx, m21 = -sxr, m22 = cy * cx;
  gl.uniformMatrix4fv(uM, false, new Float32Array([m00 * sx, m01 * sx, m02 * sx, 0, m10 * sy, m11 * sy, m12 * sy, 0, m20 * sz, m21 * sz, m22 * sz, 0, px + m00 * ox + m10 * oy + m20 * oz, py + m01 * ox + m11 * oy + m21 * oz, pz + m02 * ox + m12 * oy + m22 * oz, 1]));
  gl.uniform3fv(uC, col); gl.uniform1f(uE, em); gl.drawArrays(gl.TRIANGLES, 0, 36);
}
const box = (x, y, z, sx, sy, sz, c, rx = 0, ry = 0, rz = 0, e = 0) => pbox(x, y, z, 0, 0, 0, sx, sy, sz, c, rx, ry, rz, e);
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function drawBus(cx, cy, rz, w, len, tp, yw, stopped) {
  const fl = Math.floor(Date.now() / 180) % 2 === 0;
  pbox(cx, cy + 1.8, rz, 0, 0, 0, w, 3.1, len, [.98, .74, .04], tp, yw, 0);
  pbox(cx, cy + 1.8, rz, 0, 1.65, -.5, w * .9, .35, len * .88, [.99, .84, .14], tp, yw, 0);
  for (const s of [-1, 1]) {
    pbox(cx, cy + 1.8, rz, s * w * .51, -.35, 0, .12, .22, len * .96, [.08, .08, .1], tp, yw, 0);
    pbox(cx, cy + 1.8, rz, s * w * .51, .55, -.4, .12, .85, len * .82, [.12, .18, .26], tp, yw, 0);
    pbox(cx, cy + 1.8, rz, s * w * .36, 1.32, -len * .51, .45, .28, .2, stopped ? (fl ? [1, .1, .1] : [.3, .05, .05]) : [1, .55, .05], tp, yw, 0, .9);
    pbox(cx, cy + 1.8, rz, s * w * .36, -.85, -len * .51, .48, .32, .2, [1, .12, .12], tp, yw, 0, .85);
  }
  pbox(cx, cy + 1.8, rz, 0, .55, -len * .505, w * .62, .85, .12, [.12, .18, .26], tp, yw, 0);
  pbox(cx, cy + 1.8, rz, 0, -1.35, -len * .51, w * 1.04, .45, .3, [.08, .08, .1], tp, yw, 0);
  if (stopped) {
    pbox(cx, cy + 1.8, rz, w * .82, .35, len * .26, 1.55, .18, .22, [.75, .78, .82], tp, yw, 0);
    pbox(cx, cy + 1.8, rz, w * .98, .35, len * .26, 1.25, 1.25, .18, [.92, .1, .12], tp, yw, 0, .35);
    pbox(cx, cy + 1.8, rz, w * .98, .75, len * .24, .38, .38, .26, fl ? [1, .15, .15] : [.25, .02, .02], tp, yw, 0, fl ? 1 : .1);
    pbox(cx, cy + 1.8, rz, w * .98, -.05, len * .24, .38, .38, .26, !fl ? [1, .15, .15] : [.25, .02, .02], tp, yw, 0, !fl ? 1 : .1);
  }
}
function isOverRoad(wx, wy, wz, ignoreSeg = null) {
  for (const seg of roadSegments) {
    if (seg === ignoreSeg) continue;
    for (let i = 0; i < seg.pts.length; i += 2) {
      const pt = seg.pts[i];
      if (pt.y < wy - 1.5 && Math.hypot(pt.x - wx, pt.z - wz) < RH * 2.3) {
        return true;
      }
    }
  }
  return false;
}

function isNearAnyRoad(wx, wz, radius = RH + 16) {
  for (const seg of roadSegments) {
    for (let i = 0; i < seg.pts.length; i += 2) {
      const pt = seg.pts[i];
      if (Math.hypot(pt.x - wx, pt.z - wz) < radius) {
        return true;
      }
    }
  }
  return false;
}


function drawHighwaySlice(cx, cy, rz, sp, yw, segLen, alt, env, hasLeftExit, hasRightExit, overUnderpass, seg = null) {
  if (cy > .5) {
    box(cx, cy - 1.4, rz, RH * 2 + 2.2, 2.2, segLen, [.42, .45, .5], sp, yw);
    if (alt && !overUnderpass && !isOverRoad(cx, cy, rz, seg)) {
      box(cx - RH * .65, (cy - 6.5) * .5, rz, 1.8, cy + 6.5, 1.8, [.36, .39, .44], 0, yw);
      box(cx + RH * .65, (cy - 6.5) * .5, rz, 1.8, cy + 6.5, 1.8, [.36, .39, .44], 0, yw);
    }

  } else if (cy < -0.5) {
    pbox(cx, cy + 3.2, rz, RH + 1.3, 0, 0, 1.4, 7.5, segLen, [.42, .45, .5], 0, yw);
    pbox(cx, cy + 3.2, rz, -RH - 1.3, 0, 0, 1.4, 7.5, segLen, [.42, .45, .5], 0, yw);
  }
  box(cx, cy - .25, rz, RH * 2, .5, segLen, alt ? [.16, .18, .23] : [.19, .21, .27], sp, yw);
  if (!hasLeftExit) pbox(cx, cy + .03, rz, RH - .85, 0, 0, .32, .08, segLen, [.95, .96, .98], sp, yw, 0, .15);
  if (!hasRightExit) pbox(cx, cy + .03, rz, -RH + .85, 0, 0, .32, .08, segLen, [.96, .78, .12], sp, yw, 0, .15);
  if (alt) {
    pbox(cx, cy + .03, rz, -3.1, 0, 0, .32, .08, 3.2, [.95, .96, .98], sp, yw, 0, .15);
    pbox(cx, cy + .03, rz, 3.1, 0, 0, .32, .08, 3.2, [.95, .96, .98], sp, yw, 0, .15);
  }
  const bCol = env === 'bridge' ? [.62, .66, .72] : [.55, .58, .64];
  if (!hasLeftExit) { pbox(cx, cy + .45, rz, RH + .55, 0, 0, 1.1, 1.2, segLen, bCol, sp, yw); if (alt) pbox(cx, cy + 1.1, rz, RH + .55, 0, 0, .3, .2, 2.2, [.98, .65, .1], sp, yw, 0, .6); }
  if (!hasRightExit) { pbox(cx, cy + .45, rz, -RH - .55, 0, 0, 1.1, 1.2, segLen, bCol, sp, yw); if (alt) pbox(cx, cy + 1.1, rz, -RH - .55, 0, 0, .3, .2, 2.2, [.98, .65, .1], sp, yw, 0, .6); }
}

function drawSmoothRampSegment(rx, ry, rz, sp, rYaw, segLen, alt, env, hasInnerWall, hasOuterWall, showChev, wScale = 1, showLeftEdge = true, showRightEdge = true, hasDeck = true, hasViaduct = true, seg = null) {
  const rw = RH * wScale;
  if (hasDeck) {
    if (ry > .5 && hasViaduct) {
      box(rx, ry - 1.4, rz, rw * 2 + 2.2, 2.2, segLen, [.42, .45, .5], sp, rYaw);
      if (alt && !isOverRoad(rx, ry, rz, seg)) box(rx, (ry - 6.5) * .5, rz, 2.2, ry + 6.5, 2.2, [.36, .39, .44], 0, rYaw);
    }

    box(rx, ry - .25, rz, rw * 2, .5, segLen, alt ? [.16, .18, .23] : [.19, .21, .27], sp, rYaw);
  }
  if (showRightEdge) pbox(rx, ry + .03, rz, -rw + .85, 0, 0, .32, .08, segLen, [.96, .78, .12], sp, rYaw, 0, .15);
  if (showLeftEdge) pbox(rx, ry + .03, rz, rw - .85, 0, 0, .32, .08, segLen, [.95, .96, .98], sp, rYaw, 0, .15);
  if (alt && wScale > 0.78 && hasDeck) {
    pbox(rx, ry + .03, rz, -3.1 * wScale, 0, 0, .32, .08, segLen * .7, [.95, .96, .98], sp, rYaw, 0, .15);
    pbox(rx, ry + .03, rz, 3.1 * wScale, 0, 0, .32, .08, segLen * .7, [.95, .96, .98], sp, rYaw, 0, .15);
  }
  const bCol = env === 'bridge' ? [.62, .66, .72] : [.55, .58, .64];
  if (hasOuterWall) {
    pbox(rx, ry + .45, rz, rw + .55, 0, 0, 1.1, 1.2, segLen, bCol, sp, rYaw);
    if (alt) pbox(rx, ry + 1.1, rz, rw + .55, 0, 0, .3, .2, segLen * .6, [.98, .65, .1], sp, rYaw, 0, .6);
  }
  if (hasInnerWall) {
    pbox(rx, ry + .45, rz, -rw - .55, 0, 0, 1.1, 1.2, segLen, bCol, sp, rYaw);
    if (alt) pbox(rx, ry + 1.1, rz, -rw - .55, 0, 0, .3, .2, segLen * .6, [.98, .65, .1], sp, rYaw, 0, .6);
  }
  if (showChev && alt && hasDeck) pbox(rx, ry + .05, rz, 0, 0, 0, 2.4, .08, segLen * .65, [.22, .92, .58], sp, rYaw, 0, .55);
}

function drawCrossRoad(cx, deckY, rz, opW, carX, isUnderpass, yaw = 0, gapCenterX = null, gapHalfW = 24.0) {
  if (!isUnderpass) {
    for (const pxOff of [-360, -260, -180, -110, -52, -16.5, 16.5, 52, 110, 180, 260, 360]) {
      if (gapCenterX !== null && Math.abs(pxOff - gapCenterX) < gapHalfW + 8) continue;
      pbox(cx, deckY - 9.0, rz, pxOff, 0, 0, 2.4, 19, 3.6, [.45, .49, .56], 0, yaw);
    }
    box(cx, deckY - 1.25, rz, opW, 1.6, 19.5, [.35, .38, .44], 0, yaw);
  } else {
    box(cx, deckY - .85, rz, opW, .8, 20.5, [.3, .33, .38], 0, yaw);
    for (const sx of [-16.5, 16.5]) for (const sz of [-9.5, 9.5]) pbox(cx, deckY + 9.2, rz, sx, 0, sz, 2.6, 19, 2.4, [.45, .49, .56], 0, yaw);
  }
  box(cx, deckY - .25, rz, opW, .5, RH * 2, [.17, .19, .25], 0, yaw);
  pbox(cx, deckY + .03, rz, 0, 0, RH - .85, opW, .08, .32, [.96, .78, .12], 0, yaw, 0, .15);
  for (let sx = -450; sx <= 450; sx += 16) {
    pbox(cx, deckY + .03, rz, sx, 0, -3.1, 7, .08, .3, [.95, .96, .98], 0, yaw, 0, .15);
    pbox(cx, deckY + .03, rz, sx, 0, 3.1, 7, .08, .3, [.95, .96, .98], 0, yaw, 0, .15);
  }
  pbox(cx, deckY + .45, rz, 0, 0, RH + .55, opW, 1.2, .6, [.62, .66, .72], 0, yaw);

  if (gapCenterX === null) {
    pbox(cx, deckY + .03, rz, 0, 0, -RH + .85, opW, .08, .32, [.96, .78, .12], 0, yaw, 0, .15);
    pbox(cx, deckY + .45, rz, 0, 0, -RH - .55, opW, 1.2, .6, [.62, .66, .72], 0, yaw);
  } else {
    const halfOp = opW * 0.5;
    const gMin = gapCenterX - gapHalfW, gMax = gapCenterX + gapHalfW;
    const wLeft = gMin - (-halfOp), wRight = halfOp - gMax;
    if (wLeft > 2) {
      const cL = (-halfOp + gMin) * 0.5;
      pbox(cx, deckY + .03, rz, cL, 0, -RH + .85, wLeft, .08, .32, [.96, .78, .12], 0, yaw, 0, .15);
      pbox(cx, deckY + .45, rz, cL, 0, -RH - .55, wLeft, 1.2, .6, [.62, .66, .72], 0, yaw);
    }
    if (wRight > 2) {
      const cR = (gMax + halfOp) * 0.5;
      pbox(cx, deckY + .03, rz, cR, 0, -RH + .85, wRight, .08, .32, [.96, .78, .12], 0, yaw, 0, .15);
      pbox(cx, deckY + .45, rz, cR, 0, -RH - .55, wRight, 1.2, .6, [.62, .66, .72], 0, yaw);
    }
  }

  for (const off of [-280, -140, 0, 140, 280]) {
    const x1 = ((carX + off + 420) % 840) - 420, x2 = ((-carX + off + 420) % 840) - 420;
    pbox(cx, deckY + .8, rz, x1, 0, -5.2, 5.6, 1.6, 2.4, [.95, .75, .1], 0, yaw);
    pbox(cx, deckY + .8, rz, x2, 0, 5.2, 11.5, 2.6, 2.8, [.85, .18, .18], 0, yaw);
  }
}

function drawSceneryProp(cx, cy, rz, yw, env, tod, alt, scale = 1) {
  if (scale <= 0.05) return;
  if (env === 'bridge') {
    pbox(cx, cy + 9 * scale, rz, -RH - 1.5, 0, 0, 1.4, 20 * scale, 1.4, [.88, .22, .24], 0, yw);
    pbox(cx, cy + 9 * scale, rz, RH + 1.5, 0, 0, 1.4, 20 * scale, 1.4, [.88, .22, .24], 0, yw);
    if (alt) box(cx, cy + 18.5 * scale, rz, RH * 2 + 4.2, 1.1, 1.2, [.88, .22, .24], 0, yw);
  } else if (env === 'tunnel') {
    pbox(cx, cy + 5.5 * scale, rz, -RH - 1, 0, 0, 1.5, 11 * scale, 2.4, [.16, .2, .28], 0, yw);
    pbox(cx, cy + 5.5 * scale, rz, RH + 1, 0, 0, 1.5, 11 * scale, 2.4, [.16, .2, .28], 0, yw);
    box(cx, cy + 11 * scale, rz, RH * 2 + 3.5, 1.4, 2.4, [.14, .18, .26], 0, yw);
    box(cx, cy + 10.1 * scale, rz, 4, .3, 1.5, [1, .85, .35], 0, yw, 0, .85 * scale);
  } else if (env === 'city') {
    const hL = (alt ? 26 : 18) * scale, hR = (alt ? 20 : 30) * scale;
    box(cx - RH - 18, hL * .5 - 6.5, rz, 11, hL, 11, [.14, .18, .28]);
    box(cx + RH + 18, hR * .5 - 6.5, rz, 11, hR, 11, [.16, .2, .32]);
    box(cx - RH - 12.4, hL * .45 - 4, rz, .3, hL * .6, 7, [.98, .85, .35], 0, 0, 0, tod > .3 ? .85 : .25);
    box(cx + RH + 12.4, hR * .45 - 4, rz, .3, hR * .6, 7, [.35, .85, .98], 0, 0, 0, tod > .3 ? .85 : .25);
  } else {
    for (const s of [-1, 1]) {
      pbox(cx, cy + 4.8 * scale, rz, s * (RH + 1.2), 0, 0, .35, 9.6 * scale, .35, [.55, .6, .68], 0, yw);
      pbox(cx, cy + 9.5 * scale, rz, s * (RH - .4), 0, 0, 3.2, .25, .35, [.55, .6, .68], 0, yw);
      pbox(cx, cy + 9.3 * scale, rz, s * (RH - 1.6), 0, 0, .9, .2, .5, [1, .92, .65], 0, yw, 0, tod > .35 ? .95 : .2);
      box(cx + s * (RH + 14), -4.2, rz, 1.4, 4.6 * scale, 1.4, [.42, .26, .16]);
      box(cx + s * (RH + 14), -.5 - (1 - scale) * 3, rz, 4.8 * scale, 3.8 * scale, 4.8 * scale, [.14, .52, .26]);
    }
  }
}

const envSky = (env, tod) => {
  const day = lerp3([.38, .68, .96], [.92, .45, .25], Math.min(1, tod * 2));
  const night = lerp3([.92, .45, .25], [.05, .08, .16], Math.max(0, (tod - .5) * 2));
  let s = tod < .5 ? day : night;
  if (env === 'city') s = lerp3(s, [.08, .1, .22], 0.45);
  if (env === 'bridge') s = lerp3(s, [.25, .62, .92], 0.3);
  return s;
};
const envGround = (env, tod) => {
  const d = env === 'bridge' ? [.05, .32, .58] : (env === 'city' ? [.14, .16, .2] : [.16, .38, .22]);
  const n = env === 'bridge' ? [.03, .16, .32] : [.07, .11, .14];
  return lerp3(d, n, tod);
};

let smoothHillRise = 0;

function renderScene() {
  const rt = st ? ROUTES[st.route] : ROUTES[0];
  const prt = st ? ROUTES[st.prevRoute] : ROUTES[0];
  const tBlend = st ? st.sceneryBlend : 1;
  const activeEnv = tBlend > 0.5 ? rt.env : prt.env;
  const prtFog = prt.env === 'tunnel' ? .000014 : .0000026;
  const rtFog = rt.env === 'tunnel' ? .000014 : .0000026;
  const blendedFog = prtFog + (rtFog - prtFog) * tBlend;
  const tod = st ? st.tod : 0;
  const camLat = st ? st.lat : 0;
  const camY = st ? st.y : 0;

  const sky = lerp3(envSky(prt.env, tod), envSky(rt.env, tod), tBlend);
  gl.clearColor(sky[0], sky[1], sky[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  const p0 = st ? sampleSeg(st.seg, st.segS) : { x: 0, y: 0, z: 0, theta: 0 };
  const velAngle = st ? Math.atan2(st.vlat, Math.max(15, st.speed * 0.54)) : 0;
  const carHeading = p0.theta + velAngle + (st ? st.steer * 0.18 : 0);
  const leftX = Math.cos(p0.theta), leftZ = -Math.sin(p0.theta);

  const carWX = p0.x + leftX * camLat;
  const carWZ = p0.z + leftZ * camLat;

  const camYaw = st ? st.camTheta : p0.theta;
  const cFwdX = Math.sin(camYaw), cFwdZ = Math.cos(camYaw);

  const pAhead = st ? advanceAlongGraph(st.seg, st.segS, camLat, 26) : null;
  const rawHillRise = pAhead ? (sampleSeg(pAhead.seg, pAhead.segS).y - p0.y) : 0;
  smoothHillRise += (rawHillRise - smoothHillRise) * 0.12;
  const hillRise = smoothHillRise;

  const proj = persp(62 * Math.PI / 180, cv.width / Math.max(1, cv.height), .5, 1300);
  const eyeH = (camIdx ? 10 : 5.5) - hillRise * .18, eyeD = camIdx ? 16.2 : 12.2;

  const eye = [carWX - cFwdX * eyeD, camY + Math.max(3.6, eyeH), carWZ - cFwdZ * eyeD];
  const tgt = [carWX + cFwdX * 38, camY + 1.8 + hillRise * .65, carWZ + cFwdZ * 38];
  const view = lookAt(eye, tgt, [0, 1, 0]);

  gl.uniformMatrix4fv(uP, false, proj); gl.uniformMatrix4fv(uV, false, view);
  gl.uniform3fv(uL, [.45, .85, -.3]); gl.uniform3fv(uF, sky);
  gl.uniform3fv(uCam, eye);
  gl.uniform1f(uFD, blendedFog);

  box(carWX, -6.5, carWZ, 2800, 1, 2800, lerp3(envGround(prt.env, tod), envGround(rt.env, tod), tBlend));

  // Render all connected segments in the open-world road graph within draw distance
  for (const seg of roadSegments) {
    const segEnv = ROUTES[seg.routeIdx].env;
    const isCurrentOrPrev = !st || seg.routeIdx === st.route || seg.routeIdx === st.prevRoute;
    const segLen = SEG_STEP * 1.48;

    for (let i = 0; i < seg.pts.length - 1; i++) {
      const pt = seg.pts[i];
      const dx = pt.x - carWX, dz = pt.z - carWZ;
      if (dx * dx + dz * dz > 720 * 720) continue;

      const ws = i * SEG_STEP;
      const alt = i % 2 === 0;
      const sp = -segSlope(seg, ws);

      // Open the outer guardrail where an exit branch splits off this segment
      let hasLeftExit = false, hasRightExit = false;
      for (const br of seg.branches) {
        if (ws >= br.startDist - 105 && ws <= br.startDist + 175) {
          if (br.dir > 0) hasLeftExit = true;
          else hasRightExit = true;
        }
      }

        if (seg.kind === 'ramp') {
        const d = seg.exitDir;
        const nearStart = ws < 24;
        const nearEnd = ws > seg.len - 24;
        const leftB = d > 0 ? !nearEnd : !nearStart;
        const rightB = d < 0 ? !nearEnd : !nearStart;
        drawSmoothRampSegment(pt.x, pt.y, pt.z, sp, pt.theta, segLen, alt, segEnv, rightB, leftB, i % 3 === 0, 1, leftB, rightB, true, !nearEnd, seg);
      } else {
        drawHighwaySlice(pt.x, pt.y, pt.z, sp, pt.theta, segLen, alt, segEnv, hasLeftExit, hasRightExit, false, seg);


        // Draw tapering exit apron right before each branch on this highway
        for (const br of seg.branches) {
          if (ws >= br.startDist - 100 && ws <= br.startDist) {
            const p = (ws - (br.startDist - 100)) / 100;
            const spP = p * p * (3 - 2 * p);
            const lX = Math.cos(pt.theta), lZ = -Math.sin(pt.theta);
            const innerEdge = br.dir * (RH * (0.55 + 0.45 * spP));
            const outerEdge = br.dir * (RH + spP * (RH * 2.0));
            const lat = (innerEdge + outerEdge) * 0.5;
            const wScale = Math.abs(outerEdge - innerEdge) / (RH * 2);
            const hasOuterBarrier = p > 0.18;
            drawSmoothRampSegment(pt.x + lX * lat, pt.y, pt.z + lZ * lat, sp, pt.theta, segLen, alt, ROUTES[br.seg.routeIdx].env, br.dir < 0 && hasOuterBarrier, br.dir > 0 && hasOuterBarrier, i % 3 === 0, wScale, br.dir > 0, br.dir < 0, true, true);
          }
        }
      }

            if (i % 8 === 0 && seg.kind === 'highway') {
        const lX = Math.cos(pt.theta), lZ = -Math.sin(pt.theta);
        const treeLeftClear = !isNearAnyRoad(pt.x + lX * (RH + 14), pt.z + lZ * (RH + 14), RH + 5);
        const treeRightClear = !isNearAnyRoad(pt.x - lX * (RH + 14), pt.z - lZ * (RH + 14), RH + 5);
        if (treeLeftClear && treeRightClear && !isOverRoad(pt.x, pt.y + 8, pt.z, seg)) {
                   drawSceneryProp(pt.x, pt.y, pt.z, pt.theta, segEnv, tod, alt, 1.0);
        }
      }

    }

    // Draw overhead highway exit gantries before each branch
    for (const br of seg.branches) {
      const signS = Math.max(10, br.startDist - 110);
      const pSign = sampleSeg(seg, signS);
      if (Math.hypot(pSign.x - carWX, pSign.z - carWZ) < 700) {
        const nr = ROUTES[br.seg.routeIdx];
        const sLftX = Math.cos(pSign.theta), sLftZ = -Math.sin(pSign.theta);
        const sFwdX = Math.sin(pSign.theta), sFwdZ = Math.cos(pSign.theta);
        const bx = pSign.x + sLftX * (br.dir * 4.8) - sFwdX * 0.35, bz = pSign.z + sLftZ * (br.dir * 4.8) - sFwdZ * 0.35;
        box(pSign.x - sLftX * (RH + 1.2), pSign.y + 5.5, pSign.z - sLftZ * (RH + 1.2), .8, 11.5, .8, [.62, .66, .72], 0, pSign.theta);
        box(pSign.x + sLftX * (RH + 1.2), pSign.y + 5.5, pSign.z + sLftZ * (RH + 1.2), .8, 11.5, .8, [.62, .66, .72], 0, pSign.theta);
        box(pSign.x, pSign.y + 10.6, pSign.z, RH * 2 + 3.2, .6, .6, [.62, .66, .72], 0, pSign.theta);
        box(bx, pSign.y + 9.6, bz, 8.8, 3.4, .45, nr.signCol, 0, pSign.theta, 0, .25);
        box(bx, pSign.y + 11.2, bz, 9, .22, .5, [.98, .98, 1], 0, pSign.theta, 0, .4);
        box(bx, pSign.y + 8, bz, 9, .22, .5, [.98, .98, 1], 0, pSign.theta, 0, .4);
      }
    }
  }

  if (st) {
    for (const pad of st.pads) {
      const p = sampleSeg(pad.seg, pad.segS), lX = Math.cos(p.theta), lZ = -Math.sin(p.theta);
      box(p.x + lX * pad.lat, p.y + .12, p.z + lZ * pad.lat, 3.4, .2, 5.5, [.05, .92, .82], -segSlope(pad.seg, pad.segS), p.theta, 0, .65);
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



    for (const t of st.traffic) {
      const p = sampleSeg(t.seg, t.segS), lX = Math.cos(p.theta), lZ = -Math.sin(p.theta);
      const tx = p.x + lX * t.lat, tz = p.z + lZ * t.lat, cy = p.y, tp = -segSlope(t.seg, t.segS) * 1.4, yw = p.theta;
      if (t.kind === 'school_bus') drawBus(tx, cy, tz, t.w, t.len, tp, yw, false);
      else {
        pbox(tx, cy + t.h * .5, tz, 0, 0, 0, t.w, t.h, t.len, t.col, tp, yw);
        if (t.kind === 'ramp') pbox(tx, cy + t.h * .5, tz, 0, -t.h * .25, -t.len * .35, t.w * .92, .8, t.len * .45, [.98, .88, .1], tp - .25, yw, 0, .25);
        else pbox(tx, cy + t.h * .5, tz, 0, t.h * .5 + .35, t.len * .1, t.w * .82, .7, t.len * .45, t.top, tp, yw);
        pbox(tx, cy + t.h * .5, tz, -t.w * .35, -t.h * .5 + .85, -t.len * .51, .55, .35, .2, [1, .12, .12], tp, yw, 0, .85);
        pbox(tx, cy + t.h * .5, tz, t.w * .35, -t.h * .5 + .85, -t.len * .51, .55, .35, .2, [1, .12, .12], tp, yw, 0, .85);
      }
    }

    for (const pt of st.parts) box(pt.wx, pt.y + .3, pt.wz, .75, .75, .75, pt.col);

    const px = carWX, py = st.y + .82, pz = carWZ, yw = carHeading, pt = st.pitch, rl = st.roll;
    pbox(px, py, pz, 0, 0, 0, 1.45, .72, 4.7, [.92, .15, .18], pt, yw, rl);
    pbox(px, py, pz, 0, -.05, -.2, 2.35, .58, 2.4, [.82, .12, .15], pt, yw, rl);
    pbox(px, py, pz, 0, .36, .8, .85, .25, 2.2, [.98, .98, 1], pt, yw, rl);
    pbox(px, py, pz, 0, .62, -.3, .75, .6, 1.2, [.96, .96, .98], pt, yw, rl);
    pbox(px, py, pz, 0, .74, .15, .5, .45, .5, [.98, .82, .12], pt, yw, rl);
    pbox(px, py, pz, 0, -.22, 2.3, 2.75, .2, .75, [.12, .18, .32], pt, yw, rl);
    pbox(px, py, pz, 0, .78, -2.15, 2.55, .24, .65, [.12, .18, .32], pt, yw, rl);
    pbox(px, py, pz, 0, .28, -2.15, 1.8, .75, .18, [.85, .14, .18], pt, yw, rl);
    pbox(px, py, pz, -1.25, -.15, 1.45, .55, .95, .95, [.09, .09, .11], pt, yw, rl);
    pbox(px, py, pz, 1.25, -.15, 1.45, .55, .95, .95, [.09, .09, .11], pt, yw, rl);
    pbox(px, py, pz, -1.32, -.12, -1.55, .68, 1.05, 1.05, [.09, .09, .11], pt, yw, rl);
    pbox(px, py, pz, 1.32, -.12, -1.55, .68, 1.05, 1.05, [.09, .09, .11], pt, yw, rl);
    pbox(px, py, pz, 0, -.05, -2.45, st.boost > 0 ? .75 : .35, st.boost > 0 ? .55 : .25, st.boost > 0 ? 1.4 + Math.random() * .8 : .25, st.boost > 0 ? [.05, .95, .88] : [1, .1, .1], pt, yw, rl, .95);
  }
}
