// Pinta los SVG de esta carpeta a PNG de 1024 (con transparencia). Uso: node pintar.js, con Playwright.
// Después: python scripts/gen-native-app-icons.py, que saca de ahí todos los tamaños.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage({ viewport: { width: 1024, height: 1024 } });
  for (const nombre of ['cuadrado', 'redondo', 'monocromo', 'fondo']) {
    const svg = fs.readFileSync(path.join(__dirname, `${nombre}.svg`), 'utf8');
    await pagina.setContent(`<body style="margin:0">${svg}`);
    await pagina.screenshot({ path: path.join(__dirname, `${nombre}.png`), omitBackground: true });
  }
  await navegador.close();
})();
