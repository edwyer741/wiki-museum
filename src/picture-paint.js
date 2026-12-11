// Pictures with see-through parts (logos, diagrams) sit on white, as they do
// on Wikipedia; left see-through, they would show black in the museum.
export function paintPicture(ctx, img, w, h) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
}
