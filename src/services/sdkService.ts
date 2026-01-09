import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as cp from 'child_process';
import { TinyGoSDK, TinyGoInfo, TargetInfo } from '../types';

export class SDKService {
    private sdks: TinyGoSDK[] = [];
    private currentSDK: TinyGoSDK | null = null;
    private readonly onDidChangeSDKsEmitter = new vscode.EventEmitter<TinyGoSDK[]>();
    private readonly onDidChangeActiveSDKEmitter = new vscode.EventEmitter<TinyGoSDK | null>();

    public readonly onDidChangeSDKs = this.onDidChangeSDKsEmitter.event;
    public readonly onDidChangeActiveSDK = this.onDidChangeActiveSDKEmitter.event;

    constructor(private context: vscode.ExtensionContext) {}

    async initialize(): Promise<void> {
        const config = vscode.workspace.getConfiguration('tinygo');
        const autoDetect = config.get<boolean>('autoDetectSDK', true);

        if (autoDetect) {
            await this.detectSDKs();
        }

        // Load configured SDK paths
        const configuredPaths = config.get<string[]>('sdk.paths', []);
        for (const sdkPath of configuredPaths) {
            await this.addSDK(sdkPath);
        }

        // Restore current SDK
        const currentPath = config.get<string>('sdk.current', '');
        if (currentPath) {
            const sdk = this.sdks.find(s => s.path === currentPath);
            if (sdk) {
                await this.setActiveSDK(sdk);
            }
        } else if (this.sdks.length > 0) {
            await this.setActiveSDK(this.sdks[0]);
        }
    }

    async detectSDKs(): Promise<void> {
        const possiblePaths = this.getDefaultSDKPaths();

        for (const sdkPath of possiblePaths) {
            if (fs.existsSync(sdkPath)) {
                await this.addSDK(sdkPath);
            }
        }

        // Also try to find tinygo in PATH
        try {
            const tinygoPath = await this.findTinyGoInPath();
            if (tinygoPath) {
                const sdkPath = path.dirname(path.dirname(tinygoPath));
                await this.addSDK(sdkPath);
            }
        } catch {
            // Ignore errors when detecting from PATH
        }
    }

    private getDefaultSDKPaths(): string[] {
        const platform = process.platform;
        const home = process.env.HOME || process.env.USERPROFILE || '';
        const paths: string[] = [];

        if (platform === 'darwin') {
            paths.push(
                '/usr/local/lib/tinygo',
                '/opt/homebrew/lib/tinygo',
                path.join(home, 'tinygo'),
                path.join(home, '.tinygo')
            );
        } else if (platform === 'linux') {
            paths.push(
                '/usr/local/lib/tinygo',
                '/usr/lib/tinygo',
                path.join(home, 'tinygo'),
                path.join(home, '.tinygo'),
                path.join(home, 'go/tinygo')
            );
        } else if (platform === 'win32') {
            paths.push(
                'C:\\tinygo',
                'C:\\Program Files\\tinygo',
                path.join(home, 'tinygo'),
                path.join(home, 'scoop', 'apps', 'tinygo', 'current')
            );
        }

        // Also check for versioned directories
        for (const basePath of [...paths]) {
            if (fs.existsSync(basePath)) {
                try {
                    const entries = fs.readdirSync(path.dirname(basePath));
                    for (const entry of entries) {
                        if (entry.startsWith('tinygo')) {
                            paths.push(path.join(path.dirname(basePath), entry));
                        }
                    }
                } catch {
                    // Ignore errors when scanning directories
                }
            }
        }

        return [...new Set(paths)];
    }

    private async findTinyGoInPath(): Promise<string | null> {
        return new Promise((resolve) => {
            const cmd = process.platform === 'win32' ? 'where tinygo' : 'which tinygo';
            cp.exec(cmd, (error, stdout) => {
                if (error) {
                    resolve(null);
                } else {
                    resolve(stdout.trim().split('\n')[0]);
                }
            });
        });
    }

