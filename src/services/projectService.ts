import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as cp from 'child_process';
import { SDKService } from './sdkService';
import { ProjectConfig } from '../types';

export interface TinyGoProjectConfig {
    target: string;
    port?: string;
    scheduler?: string;
    gc?: string;
    opt?: string;
    extraFlags?: string[];
    main?: string;
}

export class ProjectService {
    private projectConfig: TinyGoProjectConfig | null = null;
    private readonly onDidChangeProjectEmitter = new vscode.EventEmitter<TinyGoProjectConfig | null>();
    public readonly onDidChangeProject = this.onDidChangeProjectEmitter.event;
    private configWatcher: vscode.FileSystemWatcher | null = null;

    constructor(
        private context: vscode.ExtensionContext,
        private sdkService: SDKService
    ) {
        this.setupConfigWatcher();
    }

    private setupConfigWatcher(): void {
        // Watch for .tinygo.json changes
        this.configWatcher = vscode.workspace.createFileSystemWatcher('**/.tinygo.json');

        this.configWatcher.onDidChange(() => this.loadProjectConfig());
        this.configWatcher.onDidCreate(() => this.loadProjectConfig());
        this.configWatcher.onDidDelete(() => {
            this.projectConfig = null;
            this.onDidChangeProjectEmitter.fire(null);
        });

        this.context.subscriptions.push(this.configWatcher);
    }

    async initialize(): Promise<void> {
        await this.loadProjectConfig();
    }

