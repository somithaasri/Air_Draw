// ── CONFIG ────────────────────────────────────────────────────────────
const COLORS = [
  '#00e5ff','#ff4081','#76ff03','#448aff',
  '#ff1744','#ffab00','#e040fb','#ffffff'
];
 
const GESTURE_INFO = {
  draw:  { emoji: '☝️',  name: 'DRAWING' },
  erase: { emoji: '✋',  name: 'ERASING' },
  move:  { emoji: '🤏',  name: 'MOVE'    },
  idle:  { emoji: '✊',  name: 'IDLE'    },
};
 
const CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],
  [0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20],
  [0,17]
];
 
// ── STATE ─────────────────────────────────────────────────────────────
let activeColor    = COLORS[0];
let thickness      = 6;
let glowAmount     = 60;
let gesture        = 'idle';
let pendingGesture = 'idle';
let gestureTimer   = null;
 
let isDrawing = false;
let lastX = null, lastY = null;
let posBuffer = [];
let undoStack = [];
const MAX_UNDO = 20;
 
// ── MOVE STATE ────────────────────────────────────────────────────────
let moveStartX   = null;  // wrist X when move gesture first detected
let moveStartY   = null;  // wrist Y when move gesture first detected
let moveSnapshot = null;  // pixel snapshot of canvas at move start
 
// ── ELEMENTS ──────────────────────────────────────────────────────────
const video    = document.getElementById('video');
const canvas   = document.getElementById('canvas');
const ctx      = canvas.getContext('2d');
const skCanvas = document.getElementById('skeleton-canvas');
const skCtx    = skCanvas.getContext('2d');
const statusOv = document.getElementById('status-overlay');
const statusTx = document.getElementById('status-text');
 
// ── BUILD SWATCHES ────────────────────────────────────────────────────
const swatchGrid = document.getElementById('swatchGrid');
COLORS.forEach((c, i) => {
  const s = document.createElement('div');
  s.className = 'swatch' + (i === 0 ? ' active' : '');
  s.style.background = c;
  s.addEventListener('click', () => {
    document.querySelectorAll('.swatch').forEach(x => x.classList.remove('active'));
    s.classList.add('active');
    activeColor = c;
    updateBrushPreview();
  });
  swatchGrid.appendChild(s);
});
 
// ── SLIDERS ───────────────────────────────────────────────────────────
const thickSlider = document.getElementById('thickSlider');
const thickVal    = document.getElementById('thickVal');
const glowSlider  = document.getElementById('glowSlider');
const glowVal     = document.getElementById('glowVal');
 
thickSlider.addEventListener('input', () => {
  thickness = +thickSlider.value;
  thickVal.textContent = thickness + 'px';
  updateBrushPreview();
});
 
glowSlider.addEventListener('input', () => {
  glowAmount = +glowSlider.value;
  glowVal.textContent = glowAmount + '%';
});
 
function updateBrushPreview() {
  const bc = document.getElementById('brushCircle');
  const sz = Math.min(Math.max(thickness, 2), 30);
  bc.style.width      = sz + 'px';
  bc.style.height     = sz + 'px';
  bc.style.background = activeColor;
  bc.style.boxShadow  = `0 0 ${sz}px ${activeColor}`;
}
updateBrushPreview();
 
// ── ACTION BUTTONS ────────────────────────────────────────────────────
document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('clearBtn').addEventListener('click', clearCanvas);
document.getElementById('saveBtn').addEventListener('click', saveCanvas);
 
function pushUndo() {
  undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
}
 
function undo() {
  if (!undoStack.length) return;
  ctx.putImageData(undoStack.pop(), 0, 0);
}
 
function clearCanvas() {
  pushUndo();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}
 
function saveCanvas() {
  const tmp = document.createElement('canvas');
  tmp.width  = canvas.width;
  tmp.height = canvas.height;
  const tc = tmp.getContext('2d');
  tc.fillStyle = '#111';
  tc.fillRect(0, 0, tmp.width, tmp.height);
  tc.drawImage(canvas, 0, 0);
  const a = document.createElement('a');
  a.download = 'airdraw.png';
  a.href = tmp.toDataURL('image/png');
  a.click();
}
 
// ── RESIZE ────────────────────────────────────────────────────────────
function resize() {
  const img       = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width    = window.innerWidth;
  canvas.height   = window.innerHeight;
  skCanvas.width  = window.innerWidth;
  skCanvas.height = window.innerHeight;
  ctx.putImageData(img, 0, 0);
}
window.addEventListener('resize', resize);
 
