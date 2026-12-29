// Small transactional profile, separate compact movie file. Both survive reloads.
let db, root;
const openDB = () =>
  new Promise((yes, no) => {
    const req = indexedDB.open('ce-flight-1', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('flight');
    req.onsuccess = () => yes(req.result);
    req.onerror = () => no(req.error);
  });
function item(key, value) {
  if (!db) return Promise.reject(new Error('Storage disabled'));
  return new Promise((yes, no) => {
    const read = value === undefined,
      t = db.transaction('flight', read ? 'readonly' : 'readwrite'),
      store = t.objectStore('flight');
    const r = read ? store.get(key) : store.put(value, key);
    t.oncomplete = () => yes(r.result);
    t.onabort = () => no(t.error);
  });
}
export async function load() {
  try {
    db = await openDB();
  } catch {}
  try {
    root = await navigator.storage.getDirectory();
  } catch {}
  return { profile: await item('profile').catch(() => null), persistent: !!db };
}
export function save(data) {
  return item('profile', data);
}
let serial = Promise.resolve();
export function writeMovie(movie) {
  const blob = new Blob([JSON.stringify(movie)], { type: 'application/json' });
  return (serial = serial
    .catch(() => {})
    .then(async () => {
      if (root)
        try {
          const fh = await root.getFileHandle('latest.ce', { create: true }),
            stream = await fh.createWritable();
          await stream.write(blob);
          await stream.close();
          await item('replay', 'opfs');
          return;
        } catch {}
      await item('replay', blob);
    }));
}
export async function readMovie() {
  try {
    const where = await item('replay');
    const file = where === 'opfs' ? await (await root.getFileHandle('latest.ce')).getFile() : where;
    return JSON.parse(await file.text());
  } catch {
    return null;
  }
}
