// Loaded on demand. The photograph and code never leave this browser.
export async function drawCode(canvas, value) {
  const { encode } = await import("./vendor/qr.js");
  const code = encode(0, "M");
  code.addData(value);
  code.make();
  const n = code.getModuleCount();
  canvas.width = canvas.height = (n + 8) * 16;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (code.isDark(y, x)) ctx.fillRect((x + 4) * 16, (y + 4) * 16, 16, 16);
    }
  }
}

export async function verifyPhoto(file, token) {
  if (!token || !file) return false;
  const { decode } = await import("./vendor/qr.js");
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * ratio);
  canvas.height = Math.round(bitmap.height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return decode(pixels.data, pixels.width, pixels.height)?.data === token;
}
