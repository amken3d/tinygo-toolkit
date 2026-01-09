import * as vscode from 'vscode';
import * as path from 'path';
import * as cp from 'child_process';
import * as fs from 'fs';
import { SDKService } from './sdkService';
import { BuildOptions, FlashOptions, BuildResult, BuildError } from '../types';

export class BuildService {
    private buildOutput: vscode.OutputChannel;
    private diagnosticCollection: vscode.DiagnosticCollection;
    private currentProcess: cp.ChildProcess | null = null;

    constructor(
        private context: vscode.ExtensionContext,
        private sdkService: SDKService
    ) {
        this.buildOutput = vscode.window.createOutputChannel('TinyGo Build');
        this.diagnosticCollection = vscode.languages.createDiagnosticCollection('tinygo');
    }

    async build(options?: Partial<BuildOptions>): Promise<BuildResult> {
        const config = vscode.workspace.getConfiguration('tinygo');
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];

        if (!workspaceFolder) {
            throw new Error('No workspace folder open');
        }

        const tinygoPath = this.sdkService.getTinyGoPath();
        if (!tinygoPath) {
            throw new Error('No TinyGo SDK selected');
        }

        const target = options?.target || config.get<string>('target', '');
        if (!target) {
            throw new Error('No target selected. Use "TinyGo: Select Target" to choose a target.');
        }

        const mainFile = options?.file || await this.findMainFile(workspaceFolder.uri.fsPath);
        if (!mainFile) {
            throw new Error('No main.go file found');
        }

        const outputFile = options?.output || this.getDefaultOutputPath(workspaceFolder.uri.fsPath, target);
        const scheduler = options?.scheduler || config.get<string>('build.scheduler', 'tasks');
        const gc = options?.gc || config.get<string>('build.gc', 'conservative');
        const opt = options?.opt || config.get<string>('build.opt', 'z');
        const extraFlags = options?.extraFlags || config.get<string[]>('build.extraFlags', []);

        // Build command
        const args = [
            'build',
            `-target=${target}`,
            `-scheduler=${scheduler}`,
            `-gc=${gc}`,
            `-opt=${opt}`,
            `-o`, outputFile,
            ...extraFlags,
            mainFile
        ];

        this.buildOutput.clear();
        this.buildOutput.show(true);
        this.buildOutput.appendLine(`Building for target: ${target}`);
        this.buildOutput.appendLine(`Command: ${tinygoPath} ${args.join(' ')}`);
        this.buildOutput.appendLine('');

        this.diagnosticCollection.clear();

