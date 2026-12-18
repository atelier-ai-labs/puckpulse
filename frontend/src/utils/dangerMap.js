// Four pixels per foot on a 200 ft x 85 ft rink, with center ice at (0, 0).
export const point = ({ x, y }) => [400 + 4 * x, 170 - 4 * y];

// Add each attempt's xG to a Gaussian footprint, using the same 9 ft
// bandwidth and color scale for both ends, all periods and all filters.
const radius = 36;
const kernel = Array.from({ length: radius * 4 + 1 }, (_, n) => Math.exp(-0.5 * (n / radius) ** 2));
const colors = [
  [240, 245, 251], [166, 217, 255], [61, 203, 224], [255, 228, 103],
  [255, 125, 54], [210, 20, 51], [151, 10, 61],
];

export function dangerField(shots) {
  const field = new Float32Array(800 * 340);
  const reach = kernel.length - 1;
  for (const shot of shots) {
    const [x, y] = point(shot).map(Math.round);
    for (let j = Math.max(0, y - reach); j <= Math.min(339, y + reach); j++) {
      const weight = shot.xg * kernel[Math.abs(j - y)];
      for (let i = Math.max(0, x - reach); i <= Math.min(799, x + reach); i++) {
        field[j * 800 + i] += weight * kernel[Math.abs(i - x)];
      }
    }
  }
  return field;
}

export function drawDanger(ctx, shots) {
  const field = dangerField(shots);
  const image = ctx.createImageData(800, 340);
  for (let i = 0; i < field.length; i++) {
    const n = Math.min(5.999, Math.log1p(field[i] * 12) * 2.02);
    const k = Math.floor(n);
    const fraction = n - k;
    for (let c = 0; c < 3; c++) {
      image.data[i * 4 + c] = colors[k][c] * (1 - fraction) + colors[k + 1][c] * fraction;
    }
    image.data[i * 4 + 3] = 235;
  }
  ctx.putImageData(image, 0, 0);
}
