// One fictional city, shared by the three delivery slips. Map coordinates are
// in a 600 × 288 print area. A stop indexes its actual vertex on the route.
const depot = [65, 217];
export const plates = [
  {
    id: 'orbit', name: 'Orbit', jp: '港湾便', number: '01', mission: '灯台へ海図を届ける',
    path: [depot, [127,217], [174,170], [269,170], [295,196], [392,196], [434,238], [531,238]],
    stops: [{name:'印刷所', vertex:0, minutes:0}, {name:'水門', vertex:3, minutes:7}, {name:'灯台', vertex:7, minutes:18}],
  },
  {
    id: 'fold', name: 'Fold', jp: '劇場便', number: '02', mission: '劇場へ台本を届ける',
    path: [depot, [103,179], [103,133], [162,74], [233,74], [278,119], [335,119], [399,55], [451,55]],
    stops: [{name:'印刷所', vertex:0, minutes:0}, {name:'中央広場', vertex:3, minutes:5}, {name:'劇場', vertex:8, minutes:14}],
  },
  {
    id: 'echo', name: 'Echo', jp: '丘陵便', number: '03', mission: '天文台へ星図を届ける',
    path: [depot, [143,217], [210,150], [286,150], [336,100], [389,100], [438,149], [505,149], [544,110]],
    stops: [{name:'印刷所', vertex:0, minutes:0}, {name:'東橋', vertex:4, minutes:8}, {name:'天文台', vertex:8, minutes:21}],
  },
];
export const inks = [
  {id: 'cobalt', name: 'Cobalt', field: '#303491', light: '#e4ff68'},
  {id: 'plum', name: 'Plum', field: '#743150', light: '#ffcc92'},
  {id: 'pine', name: 'Pine', field: '#145b53', light: '#b8ffdd'},
];
export function arrival(minutes) {
  const total = 22 * 60 + 10 + minutes;
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

function trace(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
}
function stroke(ctx, path, color, width) {
  trace(ctx, path);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function city(ctx, ink) {
  const paper = '#fff7e6';
  ctx.fillStyle = ink.field;
  ctx.fillRect(0, 0, 600, 288);
  // Group building footprints into blocks and leave avenues between them.
  ctx.save();
  ctx.rotate(-0.17);
  ctx.fillStyle = paper;
  for (let row = 0; row < 12; row++) for (let col = -2; col < 19; col++) {
    const x = col * 42 + (row % 3) * 4, y = row * 37 - 10;
    const alley = (row + col) % 4 === 0 ? 10 : 5;
    ctx.globalAlpha = 0.13;
    ctx.fillRect(x, y, 33, 27);
    ctx.globalAlpha = 0.20;
    ctx.fillRect(x+2, y+2, 16, 20);
    ctx.fillRect(x+19, y+alley, 12, 23-alley);
  }
  ctx.restore();
  const river = [[355,-30],[334,20],[347,66],[332,110],[302,140],[294,160],[273,188],[259,239],[205,300]];
  ctx.lineJoin = 'round';
  stroke(ctx, river, paper, 34);
  stroke(ctx, river, '#29263f', 31);
  ctx.save();
  ctx.setLineDash([8,7]);
  stroke(ctx, river, '#817c98', 1);
  ctx.restore();
  // The roads and bridges match the alignments used by all three couriers.
  for (const route of plates) {
    stroke(ctx, route.path, '#211d31', 10);
    stroke(ctx, route.path, '#a39bb1', 3);
  }
}

export function drawPlate(canvas, route, ink) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(canvas.width / 600, 0, 0, canvas.height / 288, 0, 0);
  city(ctx, ink);
  ctx.lineCap = 'round';
  stroke(ctx, route.path, '#1e192a', 14);
  stroke(ctx, route.path, ink.light, 8);
  route.stops.forEach((stop, i) => {
    const [x,y] = route.path[stop.vertex];
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, 2 * Math.PI);
    ctx.fillStyle = i === 2 ? ink.light : '#fff7e6';
    ctx.fill();
    ctx.strokeStyle = '#211c2a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#211c2a';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i+1), x, y+1);
  });
}
