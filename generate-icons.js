/**
 * generate-icons.js
 * Generates placeholder PWA icons (192x192 and 512x512) as SVG files
 * and also writes them as minimal valid PNG stubs.
 *
 * Run once: node generate-icons.js
 * Replace the generated files with real artwork before production.
 */

"use strict";

const fs   = require("fs");
const path = require("path");

const ICON_DIR = path.join(__dirname, "public", "icons");
if (!fs.existsSync(ICON_DIR)) fs.mkdirSync(ICON_DIR, { recursive: true });

// ── SVG icon source ───────────────────────────────────────────────────────────
// A simple green rounded-square with the 🌱 seedling as the app icon.
function makeSVG(size) {
  const pad    = Math.round(size * 0.15);
  const radius = Math.round(size * 0.22);
  const font   = Math.round(size * 0.52);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${radius}" fill="#4a7c59"/>
  <text
    x="50%" y="50%"
    dominant-baseline="central"
    text-anchor="middle"
    font-size="${font}"
    font-family="serif"
  >🌱</text>
</svg>`;
}

// Write SVG versions (useful for reference and favicon generation tools)
[192, 512].forEach((size) => {
  const svgPath = path.join(ICON_DIR, `icon-${size}.svg`);
  fs.writeFileSync(svgPath, makeSVG(size), "utf8");
  console.log(`✅ Written: public/icons/icon-${size}.svg`);
});

// ── PNG icons ─────────────────────────────────────────────────────────────────
// Proper-sized PNGs are required for Lighthouse installability checks.
// This script only writes SVG files; generate the PNGs using one of:
//
//   • PowerShell (Windows, no extra dependencies):
//       Add-Type -AssemblyName System.Drawing
//       $bmp = New-Object System.Drawing.Bitmap(192,192)
//       $gfx = [System.Drawing.Graphics]::FromImage($bmp)
//       $gfx.FillRectangle([System.Drawing.Brushes]::Green, 0,0,192,192)
//       $bmp.Save("public\icons\icon-192.png")
//
//   • pwa-asset-generator (recommended, produces all required sizes):
//       npx pwa-asset-generator public/icons/icon-512.svg public/icons
//
//   • PWABuilder Image Generator (online):
//       https://www.pwabuilder.com/imageGenerator
//
// Replace the generated files with real branded artwork before production.

console.log("\n💡 PNG generation skipped — see comments above for options.\n");
console.log("   SVGs written to public/icons/. Convert them to PNGs manually.\n");
