import { DoubleSide, Matrix4, Vector3 } from "three";

const light = new Vector3(-.38, .88, .37).normalize();
const position = new Vector3();
const direction = new Vector3();
const edge = new Vector3();
const modelProjection = new Matrix4();

function boxFaces(index) {
  const faces = [];
  for (let offset = 0; offset < index.count; offset += 6) {
    faces.push([index.getX(offset), index.getX(offset + 1), index.getX(offset + 4), index.getX(offset + 2)]);
  }
  return faces;
}

const geometryFaces = new WeakMap();
function getFaces(geometry) {
  if (!geometryFaces.has(geometry)) {
    const index = geometry.index;
    const faces = geometry.type === "BoxGeometry" ? boxFaces(index) : [];
    if (geometry.type !== "BoxGeometry") {
      const length = index?.count ?? geometry.attributes.position.count;
      for (let offset = 0; offset < length; offset += 3) {
        faces.push(index
          ? [index.getX(offset), index.getX(offset + 1), index.getX(offset + 2)]
          : [offset, offset + 1, offset + 2]);
      }
    }
    geometryFaces.set(geometry, faces);
  }
  return geometryFaces.get(geometry);
}

function colorOf(material, brightness) {
  const hex = material.color.getHex();
  const channel = (shift) => Math.min(255, Math.round(((hex >> shift) & 255) * brightness));
  return `rgb(${channel(16)},${channel(8)},${channel(0)})`;
}

function collect(mesh, viewProjection, width, height, polygons) {
  if (!mesh.isMesh || !mesh.visible) return;
  const depthBias = mesh.userData.depthBias ?? 0;
  const { geometry, material, matrixWorld } = mesh;
  const vertices = geometry.attributes.position;
  modelProjection.multiplyMatrices(viewProjection, matrixWorld);
  const projected = [];
  for (let index = 0; index < vertices.count; index++) {
    position.fromBufferAttribute(vertices, index).applyMatrix4(modelProjection);
    projected.push([(position.x * .5 + .5) * width, (.5 - position.y * .5) * height, position.z]);
  }

  if (material.map?.image && geometry.type === "PlaneGeometry") {
    const points = [projected[0], projected[1], projected[2]];
    const depth = points.reduce((sum, point) => sum + point[2], 0) / 3;
    polygons.push({ points, depth: depth + depthBias, texture: material.map.image });
    return;
  }

  for (const face of getFaces(geometry)) {
    const points = face.map((index) => projected[index]);
    const [a, b, c] = points;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < .02 || (area > 0 && material.side !== DoubleSide)) continue;

    let brightness = 1;
    if (!material.isMeshBasicMaterial) {
      position.fromBufferAttribute(vertices, face[0]).applyMatrix4(matrixWorld);
      direction.fromBufferAttribute(vertices, face[1]).applyMatrix4(matrixWorld).sub(position);
      edge.fromBufferAttribute(vertices, face[2]).applyMatrix4(matrixWorld).sub(position);
      direction.cross(edge).normalize();
      brightness = .74 + Math.max(0, direction.dot(light)) * .36;
    }
    const depth = points.reduce((sum, point) => sum + point[2], 0) / points.length;
    polygons.push({ points, depth: depth + depthBias, color: colorOf(material, brightness), opacity: material.transparent ? material.opacity : 1 });
  }
}

function boundsOf(polygons) {
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const { points, texture } of polygons) {
    const corners = texture
      ? [...points, [points[1][0] + points[2][0] - points[0][0], points[1][1] + points[2][1] - points[0][1]]]
      : points;
    for (const [x, y] of corners) {
      bounds.left = Math.min(bounds.left, x - 1);
      bounds.top = Math.min(bounds.top, y - 1);
      bounds.right = Math.max(bounds.right, x + 1);
      bounds.bottom = Math.max(bounds.bottom, y + 1);
    }
  }
  return bounds;
}

function overlaps(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function paint(ctx, polygon) {
  const { points, texture } = polygon;
  if (texture) {
    const [origin, right, down] = points;
    ctx.save();
    ctx.transform(
      (right[0] - origin[0]) / texture.width, (right[1] - origin[1]) / texture.width,
      (down[0] - origin[0]) / texture.height, (down[1] - origin[1]) / texture.height,
      origin[0], origin[1],
    );
    ctx.drawImage(texture, 0, 0);
    ctx.restore();
    return;
  }
  ctx.globalAlpha = polygon.opacity;
  ctx.fillStyle = polygon.color;
  ctx.strokeStyle = polygon.color;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function createSoftwareRenderer() {
  const domElement = document.createElement("canvas");
  const ctx = domElement.getContext("2d", { alpha: false });
  const backdrop = document.createElement("canvas");
  const base = backdrop.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas renderer is unavailable");
  const viewProjection = new Matrix4();
  let width = 1;
  let height = 1;
  let fitted;
  let staticFaces = [];
  let movingParts = [];
  let lastPaint = 0;

  return {
    domElement,
    setSize(newWidth, newHeight) {
      width = domElement.width = backdrop.width = newWidth;
      height = domElement.height = backdrop.height = newHeight;
      fitted = null;
    },
    setAnimationLoop(loop) {
      const tick = (now) => {
        loop(now);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    render(scene, camera) {
      const now = performance.now();
      if (now - lastPaint < 30) return;
      lastPaint = now;
      scene.updateMatrixWorld(true);
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const staticWorld = scene.children.find((object) => object.userData.staticRoom);
      if (fitted !== staticWorld) {
        fitted = staticWorld;
        staticFaces = [];
        const ground = [];
        movingParts = [];
        fitted.traverse(mesh => {
          if (mesh.userData.waterFlow || mesh.userData.layoutMoving) movingParts.push(mesh);
          else collect(mesh, viewProjection, width, height, mesh.userData.ground ? ground : staticFaces);
        });
        staticFaces.sort((left, right) => right.depth - left.depth);
        base.fillStyle = "#" + scene.background.getHexString();
        base.fillRect(0, 0, width, height);
        base.lineWidth = .42;
        for (const face of ground) paint(base, face);
        for (const face of staticFaces) {
          face.bounds = boundsOf([face]);
          paint(base, face);
        }
      }

      const actors = [];
      const regions = [];
      for (const object of scene.children) {
        if (object === staticWorld) continue;
        const faces = [];
        object.traverseVisible((mesh) => collect(mesh, viewProjection, width, height, faces));
        if (!faces.length) continue;
        actors.push(...faces);
        regions.push(boundsOf(faces));
      }
      const movingFaces = [];
      for (const mesh of movingParts) collect(mesh, viewProjection, width, height, movingFaces);
      if (movingFaces.length) {
        regions.push(boundsOf(movingFaces));
        actors.push(...movingFaces);
      }
      actors.sort((left, right) => right.depth - left.depth);
      ctx.drawImage(backdrop, 0, 0);
      ctx.save();
      ctx.beginPath();
      for (const { left, top, right, bottom } of regions) ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();
      ctx.lineWidth = .42;

      let next = 0;
      for (const polygon of staticFaces) {
        if (!regions.some((region) => overlaps(region, polygon.bounds))) continue;
        while (next < actors.length && actors[next].depth >= polygon.depth) paint(ctx, actors[next++]);
        paint(ctx, polygon);
      }
      while (next < actors.length) paint(ctx, actors[next++]);
      ctx.restore();
    },
  };
}
