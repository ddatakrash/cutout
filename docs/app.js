import { load, removeBackground } from './model.js';

const $ = (id) => document.getElementById(id);
const inFigma = window.parent !== window;

function status(message, value) {
  $('status').hidden = !message;
  $('message').textContent = message || '';
  if (value == null) $('bar').removeAttribute('value'); else $('bar').value = value;
}

// ONNX Runtime throws bare numbers when WebAssembly fails, most often for lack of memory.
const reason = (error) => (typeof error === 'number' ? 'this computer ran out of memory.' : error.message);

const megabytes = (n) => Math.round(n / 1e6);
const prepare = () => {
  status('Loading the model…');
  return load(({ loaded, total }) => status(`Downloading the model, only this once: ${megabytes(loaded)} of ${megabytes(total)} MB`, loaded / total));
};

// ---------- Figma plugin window ----------

function plugin() {
  document.body.className = 'plugin';
  // A page outside figma.com has to name the plugin it talks to. '*' keeps it working under any development id.
  const send = (message) => parent.postMessage({ pluginMessage: message, pluginId: '*' }, 'https://www.figma.com');
  window.onmessage = async (event) => {
    const message = event.data?.pluginMessage;
    if (!/(^|\.)figma\.com$/.test(new URL(event.origin).hostname) || message?.type !== 'jobs') return;
    try {
      await prepare();
      for (const [i, { hash, bytes }] of message.jobs.entries()) {
        status(message.jobs.length > 1 ? `Removing backgrounds: ${i + 1} of ${message.jobs.length}` : 'Removing the background…');
        const png = await removeBackground(new Blob([bytes]));
        send({ type: 'result', hash, bytes: new Uint8Array(await png.arrayBuffer()) });
      }
      send({ type: 'done' });
    } catch (error) {
      console.error(error);
      send({ type: 'error', message: reason(error) });
    }
  };
  status('Starting…');
  send({ type: 'ready' });
}

// ---------- web page ----------

function site() {
  $('site').hidden = false;
  let busy = false, urls = [];
  async function run(file) {
    if (busy || !file) return;
    if (!file.type.startsWith('image/')) return status('That file is not an image.', 0);
    busy = true;
    try {
      await prepare();
      status('Removing the background…');
      const png = await removeBackground(file);
      urls.forEach(URL.revokeObjectURL);
      urls = [URL.createObjectURL(file), URL.createObjectURL(png)];
      [$('before').src, $('after').src] = urls;
      $('save').href = urls[1];
      $('save').download = file.name.replace(/\.[^.]+$/, '') + '-cutout.png';
      $('result').hidden = false;
      status('');
    } catch (error) {
      console.error(error);
      status('It did not work: ' + reason(error), 0);
    } finally { busy = false; }
  }
  $('file').onchange = (e) => { run(e.target.files[0]); e.target.value = ''; };
  $('split').oninput = (e) => $('stage').style.setProperty('--split', e.target.value + '%');
  const drop = $('drop');
  for (const type of ['dragover', 'dragleave', 'drop']) {
    drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.toggle('over', type === 'dragover'); if (type === 'drop') run(e.dataTransfer.files[0]); });
  }
}

if (inFigma) plugin(); else site();
