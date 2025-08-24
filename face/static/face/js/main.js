// main.js
// Runs in the browser. Uses MediaPipe FaceMesh via CDN (loaded in template).

const videoElement = document.getElementById('video');
const canvasElement = document.getElementById('output');
const canvasCtx = canvasElement.getContext('2d');

let mirror = document.getElementById('mirror');
let isMirrored = mirror.checked;

mirror.addEventListener('change', () => {
  isMirrored = mirror.checked;
});

// accessory selection
let selectedAccessory = 'glasses';
document.querySelectorAll('.acc-btn').forEach(btn=>{
  btn.addEventListener('click', (e)=>{
    document.querySelectorAll('.acc-btn').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    selectedAccessory = btn.dataset.acc;
  });
});

// helper lerp for smoothing
function lerp(a,b,t){ return a + (b-a)*t; }

// Resize canvas to match video proportions
function fitCanvasToVideo() {
  const ratio = videoElement.videoWidth / videoElement.videoHeight;
  const w = canvasElement.clientWidth;
  const h = Math.round(w / ratio);
  canvasElement.width = w;
  canvasElement.height = canvasElement.clientHeight; // fill container height for consistent display
}

// Accessory SVG templates (simple stylized shapes)
// We will draw them on canvas using paths.
function drawGlasses(ctx, cx, cy, w, h, angle, alpha=1.0){
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  // left lens
  ctx.beginPath();
  ctx.ellipse(-w*0.28, 0, w*0.28, h*0.45, 0, 0, Math.PI*2);
  ctx.fillStyle = '#000000AA';
  ctx.fill();
  ctx.lineWidth = Math.max(2, w*0.02);
  ctx.strokeStyle = '#ffffff55';
  ctx.stroke();

  // right lens
  ctx.beginPath();
  ctx.ellipse(w*0.28, 0, w*0.28, h*0.45, 0, 0, Math.PI*2);
  ctx.fillStyle = '#000000AA';
  ctx.fill();
  ctx.stroke();

  // bridge
  ctx.beginPath();
  ctx.moveTo(-w*0.02, -h*0.05);
  ctx.lineTo(w*0.02, -h*0.05);
  ctx.lineWidth = Math.max(3, w*0.03);
  ctx.strokeStyle = '#222';
  ctx.stroke();

  // rims
  ctx.beginPath();
  ctx.ellipse(-w*0.28, 0, w*0.32, h*0.5, 0, 0, Math.PI*2);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(2, w*0.03);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(w*0.28, 0, w*0.32, h*0.5, 0, 0, Math.PI*2);
  ctx.stroke();

  ctx.restore();
}

function drawHat(ctx, cx, cy, w, h, angle, alpha=1.0){
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // brim
  ctx.beginPath();
  ctx.ellipse(0, h*0.15, w*0.8, h*0.35, 0, 0, Math.PI*2);
  ctx.fillStyle = '#2b2b2b';
  ctx.fill();

  // crown
  ctx.beginPath();
  ctx.moveTo(-w*0.35, h*0.05);
  ctx.quadraticCurveTo(0, -h*0.9, w*0.35, h*0.05);
  ctx.lineTo(w*0.35, h*0.5);
  ctx.quadraticCurveTo(0, h*0.75, -w*0.35, h*0.5);
  ctx.closePath();
  ctx.fillStyle = '#333';
  ctx.fill();

  // band
  ctx.beginPath();
  ctx.rect(-w*0.35, h*0.05, w*0.7, h*0.12);
  ctx.fillStyle = '#7c5cff';
  ctx.fill();

  ctx.restore();
}

function drawEarring(ctx, x, y, size, alpha=1.0){
  ctx.save();
  ctx.globalAlpha = alpha;
  // simple jewel + hook
  ctx.beginPath();
  ctx.moveTo(x, y - size*0.5);
  ctx.lineTo(x, y - size*1.2);
  ctx.lineWidth = Math.max(2, size*0.08);
  ctx.strokeStyle = '#ccc';
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(x, y, size*0.6, size*0.8, 0, 0, Math.PI*2);
  ctx.fillStyle = '#ffd166';
  ctx.fill();
  ctx.lineWidth = Math.max(1, size*0.05);
  ctx.strokeStyle = '#ffa500';
  ctx.stroke();
  ctx.restore();
}

