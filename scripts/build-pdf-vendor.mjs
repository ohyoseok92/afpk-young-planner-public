import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const vendor = join(root, "dist", "vendor");
mkdirSync(vendor, { recursive: true });
copyFileSync(join(root, "node_modules", "pdfmake", "build", "pdfmake.min.js"), join(vendor, "pdfmake.min.js"));
copyFileSync(join(root, "node_modules", "pdfmake", "LICENSE"), join(vendor, "LICENSE-pdfmake.txt"));
