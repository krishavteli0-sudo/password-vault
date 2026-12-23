let human, stream, run = 0;
function stopCam() { run++; stream?.getTracks().forEach(t => t.stop()); stream = null; }

// Returns an embedding. Needs a real, live face AND a head turn. With `saved`, it must also match.
async function scanFace(video, canvas, say, saved) {
  stopCam(); const my = run;
  const path = 'https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.5/models/';
  if (!human) human = new Human.Human({ modelBasePath: path, body: { enabled: false }, hand: { enabled: false },
    object: { enabled: false }, gesture: { enabled: false },
    face: { detector: { rotation: true, maxDetected: 2 }, mesh: { enabled: true }, description: { enabled: true },
      antispoof: { enabled: true }, liveness: { enabled: true }, emotion: { enabled: false }, iris: { enabled: false } } });
  say('Loading face models…'); await human.load();
  const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
  if (my !== run) { s.getTracks().forEach(t => t.stop()); throw Error('cancelled'); }
  stream = s; video.srcObject = s; await video.play();
  let turned = false, good = 0; const end = Date.now() + 30000;
  while (my === run && Date.now() < end) {
    const faces = (await human.detect(video)).face;
    if (my !== run) break;
    const g = canvas.getContext('2d');
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const f = faces[0];
    if (faces.length !== 1) { say('Show one face inside the circle'); good = 0; turned = false; }
    else {
      g.fillStyle = '#4db2ff'; f.mesh.forEach(p => g.fillRect(p[0], p[1], 2, 2));
      const yaw = Math.abs(f.rotation?.angle?.yaw || 0);
      if (!turned) { say('Turn your head to one side'); turned = yaw > 0.35; }
      else if (yaw > 0.15) say('Now look straight');
      else if ((f.real ?? 0) < 0.6 || (f.live ?? 0) < 0.6) { say('Liveness not confirmed. Use better light'); good = 0; }
      else if (saved && human.match.similarity(f.embedding, saved) < 0.6) { say('Face does not match'); good = 0; }
      else { say('Verifying ' + (++good) + '/3'); if (good === 3) { const e = Array.from(f.embedding); stopCam(); return e; } }
    }
    await new Promise(r => setTimeout(r, 60));
  }
  const cancelled = my !== run; stopCam();
  throw Error(cancelled ? 'cancelled' : 'Face check failed');
}
