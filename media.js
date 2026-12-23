let urls = [];
function clearMedia() { urls.forEach(URL.revokeObjectURL); urls = []; document.getElementById('view')?.remove(); }
async function addMedia(files) {
  for (const f of files) {
    if (f.size > 100e6) { say(f.name + ' is over 100 MB, skipped'); continue; }
    say('Encrypting ' + f.name);
    const id = crypto.randomUUID(), k = key;
    const box = await seal(k, await f.arrayBuffer());
    if (key !== k) return;
    await dbPut('m:' + id, box);
    vault.media.push({ id, name: f.name, type: f.type }); await save();
  }
  say('Saved. Keep your originals until you have tested the vault'); mediaTab();
}
function mediaTab() {
  const el = document.getElementById('tab');
  el.innerHTML = `<input type="file" id="pick" accept="image/*,video/*" multiple><div class="grid">${vault.media.map((m, i) =>
    `<button class="alt" data-i="${i}">${m.type.startsWith('video') ? '▶ ' : ''}${esc(m.name)}</button>`).join('')}</div>`;
  const p = el.querySelector('#pick');
  p.onclick = () => picking = true;
  p.onchange = () => { picking = false; addMedia([...p.files]).catch(() => say('Could not save. Storage may be full')); };
  el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => viewMedia(vault.media[b.dataset.i]));
}
async function viewMedia(m) {
  const k = key, bytes = await open_(k, await dbGet('m:' + m.id));
  if (key !== k) return;
  clearMedia();
  const url = URL.createObjectURL(new Blob([bytes], { type: m.type })); urls.push(url);
  const d = document.createElement('div'); d.id = 'view';
  d.innerHTML = m.type.startsWith('video') ? `<video controls src="${url}"></video>` : `<img alt="" src="${url}">`;
  const close = document.createElement('button'); close.textContent = 'Close'; close.onclick = clearMedia;
  const del = document.createElement('button'); del.textContent = 'Delete from vault'; del.className = 'alt';
  del.onclick = async () => {
    if (del.textContent !== 'Tap again to delete') return del.textContent = 'Tap again to delete';
    vault.media = vault.media.filter(x => x.id !== m.id); await save(); await dbDel('m:' + m.id); clearMedia(); mediaTab();
  };
  d.append(close, del); document.body.append(d);
}
