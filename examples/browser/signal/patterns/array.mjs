// Draw the same real Three.js instances with a small orthographic CPU projector, including in headless browsers.
import {
  BoxGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  Scene,
  Vector3,
} from 'three';

export function createArray(canvas) {
  const ctx = canvas.getContext('2d');
  const scene = new Scene(),
    camera = new OrthographicCamera(-5.7, 5.7, 3.2, -3.2, 0.1, 50);
  camera.position.set(6, 5.4, 8);
  camera.lookAt(0, 0.7, 0);
  camera.updateMatrixWorld();
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0xffffff }), 35);
  scene.add(mesh);
  const dummy = new Object3D(),
    matrix = new Matrix4(),
    color = new Color();
  const cube = Array.from(
    { length: 8 },
    (_, n) => new Vector3(n & 1 ? 0.5 : -0.5, n & 2 ? 0.5 : -0.5, n & 4 ? 0.5 : -0.5),
  );
  const faces = [
    [1, 3, 7, 5],
    [4, 5, 7, 6],
    [2, 6, 7, 3],
  ];
  return (progress) => {
    scene.rotation.y = (progress - 0.5) * 0.36;
    scene.updateMatrixWorld();
    const tiles = [];
    for (let i = 0; i < mesh.count; i++) {
      const x = (i % 7) - 3,
        z = Math.floor(i / 7) - 2;
      const wave = (0.5 + 0.5 * Math.cos(4.6 * progress - Math.hypot(x, z) * 0.98)) ** 3;
      const h = 0.24 + wave * 1.95;
      dummy.position.set(x * 0.82, h / 2, z * 0.82);
      dummy.scale.set(0.65, h, 0.65);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setRGB(0.15 + 0.57 * wave, 0.51 + 0.4 * wave, 0.49 - 0.26 * wave));
      mesh.getMatrixAt(i, matrix);
      matrix.premultiply(mesh.matrixWorld);
      const points = cube.map((v) => v.clone().applyMatrix4(matrix).project(camera));
      mesh.getColorAt(i, color);
      tiles.push({
        points,
        color: color.clone().multiply(mesh.material.color),
        depth: points.reduce((s, p) => s + p.z, 0) / 8,
      });
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const tile of tiles.sort((a, b) => b.depth - a.depth))
      faces.forEach((face, index) => {
        ctx.beginPath();
        face.forEach((j, n) => {
          const p = tile.points[j],
            x = ((1 + p.x) * canvas.width) / 2,
            y = ((1 - p.y) * canvas.height) / 2;
          if (n) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = '#' + tile.color.clone().multiplyScalar([0.48, 0.72, 1][index]).getHexString();
        ctx.fill();
        ctx.strokeStyle = '#19312f';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      });
  };
}
