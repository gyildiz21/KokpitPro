import { copyFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(ROOT, 'dist');
const assetsDir = resolve(distDir, 'assets');
const require = createRequire(import.meta.url);

async function runBuild() {
    rmSync(distDir, { recursive: true, force: true });
    mkdirSync(assetsDir, { recursive: true });

    const mapFlowOut = resolve(assetsDir, 'map-flow.js');
    await build({
        entryPoints: [resolve(ROOT, 'kokpit', 'ui', 'map-flow.tsx')],
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: ['es2022'],
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"production"' },
        legalComments: 'none',
        minify: true,
        outfile: mapFlowOut,
    });

    const mapFlowCssSrc = require.resolve('@xyflow/react/dist/style.css');
    const mapFlowCssOut = resolve(assetsDir, 'map-flow.css');
    copyFileSync(mapFlowCssSrc, mapFlowCssOut);

    const serverOut = resolve(distDir, 'server.mjs');
    await build({
        entryPoints: [resolve(ROOT, 'kokpit', 'server.ts')],
        bundle: true,
        format: 'esm',
        platform: 'node',
        target: ['node20'],
        packages: 'external',
        sourcemap: true,
        legalComments: 'none',
        outfile: serverOut,
    });

    for (const artifact of [serverOut, mapFlowOut, mapFlowCssOut]) {
        const bytes = statSync(artifact).size;
        console.log(`built ${relative(ROOT, artifact)} (${bytes} bytes)`);
    }
}

runBuild().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