// ── GESTURE UI ────────────────────────────────────────────────────────
function setGestureUI(g) {
  const info = GESTURE_INFO[g] || GESTURE_INFO.idle;
  document.getElementById('gesture-emoji').textContent = info.emoji;
  document.getElementById('gesture-name').textContent  = info.name;
  const badge = document.getElementById('gesture-badge');
  badge.style.borderColor = g === 'draw' ? activeColor : 'rgba(255,255,255,0.1)';
  badge.style.boxShadow   = g === 'draw' ? `0 0 16px ${activeColor}55` : 'none';
}
 
// ── GESTURE DETECTION (your original logic, unchanged) ────────────────
function detectGesture(lm) {
  const TIPS = [8, 12, 16, 20];
  const PIPS = [6, 10, 14, 18];
  const ext  = TIPS.map((t, i) => lm[t].y < lm[PIPS[i]].y - 0.02);
 
  const dx = (lm[4].x - lm[8].x) * canvas.width;
  const dy = (lm[4].y - lm[8].y) * canvas.height;
  const pinchDist = Math.hypot(dx, dy);
 
  let g;
  if (pinchDist < 40)                                g = 'move';
  else if (ext.every(Boolean))                       g = 'erase';
  else if (ext[0] && !ext[1] && !ext[2] && !ext[3]) g = 'draw';
  else                                               g = 'idle';
 
  if (g !== pendingGesture) {
    pendingGesture = g;
    clearTimeout(gestureTimer);
    gestureTimer = setTimeout(() => {
      if (gesture !== pendingGesture) {
        if (gesture === 'draw') endStroke();
        if (gesture === 'move' && pendingGesture !== 'move') endMove();
        gesture = pendingGesture;
        setGestureUI(gesture);
        if (gesture !== 'draw') {
          isDrawing = false;
          lastX = null;
          lastY = null;
        }
      }
    }, 300);
  }
}
 
// ── SMOOTH POSITION ───────────────────────────────────────────────────
function smoothPos(x, y) {
  posBuffer.push([x, y]);
  if (posBuffer.length > 5) posBuffer.shift();
  let sx = 0, sy = 0;
  posBuffer.forEach(([px, py]) => { sx += px; sy += py; });
  return [sx / posBuffer.length, sy / posBuffer.length];
}
 
// ── DRAWING ───────────────────────────────────────────────────────────
function drawPoint(x, y) {
  if (!isDrawing) {
    pushUndo();
    isDrawing = true;
    lastX = x;
    lastY = y;
    return;
  }
  const [sx, sy] = smoothPos(x, y);
  ctx.beginPath();
  ctx.moveTo(lastX, lastY);
  const mx = (lastX + sx) / 2;
  const my = (lastY + sy) / 2;
  ctx.quadraticCurveTo(lastX, lastY, mx, my);
  ctx.strokeStyle = activeColor;
  ctx.lineWidth   = thickness;
  ctx.lineCap     = 'round';
  ctx.lineJoin    = 'round';
  ctx.shadowBlur  = (glowAmount / 100) * 60;
  ctx.shadowColor = activeColor;
  ctx.stroke();
  ctx.shadowBlur  = 0;
  lastX = sx;
  lastY = sy;
}
 
function endStroke() {
  isDrawing = false;
  lastX     = null;
  lastY     = null;
  posBuffer = [];
}
 
// ── ERASING ───────────────────────────────────────────────────────────
function eraseAt(x, y) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(x, y, 40, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,1)';
  ctx.fill();
  ctx.restore();
}
 
// ── MOVE ──────────────────────────────────────────────────────────────
 
// Called on the FIRST frame the move gesture is detected.
// Records where the wrist is and takes a pixel snapshot of the canvas.
function startMove(x, y) {
  pushUndo();
  moveSnapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
  moveStartX   = x;
  moveStartY   = y;
}
 
// Called on EVERY subsequent frame while move gesture is held.
// Clears the canvas and redraws the snapshot shifted by (dx, dy).
function doMove(x, y) {
  if (!moveSnapshot || moveStartX === null) return;
 
  const dx = x - moveStartX;
  const dy = y - moveStartY;
 
  // Clear the drawing canvas completely
  ctx.clearRect(0, 0, canvas.width, canvas.height);
 
  // Put the saved snapshot onto a temp canvas so we can drawImage it
  const tmp = document.createElement('canvas');
  tmp.width  = canvas.width;
  tmp.height = canvas.height;
  tmp.getContext('2d').putImageData(moveSnapshot, 0, 0);
 
  // Draw it shifted by the hand movement delta
  ctx.save();
  ctx.translate(dx, dy);
  ctx.drawImage(tmp, 0, 0);
  ctx.restore();
}
 
