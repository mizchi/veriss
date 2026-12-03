import {bridgeWait} from './schedule.mjs';

// One fictional city, shared by the three delivery slips. Map coordinates are
// in a 600 × 288 print area. A stop indexes its actual vertex on the route.
const depot = [65, 217];
export const plates = [
  {
    id: 'orbit', name: 'Orbit', jp: '港湾便', number: '01', mission: '灯台へ海図を届ける',
    deadline: 25, bridgeVertex: 4, toBridge: 3,
    bypass: [[245,194], [245,228], [278,261], [366,261], [403,224]],
    path: [depot, [127,217], [174,170], [269,170], [295,196], [392,196], [420,224], [451,224]],
    stops: [{name:'印刷所', vertex:0, minutes:0}, {name:'水門', vertex:3, minutes:7}, {name:'灯台', vertex:7, minutes:18}],
  },
  {
    id: 'fold', name: 'Fold', jp: '劇場便', number: '02', mission: '劇場へ台本を届ける',
    deadline: 21, bridgeVertex: 6, toBridge: 3,
    bypass: [[205,31], [310,31], [337,58], [358,58], [390,26], [422,26]],
    path: [depot, [103,179], [103,133], [162,74], [233,74], [278,119], [335,119], [399,55], [451,55]],
    stops: [{name:'印刷所', vertex:0, minutes:0}, {name:'中央広場', vertex:3, minutes:5}, {name:'劇場', vertex:8, minutes:14}],
  },
  {
    id: 'echo', name: 'Echo', jp: '丘陵便', number: '03', mission: '天文台へ星図を届ける',
    deadline: 28, bridgeVertex: 5, toBridge: 2,
    bypass: [[308,72], [308,39], [367,39], [395,67], [395,97], [422,124]],
    path: [depot, [143,217], [210,150], [286,150], [336,100], [389,100], [414,125], [434,145], [451,145]],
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
  // A two-colour axonometric city. The lighter roofs and strips of lit windows
  // distinguish the built-up districts from the open water and bridges.
  ctx.save();
  ctx.rotate(-0.15);
  for (let row = 0; row < 12; row++) for (let col = -2; col < 20; col++) {
    const x = col * 35 + (row % 2) * 10, y = row * 32 - 14;
    const seed = Math.abs(row * 17 + col * 31);
    if (seed % 11 === 0) continue;
    const w = 16 + seed % 10, d = 5 + seed % 4, h = 6 + seed % 13;
    ctx.fillStyle = '#151029';
    ctx.globalAlpha = .58;
    ctx.fillRect(x, y, w, h);
    trace(ctx, [[x+w,y],[x+w+d,y-d],[x+w+d,y+h-d],[x+w,y+h]]);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = paper;
    ctx.globalAlpha = .27;
    trace(ctx, [[x,y],[x+d,y-d],[x+w+d,y-d],[x+w,y]]);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = .42;
    for (let window = 3; window < w-2; window += 6) ctx.fillRect(x + window, y+3, 2, 2);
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
  ctx.save();
  ctx.globalAlpha = .4;
  stroke(ctx, [[316,127],[331,126]], paper, 1);
  stroke(ctx, [[270,211],[279,210]], paper, 1);
  ctx.restore();
  // The roads and bridges match the alignments used by all three couriers.
  for (const route of plates) {
    stroke(ctx, route.path, '#211d31', 10);
    stroke(ctx, route.path, '#a39bb1', 3);
  }
}

// Stencil silhouettes sit at the corresponding destinations on every plate.
function drawLandmark(ctx, route, active, ink) {
  const [x, y] = route.path.at(-1);
  ctx.save();
  ctx.translate(x - 32, y - 10);
  ctx.fillStyle = active ? ink.light : '#d3cbd5';
  ctx.strokeStyle = '#211c2a';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  function silhouette(points) {
    trace(ctx, points);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  if (route.id === 'orbit') {
    ctx.save();
    ctx.fillStyle = ink.light;
    ctx.globalAlpha = active ? .38 : .12;
    trace(ctx, [[0,-32],[-54,-44],[-66,-22]]);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    silhouette([[-13,0],[13,0],[7,-25],[-7,-25]]);
    silhouette([[-8,-25],[-8,-34],[0,-40],[8,-34],[8,-25]]);
    stroke(ctx, [[-10,-9],[9,-16]], '#211c2a', 5);
    stroke(ctx, [[-11,-26],[11,-26]], '#211c2a', 3);
  } else if (route.id === 'fold') {
    silhouette([[-18,-22],[0,-34],[18,-22]]);
    silhouette([[-16,-19],[16,-19],[16,0],[-16,0]]);
    for (const column of [-10,0,10]) stroke(ctx, [[column,-16],[column,-3]], '#211c2a', 3);
  } else {
    ctx.beginPath();
    ctx.arc(0,-8,17,Math.PI,2*Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    silhouette([[-17,-7],[17,-7],[17,0],[-17,0]]);
    stroke(ctx, [[-5,-23],[5,-9]], '#211c2a', 4);
  }
  ctx.restore();
}

// Cache the city and planned route. Repaint the bridge, travelled road and parcels as the clock advances.
export function preparePlate(canvas, plate, ink, plan) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const sheet = document.createElement('canvas');
  sheet.width = canvas.width;
  sheet.height = canvas.height;
  const base = sheet.getContext('2d');
  if (!base) return;
  base.setTransform(sheet.width / 600, 0, 0, sheet.height / 288, 0, 0);
  city(base, ink);
  const bypass = [plate.path[plate.stops[1].vertex], ...plate.bypass, plate.path.at(-1)];
  stroke(base, bypass, '#211d31', 9);
  stroke(base, bypass, '#a39bb1', 3);
  base.lineCap = 'round';
  stroke(base, plan.path, '#211c2a', 13);
  stroke(base, plan.path, '#fffae6', 7);
  base.setLineDash([5, 10]);
  stroke(base, plan.path, ink.field, 3);
  base.setLineDash([]);
  for (const destination of plates) drawLandmark(base, destination, destination.id === plate.id, ink);

  return function paint(position, minute, loaded) {
    ctx.setTransform(canvas.width / 600, 0, 0, canvas.height / 288, 0, 0);
    ctx.drawImage(sheet, 0, 0, 600, 288);
    ctx.lineCap = ctx.lineJoin = 'round';
    const travelled = [...plan.path.slice(0, position.vertex + 1), [position.x, position.y]];
    stroke(ctx, travelled, ink.light, 8);
    for (const stop of plan.stops) {
      const [x,y] = plan.path[stop.vertex];
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.fillStyle = stop.vertex <= position.vertex ? ink.light : '#fff7e6';
      ctx.fill();
      ctx.strokeStyle = '#211c2a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const [bx, by] = plate.path[plate.bridgeVertex];
    const closed = bridgeWait(minute) > 0;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(closed ? -0.75 : 0);
    ctx.fillStyle = '#211c2a';
    ctx.fillRect(-12, -4, 24, 8);
    ctx.fillStyle = closed ? '#ffad75' : '#fff7e6';
    for (const x of [-10, -3, 4]) ctx.fillRect(x, -2, 4, 4);
    ctx.restore();
    // The parcel's folded flap and diagonal tape stay legible at phone size.
    ctx.save();
    ctx.translate(position.x, position.y);
    ctx.rotate(-0.16);
    ctx.fillStyle = '#211c2a';
    if (loaded) {
      ctx.fillRect(-9, -18, 32, 26);
      ctx.fillStyle = '#fff7e6';
      ctx.fillRect(-7, -16, 28, 22);
      ctx.fillStyle = '#211c2a';
    }
    ctx.fillRect(-15, -12, 32, 26);
    ctx.fillStyle = ink.light;
    ctx.fillRect(-13, -11, 27, 22);
    stroke(ctx, [[-12,-9],[0,1],[13,-9]], '#211c2a', 2);
    ctx.restore();
  };
}
