// The face check on the visitor's own camera, with a real trained network
// (face-api, MIT). The network is downloaded only after they press Start. The
// picture and the numbers stay in this page's memory: nothing is sent or
// saved, and closing the panel stops the camera and forgets everything.


const MODELS = new URL('./vendor/face/models', import.meta.url).href;
const SAME = 0.5;   // two lists closer than this are the same person
let lib = null;
async function load() {
  if (lib) return lib;
  const f = await import('./vendor/face/face-api.js');
  try { await f.tf.setBackend('webgl'); await f.tf.ready(); } catch { await f.tf.setBackend('cpu'); await f.tf.ready(); }
  await Promise.all([f.nets.tinyFaceDetector.loadFromUri(MODELS), f.nets.faceLandmark68TinyNet.loadFromUri(MODELS), f.nets.faceRecognitionNet.loadFromUri(MODELS)]);
  return lib = f;
}
const gap = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

export function ownCamera(el) {
  el.innerHTML = `<p class="t2">This one uses your real face, so it only starts if you want it to. A trained network finds 68 points on your face and turns it into 128 numbers. The picture never leaves your computer. Nothing is saved.</p>
    <div class="row oc-b"><button class="btn pri sm" data-oc="start">Start my camera</button></div><p class="t2 oc-s" role="status"></p>`;
  const say = t => { el.querySelector('.oc-s').textContent = t; };
  el.querySelector('[data-oc=start]').onclick = async e => {
    e.target.disabled = true;
    if (!navigator.mediaDevices?.getUserMedia) return say('This browser does not give pages a camera.');
    let stream = null;
    try {
      say('Asking for your camera…');
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
      if (!el.isConnected) return stream.getTracks().forEach(t => t.stop());
      say('Loading the network, about 8 MB, one time…');
      const f = await load();
      if (!el.isConnected) return stream.getTracks().forEach(t => t.stop());
      await live(el, f, stream);
    } catch (err) {
      stream?.getTracks().forEach(t => t.stop());
      if (!el.isConnected) return;
      e.target.disabled = false;
      say(err.name === 'NotAllowedError' ? 'No camera, no problem. You can still try the drawn faces.' : err.name === 'NotFoundError' ? 'No camera was found on this device.' : 'The camera check could not start here.');
    }
  };
}