    async loadProjectConfig(): Promise<TinyGoProjectConfig | null> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            this.projectConfig = null;
            return null;
        }

        const configPath = path.join(workspaceFolder.uri.fsPath, '.tinygo.json');

        if (fs.existsSync(configPath)) {
            try {
                const content = fs.readFileSync(configPath, 'utf8');
                this.projectConfig = JSON.parse(content);
                this.onDidChangeProjectEmitter.fire(this.projectConfig);

                // Apply project config to VS Code settings
                if (this.projectConfig) {
                    await this.applyProjectConfig(this.projectConfig);
                }

                return this.projectConfig;
            } catch (error) {
                console.error('Failed to load .tinygo.json:', error);
                vscode.window.showWarningMessage('Failed to parse .tinygo.json');
            }
        }

        return null;
    }

    async saveProjectConfig(config: TinyGoProjectConfig): Promise<void> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            throw new Error('No workspace folder open');
        }

        const configPath = path.join(workspaceFolder.uri.fsPath, '.tinygo.json');
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
        this.projectConfig = config;
        this.onDidChangeProjectEmitter.fire(config);

        await this.applyProjectConfig(config);
    }

    private async applyProjectConfig(config: TinyGoProjectConfig): Promise<void> {
        const tinygoConfig = vscode.workspace.getConfiguration('tinygo');

        if (config.target) {
            await tinygoConfig.update('target', config.target, vscode.ConfigurationTarget.Workspace);
        }
        if (config.port) {
            await tinygoConfig.update('port', config.port, vscode.ConfigurationTarget.Workspace);
        }
        if (config.scheduler) {
            await tinygoConfig.update('build.scheduler', config.scheduler, vscode.ConfigurationTarget.Workspace);
        }
        if (config.gc) {
            await tinygoConfig.update('build.gc', config.gc, vscode.ConfigurationTarget.Workspace);
        }
        if (config.opt) {
            await tinygoConfig.update('build.opt', config.opt, vscode.ConfigurationTarget.Workspace);
        }
        if (config.extraFlags) {
            await tinygoConfig.update('build.extraFlags', config.extraFlags, vscode.ConfigurationTarget.Workspace);
        }

        // Update IntelliSense configuration
        await this.configureIntelliSense();
    }

    async createProject(options: {
        location: string;
        moduleName: string;
        target?: string;
        template?: 'blink' | 'hello' | 'empty';
    }): Promise<void> {
        const { location, moduleName, target, template = 'blink' } = options;

        // Create directory if it doesn't exist
        if (!fs.existsSync(location)) {
            fs.mkdirSync(location, { recursive: true });
        }

        // Initialize go.mod
        await new Promise<void>((resolve, reject) => {
            cp.exec(`go mod init ${moduleName}`, { cwd: location }, (error) => {
                if (error) {
                    reject(error);
                } else {
                    resolve();
                }
            });
        });

        // Create main.go with template
        const mainContent = this.getTemplateContent(template);
        fs.writeFileSync(path.join(location, 'main.go'), mainContent);

        // Create .tinygo.json
        const projectConfig: TinyGoProjectConfig = {
            target: target || 'pico',
            scheduler: 'tasks',
            gc: 'conservative',
            opt: 'z',
            main: 'main.go'
        };
        fs.writeFileSync(
            path.join(location, '.tinygo.json'),
            JSON.stringify(projectConfig, null, 2)
        );

        // Create .vscode/settings.json for IntelliSense
        const vscodeDir = path.join(location, '.vscode');
        if (!fs.existsSync(vscodeDir)) {
            fs.mkdirSync(vscodeDir, { recursive: true });
        }

        const sdk = this.sdkService.getActiveSDK();
        if (sdk) {
            const selectedTarget = target || 'pico';
            const targetInfo = await this.getTargetBuildTags(sdk.path, selectedTarget);

            // Get the cached GOROOT that contains the machine package
            let goroot = await this.getCachedGoroot(sdk.path, selectedTarget);
            if (!goroot || !fs.existsSync(goroot)) {
                goroot = path.join(sdk.path, 'lib', 'go');
            }

            const settings = {
                'go.goroot': goroot,
                'go.buildTags': targetInfo.buildTags,
                'go.toolsEnvVars': {
                    'GOOS': targetInfo.goos,
                    'GOARCH': targetInfo.goarch,
                    'TINYGOROOT': sdk.path
                },
                'go.gopls': {
                    'build.buildFlags': [`-tags=${targetInfo.buildTags}`],
                    'build.env': {
                        'GOOS': targetInfo.goos,
                        'GOARCH': targetInfo.goarch,
                        'TINYGOROOT': sdk.path
                    }
                }
            };
            fs.writeFileSync(
                path.join(vscodeDir, 'settings.json'),
                JSON.stringify(settings, null, 2)
            );
        }

        vscode.window.showInformationMessage(`TinyGo project created at ${location}`);
    }

    private getTemplateContent(template: 'blink' | 'hello' | 'empty'): string {
        switch (template) {
            case 'blink':
                return `package main

import (
    "machine"
    "time"
)

func main() {
    led := machine.LED
    led.Configure(machine.PinConfig{Mode: machine.PinOutput})

    for {
        led.High()
        time.Sleep(time.Millisecond * 500)
        led.Low()
        time.Sleep(time.Millisecond * 500)
    }
}
`;
            case 'hello':
                return `package main

import (
    "fmt"
    "time"
)

func main() {
    for {
        fmt.Println("Hello from TinyGo!")
        time.Sleep(time.Second)
    }
}
`;
            case 'empty':
                return `package main

func main() {
    // Your TinyGo code here
}
`;
        }
    }

    private async getTargetBuildTags(sdkPath: string, target: string): Promise<{
        buildTags: string;
        goos: string;
        goarch: string;
    }> {
        try {
            const info = await this.sdkService.getTargetInfo(sdkPath, target);
            return {
                buildTags: info.buildTags.join(','),
                goos: info.goos,
                goarch: info.goarch
            };
        } catch {
            return {
                buildTags: target,
                goos: 'linux',
                goarch: 'arm'
            };
        }
    }

    /**
     * Get the cached GOROOT that TinyGo generates for a target.
     * This GOROOT contains the machine package and modified stdlib.
     */
    private async getCachedGoroot(sdkPath: string, target: string): Promise<string | null> {
        const tinygo = path.join(sdkPath, 'bin', process.platform === 'win32' ? 'tinygo.exe' : 'tinygo');

        return new Promise((resolve) => {
            cp.exec(`"${tinygo}" info -target=${target}`, (error, stdout) => {
                if (error) {
                    resolve(null);
                    return;
                }

                // Parse "cached GOROOT:" line from tinygo info output
                const match = stdout.match(/cached GOROOT:\s+(.+)/);
                if (match) {
                    resolve(match[1].trim());
                } else {
                    resolve(null);
                }
            });
        });
    }

    async configureIntelliSense(): Promise<void> {
        const sdk = this.sdkService.getActiveSDK();
        if (!sdk) {
            return;
        }

        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            return;
        }

        const config = vscode.workspace.getConfiguration('tinygo');
        const target = config.get<string>('target', '');

        if (!target) {
            return;
        }

        try {
            const targetInfo = await this.sdkService.getTargetInfo(sdk.path, target);
            const goConfig = vscode.workspace.getConfiguration('go');

            // Set build tags for IntelliSense
            const buildTags = targetInfo.buildTags.join(',');
            await goConfig.update('buildTags', buildTags, vscode.ConfigurationTarget.Workspace);

            // Get the cached GOROOT that contains the machine package
            // This is generated by TinyGo and includes target-specific code
            let goroot = await this.getCachedGoroot(sdk.path, target);

            // Fall back to SDK's lib/go if cached GOROOT not available
            if (!goroot || !fs.existsSync(goroot)) {
                goroot = path.join(sdk.path, 'lib', 'go');
            }

            if (fs.existsSync(goroot)) {
                await goConfig.update('goroot', goroot, vscode.ConfigurationTarget.Workspace);
            }

            // Set environment variables for Go tools (NOT GOROOT - that breaks go env)
            // GOROOT is set via go.goroot for gopls source analysis only
            const toolsEnvVars: Record<string, string> = {
                'GOOS': targetInfo.goos,
                'GOARCH': targetInfo.goarch,
                'TINYGOROOT': sdk.path
            };
            await goConfig.update('toolsEnvVars', toolsEnvVars, vscode.ConfigurationTarget.Workspace);

            // Configure gopls to understand TinyGo
            // Note: gopls uses go.goroot for source lookup, not GOROOT env var
            const goplsConfig = {
                'build.buildFlags': [`-tags=${buildTags}`],
                'build.env': {
                    'GOOS': targetInfo.goos,
                    'GOARCH': targetInfo.goarch,
                    'TINYGOROOT': sdk.path
                }
            };

            // Merge with existing gopls configuration
            const existingGopls = goConfig.get<Record<string, unknown>>('gopls', {});
            await goConfig.update('gopls', { ...existingGopls, ...goplsConfig }, vscode.ConfigurationTarget.Workspace);

            vscode.window.showInformationMessage(`IntelliSense configured for target: ${target}`);
        } catch (error) {
            console.error('Failed to configure IntelliSense:', error);
            vscode.window.showWarningMessage('Failed to configure IntelliSense for TinyGo');
        }
    }

    async updateProject(): Promise<void> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            vscode.window.showErrorMessage('No workspace folder open');
            return;
        }

        // Check for go.mod
        const goModPath = path.join(workspaceFolder.uri.fsPath, 'go.mod');
        if (!fs.existsSync(goModPath)) {
            vscode.window.showWarningMessage('No go.mod found. Initialize the project first.');
            return;
        }

        // Ask user for confirmation
        const choice = await vscode.window.showInformationMessage(
            'Update Dependencies will:\n• Run "go mod tidy" to sync dependencies\n• Reconfigure IntelliSense for current target',
            { modal: true },
            'Update',
            'Cancel'
        );

        if (choice !== 'Update') {
            return;
        }

        // Run go mod tidy
        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: 'Updating project dependencies...',
            cancellable: false
        }, async () => {
            await new Promise<void>((resolve, reject) => {
                cp.exec('go mod tidy', { cwd: workspaceFolder.uri.fsPath }, (error, stdout, stderr) => {
                    if (error) {
                        vscode.window.showErrorMessage(`Failed to update dependencies: ${stderr}`);
                        reject(error);
                    } else {
                        resolve();
                    }
                });
            });
        });

        // Update IntelliSense
        await this.configureIntelliSense();

        vscode.window.showInformationMessage('Project updated successfully');
    }

    async closeProject(): Promise<void> {
        // Clear project config
        this.projectConfig = null;
        this.onDidChangeProjectEmitter.fire(null);

        // Clear workspace-specific TinyGo settings
        const config = vscode.workspace.getConfiguration('tinygo');
        await config.update('target', undefined, vscode.ConfigurationTarget.Workspace);
        await config.update('port', undefined, vscode.ConfigurationTarget.Workspace);
        await config.update('build.scheduler', undefined, vscode.ConfigurationTarget.Workspace);
        await config.update('build.gc', undefined, vscode.ConfigurationTarget.Workspace);
        await config.update('build.opt', undefined, vscode.ConfigurationTarget.Workspace);
        await config.update('build.extraFlags', undefined, vscode.ConfigurationTarget.Workspace);

        vscode.window.showInformationMessage('TinyGo project closed');
    }

    getProjectConfig(): TinyGoProjectConfig | null {
        return this.projectConfig;
    }

    async showProjectWizard(): Promise<void> {
        // Step 1: Choose location
        const uri = await vscode.window.showOpenDialog({
            canSelectFiles: false,
            canSelectFolders: true,
            canSelectMany: false,
            title: 'Select folder for new TinyGo project'
        });

        if (!uri || !uri[0]) {
            return;
        }

        const location = uri[0].fsPath;

        // Step 2: Enter module name
        const moduleName = await vscode.window.showInputBox({
            prompt: 'Enter Go module name',
            value: `github.com/user/${path.basename(location)}`,
            validateInput: (value) => {
                if (!value) {
                    return 'Module name is required';
                }
                return null;
            }
        });

        if (!moduleName) {
            return;
        }

        // Step 3: Select target
        const sdk = this.sdkService.getActiveSDK();
        let target = 'pico';

        if (sdk) {
            const targets = sdk.targets;
            const popularTargets = [
                { label: 'pico', description: 'Raspberry Pi Pico (RP2040)' },
                { label: 'arduino-nano', description: 'Arduino Nano (ATmega328P)' },
                { label: 'arduino-uno', description: 'Arduino Uno (ATmega328P)' },
                { label: 'esp32', description: 'ESP32' },
                { label: 'nrf52840', description: 'Nordic nRF52840' },
                { label: 'wasm', description: 'WebAssembly' }
            ].filter(t => targets.includes(t.label));

            const selected = await vscode.window.showQuickPick([
                ...popularTargets,
                { label: '$(list-tree) Browse all targets...', description: '', kind: vscode.QuickPickItemKind.Separator } as any,
                ...targets.filter(t => !popularTargets.some(p => p.label === t)).map(t => ({
                    label: t,
                    description: ''
                }))
            ], {
                placeHolder: 'Select target board'
            });

            if (selected) {
                target = selected.label;
            }
        }

        // Step 4: Select template
        const templates = [
            { label: 'Blink LED', value: 'blink' as const, description: 'Classic LED blink example' },
            { label: 'Hello World', value: 'hello' as const, description: 'Serial output example' },
            { label: 'Empty', value: 'empty' as const, description: 'Empty project' }
        ];

        const selectedTemplate = await vscode.window.showQuickPick(templates, {
            placeHolder: 'Select project template'
        });

        const template = selectedTemplate?.value || 'blink';

        // Create the project
        await this.createProject({
            location,
            moduleName,
            target,
            template
        });

        // Open the project
        const openAction = await vscode.window.showInformationMessage(
            `Project created at ${location}`,
            'Open Project',
            'Open in New Window'
        );

        if (openAction === 'Open Project') {
            await vscode.commands.executeCommand('vscode.openFolder', uri[0]);
        } else if (openAction === 'Open in New Window') {
            await vscode.commands.executeCommand('vscode.openFolder', uri[0], true);
        }
    }

    dispose(): void {
        this.onDidChangeProjectEmitter.dispose();
        this.configWatcher?.dispose();
    }
}