// Called when move gesture ends (switches to another gesture or hand leaves).
// Resets all move state variables.
function endMove() {
  moveSnapshot = null;
  moveStartX   = null;
  moveStartY   = null;
}
 
// ── SKELETON ──────────────────────────────────────────────────────────
function drawSkeleton(lm) {
  const W = skCanvas.width;
  const H = skCanvas.height;
 
  // Clear every frame — skeleton never accumulates
  skCtx.clearRect(0, 0, W, H);
 
  skCtx.save();
  skCtx.strokeStyle = 'rgba(255,255,255,0.6)';
  skCtx.lineWidth   = 1.5;
  CONNECTIONS.forEach(([a, b]) => {
    skCtx.beginPath();
    skCtx.moveTo(lm[a].x * W, lm[a].y * H);
    skCtx.lineTo(lm[b].x * W, lm[b].y * H);
    skCtx.stroke();
  });
 
  skCtx.fillStyle = 'rgba(255,255,255,0.9)';
  lm.forEach(p => {
    skCtx.beginPath();
    skCtx.arc(p.x * W, p.y * H, 4, 0, Math.PI * 2);
    skCtx.fill();
  });
 
  skCtx.restore();
}
 
// ── MEDIAPIPE RESULTS ─────────────────────────────────────────────────
function onResults(results) {
  // Always clear skeleton at start of each frame
  skCtx.clearRect(0, 0, skCanvas.width, skCanvas.height);
 
  if (!results.multiHandLandmarks || !results.multiHandLandmarks.length) {
    if (gesture === 'draw') endStroke();
    if (gesture === 'move') endMove();
    gesture        = 'idle';
    pendingGesture = 'idle';
    setGestureUI('idle');
    return;
  }
 
  // Only track the first hand
  const lm  = results.multiHandLandmarks[0];
  const W   = canvas.width;
  const H   = canvas.height;
 
  // Mirror X coordinates to match CSS-mirrored video feed
  const mlm = lm.map(p => ({ x: 1 - p.x, y: p.y, z: p.z }));
 
  detectGesture(mlm);
 
  const tipX   = mlm[8].x * W;   // index fingertip  → used for drawing
  const tipY   = mlm[8].y * H;
  const palmX  = mlm[9].x * W;   // palm center       → used for erasing
  const palmY  = mlm[9].y * H;
  const wristX = mlm[0].x * W;   // wrist             → used for moving (most stable)
  const wristY = mlm[0].y * H;
 
  if (gesture === 'draw') {
    drawPoint(tipX, tipY);
 
  } else if (gesture === 'erase') {
    eraseAt(palmX, palmY);
 
  } else if (gesture === 'move') {
    if (moveStartX === null) {
      // Very first frame of move — snapshot and record start position
      startMove(wristX, wristY);
    } else {
      // Every frame after — shift the entire drawing
      doMove(wristX, wristY);
    }
 
  } else {
    if (isDrawing) endStroke();
  }
 
  drawSkeleton(mlm);
}
 
// ── START APP ─────────────────────────────────────────────────────────
function startApp() {
  canvas.width    = window.innerWidth;
  canvas.height   = window.innerHeight;
  skCanvas.width  = window.innerWidth;
  skCanvas.height = window.innerHeight;
 
  const hands = new Hands({
    locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}`
  });
 
  hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.6,
  });
 
  hands.onResults(onResults);
 
  const camera = new Camera(video, {
    onFrame: async () => { await hands.send({ image: video }); },
    width: 1280,
    height: 720,
  });
 
  camera.start()
    .then(() => {
      statusTx.textContent = 'Calibrating…';
      setTimeout(() => { statusOv.style.display = 'none'; }, 1200);
    })
    .catch(err => {
      statusTx.textContent = 'Camera error: ' + err.message;
    });
}
 
// ── ONBOARDING BUTTON ─────────────────────────────────────────────────
document.getElementById('startBtn').addEventListener('click', () => {
  document.getElementById('onboarding').style.display = 'none';
  document.getElementById('app').style.display = 'block';
  statusOv.style.display = 'flex';
  startApp();
});