async function live(el, f, stream) {
  el.innerHTML = `<div class="oc"><video playsinline muted></video><canvas></canvas></div>
    <div class="oc-r"><div data-r="who"><b>Who</b><span>Looking for a face…</span></div><div data-r="blink"><b>Blink</b><span>Not seen yet</span></div><div data-r="turn"><b>Turn your head</b><span>Not seen yet</span></div></div>
    <div class="row oc-b"><button class="btn pri sm" data-oc="keep" disabled>Remember my face</button><button class="btn sm" data-oc="again">Check again</button><button class="btn sm" data-oc="stop">Stop and forget</button></div>
    <p class="t2">Press Remember, then hide, or let someone else sit down. After that, hold up a photo of yourself: the face matches, but a photo doesn't blink, and turning it doesn't move the nose against the eyes.</p>
    <details class="tech"><summary>What is running</summary><div><p>A small detector finds the face, a second network places 68 points, and a ResNet-34 style network turns the straightened face into a 128 number embedding. Two embeddings closer than ${SAME} (Euclidean distance) count as the same person.</p><p style="margin-top:6px">Live check: eye aspect ratio for blinks, and nose parallax for the turn. It stops a printed photo. A good mask or a video on a screen can still beat it, so real doors add a depth or heat camera.</p><p class="mono t3 oc-n" style="margin-top:6px"></p></div></details>`;
  const v = el.querySelector('video'), cv = el.querySelector('canvas'), g = cv.getContext('2d');
  const put = (k, text, ok) => { const d = el.querySelector(`[data-r=${k}]`); d.className = ok ? 'ok' : ok === false ? 'no' : ''; d.querySelector('span').textContent = text; };
  let known = null, keep = null, on = true, eyes = [], noses = [], shut = 0, blinked = false, turned = false, n = 0;
  const reset = () => { eyes = []; noses = []; shut = 0; blinked = turned = false; put('blink', 'Not seen yet'); put('turn', 'Not seen yet'); };
  const stop = () => { on = false; known = keep = null; stream.getTracks().forEach(t => t.stop()); v.srcObject = null; };
  el.querySelector('.oc-b').onclick = e => {
    const k = e.target.closest('[data-oc]')?.dataset.oc;
    if (k === 'keep') { keep = []; put('who', 'Hold still for a moment…'); }
    if (k === 'again') reset();
    if (k === 'stop') { stop(); ownCamera(el); }
  };
  v.srcObject = stream; await v.play();
  cv.width = v.videoWidth; cv.height = v.videoHeight;
  // How big a face is in the picture decides which size finds it, so try the
  // sizes in turn and stay on the one that works.
  const sizes = [224, 416, 320, 160].map(inputSize => new f.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.4 }));
  let size = 0, missed = 0;
  while (on && el.isConnected) {
    const t0 = performance.now(), numbers = keep || n % 4 === 0;
    let r = null;
    try { const q = f.detectSingleFace(v, sizes[size]).withFaceLandmarks(true); r = await (numbers ? q.withFaceDescriptor() : q); } catch (err) { if (on) throw err; }
    if (!on || !el.isConnected) break;
    n++;
    g.clearRect(0, 0, cv.width, cv.height);
    el.querySelector('[data-oc=keep]').disabled = !r;
    if (!r) { size = (size + 1) % sizes.length; if (++missed >= sizes.length) put('who', 'No face in the picture'); await wait(40); continue; }
    missed = 0;
    const P = r.landmarks.positions;
    g.fillStyle = '#7cc4ff'; for (const p of P) { g.beginPath(); g.arc(p.x, p.y, 2.2, 0, 7); g.fill(); }
    // Blink: the eye gets much flatter than it normally is, then opens again.
    const d = (a, b) => Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y);
    const open = ((d(37, 41) + d(38, 40)) / d(36, 39) + (d(43, 47) + d(44, 46)) / d(42, 45)) / 4;
    const usual = [...eyes].sort((a, b) => a - b)[eyes.length >> 1];
    if (eyes.length > 6 && open < usual * 0.72) shut++; else { if (shut && shut < 8) blinked = true; shut = 0; }
    eyes.push(open); if (eyes.length > 30) eyes.shift();
    if (blinked) put('blink', 'Seen', true);
    // Turn: where the nose sits between the outer corners of the eyes.
    noses.push((P[30].x - P[36].x) / (P[45].x - P[36].x)); if (noses.length > 60) noses.shift();
    const s = [...noses].sort((a, b) => a - b), move = s[Math.floor(s.length * 0.95)] - s[Math.floor(s.length * 0.05)];
    if (move > 0.24) turned = true;
    put('turn', turned ? 'Seen' : `${Math.round(Math.min(1, move / 0.24) * 100)}% of the way`, turned || undefined);
    if (r.descriptor) {
      const list = Array.from(r.descriptor);
      if (keep) { keep.push(list); if (keep.length >= 5) { known = list.map((_, i) => keep.reduce((a, k) => a + k[i], 0) / keep.length); keep = null; reset(); } }
      if (known) { const x = gap(known, list), ok = x < SAME; put('who', ok ? (blinked && turned ? 'It is you, live. Door opens.' : 'Looks like you. Now blink and turn your head.') : 'Not the person I remember', ok ? (blinked && turned ? true : undefined) : false); el.querySelector('.oc-n').textContent = `distance ${x.toFixed(3)} (match under ${SAME}) · first numbers ${list.slice(0, 5).map(q => q.toFixed(3)).join(', ')}…`; }
      else if (!keep) put('who', 'A face, but I remember nobody yet');
    }
    el.dataset.ms = Math.round(performance.now() - t0);
    await wait(40);
  }
  if (on) stop();   // the panel was closed
}
const wait = ms => new Promise(r => setTimeout(r, ms));