// Keep smooth state for interpolation
let smooth = {
  leftEye: {x:0,y:0},
  rightEye: {x:0,y:0},
  midForehead: {x:0,y:0},
  leftEar: {x:0,y:0},
  rightEar: {x:0,y:0},
  initialized:false
};

// compute rotation between two points
function computeAngle(p1,p2){
  return Math.atan2(p2.y - p1.y, p2.x - p1.x);
}

// main results handler from MediaPipe
function onResults(results) {
  if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
    // clear canvas
    canvasCtx.clearRect(0,0,canvasElement.width, canvasElement.height);
    return;
  }

  // use first face
  const landmarks = results.multiFaceLandmarks[0];

  // landmark indices from MediaPipe face mesh:
  // left eye outer ~ 33, left eye inner ~ 133
  // right eye inner ~ 362, right eye outer ~ 263
  // forehead approximation by averaging between 10 and 151 and 197 maybe - we'll use 10 (forehead top)
  // left ear ~ 234? right ear ~ 454? But landmarks vary; we'll approximate using indexes common to FaceMesh.

  const idx = {
    leftEyeOuter: 33,
    leftEyeInner: 133,
    rightEyeInner: 362,
    rightEyeOuter: 263,
    forehead: 10,
    leftEar: 234,
    rightEar: 454,
    noseTip: 1
  };

  function lm(i){ return landmarks[i]; }

  // Convert normalized coordinates to canvas coordinates
  function toCanvas(pt){
    // landmarks are normalized to video width/height, but video is possibly mirrored
    const videoW = videoElement.videoWidth;
    const videoH = videoElement.videoHeight;
    // map to canvas size (canvas displayed stretched responsively)
    const canvasW = canvasElement.width;
    const canvasH = canvasElement.height;

    // normalized coords: x and y are relative to video pixels
    let x = pt.x * canvasW;
    let y = pt.y * canvasH;

    if (isMirrored) {
      x = canvasW - x;
    }
    return {x, y};
  }

  const leftOuter = toCanvas(lm(idx.leftEyeOuter));
  const leftInner = toCanvas(lm(idx.leftEyeInner));
  const rightInner = toCanvas(lm(idx.rightEyeInner));
  const rightOuter = toCanvas(lm(idx.rightEyeOuter));
  const nose = toCanvas(lm(idx.noseTip));
  const forehead = toCanvas(lm(idx.forehead));
  const leftEar = toCanvas(lm(idx.leftEar));
  const rightEar = toCanvas(lm(idx.rightEar));

  const leftEyeCenter = { x: (leftOuter.x + leftInner.x)/2, y: (leftOuter.y + leftInner.y)/2 };
  const rightEyeCenter = { x: (rightOuter.x + rightInner.x)/2, y: (rightOuter.y + rightInner.y)/2 };
  const eyeMid = { x: (leftEyeCenter.x + rightEyeCenter.x)/2, y: (leftEyeCenter.y + rightEyeCenter.y)/2 };

  // initialize smoothing
  if (!smooth.initialized) {
    smooth.leftEye = leftEyeCenter;
    smooth.rightEye = rightEyeCenter;
    smooth.midForehead = forehead;
    smooth.leftEar = leftEar;
    smooth.rightEar = rightEar;
    smooth.initialized = true;
  }

  // smooth the positions
  const smoothFactor = 0.25;
  smooth.leftEye.x = lerp(smooth.leftEye.x, leftEyeCenter.x, smoothFactor);
  smooth.leftEye.y = lerp(smooth.leftEye.y, leftEyeCenter.y, smoothFactor);
  smooth.rightEye.x = lerp(smooth.rightEye.x, rightEyeCenter.x, smoothFactor);
  smooth.rightEye.y = lerp(smooth.rightEye.y, rightEyeCenter.y, smoothFactor);
  smooth.midForehead.x = lerp(smooth.midForehead.x, forehead.x, smoothFactor);
  smooth.midForehead.y = lerp(smooth.midForehead.y, forehead.y, smoothFactor);
  smooth.leftEar.x = lerp(smooth.leftEar.x, leftEar.x, smoothFactor);
  smooth.leftEar.y = lerp(smooth.leftEar.y, leftEar.y, smoothFactor);
  smooth.rightEar.x = lerp(smooth.rightEar.x, rightEar.x, smoothFactor);
  smooth.rightEar.y = lerp(smooth.rightEar.y, rightEar.y, smoothFactor);

  // clear canvas and draw video frame as background
  canvasCtx.save();
  canvasCtx.clearRect(0,0,canvasElement.width,canvasElement.height);
  // draw video into canvas (fit)
  // We'll draw the video centered with same aspect ratio
  let vw = videoElement.videoWidth;
  let vh = videoElement.videoHeight;
  let cw = canvasElement.width;
  let ch = canvasElement.height;
  // compute draw size
  const scale = Math.max(cw / vw, ch / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = (cw - dw) / 2;
  const dy = (ch - dh) / 2;

  // optionally mirror the image
  if (isMirrored) {
    canvasCtx.save();
    canvasCtx.translate(cw, 0);
    canvasCtx.scale(-1, 1);
    canvasCtx.drawImage(videoElement, dx, dy, dw, dh);
    canvasCtx.restore();
  } else {
    canvasCtx.drawImage(videoElement, dx, dy, dw, dh);
  }

  // compute transformation for accessories
  const eyeDist = Math.hypot(smooth.rightEye.x - smooth.leftEye.x, smooth.rightEye.y - smooth.leftEye.y);
  const faceAngle = computeAngle(smooth.leftEye, smooth.rightEye); // rotation
  const faceWidth = eyeDist * 2.2;
  const faceHeight = eyeDist * 1.2;

  // draw selected accessory(s)
  if (selectedAccessory === 'glasses') {
    // position glasses at eye midpoint
    drawGlasses(canvasCtx, eyeMid.x, eyeMid.y, faceWidth, faceHeight*0.6, faceAngle, 0.95);
  } else if (selectedAccessory === 'hat') {
    // position hat slightly above forehead
    const hatCx = smooth.midForehead.x;
    const hatCy = smooth.midForehead.y - faceHeight*0.8;
    drawHat(canvasCtx, hatCx, hatCy, faceWidth*1.4, faceHeight*1.1, faceAngle*0.8, 0.98);
  } else if (selectedAccessory === 'earrings') {
    // Draw earrings at ear approximations
    const eSize = eyeDist * 0.36;
    drawEarring(canvasCtx, smooth.leftEar.x, smooth.leftEar.y + eSize*0.2, eSize, 0.98);
    drawEarring(canvasCtx, smooth.rightEar.x, smooth.rightEar.y + eSize*0.2, eSize, 0.98);
  }

  canvasCtx.restore();
}

