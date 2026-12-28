# Cutout

Background removal that runs on your own computer, as a Figma plugin and as a web page. No account, no credits, no upload.

![Cutout web page](media/cutout.png)

Most background removers send the picture to a server. That rules them out for unreleased products and for any client with a strict contract. Cutout downloads a segmentation model once and runs it in the browser, on the GPU when there is one.

## Use

**Web page.** Open [ddatakrash.github.io/cutout](https://ddatakrash.github.io/cutout/), drop a photo, save the PNG.

**Figma plugin.** Download this repository and, in the Figma desktop app, open **Plugins > Development > Import plugin from manifest** and choose `plugin/manifest.json`. Select one or more layers with an image fill and run it. The crop, the scale and the adjustments of the fill stay as they were. A photo used in several layers is processed once.

The first run downloads the model, about 200 MB. The browser keeps it for the next ones.

## How it works

1. The photo goes through [BEN2](https://huggingface.co/onnx-community/BEN2-ONNX) on WebGPU. Without WebGPU it goes through a [smaller BiRefNet](https://huggingface.co/studioludens/birefnet-lite-512) on WebAssembly, which works at half the resolution and has softer edges. Both run through [Transformers.js](https://github.com/huggingface/transformers.js).
2. The mask is scaled back to the size of the photo and near-black and near-white values are snapped, which removes the faint veil models leave on flat areas.
3. The color of the edge is rebuilt. A pixel on a strand of hair is part hair and part wall, so making it half transparent still leaves the wall in it. [`matting.js`](docs/matting.js) estimates both colors around each edge pixel and keeps only the subject, following Forte, "Approximate Fast Foreground Colour Estimation" (ICIP 2021).

### Why the window is a web page

Figma shows plugin windows in an iframe without an origin, and a page without an origin has no cache. The model would be downloaded again on every run. `plugin/code.js` opens the page in `docs/` instead, served by GitHub Pages, where the cache works. To run your own copy, publish `docs/` anywhere with HTTPS and change `PAGE` in `code.js` and the first domain in `manifest.json`.

## Development

No build step. Serve `docs/` with any static server, such as `python3 -m http.server -d docs`. `npm test` covers the edge color, the blur and the fill replacement.

## License

[MIT](LICENSE). The models are downloaded from Hugging Face and have their own licenses. The photo above is by Rachel Michetti, released to the public domain and distributed with [scikit-image](https://github.com/scikit-image/scikit-image).
