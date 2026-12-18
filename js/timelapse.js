// Sarge time-lapse: grabs a camera frame every few seconds while you focus,
// plays them back fast with the Sarge timer burned in, and exports a video file to share.
// Frames are small JPEGs kept in memory while recording, then saved to IndexedDB (js/store.js).

import { TL_FPS, TL_MAX_FRAMES, thinFrames, countdown, speedLabel } from "./core.js";

const MAX_SIDE = 640; // frame size on the long edge. Small enough to keep 900 frames on a phone.
const JPEG_Q = 0.72;

/* ---------------- recorder ---------------- */

export const TL = {
  stream: null,
  video: null,
  facing: "user",
  timer: null,
  frames: [],
  times: [],
  interval: 1,
  paused: false,
  owner: null, // "focus" or a scheduled session id
  getElapsed: null,
  canvas: null,
  w: 0,
  h: 0,

  supported() {
    return Boolean(navigator.mediaDevices?.getUserMedia);
  },
  get active() {
    return Boolean(this.stream && this.owner);
  },

  async open(facing = this.facing) {
    this.facing = facing;
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    if (!this.video) {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.autoplay = true;
      v.setAttribute("playsinline", "");
      v.setAttribute("muted", "");
      v.className = "cam-feed";
      this.video = v;
    }
    this.video.classList.toggle("mirror", facing === "user");
    this.video.srcObject = this.stream;
    await this.video.play().catch(() => {});
  },

  async start({ interval, getElapsed, owner }) {
    if (!this.stream) await this.open();
    this.frames = [];
    this.times = [];
    this.interval = interval;
    this.getElapsed = getElapsed;
    this.owner = owner;
    this.paused = false;
    this.w = 0;
    this.grab();
  },

  async flip() {
    if (!this.stream) return;
    this.stream.getTracks().forEach((t) => t.stop());
    await this.open(this.facing === "user" ? "environment" : "user");
  },

  pause() {
    this.paused = true;
  },
  resume() {
    this.paused = false;
  },

  grab() {
    clearTimeout(this.timer);
    const v = this.video;
    // Skip frames while paused, while Sarge is in the background, or before the camera is ready.
    if (!this.paused && !document.hidden && v && v.readyState >= 2 && v.videoWidth) {
      if (!this.w) {
        const k = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
        this.w = Math.round(v.videoWidth * k);
        this.h = Math.round(v.videoHeight * k);
        this.canvas = Object.assign(document.createElement("canvas"), { width: this.w, height: this.h });
      }
      const ctx = this.canvas.getContext("2d");
      ctx.save();
      if (this.facing === "user") {
        // Keep the video matching the mirrored preview the student saw.
        ctx.translate(this.w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(v, 0, 0, this.w, this.h);
      ctx.restore();
      const at = this.getElapsed ? this.getElapsed() : 0;
      this.canvas.toBlob((blob) => {
        if (!blob || !this.owner) return;
        this.frames.push(blob);
        this.times.push(at);
        if (this.frames.length >= TL_MAX_FRAMES) Object.assign(this, thinFrames(this.frames, this.times, this.interval));
      }, "image/jpeg", JPEG_Q);
    }
    if (this.stream) this.timer = setTimeout(() => this.grab(), (this.frames.length ? this.interval : 0.6) * 1000);
  },

  // Puts the live camera preview into a slot on screen. Moving a <video> pauses it, so play again.
  attach(slot) {
    if (!this.video || !slot || this.video.parentNode === slot) return;
    slot.prepend(this.video);
    this.video.play().catch(() => {});
  },

  // Stops the camera and returns what was recorded.
  stop() {
    clearTimeout(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) {
      this.video.srcObject = null;
      this.video.remove();
    }
    const rec = { frames: this.frames, times: this.times, interval: this.interval, w: this.w, h: this.h };
    this.frames = [];
    this.times = [];
    this.owner = null;
    this.getElapsed = null;
    return rec;
  },
};

/* ---------------- thumbnails ---------------- */

export async function thumbnail(blob, side = 220) {
  const bmp = await createImageBitmap(blob);
  const k = side / Math.max(bmp.width, bmp.height);
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c.toDataURL("image/jpeg", 0.7);
}

/* ---------------- Sarge overlay ---------------- */

const GREEN = "#487f5a";
const GREEN_2 = "#82a07f";
const GREEN_3 = "#bacdb8";
const ROUND = '-apple-system, "SF Pro Rounded", ui-rounded, "Segoe UI", sans-serif';

function chevrons(ctx, x, y, size) {
  // The Sarge mark: three stacked chevrons, darkest on top.
  const k = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.lineWidth = 11;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  [[33, GREEN], [60, GREEN_2], [87, GREEN_3]].forEach(([yy, color]) => {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(14, yy);
    ctx.lineTo(50, yy - 21);
    ctx.lineTo(86, yy);
    ctx.stroke();
  });
  ctx.restore();
}

function pill(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// meta: { subject, title, plannedMin, interval, createdAt }
export function drawOverlay(ctx, w, h, elapsedMs, meta) {
  const u = Math.min(w, h) / 360;
  const band = 92 * u;
  // Soft dark band at the bottom so the timer reads on any background.
  const g = ctx.createLinearGradient(0, h - band * 1.6, 0, h);
  g.addColorStop(0, "rgba(10,20,14,0)");
  g.addColorStop(1, "rgba(10,20,14,0.78)");
  ctx.fillStyle = g;
  ctx.fillRect(0, h - band * 1.6, w, band * 1.6);

  // Brand: mark + wordmark, bottom left.
  const pad = 16 * u;
  chevrons(ctx, pad - 4 * u, h - pad - 40 * u, 34 * u);
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "alphabetic";
  ctx.font = `700 ${17 * u}px ${ROUND}`;
  ctx.fillText("Sarge", pad + 34 * u, h - pad - 20 * u);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = `600 ${11.5 * u}px ${ROUND}`;
  const sub = [meta.subject, new Date(meta.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })].filter(Boolean).join(" · ");
  ctx.fillText(sub, pad + 34 * u, h - pad - 5 * u);

  // Timer, bottom right. Counts up: the time you actually put in.
  ctx.textAlign = "right";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${38 * u}px ${ROUND}`;
  ctx.fillText(countdown(elapsedMs), w - pad, h - pad - 6 * u);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = `600 ${11 * u}px ${ROUND}`;
  ctx.fillText(meta.plannedMin ? `of ${meta.plannedMin} min focus` : "focused", w - pad, h - pad + 8 * u);
  ctx.textAlign = "left";

  // Progress rail along the very bottom, in Sarge green.
  const p = meta.plannedMin ? Math.min(1, elapsedMs / (meta.plannedMin * 60000)) : 1;
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(0, h - 4 * u, w, 4 * u);
  ctx.fillStyle = GREEN_2;
  ctx.fillRect(0, h - 4 * u, w * p, 4 * u);

  // Speed tag, top right.
  const tag = speedLabel(meta.interval);
  ctx.font = `700 ${11 * u}px ${ROUND}`;
  const tw = ctx.measureText(tag).width + 16 * u;
  ctx.fillStyle = "rgba(10,20,14,0.55)";
  pill(ctx, w - pad - tw, pad, tw, 22 * u, 11 * u);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(tag, w - pad - tw + 8 * u, pad + 15 * u);
}

// Last second of the export: a Sarge end card over the final frame.
function drawEndCard(ctx, w, h, meta, focusMin) {
  const u = Math.min(w, h) / 360;
  ctx.fillStyle = "rgba(13,21,16,0.82)";
  ctx.fillRect(0, 0, w, h);
  chevrons(ctx, w / 2 - 30 * u, h / 2 - 92 * u, 60 * u);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${46 * u}px ${ROUND}`;
  ctx.fillText(`${focusMin} min`, w / 2, h / 2 + 18 * u);
  ctx.fillStyle = GREEN_3;
  ctx.font = `600 ${15 * u}px ${ROUND}`;
  ctx.fillText(`${meta.subject ? `${meta.subject} · ` : ""}focused with Sarge`, w / 2, h / 2 + 44 * u);
  ctx.textAlign = "left";
}

/* ---------------- playback ---------------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Draws frames one after another at fps, decoding a few ahead so playback stays smooth.
async function playFrames(rec, meta, canvas, { signal, onProgress, fps = TL_FPS }) {
  const ctx = canvas.getContext("2d");
  const n = rec.frames.length;
  const queue = [];
  const want = (i) => (i < n ? createImageBitmap(rec.frames[i]) : null);
  for (let i = 0; i < 4; i++) queue.push(want(i));
  const t0 = performance.now();
  let last = null;
  for (let i = 0; i < n; i++) {
    if (signal?.aborted) break;
    const bmp = await queue.shift();
    queue.push(want(i + 4));
    const due = t0 + (i * 1000) / fps;
    const wait = due - performance.now();
    if (wait > 0) await sleep(wait);
    if (signal?.aborted) {
      bmp?.close?.();
      break;
    }
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    drawOverlay(ctx, canvas.width, canvas.height, rec.times[i] || 0, meta);
    last?.close?.();
    last = bmp;
    onProgress?.((i + 1) / n);
  }
  // Drain anything still decoding.
  for (const p of queue) p?.then((b) => b?.close?.());
  return last;
}

// An in-app player bound to a <canvas>. Loops until destroyed.
export function createPlayer(canvas, rec, meta) {
  canvas.width = rec.w;
  canvas.height = rec.h;
  let ctrl = null;
  let playing = false;
  const api = {
    get playing() {
      return playing;
    },
    async play() {
      if (playing || !rec.frames.length) return;
      playing = true;
      canvas.closest(".tl-player")?.classList.add("playing");
      while (playing) {
        ctrl = new AbortController();
        const last = await playFrames(rec, meta, canvas, { signal: ctrl.signal });
        last?.close?.();
        if (playing) await sleep(700);
      }
    },
    pause() {
      playing = false;
      ctrl?.abort();
      canvas.closest(".tl-player")?.classList.remove("playing");
    },
    destroy() {
      api.pause();
    },
  };
  // Show a still first so the card isn't blank.
  const mid = rec.frames[Math.floor(rec.frames.length / 2)] || rec.frames[0];
  if (mid) {
    createImageBitmap(mid).then((bmp) => {
      if (playing) return bmp.close?.();
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      drawOverlay(ctx, canvas.width, canvas.height, rec.times[Math.floor(rec.frames.length / 2)] || 0, meta);
      bmp.close?.();
    });
  }
  return api;
}

/* ---------------- export ---------------- */

export function canExport() {
  const c = document.createElement("canvas");
  return typeof c.captureStream === "function" && typeof window.MediaRecorder === "function";
}

// Records the playback into a real video file. MediaRecorder runs in real time,
// so a 30 second time-lapse takes about 30 seconds to make.
export async function exportVideo(rec, meta, focusMin, onProgress) {
  if (!canExport()) throw new Error("This browser can't make video files.");
  const canvas = Object.assign(document.createElement("canvas"), { width: rec.w, height: rec.h });
  // Safari only paints canvases that are in the document.
  canvas.className = "offscreen";
  document.body.append(canvas);
  try {
    const types = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported?.(t));
    const stream = canvas.captureStream(TL_FPS);
    const mr = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 5_000_000 } : undefined);
    const chunks = [];
    mr.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
    const stopped = new Promise((r) => (mr.onstop = r));
    // Paint the first frame before recording starts so the video doesn't open on black.
    const first = await createImageBitmap(rec.frames[0]);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(first, 0, 0, rec.w, rec.h);
    first.close?.();
    mr.start(500);
    const last = await playFrames(rec, meta, canvas, { onProgress: (p) => onProgress?.(p * 0.92) });
    if (last) {
      ctx.drawImage(last, 0, 0, rec.w, rec.h);
      last.close?.();
    }
    drawEndCard(ctx, rec.w, rec.h, meta, focusMin);
    for (let i = 0; i < 6; i++) {
      // Repaint so the encoder keeps getting frames during the end card.
      await sleep(250);
      ctx.fillStyle = "rgba(0,0,0,0.001)";
      ctx.fillRect(0, 0, 1, 1);
      onProgress?.(0.92 + (i + 1) * 0.013);
    }
    mr.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
    const type = (mr.mimeType || mimeType || "video/webm").split(";")[0];
    return new Blob(chunks, { type });
  } finally {
    canvas.remove();
  }
}
