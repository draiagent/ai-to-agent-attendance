import jsQR from "jsqr";
import { PNG } from "pngjs";
import fs from "node:fs";
const p = PNG.sync.read(fs.readFileSync(0));
console.log(jsQR(new Uint8ClampedArray(p.data), p.width, p.height).data);
