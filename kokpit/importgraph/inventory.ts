import { isBuiltin } from 'node:module';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import type { ImportGraphEdge, ImportScanResult } from './scan';

// Parse one source at a time. No project-wide TypeScript program or type checking.
export function scanInventory(root: string, paths: string[]): ImportScanResult {
    const start = performance.now();
    root = realpathSync.native(root);
    const config = join(root, 'tsconfig.json');
    const raw = ts.sys.fileExists(config) ? ts.readConfigFile(config, ts.sys.readFile) : undefined;
    if (raw?.error) throw new Error('Invalid tsconfig.json');
    const options = {
        moduleResolution: ts.ModuleResolutionKind.Node10, allowJs: true, jsx: ts.JsxEmit.Preserve,
        ...ts.convertCompilerOptionsFromJson(raw?.config?.compilerOptions ?? {}, root).options,
    };
    const cache = ts.createModuleResolutionCache(root, x => x, options);
    const inventory = new Set(paths);
    const edges: ImportGraphEdge[] = [];
    const nodes = [];
    for (const from of paths.sort()) {
        const file = join(root, from);
        if (relative(file, realpathSync.native(file)) !== '' || !statSync(file).isFile()) throw new Error('Unsupported linked source: ' + from);
        const source = ts.createSourceFile(file, readFileSync(file,'utf8'), ts.ScriptTarget.Latest);
        nodes.push({path:from});
        const seen = new Set<string>();
        function visit(node: ts.Node) {
            let spec: ts.Expression | undefined;
            let dynamic = false;
            let typeOnly = false;
            if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
                spec = node.moduleSpecifier;
                typeOnly = ts.isImportDeclaration(node) ? !!node.importClause?.isTypeOnly : node.isTypeOnly;
            } else if (ts.isCallExpression(node)) {
                dynamic = node.expression.kind === ts.SyntaxKind.ImportKeyword;
                if (dynamic || (ts.isIdentifier(node.expression) && node.expression.text === 'require')) spec = node.arguments[0];
            } else if (ts.isExternalModuleReference(node)) spec = node.expression;
            else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
                spec = node.argument.literal;
                typeOnly = true;
            }
            if (spec && ts.isStringLiteralLike(spec)) {
                const raw = spec.text;
                const key = JSON.stringify([raw,dynamic,typeOnly]);
                if (seen.has(key)) return;
                seen.add(key);
                const result = isBuiltin(raw) ? undefined : ts.resolveModuleName(raw,file,options,ts.sys,cache).resolvedModule;
                const target = result && relative(root,resolve(result.resolvedFileName)).split(sep).join('/');
                edges.push({from,raw,dynamic,typeOnly,resolved:!!result || isBuiltin(raw),to:target && inventory.has(target) ? target : null});
            }
            ts.forEachChild(node,visit);
        }
        visit(source);
    }
    edges.sort((a,b) => a.from.localeCompare(b.from) || (a.to ?? '~').localeCompare(b.to ?? '~') || a.raw!.localeCompare(b.raw!));
    return {nodes,edges,scannedFileCount:nodes.length,unresolvedCount:edges.filter(e=>!e.resolved).length,durationMs:performance.now()-start};
}