    async addSDK(sdkPath: string): Promise<TinyGoSDK | null> {
        // Normalize path
        sdkPath = path.normalize(sdkPath);

        // Check if already added
        if (this.sdks.some(s => s.path === sdkPath)) {
            return this.sdks.find(s => s.path === sdkPath)!;
        }

        // Validate SDK
        const tinygoPath = this.getTinyGoBinary(sdkPath);
        if (!fs.existsSync(tinygoPath)) {
            return null;
        }

        // Get SDK info
        try {
            const info = await this.getTinyGoInfo(sdkPath);
            const targets = await this.getTargets(sdkPath);

            const sdk: TinyGoSDK = {
                path: sdkPath,
                version: info.version,
                goVersion: info.goVersion,
                targets,
                isActive: false
            };

            this.sdks.push(sdk);
            this.sdks.sort((a, b) => b.version.localeCompare(a.version));
            this.onDidChangeSDKsEmitter.fire(this.sdks);

            return sdk;
        } catch (error) {
            console.error(`Failed to add SDK at ${sdkPath}:`, error);
            return null;
        }
    }

    async removeSDK(sdk: TinyGoSDK): Promise<void> {
        const index = this.sdks.findIndex(s => s.path === sdk.path);
        if (index >= 0) {
            this.sdks.splice(index, 1);
            this.onDidChangeSDKsEmitter.fire(this.sdks);

            if (this.currentSDK?.path === sdk.path) {
                if (this.sdks.length > 0) {
                    await this.setActiveSDK(this.sdks[0]);
                } else {
                    this.currentSDK = null;
                    this.onDidChangeActiveSDKEmitter.fire(null);
                }
            }

            // Update configuration
            const config = vscode.workspace.getConfiguration('tinygo');
            const paths = config.get<string[]>('sdk.paths', []);
            const newPaths = paths.filter(p => p !== sdk.path);
            await config.update('sdk.paths', newPaths, vscode.ConfigurationTarget.Global);
        }
    }

    async setActiveSDK(sdk: TinyGoSDK): Promise<void> {
        // Deactivate previous SDK
        if (this.currentSDK) {
            this.currentSDK.isActive = false;
        }

        // Activate new SDK
        sdk.isActive = true;
        this.currentSDK = sdk;

        // Update configuration
        const config = vscode.workspace.getConfiguration('tinygo');
        await config.update('sdk.current', sdk.path, vscode.ConfigurationTarget.Global);

        // Configure Go extension
        const configureGo = config.get<boolean>('configureGoExtension', true);
        if (configureGo) {
            await this.configureGoExtension(sdk);
        }

        this.onDidChangeActiveSDKEmitter.fire(sdk);
        this.onDidChangeSDKsEmitter.fire(this.sdks);
    }

    private async configureGoExtension(sdk: TinyGoSDK): Promise<void> {
        const info = await this.getTinyGoInfo(sdk.path);
        const target = vscode.workspace.getConfiguration('tinygo').get<string>('target', '');

        // Get the workspace configuration for Go
        const goConfig = vscode.workspace.getConfiguration('go');

        // Set GOROOT to TinyGo's embedded Go
        const goroot = path.join(sdk.path, 'lib', 'go');
        if (fs.existsSync(goroot)) {
            await goConfig.update('goroot', goroot, vscode.ConfigurationTarget.Workspace);
        }

        // Set build tags and flags if target is set
        if (target) {
            try {
                const targetInfo = await this.getTargetInfo(sdk.path, target);
                const buildTags = targetInfo.buildTags.join(',');

                await goConfig.update('buildTags', buildTags, vscode.ConfigurationTarget.Workspace);

                // Update GOOS and GOARCH (NOT GOROOT - that breaks go env)
                const goEnv: Record<string, string> = {
                    'GOOS': targetInfo.goos,
                    'GOARCH': targetInfo.goarch
                };
                await goConfig.update('toolsEnvVars', goEnv, vscode.ConfigurationTarget.Workspace);
            } catch {
                // Target info might not be available for all targets
            }
        }
    }

    private getTinyGoBinary(sdkPath: string): string {
        const binary = process.platform === 'win32' ? 'tinygo.exe' : 'tinygo';
        return path.join(sdkPath, 'bin', binary);
    }

