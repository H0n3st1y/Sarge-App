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
