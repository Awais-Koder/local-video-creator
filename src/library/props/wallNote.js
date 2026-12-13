/** PROP "wallNote" - a handwritten note taped to the wall. */
import * as THREE from "three";

export const id = "wallNote";
export const meta = { id, label: "Handwritten note on the wall", props: ["text"] };

export function build({ text = "YOUR TURN.\nMY TURN.\nNO QUITTING." } = {}) {
  const group = new THREE.Group();
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 384;
  const g = c.getContext("2d");
  g.fillStyle = "#f2ecdf";
  g.fillRect(0, 0, c.width, c.height);
  // paper edges
  g.strokeStyle = "rgba(0,0,0,0.08)";
  g.lineWidth = 6;
  g.strokeRect(3, 3, c.width - 6, c.height - 6);

  g.fillStyle = "#26272b";
  g.font = "700 46px 'Comic Sans MS', 'Segoe Print', Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const lines = String(text).split("\n");
  const step = 74;
  const top = c.height / 2 - ((lines.length - 1) * step) / 2;
  lines.forEach((line, i) => g.fillText(line, c.width / 2, top + i * step));

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.42),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 })
  );
  group.add(paper);

  // a strip of tape on the top edge
  const tape = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.05),
    new THREE.MeshStandardMaterial({ color: "#d9d2b8", transparent: true, opacity: 0.75, roughness: 1 })
  );
  tape.position.set(0, 0.2, 0.002);
  group.add(tape);
  return { object: group };
}
