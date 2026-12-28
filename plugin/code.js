// Collects the image fills in the selection, hands them to the window and swaps in the results.
// The window is a hosted page, not inline HTML: see "Why the window is a web page" in the README.

const PAGE = 'https://ddatakrash.github.io/cutout/';

function imagesIn(nodes) {
  const uses = new Map();                                      // image hash -> nodes that use it, so a repeated photo runs once
  (function walk(list) {
    for (const node of list) {
      if ('fills' in node && node.fills !== figma.mixed) {
        for (const fill of node.fills) {
          if (fill.type !== 'IMAGE' || !fill.imageHash || fill.visible === false) continue;
          if (!uses.has(fill.imageHash)) uses.set(fill.imageHash, new Set());
          uses.get(fill.imageHash).add(node);
        }
      }
      if ('children' in node) walk(node.children);
    }
  })(nodes);
  return uses;
}

// Keeps crop, scale and adjustments: only the picture inside the fill changes.
function swap(nodes, oldHash, newHash) {
  for (const node of nodes) {
    if (node.removed) continue;
    node.fills = node.fills.map((fill) => (fill.type === 'IMAGE' && fill.imageHash === oldHash ? Object.assign({}, fill, { imageHash: newHash }) : fill));
  }
}

function run() {
  const uses = imagesIn(figma.currentPage.selection);
  if (!uses.size) { figma.closePlugin('Select a layer with an image fill.'); return; }

  figma.showUI(`<script>location.href = ${JSON.stringify(PAGE)}</script>`, { width: 280, height: 72 });
  figma.ui.onmessage = async (message) => {
    if (message.type === 'ready') {
      const jobs = [];
      for (const hash of uses.keys()) jobs.push({ hash, bytes: await figma.getImageByHash(hash).getBytesAsync() });
      figma.ui.postMessage({ type: 'jobs', jobs }, { origin: 'https://ddatakrash.github.io' });
    }
    if (message.type === 'result') swap(uses.get(message.hash), message.hash, figma.createImage(message.bytes).hash);
    if (message.type === 'done') figma.closePlugin(uses.size === 1 ? 'Background removed.' : `${uses.size} backgrounds removed.`);
    if (message.type === 'error') figma.closePlugin('Could not remove the background: ' + message.message);
  };
}

if (typeof figma !== 'undefined') run();
if (typeof module !== 'undefined') module.exports = { imagesIn, swap };
