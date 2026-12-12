import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build } from 'esbuild';

export interface UiAssets {
    mapFlowJs: string;
    mapFlowCss: string;
}

const require = createRequire(import.meta.url);

export async function buildUiAssets(root: string): Promise<UiAssets> {
    const result = await build({
        entryPoints: [resolve(root, 'kokpit', 'ui', 'map-flow.tsx')],
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        target: ['es2022'],
        outfile: 'map-flow.js',
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"production"' },
        legalComments: 'none',
    });
    const javascript = result.outputFiles.find((file) => file.path.endsWith('.js'));
    if (!javascript) throw new Error('Map Flow browser bundle was not produced.');
    const stylesheetPath = require.resolve('@xyflow/react/dist/style.css');
    return {
        mapFlowJs: javascript.text,
        mapFlowCss: readFileSync(stylesheetPath, 'utf8'),
    };
}

/**
 * Loads pre-bundled UI assets from `dist/assets` when running the compiled
 * production server, avoiding runtime esbuild work on startup.
 */
export function loadPrebuiltUiAssets(root: string): UiAssets | null {
    const jsPath = resolve(root, 'dist', 'assets', 'map-flow.js');
    const cssPath = resolve(root, 'dist', 'assets', 'map-flow.css');
    if (!existsSync(jsPath) || !existsSync(cssPath)) return null;
    if (!statSync(jsPath).isFile() || !statSync(cssPath).isFile()) return null;
    const mapFlowJs = readFileSync(jsPath, 'utf8');
    const mapFlowCss = readFileSync(cssPath, 'utf8');
    if (!mapFlowJs || !mapFlowCss) return null;
    return { mapFlowJs, mapFlowCss };
}

/**
 * Resolves UI assets either from prebuilt `dist/assets` (when preferred and
 * available) or by compiling `kokpit/ui/map-flow.tsx` on the fly.
 */
export async function resolveUiAssets(root: string, options?: { preferPrebuilt?: boolean }): Promise<UiAssets> {
    if (options?.preferPrebuilt) {
        const prebuilt = loadPrebuiltUiAssets(root);
        if (prebuilt) return prebuilt;
    }
    return buildUiAssets(root);
}