    async getTinyGoInfo(sdkPath: string): Promise<TinyGoInfo> {
        return new Promise((resolve, reject) => {
            const tinygo = this.getTinyGoBinary(sdkPath);
            cp.exec(`"${tinygo}" version`, (error, stdout) => {
                if (error) {
                    reject(error);
                    return;
                }

                // Parse version output: "tinygo version 0.30.0 darwin/amd64 (using go version go1.21.5 and LLVM version 16.0.1)"
                const match = stdout.match(/tinygo version (\S+).*\(using go version (\S+)/);
                if (match) {
                    resolve({
                        version: match[1],
                        goVersion: match[2],
                        goRoot: path.join(sdkPath, 'lib', 'go'),
                        goCache: '',
                        goos: process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'darwin' : 'linux',
                        goarch: process.arch === 'x64' ? 'amd64' : process.arch,
                        targets: []
                    });
                } else {
                    reject(new Error('Failed to parse TinyGo version'));
                }
            });
        });
    }

    async getTargets(sdkPath: string): Promise<string[]> {
        return new Promise((resolve, reject) => {
            const tinygo = this.getTinyGoBinary(sdkPath);
            cp.exec(`"${tinygo}" targets`, (error, stdout) => {
                if (error) {
                    reject(error);
                    return;
                }

                const targets = stdout
                    .split('\n')
                    .map(line => line.trim())
                    .filter(line => line.length > 0);

                resolve(targets);
            });
        });
    }

    async getTargetInfo(sdkPath: string, target: string): Promise<TargetInfo> {
        return new Promise((resolve, reject) => {
            const tinygo = this.getTinyGoBinary(sdkPath);
            cp.exec(`"${tinygo}" info -target=${target} -json`, (error, stdout) => {
                if (error) {
                    // Try without -json flag for older versions
                    cp.exec(`"${tinygo}" info -target=${target}`, (error2, stdout2) => {
                        if (error2) {
                            reject(error2);
                            return;
                        }
                        resolve(this.parseTargetInfoText(stdout2));
                    });
                    return;
                }

                try {
                    const json = JSON.parse(stdout);
                    // JSON output has nested structure: {target: {...}}
                    const targetData = json.target || json;
                    resolve({
                        llvmTriple: targetData['llvm-target'] || '',
                        goos: targetData.goos || '',
                        goarch: targetData.goarch || '',
                        buildTags: targetData['build-tags'] || [],
                        gc: targetData.gc || '',
                        scheduler: targetData.scheduler || '',
                        flashMethod: targetData['flash-method'] || targetData.flash || '',
                        cflags: targetData.cflags || [],
                        ldflags: targetData.ldflags || []
                    });
                } catch {
                    resolve(this.parseTargetInfoText(stdout));
                }
            });
        });
    }

    private parseTargetInfoText(text: string): TargetInfo {
        const lines = text.split('\n');
        const info: TargetInfo = {
            llvmTriple: '',
            goos: '',
            goarch: '',
            buildTags: [],
            gc: '',
            scheduler: '',
            flashMethod: '',
            cflags: [],
            ldflags: []
        };

        for (const line of lines) {
            const [key, ...valueParts] = line.split(':');
            const value = valueParts.join(':').trim();

            switch (key.trim().toLowerCase()) {
                case 'llvm triple':
                    info.llvmTriple = value;
                    break;
                case 'goos':
                    info.goos = value;
                    break;
                case 'goarch':
                    info.goarch = value;
                    break;
                case 'build tags':
                    info.buildTags = value.split(',').map(t => t.trim()).filter(t => t);
                    break;
                case 'gc':
                case 'garbage collector':
                    info.gc = value;
                    break;
                case 'scheduler':
                    info.scheduler = value;
                    break;
                case 'flash method':
                case 'flash':
                    info.flashMethod = value;
                    break;
            }
        }

        return info;
    }

    getSDKs(): TinyGoSDK[] {
        return [...this.sdks];
    }

    getActiveSDK(): TinyGoSDK | null {
        return this.currentSDK;
    }

    getTinyGoPath(): string | null {
        if (!this.currentSDK) {
            return null;
        }
        return this.getTinyGoBinary(this.currentSDK.path);
    }

    async refreshSDKs(): Promise<void> {
        this.sdks = [];
        await this.initialize();
    }

    dispose(): void {
        this.onDidChangeSDKsEmitter.dispose();
        this.onDidChangeActiveSDKEmitter.dispose();
    }
}
