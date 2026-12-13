/** PROP "calendar" - a wall calendar with a grid and one marked date. */
import * as THREE from "three";

export const id = "calendar";
export const meta = { id, label: "Wall calendar", props: ["month"] };

export function build({ month = "MARCH" } = {}) {
  const group = new THREE.Group();
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 512;
  const g = c.getContext("2d");

  g.fillStyle = "#ece6d8";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#b23a2a";
  g.fillRect(0, 0, c.width, 92);
  g.fillStyle = "#fff6ea";
  g.font = "700 44px Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(month).toUpperCase(), c.width / 2, 48);

  g.strokeStyle = "#c9c1ae";
  g.lineWidth = 2;
  const cols = 7;
  const rows = 5;
  const cellW = (c.width - 48) / cols;
  const cellH = (c.height - 150) / rows;
  for (let r = 0; r <= rows; r++) {
    g.beginPath();
    g.moveTo(24, 118 + r * cellH);
    g.lineTo(c.width - 24, 118 + r * cellH);
    g.stroke();
  }
  for (let k = 0; k <= cols; k++) {
    g.beginPath();
    g.moveTo(24 + k * cellW, 118);
    g.lineTo(24 + k * cellW, 118 + rows * cellH);
    g.stroke();
  }
  // a red circle on one day, the day it changed
  g.strokeStyle = "#c0392b";
  g.lineWidth = 5;
  g.beginPath();
  g.arc(24 + cellW * 4.5, 118 + cellH * 3.5, cellW * 0.3, 0, Math.PI * 2);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.56),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 })
  );
  group.add(paper);
  return { object: group };
}
