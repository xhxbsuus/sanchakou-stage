import { createGestureReader } from './gestures.js';
const HAND_LINES = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20],
];
const BODY_LINES = [[0,11],[0,12],[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24]];
export function attachCamera(onGesture) {
  const video = document.querySelector('#cam-feed');
  const canvas = document.querySelector('#tracking');
  const viewfinder = document.querySelector('.camera-panel');
  const context = canvas.getContext('2d');
  const buttons = [...document.querySelectorAll('[data-camera-button]')];
  const headLabel = document.querySelector('[data-camera-label]');
  const label = document.querySelector('#camera-state');
  const help = document.querySelector('#camera-help');
  const empty = document.querySelector('#camera-empty');
  let stream = null;
  let revision = 0;
  let loopId = 0;
  let starting = false;
  let visionTasks;
  let poseModel;
  let handModel;
  let lastHands = [];
  let lastPose = null;
  let lastVideoTime = -1;
  let lastFrame = 0;
  let lastPoseFrame = 0;
  let failureCount = 0;
  const reader = createGestureReader(onGesture);
  function text(element, copy) {
    if (element.textContent !== copy) element.textContent = copy;
  }
  function status(title, copy) {
    text(label, title);
    text(help, copy);
  }
  function renderLines(points, lines, width, height, dotSize, color, pointColor, visible) {
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    const drawnWidth = video.videoWidth * scale;
    const drawnHeight = video.videoHeight * scale;
    const left = (width - drawnWidth) / 2;
    const top = (height - drawnHeight) / 2;
    const coords = points.map((p) => [left + (1 - p.x) * drawnWidth, top + p.y * drawnHeight]);
    const used = new Set();
    context.beginPath();
    for (const [a,b] of lines) {
      if (!visible(points[a]) || !visible(points[b])) continue;
      context.moveTo(...coords[a]);
      context.lineTo(...coords[b]);
      used.add(a);
      used.add(b);
    }
    context.strokeStyle = color;
    context.lineWidth = dotSize * .85;
    context.stroke();
    context.fillStyle = pointColor;
    context.beginPath();
    used.forEach((i) => {
      const [x,y] = coords[i];
      context.moveTo(x + dotSize, y);
      context.arc(x, y, dotSize, 0, Math.PI * 2);
    });
    context.fill();
  }
  function drawTracking() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (lastPose) renderLines(lastPose, BODY_LINES, width, height, 1.45, '#dbc5ae97', '#e7d0b8', (p) => p && (p.visibility ?? 1) > .55);
    for (const hand of lastHands) renderLines(hand, HAND_LINES, width, height, 1.55, '#eda484', '#ffdec1', Boolean);
  }
  function frame(now) {
    if (!stream) return;
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime && now - lastFrame >= 37) {
      lastVideoTime = video.currentTime;
      lastFrame = now;
      try {
        lastHands = handModel?.detectForVideo(video, now).landmarks ?? [];
        if (poseModel && now - lastPoseFrame >= 240) {
          lastPose = poseModel.detectForVideo(video, now).landmarks[0] ?? null;
          lastPoseFrame = now;
        }
        failureCount = 0;
        if (handModel) {
          const state = reader.read(lastHands, now);
          status(state, state === '收掌复位' ? '动作已触发。双手收掌或放下片刻，再开始下一次。' : '单掌横挥换人，双掌拉开换身段，上抬看扮相，靠近看原剧。');
        }
        drawTracking();
      } catch (error) {
        failureCount++;
        if (failureCount >= 3) {
          stop('识别中断', '重新开启摄像头可再试，也可以点击操作。');
          return;
        }
      }
    }
    loopId = requestAnimationFrame(frame);
  }
  function buttonState(active, busy) {
    buttons.forEach((button) => {
      button.disabled = busy;
      if (button === buttons[0]) button.setAttribute('aria-pressed', String(active));
    });
    text(headLabel, busy ? '正在连接…' : active ? '关闭摄像头' : '开启摄像头');
    viewfinder.dataset.active = String(active);
    empty.hidden = active;
  }
  function stop(title = '未开启', copy = '开启摄像头后，将上半身和双手放入画面。') {
    revision++;
    cancelAnimationFrame(loopId);
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    starting = false;
    lastHands = [];
    lastPose = null;
    lastVideoTime = -1;
    failureCount = 0;
    reader.reset();
    context.clearRect(0, 0, canvas.width, canvas.height);
    buttonState(false, false);
    status(title, copy);
  }
  async function prepareVision() {
    const pkg = await import('./vision/vision_bundle.mjs');
    const base = new URL('./vision/', import.meta.url);
    const files = await pkg.FilesetResolver.forVisionTasks(new URL('wasm', base).href);
    const modelPath = (file) => new URL(file, base).href;
    handModel = await pkg.HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: modelPath('hand.task'), delegate: 'CPU' },
      runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .54,
      minTrackingConfidence: .65, minHandPresenceConfidence: .62,
    });
    try {
      poseModel = await pkg.PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: modelPath('pose.task'), delegate: 'CPU' },
        runningMode: 'VIDEO', numPoses: 1,
        minPoseDetectionConfidence: .55,
      });
    } catch (error) {
      console.warn('上半身骨架不可用，手势识别仍可使用。', error);
    }
  }
  async function start() {
    if (starting) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      status('摄像头不可用', '请在 Chrome 或 Edge 中通过 HTTPS 直接打开本页。');
      return;
    }
    starting = true;
    const attempt = ++revision;
    buttonState(false, true);
    status('等待授权', '请在浏览器弹窗中允许使用摄像头。');
    try {
      const input = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      });
      if (revision !== attempt) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = input;
      input.getVideoTracks().forEach((track) => track.addEventListener('ended', () => {
        if (revision === attempt) stop('摄像头已断开', '请检查设备连接，然后重新开启摄像头。');
      }, { once: true }));
      video.srcObject = input;
      await video.play();
      if (revision !== attempt) return;
      buttonState(true, false);
      starting = false;
      status('加载手势识别', '首次开启需要加载识别模型，取景画面只在此浏览器处理。');
      if (!visionTasks) visionTasks = prepareVision();
      await visionTasks;
      if (revision !== attempt) return;
      loopId = requestAnimationFrame(frame);
    } catch (error) {
      if (revision !== attempt) return;
      if (!handModel) visionTasks = null;
      const tips = {
        NotAllowedError: ['未获得权限', '可在浏览器地址栏给本站开启摄像头权限，再试一次。'],
        NotFoundError: ['未找到摄像头', '请接入摄像头，或直接点击剧情和服饰选项。'],
        NotReadableError: ['摄像头被占用', '请关闭正在使用摄像头的其他应用后重试。'],
      };
      stop(...(tips[error.name] || ['暂时无法识别', '请刷新或重新开启摄像头，也可以点击操作。']));
      console.warn('取景不可用', error);
    }
  }
  buttons.forEach((button) => button.addEventListener('click', () => stream ? stop() : start()));
  addEventListener('pagehide', () => stop());
}
