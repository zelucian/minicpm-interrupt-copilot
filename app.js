// Interruptible screen-watching copilot — MiniCPM-o 5.5 challenge scene.
// Real mode: ModelBest full-duplex WebSocket (fc_duplex + tool calling).
// Mock mode (no key): scripted duplex behaviour so UI/tools/video framing
// can be rehearsed and recorded offline without spending credits.
const $ = id => document.getElementById(id);
const log = t => { $('log').textContent += '\n' + t; };
let ws = null, speaking = null, timerId = null, unit = 0;

const TOOLS = [
  { type: 'function', function: { name: 'start_timer',
    description: 'Start a visible countdown timer for the user.',
    parameters: { type: 'object', properties: {
      seconds: { type: 'integer', description: 'Countdown length in seconds' },
      label: { type: 'string' } }, required: ['seconds'] } } },
  { type: 'function', function: { name: 'note_card',
    description: 'Show a short note card on screen.',
    parameters: { type: 'object', properties: {
      text: { type: 'string' } }, required: ['text'] } } },
];
const SYSTEM = 'You are a screen-watching budget copilot. Speak short ' +
  'sentences. You keep listening while speaking: if the user interrupts, ' +
  'stop immediately, follow the new instruction, and use tools when asked. ' +
  'Answer from what you see on screen.';

// ---- local tools (no third-party keys) ----
function startTimer(seconds, label = 'Timer') {
  clearInterval(timerId);
  $('tool').style.display = 'block';
  let left = seconds;
  const render = () => $('tooltext').textContent = `${label}: ${left}s`;
  render();
  timerId = setInterval(() => {
    left--; render();
    if (left <= 0) {
      clearInterval(timerId);
      $('tooltext').textContent = `${label}: time's up!`;
      onExternalEvent(`Timer finished (${seconds}s). React proactively, ` +
        'remind the user of the biggest expense you saw, offer a savings plan.');
    }
  }, 1000);
  return { ok: true, seconds, label };
}
function noteCard(text) {
  $('tool').style.display = 'block';
  $('tooltext').textContent = text;
  return { ok: true };
}
const EXECUTORS = { start_timer: a => startTimer(a.seconds, a.label),
                    note_card: a => noteCard(a.text) };

// ---- mock duplex model ----
function mockSpeak(text) {
  clearInterval(speaking);
  const words = text.split(' '); let i = 0;
  log('AI: ');
  speaking = setInterval(() => {
    $('log').textContent += words[i++] + ' ';
    if (i >= words.length) { clearInterval(speaking); speaking = null; }
  }, 220);
}
function onExternalEvent(text) {
  if (ws) { ws.send(JSON.stringify({ type: 'input.standalone_event', event_id: 'evt_' + Date.now(), content: text })); }
  else { log('[event] ' + text);
    mockSpeak("Time's up! Your biggest expense was rent at nine hundred dollars. Want a savings plan?"); }
}

