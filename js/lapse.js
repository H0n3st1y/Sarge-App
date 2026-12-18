// Study time-lapse. The front camera grabs one small frame every few seconds while a
// session runs, stamps the focused time on it, and saves it on the phone (IndexedDB).
// Nothing leaves the device. Playback and "Save video" happen here too.
import { LAPSE_MAX_FRAMES } from "./core.js";

const DB_NAME = "sarge-lapses";
const STORE = "frames";
const WIDTH = 360;

const R = { stream: null, video: null, timer: null, lapse: null, overlay: null, onFrame: null, busy: false };

export const cameraSupported = () => Boolean(navigator.mediaDevices?.getUserMedia) && "indexedDB" in window;
export const cameraAlive = () => Boolean(R.stream?.getVideoTracks().some((t) => t.readyState === "live"));
export const isRecording = (lapseId) => Boolean(R.stream && R.lapse && (!lapseId || R.lapse.id === lapseId));

/* ---------------- storage ---------------- */

let dbp;
function db() {
  dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}
const range = (id) => IDBKeyRange.bound([id, 0], [id, Infinity]);
async function run(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const out = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(out?.result);
    tx.onerror = () => reject(tx.error);
  });
}
const putFrame = (id, i, blob) => run("readwrite", (s) => s.put(blob, [id, i]));
export const loadFrames = (id) => run("readonly", (s) => s.getAll(range(id)));
export const deleteFrames = (id) => run("readwrite", (s) => s.delete(range(id)));

/* ---------------- camera ---------------- */

// One <video> element for the whole app. The session screen re-renders often, so the
// preview is moved into each new [data-cam-slot] instead of being rebuilt.
export function videoEl() {
  if (!R.video) {
    const v = document.createElement("video");
    v.muted = true;
    v.autoplay = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.className = "cam";
    R.video = v;
  }
  return R.video;
}

export function mountPreview(root = document) {
  const slot = root.querySelector("[data-cam-slot]");
  if (!slot || !R.stream) return;
  const v = videoEl();
  if (v.parentNode !== slot) slot.appendChild(v);
  v.play().catch(() => {});
}

export async function startCamera() {
  if (R.stream) return;
  R.stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  const v = videoEl();
  v.srcObject = R.stream;
  await v.play().catch(() => {});
}

export function stopRecording() {
  clearInterval(R.timer);
  R.timer = null;
  R.lapse = null;
  R.stream?.getTracks().forEach((t) => t.stop());
  R.stream = null;
  if (R.video) {
    R.video.srcObject = null;
    R.video.remove();
  }
}

// lapse: the saved record (frames count lives on it). overlay(): { big, small } to stamp on each frame.
export function record(lapse, { overlay, onFrame }) {
  R.lapse = lapse;
  R.overlay = overlay;
  R.onFrame = onFrame;
  clearInterval(R.timer);
  R.timer = setInterval(grab, lapse.intervalSec * 1000);
  setTimeout(grab, 600); // first frame once the camera has settled
}

async function grab() {
  const v = R.video;
  const lapse = R.lapse;
  if (!lapse || !v || R.busy || document.hidden || v.readyState < 2 || !v.videoWidth) return;
  if (lapse.frames >= LAPSE_MAX_FRAMES) return;
  R.busy = true;
  try {
    const w = WIDTH;
    const h = Math.round((w * v.videoHeight) / v.videoWidth);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    // The preview is mirrored like a selfie camera, but saved frames aren't,
    // so book titles and posters read the right way (same as the iPhone Camera app).
    ctx.drawImage(v, 0, 0, w, h);
    stamp(ctx, w, h, R.overlay?.() || {});
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.72));
    if (blob && R.lapse === lapse) {
      await putFrame(lapse.id, lapse.frames, blob);
      lapse.frames += 1;
      R.onFrame?.(lapse);
    }
  } catch {
    // A missed frame is fine. The next one tries again.
  } finally {
    R.busy = false;
  }
}

// The focused-time timer burned into the frame, bottom left, like a study vlog.
function stamp(ctx, w, h, { big = "", small = "" }) {
  const pad = 10;
  ctx.font = "700 26px -apple-system, system-ui, sans-serif";
  const bw = ctx.measureText(big).width;
  ctx.font = "600 12px -apple-system, system-ui, sans-serif";
  const sw = ctx.measureText(small).width;
  const boxW = Math.max(bw, sw) + pad * 2;
  const boxH = 52;
  const x = pad;
  const y = h - boxH - pad;
  ctx.fillStyle = "rgba(13, 21, 16, 0.62)";
  roundRect(ctx, x, y, boxW, boxH, 10);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 26px -apple-system, system-ui, sans-serif";
  ctx.fillText(big, x + pad, y + 28);
  ctx.fillStyle = "#bacdb8";
  ctx.font = "600 12px -apple-system, system-ui, sans-serif";
  ctx.fillText(small, x + pad, y + 44);
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ---------------- playback ---------------- */

async function decode(blob) {
  if ("createImageBitmap" in window) return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  await img.decode();
  URL.revokeObjectURL(url);
  return img;
}

// Plays frames onto a canvas. Frames are decoded one ahead, never all at once:
// 500 decoded frames would be a couple hundred MB on a phone.
export function play(canvas, blobs, fps, { onEnd, holdLastMs = 0 } = {}) {
  let stopped = false;
  let i = 0;
  const ctx = canvas.getContext("2d");
  let next = decode(blobs[0]);
  const step = async () => {
    if (stopped) return;
    let bmp;
    try {
      bmp = await next;
    } catch {
      bmp = null;
    }
    if (stopped) return bmp?.close?.();
    if (bmp) {
      if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
        canvas.width = bmp.width;
        canvas.height = bmp.height;
      }
      ctx.drawImage(bmp, 0, 0);
      bmp.close?.();
    }
    i += 1;
    if (i >= blobs.length) {
      setTimeout(() => !stopped && onEnd?.(), holdLastMs);
      return;
    }
    next = decode(blobs[i]);
    setTimeout(step, 1000 / fps);
  };
  step();
  return () => {
    stopped = true;
  };
}

// Records the canvas while the lapse plays, giving a real video file the student can keep.
export function exportSupported() {
  return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";
}
export async function exportVideo(canvas, blobs, fps) {
  const type = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error("No video format");
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_500_000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((resolve) => (rec.onstop = resolve));
  rec.start(250);
  await new Promise((resolve) => play(canvas, blobs, fps, { onEnd: resolve, holdLastMs: 1000 }));
  rec.stop();
  await done;
  stream.getTracks().forEach((t) => t.stop());
  const base = type.split(";")[0];
  return new File(chunks, `sarge-timelapse.${base === "video/mp4" ? "mp4" : "webm"}`, { type: base });
}

// iPhone: the share sheet offers "Save Video" to Photos. Elsewhere: a normal download.
export async function saveVideo(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "My Sarge time-lapse" });
      return "shared";
    } catch (e) {
      if (e?.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return "downloaded";
}
