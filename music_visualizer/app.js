const audioFileInput = document.getElementById('audioFile');
const lrcFileInput = document.getElementById('lrcFile');
const playBtn = document.getElementById('togglePlay');
const micBtn = document.getElementById('toggleMicTranscribe');
const player = document.getElementById('player');
const subtitleLine = document.getElementById('subtitleLine');
const canvas = document.getElementById('viz');
const ctx = canvas.getContext('2d');

let audioCtx;
let analyser;
let sourceNode;
let frequencyData;
let timeData;
let rafId;
let subtitles = [];
let recognition = null;
let isMicListening = false;

function ensureAudioGraph() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.82;

  sourceNode = audioCtx.createMediaElementSource(player);
  sourceNode.connect(analyser);
  analyser.connect(audioCtx.destination);

  frequencyData = new Uint8Array(analyser.frequencyBinCount);
  timeData = new Uint8Array(analyser.fftSize);
}

function parseLRC(text) {
  const lines = text.split(/\r?\n/);
  const entries = [];

  for (const line of lines) {
    const matches = [...line.matchAll(/\[(\d{2}):(\d{2})(?:\.(\d{1,2}))?\]/g)];
    if (!matches.length) continue;

    const lyric = line.replace(/\[[^\]]+\]/g, '').trim();
    for (const m of matches) {
      const minutes = Number(m[1]);
      const seconds = Number(m[2]);
      const centiseconds = m[3] ? Number(m[3].padEnd(2, '0')) : 0;
      const time = minutes * 60 + seconds + centiseconds / 100;
      entries.push({ time, text: lyric || '♪' });
    }
  }

  return entries.sort((a, b) => a.time - b.time);
}

function addSubtitleTimestamp(text) {
  const t = player.currentTime;
  subtitles.push({ time: t, text: text.trim() });
  subtitles.sort((a, b) => a.time - b.time);
}

function updateSubtitle() {
  if (!subtitles.length) {
    subtitleLine.textContent = 'No subtitle track loaded yet.';
    return;
  }

  let currentText = '';
  for (const s of subtitles) {
    if (player.currentTime >= s.time) currentText = s.text;
    else break;
  }

  subtitleLine.textContent = currentText || '♪';
}

function draw() {
  rafId = requestAnimationFrame(draw);
  analyser.getByteFrequencyData(frequencyData);
  analyser.getByteTimeDomainData(timeData);

  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);

  const grad = ctx.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, h * 0.55);
  grad.addColorStop(0, 'rgba(61, 92, 255, 0.22)');
  grad.addColorStop(1, 'rgba(4, 6, 16, 0.85)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const bass = frequencyData.slice(0, 32).reduce((a, b) => a + b, 0) / 32;
  const pulse = bass / 255;

  const rings = 6;
  for (let i = 0; i < rings; i += 1) {
    const radius = (Math.min(w, h) * 0.14) + i * 42 + pulse * (30 + i * 6);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${70 + i * 24}, ${243 - i * 15}, 255, ${0.08 + i * 0.03})`;
    ctx.lineWidth = 2 + i * 0.45;
    ctx.stroke();
  }

  const bars = 180;
  const step = Math.floor(frequencyData.length / bars);
  for (let i = 0; i < bars; i += 1) {
    const v = frequencyData[i * step] / 255;
    const barHeight = v * h * 0.44;
    const x = (i / bars) * w;
    const hue = 180 + i * 0.8 + pulse * 45;

    ctx.fillStyle = `hsla(${hue}, 95%, ${45 + v * 35}%, 0.85)`;
    ctx.fillRect(x, h - barHeight, w / bars * 0.8, barHeight);
  }

  ctx.beginPath();
  for (let i = 0; i < timeData.length; i += 1) {
    const x = (i / (timeData.length - 1)) * w;
    const y = (timeData[i] / 255) * (h * 0.26) + h * 0.14;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = `rgba(255, 84, 217, ${0.5 + pulse * 0.45})`;
  ctx.lineWidth = 2.8;
  ctx.shadowBlur = 20;
  ctx.shadowColor = 'rgba(255,84,217,0.65)';
  ctx.stroke();
  ctx.shadowBlur = 0;

  updateSubtitle();
}

async function startVisualizer() {
  ensureAudioGraph();
  if (audioCtx.state === 'suspended') await audioCtx.resume();
  if (!rafId) draw();
}

function stopVisualizerIfIdle() {
  if (player.paused && rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function setupSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    subtitleLine.textContent = 'Speech recognition is not available in this browser.';
    return null;
  }

  const rec = new SpeechRecognition();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = 'en-US';

  rec.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    const text = result[0].transcript.trim();
    if (!text) return;

    if (result.isFinal) {
      addSubtitleTimestamp(text);
      subtitleLine.textContent = text;
    } else {
      subtitleLine.textContent = `${text} ...`;
    }
  };

  rec.onerror = () => {
    subtitleLine.textContent = 'Transcription error. Try again or use an .lrc subtitle file.';
  };

  rec.onend = () => {
    if (isMicListening) {
      try { rec.start(); } catch (_) { /* ignored repeated start errors */ }
    }
  };

  return rec;
}

audioFileInput.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  player.src = URL.createObjectURL(file);
  playBtn.disabled = false;
  subtitleLine.textContent = 'Audio loaded. Press Play to start visualizer.';
  await startVisualizer();
});

lrcFileInput.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  const text = await file.text();
  subtitles = parseLRC(text);
  subtitleLine.textContent = subtitles.length
    ? 'Subtitle track loaded.'
    : 'No valid timestamps found in this .lrc file.';
});

playBtn.addEventListener('click', async () => {
  if (!player.src) return;

  await startVisualizer();
  if (player.paused) {
    await player.play();
    playBtn.textContent = 'Pause';
  } else {
    player.pause();
    playBtn.textContent = 'Play';
    stopVisualizerIfIdle();
  }
});

player.addEventListener('play', async () => {
  await startVisualizer();
  playBtn.textContent = 'Pause';
});

player.addEventListener('pause', () => {
  playBtn.textContent = 'Play';
  stopVisualizerIfIdle();
});

micBtn.addEventListener('click', async () => {
  if (!recognition) recognition = setupSpeechRecognition();
  if (!recognition) return;

  if (!isMicListening) {
    isMicListening = true;
    try {
      recognition.start();
      micBtn.textContent = 'Stop Transcribe';
      subtitleLine.textContent = 'Listening for lyrics via microphone...';
    } catch (_) {
      subtitleLine.textContent = 'Could not start speech recognition.';
    }
  } else {
    isMicListening = false;
    recognition.stop();
    micBtn.textContent = 'Auto Transcribe (Mic)';
  }
});

window.addEventListener('resize', () => {
  const ratio = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.floor(rect.width * ratio);
  canvas.height = Math.floor(rect.height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
});

window.dispatchEvent(new Event('resize'));