// ---- real ModelBest session ----
async function connectReal(key) {
  const url = 'wss://api.modelbest.ai/v1/realtime?model=MiniCPM-o-5.5&mode=omni&ref_audio_lang=en';
  ws = new WebSocket(url, ['map.realtime', 'map-api-key.' + key]);
  const handled = new Set();
  ws.onopen = () => {
    $('status').textContent = 'Connected. Initialising fc_duplex session…';
    ws.send(JSON.stringify({ type: 'session.init', payload: {
      fc_duplex: true, max_slice_nums: 2, generate_audio: true,
      system: { segments: [{ kind: 'text', text: SYSTEM }], tools: TOOLS } } }));
  };
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.type === 'session.created') { startCapture(); }
    if (m.type === 'response.spoken.delta') {
      const t = (m.steps ?? []).filter(x => x.kind === 'text').map(x => x.text).join('');
      if (t) $('log').textContent += t;
      if (m.audio) playPcm24k(m.audio);
    }
    if (m.type === 'response.tool_call.done' && !m.error && m.tool_call_id
        && !handled.has(m.tool_call_id)) {
      handled.add(m.tool_call_id);
      const call = m.call ?? m;
      const args = typeof call.arguments === 'string'
        ? JSON.parse(call.arguments || '{}') : (call.arguments ?? {});
      const result = EXECUTORS[call.name]?.(args) ?? { error: 'unknown tool' };
      log(`[tool] ${call.name}(${JSON.stringify(args)})`);
      ws.send(JSON.stringify({ type: 'input.tool_result',
        tool_call_id: m.tool_call_id, content: JSON.stringify(result) }));
    }
    if (m.type === 'error') log('[error] ' + JSON.stringify(m.error ?? m));
  };
  ws.onerror = () => $('status').textContent = 'WebSocket error — check key/credits.';
  ws.onclose = e => $('status').textContent = 'Session closed (' + e.code + ').';
}
let playCtx = null, playAt = 0;
function playPcm24k(b64) {
  playCtx ??= new AudioContext({ sampleRate: 24000 });
  const bin = atob(b64), buf = new ArrayBuffer(bin.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) view[i] = bin.charCodeAt(i);
  const pcm = new Float32Array(buf);
  const audio = playCtx.createBuffer(1, pcm.length, 24000);
  audio.copyToChannel(pcm, 0);
  const src = playCtx.createBufferSource();
  src.buffer = audio; src.connect(playCtx.destination);
  playAt = Math.max(playAt, playCtx.currentTime);
  src.start(playAt); playAt += audio.duration;
}

// Mic (16kHz float32 PCM, 1s units) + screen frame (1 JPEG/unit) capture.
// Field names per official o5_5 protocol docs (checked 31 Dec 2026).
async function startCapture() {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  const screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
  const ctx = new AudioContext({ sampleRate: 16000 });
  const src = ctx.createMediaStreamSource(mic);
  const proc = ctx.createScriptProcessor(16000, 1, 1);
  const video = document.createElement('video');
  video.srcObject = screen; await video.play();
  const canvas = document.createElement('canvas');
  proc.onaudioprocess = e => {
    if (!ws || ws.readyState !== 1) return;
    const pcm = e.inputBuffer.getChannelData(0);
    const bytes = new Uint8Array(pcm.buffer);
    let bin = ''; bytes.forEach(b => bin += String.fromCharCode(b));
    canvas.width = 640; canvas.height = 360;
    canvas.getContext('2d').drawImage(video, 0, 0, 640, 360);
    const frame = canvas.toDataURL('image/jpeg', 0.7).split(',')[1];
    ws.send(JSON.stringify({ type: 'input.append', input: {
      input_id: 'unit_' + String(unit++).padStart(6, '0'),
      audio_base64: btoa(bin), video_frames: [frame] } }));
  };
  src.connect(proc); proc.connect(ctx.destination);
  $('status').textContent = 'Live: listening + watching. Interrupt any time.';
}

// ---- UI ----
$('start').onclick = async () => {
  $('log').textContent = '';
  $('barge').disabled = false;
  const key = $('key').value.trim();
  if (key) { connectReal(key); return; }
  $('status').textContent = 'Mock session live (no credits spent).';
  log('You: Walk me through this budget.');
  mockSpeak('Sure. Your rent is nine hundred dollars, food is five hundred ' +
    'forty, transport three hundred thirty, and fun money two hundred ten. ' +
    'Overall you are spending most on housing, which is very common, and…');
};
$('barge').onclick = () => {
  log('\nYou (interrupting): Wait — set a 10-second timer and tell me the biggest expense instead.');
  if (ws) return; // real model hears the barge-in through the mic stream
  clearInterval(speaking); speaking = null;
  log('[tool] start_timer({"seconds":10}) → ' + JSON.stringify(startTimer(10, 'Focus timer')));
  mockSpeak('Got it — timer set. Your biggest expense is rent: nine hundred dollars.');
};
