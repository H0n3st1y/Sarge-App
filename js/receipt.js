// Draw at integer pixel boundaries for both the dashboard and exported cards.
export function bear(ctx, x, y, scale, mood, outfit) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const rect = (color, ...args) => { ctx.fillStyle = color; ctx.fillRect(...args); };
  const ink = "#38291f", fur = "#bc7e4c", gold = "#ffcb59";
  for (const left of [2, 13]) {
    rect(ink, left, 3, 5, 5);
    rect("#e79a72", left + 1, 4, 3, 3);
  }
  rect(ink, 3, 5, 14, 13);
  rect(ink, 1, 7, 18, 9);
  rect(fur, 4, 6, 12, 11);
  rect(fur, 2, 8, 16, 7);
  rect("#ffe3b5", 6, 11, 8, 5);
  rect(ink, 9, 11, 2, 1);
  for (const left of [5, 13]) {
    rect(ink, left, 9, 2, mood === "disappointed" ? 1 : 2);
    if (mood === "worried") rect(ink, left + (left === 5 ? 1 : 0), 7, 1, 1);
  }
  rect(ink, 9, 14, 2, 1);
  if (mood !== "okay") for (const left of [8, 11]) rect(ink, left, mood === "proud" ? 13 : 15, 1, 1);
  if (outfit === "Beanie") {
    rect("#235f51", 5, 2, 10, 4);
    rect("#89bea0", 3, 5, 14, 2);
    rect("#fff2cd", 9, 0, 2, 2);
  } else if (outfit === "Scarf") {
    rect("#bd4832", 3, 16, 14, 2);
    rect("#ea795a", 13, 16, 3, 4);
  } else if (outfit === "Crown") {
    rect(gold, 5, 3, 10, 3);
    for (const i of [5, 9, 13]) rect(gold, i, 1, 2, 2);
  }
  ctx.restore();
}

// The bear out on the water, on a 30 by 22 grid. The lowest rows are under the surface, so they are faint.
export function boat(ctx, x, y, scale, mood, outfit) {
  bear(ctx, x + 3 * scale, y, scale, mood, outfit);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const rect = (color, ...args) => { ctx.fillStyle = color; ctx.fillRect(...args); };
  const ink = "#38291f", wood = "#a8693c", light = "#d9a066", stripe = "#9b3b3b";
  rect(ink, 25, 3, 1, 13);
  [["#a3cc93", 3], ["#a3cc93", 2], ["#7d9b76", 1]].forEach(([color, wide], i) => rect(color, 26, 3 + i, wide + 1, 1));
  rect(ink, 0, 16, 28, 2);
  rect(light, 1, 16, 26, 1);
  rect(wood, 1, 17, 26, 1);
  rect(ink, 1, 18, 26, 1);
  rect(stripe, 2, 18, 24, 1);
  rect(ink, 2, 19, 24, 1);
  rect(wood, 3, 19, 22, 1);
  ctx.globalAlpha = .4;
  rect(ink, 3, 20, 22, 1);
  rect(wood, 5, 20, 18, 1);
  rect(ink, 6, 21, 16, 1);
  ctx.restore();
}

export const designs = ["Forest", "Sunrise", "Midnight"];
export function draw(canvas, stats, outfit, design) {
  const ctx = canvas.getContext("2d");
  const [bg, ink, accent, ridge] = [
    ["#103c30", "#fafff0", "#c5e6b3", "#296751"],
    ["#ffedd4", "#573123", "#994c23", "#edbb8f"],
    ["#171e39", "#fffaff", "#cebfff", "#353d69"],
  ][Math.max(0, designs.indexOf(design))];
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 900, 1080);
  ctx.fillStyle = ridge;
  ctx.beginPath();
  for (const [x, y] of [[0, 950], [280, 806], [540, 949], [763, 840], [900, 922], [900, 1080], [0, 1080]]) ctx.lineTo(x, y);
  ctx.fill();
  const text = (value, x, y, size, color = ink) => {
    ctx.fillStyle = color;
    ctx.font = `600 ${size}px Lexend, system-ui, sans-serif`;
    ctx.fillText(value, x, y);
  };
  text("SARGE   /   " + stats.date, 60, 96, 32, accent);
  text("Slip Receipt", 54, 206, 84);
  const rows = [["Blocks planned", stats.planned], ["Blocks finished", stats.finished],
    ["Slips", stats.slips], ["Longest focus streak", stats.longest + " min"]];
  rows.forEach(([label, value], i) => {
    const y = 334 + i * 108;
    text(label, 60, y, 42);
    ctx.textAlign = "right";
    text(value, 840, y, 50, accent);
    ctx.textAlign = "left";
  });
  text("Bear mood · " + stats.mood, 60, 788, 38);
  bear(ctx, 558, 690, 14, stats.mood, outfit);
}

export async function share(canvas) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("No image");
  const file = new File([blob], "Sarge-receipt.png", { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ title: "Slip Receipt", files: [file] });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  const link = document.createElement("a");
  link.download = file.name;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
