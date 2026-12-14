import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

function offlineGroceries() {
  return {
    name: 'offline-groceries',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const assets = new Set(['/']);
      function include(file) {
        const url = `/${file}`;
        if (assets.has(url)) return;
        assets.add(url);
        for (const dependency of bundle[file]?.imports ?? []) include(dependency);
      }

      for (const chunk of Object.values(bundle)) {
        if (chunk.isEntry || chunk.facadeModuleId?.endsWith('/src/groceries.jsx') || chunk.fileName.endsWith('.css')) {
          include(chunk.fileName);
        }
      }
      const template = readFileSync(new URL('./scripts/grocery-service-worker.js', import.meta.url), 'utf8');
      const list = JSON.stringify([...assets].sort());
      const version = createHash('sha256').update(template).update(list).digest('hex').slice(0, 16);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace('__OFFLINE_VERSION__', version).replace('__OFFLINE_ASSETS__', list),
      });
    },
  };
}

export default defineConfig({
  define: { __BUILD_COMMIT__: JSON.stringify(process.env.GITHUB_SHA ?? '') },
  plugins: [tailwindcss(), offlineGroceries()],
});