// Setup MediaPipe FaceMesh
const faceMesh = new FaceMesh({
  locateFile: (file) => {
    return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
  }
});
faceMesh.setOptions({
  maxNumFaces: 1,
  refineLandmarks: true,
  minDetectionConfidence: 0.6,
  minTrackingConfidence: 0.5
});
faceMesh.onResults(onResults);

// camera utils to get frames
const camera = new Camera(videoElement, {
  onFrame: async () => {
    await faceMesh.send({image: videoElement});
  },
  width: 1280,
  height: 720
});

async function startCamera(){
  try {
    await camera.start();
    // adjust canvas to element size
    function resizeCanvas(){
      // We want canvas pixel size = displayed size * devicePixelRatio for sharpness
      const rect = canvasElement.getBoundingClientRect();
      canvasElement.width = Math.round(rect.width * window.devicePixelRatio);
      canvasElement.height = Math.round(rect.height * window.devicePixelRatio);
      canvasElement.style.width = rect.width + 'px';
      canvasElement.style.height = rect.height + 'px';
      // scale context
      canvasCtx.setTransform(1,0,0,1,0,0);
      canvasCtx.scale(window.devicePixelRatio, window.devicePixelRatio);
    }
    // initial fit
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
  } catch (err) {
    console.error('Camera start failed:', err);
    alert('Could not start camera. Make sure you allowed camera permission and are running on https/localhost.');
  }
}

// Start when DOM ready
window.addEventListener('load', () => {
  // If running on insecure origin (http) most browsers block camera except localhost.
  startCamera();
});