        return new Promise((resolve) => {
            const startTime = Date.now();

            this.currentProcess = cp.spawn(tinygoPath, args, {
                cwd: workspaceFolder.uri.fsPath,
                env: this.getBuildEnv()
            });

            let stdout = '';
            let stderr = '';

            this.currentProcess.stdout?.on('data', (data) => {
                stdout += data.toString();
                this.buildOutput.append(data.toString());
            });

            this.currentProcess.stderr?.on('data', (data) => {
                stderr += data.toString();
                this.buildOutput.append(data.toString());
            });

            this.currentProcess.on('close', (code) => {
                const elapsed = Date.now() - startTime;
                const errors = this.parseErrors(stderr + stdout);

                this.updateDiagnostics(errors, workspaceFolder.uri.fsPath);

                if (code === 0) {
                    const size = fs.existsSync(outputFile) ? fs.statSync(outputFile).size : 0;
                    this.buildOutput.appendLine('');
                    this.buildOutput.appendLine(`Build successful! (${elapsed}ms)`);
                    this.buildOutput.appendLine(`Output: ${outputFile} (${this.formatSize(size)})`);

                    resolve({
                        success: true,
                        output: stdout + stderr,
                        errors: [],
                        binaryPath: outputFile,
                        binarySize: size
                    });
                } else {
                    this.buildOutput.appendLine('');
                    this.buildOutput.appendLine(`Build failed with exit code ${code}`);

                    resolve({
                        success: false,
                        output: stdout + stderr,
                        errors
                    });
                }

                this.currentProcess = null;
            });
        });
    }

    async flash(options?: Partial<FlashOptions>): Promise<BuildResult> {
        const config = vscode.workspace.getConfiguration('tinygo');
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];

        if (!workspaceFolder) {
            throw new Error('No workspace folder open');
        }

        const tinygoPath = this.sdkService.getTinyGoPath();
        if (!tinygoPath) {
            throw new Error('No TinyGo SDK selected');
        }

        const target = options?.target || config.get<string>('target', '');
        if (!target) {
            throw new Error('No target selected');
        }

        const mainFile = options?.file || await this.findMainFile(workspaceFolder.uri.fsPath);
        if (!mainFile) {
            throw new Error('No main.go file found');
        }

        const port = options?.port || config.get<string>('port', '');
        const scheduler = options?.scheduler || config.get<string>('build.scheduler', 'tasks');
        const gc = options?.gc || config.get<string>('build.gc', 'conservative');
        const opt = options?.opt || config.get<string>('build.opt', 'z');
        const extraFlags = options?.extraFlags || config.get<string[]>('build.extraFlags', []);

        // Flash command
        const args = [
            'flash',
            `-target=${target}`,
            `-scheduler=${scheduler}`,
            `-gc=${gc}`,
            `-opt=${opt}`,
            ...extraFlags
        ];

        if (port) {
            args.push(`-port=${port}`);
        }

        args.push(mainFile);

        this.buildOutput.clear();
        this.buildOutput.show(true);
        this.buildOutput.appendLine(`Flashing to target: ${target}`);
        if (port) {
            this.buildOutput.appendLine(`Port: ${port}`);
        }
        this.buildOutput.appendLine(`Command: ${tinygoPath} ${args.join(' ')}`);
        this.buildOutput.appendLine('');

        this.diagnosticCollection.clear();

        return new Promise((resolve) => {
            const startTime = Date.now();

            this.currentProcess = cp.spawn(tinygoPath, args, {
                cwd: workspaceFolder.uri.fsPath,
                env: this.getBuildEnv()
            });

            let stdout = '';
            let stderr = '';

            this.currentProcess.stdout?.on('data', (data) => {
                stdout += data.toString();
                this.buildOutput.append(data.toString());
            });

            this.currentProcess.stderr?.on('data', (data) => {
                stderr += data.toString();
                this.buildOutput.append(data.toString());
            });

            this.currentProcess.on('close', (code) => {
                const elapsed = Date.now() - startTime;
                const errors = this.parseErrors(stderr + stdout);

                this.updateDiagnostics(errors, workspaceFolder.uri.fsPath);

                if (code === 0) {
                    this.buildOutput.appendLine('');
                    this.buildOutput.appendLine(`Flash successful! (${elapsed}ms)`);

                    vscode.window.showInformationMessage(`Successfully flashed to ${target}`);

                    resolve({
                        success: true,
                        output: stdout + stderr,
                        errors: []
                    });
                } else {
                    this.buildOutput.appendLine('');
                    this.buildOutput.appendLine(`Flash failed with exit code ${code}`);

                    resolve({
                        success: false,
                        output: stdout + stderr,
                        errors
                    });
                }

                this.currentProcess = null;
            });
        });
    }

    async clean(): Promise<void> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            return;
        }

        const buildDir = path.join(workspaceFolder.uri.fsPath, 'build');
        if (fs.existsSync(buildDir)) {
            fs.rmSync(buildDir, { recursive: true });
        }

        this.buildOutput.appendLine('Build directory cleaned');
    }

    async showSize(): Promise<void> {
        const config = vscode.workspace.getConfiguration('tinygo');
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];

        if (!workspaceFolder) {
            throw new Error('No workspace folder open');
        }

        const tinygoPath = this.sdkService.getTinyGoPath();
        if (!tinygoPath) {
            throw new Error('No TinyGo SDK selected');
        }

        const target = config.get<string>('target', '');
        if (!target) {
            throw new Error('No target selected');
        }

        const mainFile = await this.findMainFile(workspaceFolder.uri.fsPath);
        if (!mainFile) {
            throw new Error('No main.go file found');
        }

        const args = [
            'build',
            `-target=${target}`,
            '-size=full',
            '-o', '/dev/null',
            mainFile
        ];

        this.buildOutput.clear();
        this.buildOutput.show(true);
        this.buildOutput.appendLine(`Analyzing binary size for target: ${target}`);
        this.buildOutput.appendLine('');

        return new Promise((resolve, reject) => {
            const proc = cp.spawn(tinygoPath, args, {
                cwd: workspaceFolder.uri.fsPath,
                env: this.getBuildEnv()
            });

            proc.stdout?.on('data', (data) => {
                this.buildOutput.append(data.toString());
            });

            proc.stderr?.on('data', (data) => {
                this.buildOutput.append(data.toString());
            });

            proc.on('close', (code) => {
                if (code === 0) {
                    resolve();
                } else {
                    reject(new Error(`Size analysis failed with code ${code}`));
                }
            });
        });
    }

    async run(options?: Partial<BuildOptions>): Promise<BuildResult> {
        const config = vscode.workspace.getConfiguration('tinygo');
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];

        if (!workspaceFolder) {
            throw new Error('No workspace folder open');
        }

        const tinygoPath = this.sdkService.getTinyGoPath();
        if (!tinygoPath) {
            throw new Error('No TinyGo SDK selected');
        }

        const target = options?.target || config.get<string>('target', '');
        if (!target) {
            throw new Error('No target selected. Use "TinyGo: Select Target" to choose a target.');
        }

        const mainFile = options?.file || await this.findMainFile(workspaceFolder.uri.fsPath);
        if (!mainFile) {
            throw new Error('No main.go file found');
        }

        const scheduler = options?.scheduler || config.get<string>('build.scheduler', 'tasks');
        const gc = options?.gc || config.get<string>('build.gc', 'conservative');
        const opt = options?.opt || config.get<string>('build.opt', 'z');
        const extraFlags = options?.extraFlags || config.get<string[]>('build.extraFlags', []);

        // Run command - works for simulators and WASM targets
        const args = [
            'run',
            `-target=${target}`,
            `-scheduler=${scheduler}`,
            `-gc=${gc}`,
            `-opt=${opt}`,
            ...extraFlags,
            mainFile
        ];

        this.buildOutput.clear();
        this.buildOutput.show(true);
        this.buildOutput.appendLine(`Running for target: ${target}`);
        this.buildOutput.appendLine(`Command: ${tinygoPath} ${args.join(' ')}`);
        this.buildOutput.appendLine('');

        this.diagnosticCollection.clear();

        return new Promise((resolve) => {
            const startTime = Date.now();

            this.currentProcess = cp.spawn(tinygoPath, args, {
                cwd: workspaceFolder.uri.fsPath,
                env: this.getBuildEnv()
            });

            let stdout = '';
            let stderr = '';

            this.currentProcess.stdout?.on('data', (data) => {
                stdout += data.toString();
                this.buildOutput.append(data.toString());
            });

            this.currentProcess.stderr?.on('data', (data) => {
                stderr += data.toString();
                this.buildOutput.append(data.toString());
            });

            this.currentProcess.on('close', (code) => {
                const elapsed = Date.now() - startTime;
                const errors = this.parseErrors(stderr + stdout);

                this.updateDiagnostics(errors, workspaceFolder.uri.fsPath);

                if (code === 0) {
                    this.buildOutput.appendLine('');
                    this.buildOutput.appendLine(`Run completed! (${elapsed}ms)`);

                    resolve({
                        success: true,
                        output: stdout + stderr,
                        errors: []
                    });
                } else {
                    this.buildOutput.appendLine('');
                    this.buildOutput.appendLine(`Run failed with exit code ${code}`);

                    resolve({
                        success: false,
                        output: stdout + stderr,
                        errors
                    });
                }

                this.currentProcess = null;
            });
        });
    }

    async showHeap(): Promise<void> {
        const config = vscode.workspace.getConfiguration('tinygo');
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];

        if (!workspaceFolder) {
            throw new Error('No workspace folder open');
        }

        const tinygoPath = this.sdkService.getTinyGoPath();
        if (!tinygoPath) {
            throw new Error('No TinyGo SDK selected');
        }

        const target = config.get<string>('target', '');
        if (!target) {
            throw new Error('No target selected');
        }

        const mainFile = await this.findMainFile(workspaceFolder.uri.fsPath);
        if (!mainFile) {
            throw new Error('No main.go file found');
        }

        // Build with print-allocs flag to show heap allocations
        const args = [
            'build',
            `-target=${target}`,
            '-print-allocs=.',
            '-o', '/dev/null',
            mainFile
        ];

        this.buildOutput.clear();
        this.buildOutput.show(true);
        this.buildOutput.appendLine(`Heap allocation analysis for target: ${target}`);
        this.buildOutput.appendLine(`Command: ${tinygoPath} ${args.join(' ')}`);
        this.buildOutput.appendLine('');
        this.buildOutput.appendLine('Heap allocations found:');
        this.buildOutput.appendLine('='.repeat(60));

        return new Promise((resolve, reject) => {
            const proc = cp.spawn(tinygoPath, args, {
                cwd: workspaceFolder.uri.fsPath,
                env: this.getBuildEnv()
            });

            let allocOutput = '';

            proc.stdout?.on('data', (data) => {
                const output = data.toString();
                allocOutput += output;
                this.buildOutput.append(output);
            });

            proc.stderr?.on('data', (data) => {
                const output = data.toString();
                allocOutput += output;
                this.buildOutput.append(output);
            });

            proc.on('close', (code) => {
                this.buildOutput.appendLine('');
                this.buildOutput.appendLine('='.repeat(60));

                if (code === 0) {
                    // Parse and summarize allocations
                    // TinyGo output format: "file.go:line:col: object allocated on the heap: reason"
                    const allocLines = allocOutput.split('\n').filter(line =>
                        line.includes('allocated on the heap') ||
                        line.includes('escapes to heap') ||
                        line.includes('moved to heap')
                    );

                    if (allocLines.length === 0) {
                        this.buildOutput.appendLine('No heap allocations found! Your code is allocation-free.');
                    } else {
                        this.buildOutput.appendLine(`Found ${allocLines.length} heap allocation(s)`);
                        this.buildOutput.appendLine('');
                        this.buildOutput.appendLine('Tips to reduce heap allocations:');
                        this.buildOutput.appendLine('- Use fixed-size arrays instead of slices where possible');
                        this.buildOutput.appendLine('- Avoid closures that capture variables');
                        this.buildOutput.appendLine('- Use value receivers instead of pointer receivers for small types');
                        this.buildOutput.appendLine('- Consider using sync.Pool for frequently allocated objects');
                    }
                    resolve();
                } else {
                    reject(new Error(`Heap analysis failed with code ${code}`));
                }
            });
        });
    }

    async showInfo(): Promise<void> {
        const config = vscode.workspace.getConfiguration('tinygo');
        const target = config.get<string>('target', '');

        if (!target) {
            throw new Error('No target selected');
        }

        const tinygoPath = this.sdkService.getTinyGoPath();
        if (!tinygoPath) {
            throw new Error('No TinyGo SDK selected');
        }

        const args = ['info', `-target=${target}`];

        this.buildOutput.clear();
        this.buildOutput.show(true);
        this.buildOutput.appendLine(`Target information: ${target}`);
        this.buildOutput.appendLine('='.repeat(60));
        this.buildOutput.appendLine('');

        return new Promise((resolve, reject) => {
            const proc = cp.spawn(tinygoPath, args, {
                env: this.getBuildEnv()
            });

            proc.stdout?.on('data', (data) => {
                this.buildOutput.append(data.toString());
            });

            proc.stderr?.on('data', (data) => {
                this.buildOutput.append(data.toString());
            });

            proc.on('close', (code) => {
                if (code === 0) {
                    resolve();
                } else {
                    reject(new Error(`Info failed with code ${code}`));
                }
            });
        });
    }

    cancelBuild(): void {
        if (this.currentProcess) {
            this.currentProcess.kill();
            this.currentProcess = null;
            this.buildOutput.appendLine('\nBuild cancelled');
        }
    }

    private async findMainFile(workspacePath: string): Promise<string | null> {
        // Check for main.go in common locations
        const candidates = [
            'main.go',
            'cmd/main.go',
            'src/main.go'
        ];

        for (const candidate of candidates) {
            const fullPath = path.join(workspacePath, candidate);
            if (fs.existsSync(fullPath)) {
                return candidate;
            }
        }

        // Find any .go file with package main
        const goFiles = await vscode.workspace.findFiles('**/*.go', '**/vendor/**', 100);
        for (const file of goFiles) {
            const content = fs.readFileSync(file.fsPath, 'utf8');
            if (content.includes('package main') && content.includes('func main()')) {
                return path.relative(workspacePath, file.fsPath);
            }
        }

        return null;
    }

    private getDefaultOutputPath(workspacePath: string, target: string): string {
        const buildDir = path.join(workspacePath, 'build');
        if (!fs.existsSync(buildDir)) {
            fs.mkdirSync(buildDir, { recursive: true });
        }

        // Determine extension based on target
        let ext = '.elf';
        if (target.includes('wasm') || target === 'wasi') {
            ext = '.wasm';
        } else if (target.includes('esp32') || target.includes('esp8266')) {
            ext = '.bin';
        } else if (target.includes('pico')) {
            ext = '.uf2';
        }

        const projectName = path.basename(workspacePath);
        return path.join(buildDir, `${projectName}${ext}`);
    }

    private parseErrors(output: string): BuildError[] {
        const errors: BuildError[] = [];
        const lines = output.split('\n');

        // Pattern: file.go:line:column: message
        const errorPattern = /^(.+\.go):(\d+):(\d+):\s*(.+)$/;

        for (const line of lines) {
            const match = line.match(errorPattern);
            if (match) {
                errors.push({
                    file: match[1],
                    line: parseInt(match[2], 10),
                    column: parseInt(match[3], 10),
                    message: match[4],
                    severity: line.includes('warning') ? 'warning' : 'error'
                });
            }
        }

        return errors;
    }

    private updateDiagnostics(errors: BuildError[], workspacePath: string): void {
        const diagnosticsMap = new Map<string, vscode.Diagnostic[]>();

        for (const error of errors) {
            const filePath = path.isAbsolute(error.file)
                ? error.file
                : path.join(workspacePath, error.file);

            const uri = vscode.Uri.file(filePath);
            const uriString = uri.toString();

            if (!diagnosticsMap.has(uriString)) {
                diagnosticsMap.set(uriString, []);
            }

            const range = new vscode.Range(
                error.line - 1,
                error.column - 1,
                error.line - 1,
                1000
            );

            const severity = error.severity === 'warning'
                ? vscode.DiagnosticSeverity.Warning
                : vscode.DiagnosticSeverity.Error;

            const diagnostic = new vscode.Diagnostic(range, error.message, severity);
            diagnostic.source = 'tinygo';

            diagnosticsMap.get(uriString)!.push(diagnostic);
        }

        for (const [uriString, diagnostics] of diagnosticsMap) {
            this.diagnosticCollection.set(vscode.Uri.parse(uriString), diagnostics);
        }
    }

    /**
     * Get clean build environment for TinyGo.
     * Removes GOROOT to let TinyGo manage its own cached GOROOT.
     */
    private getBuildEnv(): NodeJS.ProcessEnv {
        const env = { ...process.env };
        delete env.GOROOT;  // TinyGo needs to manage its own GOROOT
        env.TINYGOROOT = this.sdkService.getActiveSDK()?.path || '';
        return env;
    }

    private formatSize(bytes: number): string {
        if (bytes < 1024) {
            return `${bytes} B`;
        } else if (bytes < 1024 * 1024) {
            return `${(bytes / 1024).toFixed(2)} KB`;
        } else {
            return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
        }
    }

    dispose(): void {
        this.buildOutput.dispose();
        this.diagnosticCollection.dispose();
    }
}
