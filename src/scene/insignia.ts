import { CanvasTexture, SRGBColorSpace } from "three";
import { FACTIONS } from "../factions";
import { logoSvg } from "../logo";
import { brands } from "./brand";

const tile = 128;
export function insignia() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = tile * 4;
  const g = canvas.getContext("2d")!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const uv = new Float32Array(FACTIONS.length * 2);
  const images = FACTIONS.map((id, i) => {
    const col = i % 4, row = Math.floor(i / 4), x = col * tile, y = row * tile;
    uv[i * 2] = col / 4; uv[i * 2 + 1] = (3 - row) / 4;
    g.beginPath(); g.roundRect(x + 4, y + 4, tile - 8, tile - 8, 16);
    g.fillStyle = id === "boat" || id === "agents37" ? "#f4f6fc" : "#081426";
    g.fill();
    g.lineWidth = 6; g.strokeStyle = brands[id].chip; g.stroke();
    const image = new Image();
    image.onload = () => {
      g.drawImage(image, x + 16, y + 16, 96, 96);
      texture.needsUpdate = true;
    };
    image.src = "data:image/svg+xml," + encodeURIComponent(logoSvg(id, 96));
    return image;
  });
  return {
    texture, uv,
    draw(ctx: CanvasRenderingContext2D, i: number, x: number, y: number, size: number) {
      ctx.drawImage(canvas, i % 4 * tile, Math.floor(i / 4) * tile, tile, tile, x - size / 2, y - size / 2, size, size);
    },
    dispose() {
      for (const image of images) image.onload = null;
      texture.dispose();
    },
  };
}

export type Insignia = ReturnType<typeof insignia>;
