// Three inked surfaces built from a shared rectangular mesh. Sort the faces
// back to front so the overprinting and occlusion are identical at every DPI.
export const plates = [
  {id: 'orbit', name: 'Orbit', jp: '軌道', number: '01', description: 'ねじれた軌道が交差する'},
  {id: 'fold', name: 'Fold', jp: '折層', number: '02', description: '蛇腹のリボンが折り重なる'},
  {id: 'echo', name: 'Echo', jp: '残響', number: '03', description: '等高線が波紋のように広がる'},
];
export const inks = [
  {id: 'cobalt', name: 'Cobalt', field: '#3434bb', light: '#dfff69'},
  {id: 'plum', name: 'Plum', field: '#743150', light: '#ffcc92'},
  {id: 'pine', name: 'Pine', field: '#145b53', light: '#a8f8db'},
];
const tau = 2 * Math.PI;
function surface(id, u, v) {
  const a = u * tau, b = v * tau;
  if (id === 'echo') {
    const r = 0.25 + v * 1.02;
    return [r * Math.cos(a), r * Math.sin(a), 0.23 * Math.cos(18 * r - 3 * a) + 0.42 * (1 - v)];
  }
  if (id === 'fold') {
    const t = (u - 0.5) * 5.7;
    const w = (v - 0.5) * 0.66;
    return [0.40 * t + w * Math.sin(1.9 * t), 0.66 * Math.sin(1.85 * t) + w * Math.cos(t),
      0.64 * Math.cos(1.85 * t) + w * Math.sin(t)];
  }
  // A tube around the torus-knot centreline, using the radial direction and
  // the tangent to construct the tube's local frame.
  const r = 0.74 + 0.31 * Math.cos(3 * a);
  const z = 0.39 * Math.sin(3 * a);
  const slope = 1.17 * Math.cos(3 * a);
  const len = Math.hypot(2 * r, slope);
  const h = 0.245 * Math.cos(b), s = 0.245 * Math.sin(b);
  return [(r + h) * Math.cos(2 * a) - s * Math.sin(2 * a) * slope / len,
    (r + h) * Math.sin(2 * a) + s * Math.cos(2 * a) * slope / len, z - s * 2 * r / len];
}

export function drawPlate(canvas, id, ink) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rows = id === 'echo' ? 76 : 112, cols = id === 'orbit' ? 14 : 18;
  const points = Array.from({length: rows + 1}, (_, i) =>
    Array.from({length: cols + 1}, (_, j) => {
      const [x,y,z] = surface(id, i / rows, j / cols);
      const pitch = id === 'echo' ? 0.9 : 0.62;
      const h = y * Math.cos(pitch) - z * Math.sin(pitch);
      const depth = y * Math.sin(pitch) + z * Math.cos(pitch);
      const scale = 169 * (1 + depth * 0.055);
      return [250 + scale * (x * 0.966 - h * 0.259), 198 - scale * (x * 0.259 + h * 0.966), depth];
    }));
  const faces = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const p = [points[i][j], points[i+1][j], points[i+1][j+1], points[i][j+1]];
    const shade = (p[1][0]-p[0][0]) * (p[3][1]-p[0][1]) - (p[1][1]-p[0][1]) * (p[3][0]-p[0][0]);
    const stripe = (id === 'echo' ? j : i) % (id === 'fold' ? 8 : 5);
    const dark = '#1a1429', paper = '#fff4d9';
    const color = shade < 0 ? (stripe === 0 ? ink.light : dark) : (stripe === 0 ? dark : stripe === 1 ? paper : ink.light);
    faces.push({p, color, depth: p.reduce((sum, point) => sum + point[2], 0) / 4});
  }
  ctx.setTransform(canvas.width / 500, 0, 0, canvas.height / 396, 0, 0);
  ctx.clearRect(0, 0, 500, 396);
  ctx.lineWidth = 0.9;
  for (const {p, color} of faces.sort((a,b) => a.depth - b.depth)) {
    ctx.beginPath();
    ctx.moveTo(p[0][0],p[0][1]);
    for (const [x,y] of p.slice(1)) ctx.lineTo(x,y);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.fill();
    ctx.stroke();
  }
}
