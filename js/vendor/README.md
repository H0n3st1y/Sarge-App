# Offline QR dependencies

qr.js bundles qrcode-generator 2.0.4 (MIT, Kazuhiko Arase) and jsQR 1.4.0 (Apache 2.0, Cozmo software). License texts are included here. The bundle is only evaluated when displaying or reading a code.

To reproduce, install both packages in a temporary folder with esbuild. Save these exports in code.js and run `esbuild code.js --bundle --minify --format=esm --outfile=qr.js`.

```js
export { default as encode } from "qrcode-generator";
export { default as decode } from "jsqr";
```
