const te = new TextEncoder(), td = new TextDecoder();
const rand = n => crypto.getRandomValues(new Uint8Array(n));
async function deriveKey(secret, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(key, bytes) {
  const iv = rand(12);
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes) };
}
const open_ = (key, box) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, key, box.data);
const sealJSON = (k, o) => seal(k, te.encode(JSON.stringify(o)));
const openJSON = async (k, b) => JSON.parse(td.decode(await open_(k, b)));

const dbp = new Promise((ok, no) => {
  const r = indexedDB.open('passwordVault', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('s');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function db(mode, fn) {
  const d = await dbp;
  return new Promise((ok, no) => {
    const t = d.transaction('s', mode), r = fn(t.objectStore('s'));
    t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error);
  });
}
const dbGet = k => db('readonly', s => s.get(k));
const dbPut = (k, v) => db('readwrite', s => s.put(v, k));
const dbDel = k => db('readwrite', s => s.delete(k));
