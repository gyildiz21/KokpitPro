import type { ProjectRecord } from '../projects/schema';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { buildExcludeRegExpSource, scanImportGraph, type ScanInput } from './scan';

function send(message: object): Promise<void> {
    return new Promise((resolve, reject) => {
        process.send!(message, (error: Error | null) => error ? reject(error) : resolve());
    });
}

process.once('message', async (job: {input: ScanInput} | {project: ProjectRecord}) => {
    try {
        if ('project' in job) {
            const {buildCompliance} = await import('../check/index');
            await send({result:await buildCompliance(job.project)});
            return;
        }
        const {input} = job;
        // Use the same Git inventory as the revision validator. Avoid walking ignored
        // worktrees, build outputs and databases before dependency resolution.
        if (!input.include && existsSync(join(input.rootDir, '.git'))) {
            const exclude = new RegExp(buildExcludeRegExpSource(input.exclude));
            const files = execFileSync('git', ['-C', input.rootDir, 'ls-files', '-co', '--exclude-standard', '-z'], {
                encoding:'utf8', windowsHide:true, maxBuffer:32*1024*1024,
            }).split('\0').filter(p => /\.(?:[cm]?[jt]sx?|vue|svelte|coffee)$/i.test(p)
                && !exclude.test(p) && existsSync(join(input.rootDir,p)));
            if (files.length >= 500 && files.every(p => /\.[cm]?[jt]sx?$/i.test(p))) {
                const { scanInventory } = await import('./inventory');
                await send({result:scanInventory(input.rootDir,files)});
                return;
            }
        }
        await send({ result: await scanImportGraph(input) });
    } catch (error) {
        await send({ error: error instanceof Error ? error.message : String(error) });
    } finally {
        if (process.connected) process.disconnect();
    }
});
