import type { ProjectRecord } from '../projects/schema';
import type { ComplianceReport } from '../check/schema';
import { fork } from 'node:child_process';
import type { ImportScanResult, ScanInput } from './scan';

// Keep dependency-cruiser's synchronous parsing and heap off the HTTP process.
export function isolatedScan(input: ScanInput): Promise<ImportScanResult> {
    return runJob<ImportScanResult>({input});
}

export function isolatedCompliance(project: ProjectRecord): Promise<ComplianceReport> {
    return runJob<ComplianceReport>({project});
}

function runJob<T>(job: {input: ScanInput} | {project: ProjectRecord}): Promise<T> {
    return new Promise((resolve, reject) => {
        const dev = import.meta.url.endsWith('.ts');
        const child = fork(new URL(dev ? './scan-worker.ts' : './scan-worker.js', import.meta.url), [], {
            execArgv: ['--max-old-space-size=1024', ...(dev ? ['--import', 'tsx'] : [])],
            serialization: 'advanced',
        });
        const timer = setTimeout(() => {
            child.kill('SIGKILL');
            reject(new Error('scan-timeout'));
        }, 120_000);
        timer.unref();
        child.once('error', error => { clearTimeout(timer); reject(error); });
        // 'exit' may precede delivery of a large IPC payload on Windows.
        child.once('close', (code, signal) => {
            clearTimeout(timer);
            reject(new Error('scan-worker-closed:' + (signal ?? code)));
        });
        child.once('message', (message: {result: T} | {error: string}) => {
            clearTimeout(timer);
            if ('error' in message) reject(new Error(message.error));
            else resolve(message.result);
        });
        child.send(job);
    });
}
