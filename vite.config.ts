import fs from 'node:fs';
import path from 'node:path';
import {defineConfig, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Serves the root `assets/` directory in dev/preview and copies it into `dist/assets/`
 * on build so relative paths like `assets/images/...` and `assets/audio/...` work
 * seamlessly on GitHub Pages without relocating source assets.
 */
function staticAssetsPlugin(): Plugin {
  const assetsSrc = path.resolve(__dirname, 'assets');
  const mimeTypes: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.json': 'application/json',
  };

  return {
    name: 'static-assets-plugin',
    configureServer(server) {
      server.middlewares.use('/assets', (req, res, next) => {
        const requestUrl = new URL(req.url || '/', 'http://localhost');
        if (requestUrl.searchParams.has('import') || requestUrl.searchParams.has('url')) {
          next();
          return;
        }
        const filePath = path.join(assetsSrc, decodeURIComponent(requestUrl.pathname));
        if (!filePath.startsWith(assetsSrc) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          next();
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        if (mimeTypes[ext]) {
          res.setHeader('Content-Type', mimeTypes[ext]);
        }
        fs.createReadStream(filePath).pipe(res);
      });
    },
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve(__dirname, 'dist');
      const assetsDest = path.join(outDir, 'assets');
      if (fs.existsSync(assetsSrc)) {
        fs.cpSync(assetsSrc, assetsDest, {recursive: true});
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), staticAssetsPlugin()],
});
