import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createRequire } from 'module';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

const require = createRequire(import.meta.url);

function win7ChromeCssCompat(): Plugin {
  const downlevelCss = (css: string, filename: string, minify: boolean): string => {
    // 1. Strip `in oklab` / `in oklch` / `in srgb` from Tailwind v4 gradient positions
    //    so Chrome <= 110 (e.g. Windows 7 Chrome 109) renders all linear-gradients natively.
    let processed = css.replace(
      /(--tw-gradient-position\s*:[^;}]*?)\s+in\s+(?:oklab|oklch|srgb|hsl|hwb|lab|lch)\b/g,
      '$1'
    );

    // 2. Downlevel oklch()/oklab() colors to hex fallbacks via lightningcss for Chrome 90+ (Win 7)
    try {
      const lightningcss = require('lightningcss') as typeof import('lightningcss');
      const result = lightningcss.transform({
        filename,
        code: Buffer.from(processed),
        minify,
        targets: {
          chrome: 90 << 16,
          edge: 90 << 16,
          firefox: 88 << 16,
          safari: 14 << 16,
        },
      });
      processed = result.code.toString();
    } catch (err) {
      console.warn('[win7-chrome-css-compat] lightningcss transform warning:', err);
    }

    // Re-strip any gradient interpolation keyword just in case
    processed = processed.replace(
      /(--tw-gradient-position\s*:[^;}]*?)\s+in\s+(?:oklab|oklch|srgb|hsl|hwb|lab|lch)\b/g,
      '$1'
    );

    return processed;
  };

  return {
    name: 'win7-chrome-css-compat',
    // Must be 'pre' and placed AFTER tailwindcss() so it receives raw CSS
    // BEFORE vite:css-post wraps the CSS into a JS module in dev mode.
    enforce: 'pre',
    transform(code, id) {
      const cleanId = id.split('?')[0];
      if ((cleanId.endsWith('.css') || id.includes('&lang.css')) && !id.includes('/.vite/')) {
        return {
          code: downlevelCss(code, cleanId, false),
          map: null,
        };
      }
    },
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        const chunk = bundle[fileName];
        if (chunk.type === 'asset' && fileName.endsWith('.css') && typeof chunk.source === 'string') {
          chunk.source = downlevelCss(chunk.source, fileName, true);
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), win7ChromeCssCompat()],
    build: {
      target: ['chrome90', 'edge90', 'firefox88', 'safari14'],
      cssTarget: ['chrome90', 'edge90', 'firefox88', 'safari14'],
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
