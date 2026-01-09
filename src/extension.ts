import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as cp from 'child_process';

import { SDKService } from './services/sdkService';
import { BuildService } from './services/buildService';
import { SerialService } from './services/serialService';
import { BoardService } from './services/boardService';
import { DriverService } from './services/driverService';
import { ProjectService } from './services/projectService';
import { ExampleService } from './services/exampleService';

import { SDKTreeDataProvider } from './views/sdkTreeView';
import { BoardsTreeDataProvider } from './views/boardsTreeView';
import { DriversTreeDataProvider } from './views/driversTreeView';
import { ProjectTreeDataProvider } from './views/projectTreeView';
import { ExamplesTreeDataProvider } from './views/examplesTreeView';
import { StatusBarManager } from './views/statusBar';

import { Board, Driver, Example, TinyGoSDK } from './types';

let sdkService: SDKService;
let buildService: BuildService;
let serialService: SerialService;
let boardService: BoardService;
let driverService: DriverService;
let projectService: ProjectService;
let exampleService: ExampleService;
let statusBarManager: StatusBarManager;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    console.log('TinyGo Toolkit is activating...');

    // Initialize services
    sdkService = new SDKService(context);
    serialService = new SerialService(context);
    buildService = new BuildService(context, sdkService);
    boardService = new BoardService(context, sdkService);
    driverService = new DriverService(context);
    projectService = new ProjectService(context, sdkService);
    exampleService = new ExampleService(context, sdkService);

    // Initialize services
    await sdkService.initialize();
    await boardService.initialize();
    await driverService.initialize();
    await projectService.initialize();
    await exampleService.initialize();

    // Create tree data providers
    const sdkTreeProvider = new SDKTreeDataProvider(sdkService);
    const boardsTreeProvider = new BoardsTreeDataProvider(boardService);
    const driversTreeProvider = new DriversTreeDataProvider(driverService);
    const projectTreeProvider = new ProjectTreeDataProvider(sdkService, serialService);
    const examplesTreeProvider = new ExamplesTreeDataProvider(exampleService);

    // Register tree views
    context.subscriptions.push(
        vscode.window.registerTreeDataProvider('tinygo-sdks', sdkTreeProvider),
        vscode.window.registerTreeDataProvider('tinygo-boards', boardsTreeProvider),
        vscode.window.registerTreeDataProvider('tinygo-drivers', driversTreeProvider),
        vscode.window.registerTreeDataProvider('tinygo-project', projectTreeProvider),
        vscode.window.registerTreeDataProvider('tinygo-examples', examplesTreeProvider)
    );

    // Create status bar
    statusBarManager = new StatusBarManager(context, sdkService, serialService);

    // Register commands
    registerCommands(context, {
        sdkTreeProvider,
        boardsTreeProvider,
        driversTreeProvider,
        projectTreeProvider,
        examplesTreeProvider
    });

    // Set initial context
    const sdk = sdkService.getActiveSDK();
    const config = vscode.workspace.getConfiguration('tinygo');
    const target = config.get<string>('target', '');
    const port = config.get<string>('port', '');

    vscode.commands.executeCommand('setContext', 'tinygo.hasSDK', !!sdk);
    vscode.commands.executeCommand('setContext', 'tinygo.hasTarget', !!target);
    vscode.commands.executeCommand('setContext', 'tinygo.hasPort', !!port);

    console.log('TinyGo Toolkit activated successfully');
}

function registerCommands(
    context: vscode.ExtensionContext,
    providers: {
        sdkTreeProvider: SDKTreeDataProvider;
        boardsTreeProvider: BoardsTreeDataProvider;
        driversTreeProvider: DriversTreeDataProvider;
        projectTreeProvider: ProjectTreeDataProvider;
        examplesTreeProvider: ExamplesTreeDataProvider;
    }
): void {
    const { sdkTreeProvider, boardsTreeProvider, driversTreeProvider, projectTreeProvider, examplesTreeProvider } = providers;

    // SDK Commands
    context.subscriptions.push(
        vscode.commands.registerCommand('tinygo.selectSDK', async (sdk?: TinyGoSDK) => {
            if (sdk) {
                await sdkService.setActiveSDK(sdk);
                return;
            }

            const sdks = sdkService.getSDKs();
            if (sdks.length === 0) {
                const action = await vscode.window.showWarningMessage(
                    'No TinyGo SDK found. Would you like to add one?',
                    'Add SDK Path',
                    'Download TinyGo'
                );
                if (action === 'Add SDK Path') {
                    vscode.commands.executeCommand('tinygo.addSDKPath');
                } else if (action === 'Download TinyGo') {
                    vscode.commands.executeCommand('tinygo.downloadSDK');
                }
                return;
            }

            const items = sdks.map(s => ({
                label: `TinyGo ${s.version}`,
                description: s.isActive ? '(active)' : '',
                detail: s.path,
                sdk: s
            }));

            const selected = await vscode.window.showQuickPick(items, {
                placeHolder: 'Select TinyGo SDK'
            });

            if (selected) {
                await sdkService.setActiveSDK(selected.sdk);
                vscode.window.showInformationMessage(`Switched to TinyGo ${selected.sdk.version}`);
            }
        }),

        vscode.commands.registerCommand('tinygo.addSDKPath', async () => {
            const uri = await vscode.window.showOpenDialog({
                canSelectFiles: false,
                canSelectFolders: true,
                canSelectMany: false,
                title: 'Select TinyGo SDK Directory'
            });

            if (uri && uri[0]) {
                const sdk = await sdkService.addSDK(uri[0].fsPath);
                if (sdk) {
                    // Save to configuration
                    const config = vscode.workspace.getConfiguration('tinygo');
                    const paths = config.get<string[]>('sdk.paths', []);
                    if (!paths.includes(sdk.path)) {
                        paths.push(sdk.path);
                        await config.update('sdk.paths', paths, vscode.ConfigurationTarget.Global);
                    }
                    vscode.window.showInformationMessage(`Added TinyGo ${sdk.version}`);
                } else {
                    vscode.window.showErrorMessage('Invalid TinyGo SDK directory');
                }
            }
        }),

        vscode.commands.registerCommand('tinygo.refreshSDKs', async () => {
            await sdkService.refreshSDKs();
            sdkTreeProvider.refresh();
        }),

        vscode.commands.registerCommand('tinygo.downloadSDK', async () => {
            vscode.env.openExternal(vscode.Uri.parse('https://tinygo.org/getting-started/install/'));
        })
    );

    // Target/Board Commands
    context.subscriptions.push(
        vscode.commands.registerCommand('tinygo.selectTarget', async () => {
            await boardService.selectTarget();
            statusBarManager.update();
            projectTreeProvider.refresh();
        }),

        vscode.commands.registerCommand('tinygo.setTargetFromBoard', async (board: Board) => {
            const config = vscode.workspace.getConfiguration('tinygo');
            await config.update('target', board.target, vscode.ConfigurationTarget.Workspace);
            vscode.window.showInformationMessage(`Target set to ${board.displayName}`);
            statusBarManager.update();
            projectTreeProvider.refresh();
        }),

        vscode.commands.registerCommand('tinygo.showBoardInfo', async (board: Board) => {
            if (board) {
                await boardService.showBoardInfo(board.target);
            }
        }),

        vscode.commands.registerCommand('tinygo.openBoardDocs', async (board: Board) => {
            if (board?.documentationUrl) {
                vscode.env.openExternal(vscode.Uri.parse(board.documentationUrl));
            }
        }),

        vscode.commands.registerCommand('tinygo.boards.refresh', async () => {
            await boardService.refreshBoards();
            boardsTreeProvider.refresh();
        }),

        vscode.commands.registerCommand('tinygo.boards.filter', async () => {
            const filter = await vscode.window.showInputBox({
                placeHolder: 'Filter boards by name, CPU, or feature...',
                prompt: 'Enter filter text (leave empty to clear filter)'
            });

            if (filter !== undefined) {
                boardsTreeProvider.setFilter(filter);
            }
        }),

        vscode.commands.registerCommand('tinygo.showTargetInfo', async () => {
            const config = vscode.workspace.getConfiguration('tinygo');
            const target = config.get<string>('target', '');
            if (target) {
                await boardService.showBoardInfo(target);
            } else {
                vscode.window.showWarningMessage('No target selected');
            }
        })
    );

    // Build Commands
    context.subscriptions.push(
        vscode.commands.registerCommand('tinygo.build', async () => {
            try {
                statusBarManager.showBuilding();
                const result = await buildService.build();
                if (result.success) {
                    statusBarManager.showBuildSuccess();
                } else {
                    statusBarManager.showBuildError();
                }
            } catch (error) {
                statusBarManager.showBuildError();
                vscode.window.showErrorMessage(`Build failed: ${error}`);
            }
        }),

        vscode.commands.registerCommand('tinygo.flash', async () => {
            try {
                statusBarManager.showFlashing();
                const result = await buildService.flash();
                if (result.success) {
                    statusBarManager.showBuildSuccess();
                } else {
                    statusBarManager.showBuildError();
                }
            } catch (error) {
                statusBarManager.showBuildError();
                vscode.window.showErrorMessage(`Flash failed: ${error}`);
            }
        }),

        vscode.commands.registerCommand('tinygo.clean', async () => {
            await buildService.clean();
            vscode.window.showInformationMessage('Build directory cleaned');
        }),

        vscode.commands.registerCommand('tinygo.showSize', async () => {
            try {
                await buildService.showSize();
            } catch (error) {
                vscode.window.showErrorMessage(`Size analysis failed: ${error}`);
            }
        }),

        vscode.commands.registerCommand('tinygo.run', async () => {
            try {
                statusBarManager.showBuilding();
                const result = await buildService.run();
                if (result.success) {
                    statusBarManager.showBuildSuccess();
                } else {
                    statusBarManager.showBuildError();
                }
            } catch (error) {
                statusBarManager.showBuildError();
                vscode.window.showErrorMessage(`Run failed: ${error}`);
            }
        }),

        vscode.commands.registerCommand('tinygo.showHeap', async () => {
            try {
                await buildService.showHeap();
            } catch (error) {
                vscode.window.showErrorMessage(`Heap analysis failed: ${error}`);
            }
        }),

        vscode.commands.registerCommand('tinygo.showInfo', async () => {
            try {
                await buildService.showInfo();
            } catch (error) {
                vscode.window.showErrorMessage(`Info failed: ${error}`);
            }
        }),

        vscode.commands.registerCommand('tinygo.cancelBuild', () => {
            buildService.cancelBuild();
        })
    );

    // Serial Commands
    context.subscriptions.push(
        vscode.commands.registerCommand('tinygo.selectPort', async () => {
            await serialService.selectPort();
            statusBarManager.update();
            projectTreeProvider.refresh();
        }),

        vscode.commands.registerCommand('tinygo.selectBaudRate', async () => {
            const baudRates = ['9600', '19200', '38400', '57600', '115200', '230400', '460800', '921600'];
            const current = vscode.workspace.getConfiguration('tinygo').get<number>('serialBaudRate', 115200);

            const selected = await vscode.window.showQuickPick(
                baudRates.map(rate => ({
                    label: rate,
                    description: rate === current.toString() ? '(current)' : ''
                })),
                { placeHolder: 'Select baud rate' }
            );

            if (selected) {
                await vscode.workspace.getConfiguration('tinygo').update(
                    'serialBaudRate',
                    parseInt(selected.label, 10),
                    vscode.ConfigurationTarget.Workspace
                );
                projectTreeProvider.refresh();
            }
        }),

        vscode.commands.registerCommand('tinygo.selectScheduler', async () => {
            const schedulers = [
                { label: 'tasks', description: 'Cooperative scheduler (default, lower overhead)' },
                { label: 'asyncify', description: 'For WASM targets with async support' },
                { label: 'none', description: 'No scheduler (single task only)' }
            ];
            const current = vscode.workspace.getConfiguration('tinygo').get<string>('build.scheduler', 'tasks');

            const selected = await vscode.window.showQuickPick(
                schedulers.map(s => ({
                    ...s,
                    description: s.label === current ? `(current) ${s.description}` : s.description
                })),
                { placeHolder: 'Select scheduler' }
            );

            if (selected) {
                await vscode.workspace.getConfiguration('tinygo').update(
                    'build.scheduler',
                    selected.label,
                    vscode.ConfigurationTarget.Workspace
                );
                projectTreeProvider.refresh();
            }
        }),

        vscode.commands.registerCommand('tinygo.selectGC', async () => {
            const gcOptions = [
                { label: 'conservative', description: 'Conservative GC (default, works with most code)' },
                { label: 'precise', description: 'Precise GC (smaller binaries, requires careful coding)' },
                { label: 'leaking', description: 'No GC (memory is never freed, smallest binaries)' },
                { label: 'none', description: 'Disable GC entirely' }
            ];
            const current = vscode.workspace.getConfiguration('tinygo').get<string>('build.gc', 'conservative');

            const selected = await vscode.window.showQuickPick(
                gcOptions.map(g => ({
                    ...g,
                    description: g.label === current ? `(current) ${g.description}` : g.description
                })),
                { placeHolder: 'Select garbage collector' }
            );

            if (selected) {
                await vscode.workspace.getConfiguration('tinygo').update(
                    'build.gc',
                    selected.label,
                    vscode.ConfigurationTarget.Workspace
                );
                projectTreeProvider.refresh();
            }
        }),

        vscode.commands.registerCommand('tinygo.selectOptimization', async () => {
            const optLevels = [
                { label: '0', description: 'No optimization (fastest compile)' },
                { label: '1', description: 'Basic optimization' },
                { label: '2', description: 'More optimization' },
                { label: 's', description: 'Optimize for size' },
                { label: 'z', description: 'Aggressively optimize for size (default)' }
            ];
            const current = vscode.workspace.getConfiguration('tinygo').get<string>('build.opt', 'z');

            const selected = await vscode.window.showQuickPick(
                optLevels.map(o => ({
                    ...o,
                    label: `-O${o.label}`,
                    value: o.label,
                    description: o.label === current ? `(current) ${o.description}` : o.description
                })),
                { placeHolder: 'Select optimization level' }
            );

            if (selected) {
                await vscode.workspace.getConfiguration('tinygo').update(
                    'build.opt',
                    (selected as any).value,
                    vscode.ConfigurationTarget.Workspace
                );
                projectTreeProvider.refresh();
            }
        }),

        vscode.commands.registerCommand('tinygo.serialMonitor.start', async () => {
            await serialService.startMonitor();
        }),

        vscode.commands.registerCommand('tinygo.serialMonitor.stop', async () => {
            await serialService.stopMonitor();
        })
    );

    // Driver Commands
    context.subscriptions.push(
        vscode.commands.registerCommand('tinygo.drivers.refresh', async () => {
            await driverService.refreshDrivers();
            driversTreeProvider.refresh();
        }),

        vscode.commands.registerCommand('tinygo.drivers.install', async (item: { driver?: Driver }) => {
            if (item?.driver) {
                await driverService.installDriver(item.driver);
            }
        }),

        vscode.commands.registerCommand('tinygo.drivers.openDocs', async (item: { driver?: Driver }) => {
            if (item?.driver) {
                await driverService.showDriverDocs(item.driver);
            }
        }),

        vscode.commands.registerCommand('tinygo.drivers.showExample', async (item: { driver?: Driver }) => {
            if (item?.driver) {
                await driverService.showDriverExample(item.driver);
            }
        }),

        vscode.commands.registerCommand('tinygo.drivers.showInfo', async (driver: Driver) => {
            if (driver) {
                const info = driverService.getDriverInfo(driver);

                const panel = vscode.window.createWebviewPanel(
                    'tinygo.driverInfo',
                    `Driver: ${driver.name}`,
                    vscode.ViewColumn.Beside,
                    { enableScripts: true }
                );

                panel.webview.html = getDriverInfoHtml(driver, info);
            }
        })
    );

    // Example Commands
    context.subscriptions.push(
        vscode.commands.registerCommand('tinygo.examples.refresh', async () => {
            await exampleService.refreshExamples();
            examplesTreeProvider.refresh();
        }),

        vscode.commands.registerCommand('tinygo.examples.open', async (example: Example) => {
            if (example) {
                await exampleService.openExample(example);
            }
        }),

        vscode.commands.registerCommand('tinygo.examples.copyToWorkspace', async (item: { example?: Example }) => {
            if (item?.example) {
                await exampleService.copyExampleToWorkspace(item.example);
            }
        }),

        vscode.commands.registerCommand('tinygo.examples.showInfo', async (example: Example) => {
            if (example) {
                const info = exampleService.getExampleInfo(example);

                const panel = vscode.window.createWebviewPanel(
                    'tinygo.exampleInfo',
                    `Example: ${example.displayName}`,
                    vscode.ViewColumn.Beside,
                    { enableScripts: true }
                );

                panel.webview.html = getExampleInfoHtml(example, info);
            }
        }),

        vscode.commands.registerCommand('tinygo.examples.filter', async () => {
            const filter = await vscode.window.showInputBox({
                placeHolder: 'Filter examples by name or description...',
                prompt: 'Enter filter text (leave empty to clear filter)'
            });

            if (filter !== undefined) {
                examplesTreeProvider.setFilter(filter);
            }
        })
    );

    // Project Commands
    context.subscriptions.push(
        vscode.commands.registerCommand('tinygo.initProject', async () => {
            const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
            if (!workspaceFolder) {
                vscode.window.showErrorMessage('No workspace folder open');
                return;
            }

            const moduleName = await vscode.window.showInputBox({
                prompt: 'Enter Go module name',
                value: `github.com/user/${path.basename(workspaceFolder.uri.fsPath)}`
            });

            if (!moduleName) {
                return;
            }

            // Initialize go.mod
            await new Promise<void>((resolve, reject) => {
                cp.exec(`go mod init ${moduleName}`, { cwd: workspaceFolder.uri.fsPath }, (error) => {
                    if (error) {
                        reject(error);
                    } else {
                        resolve();
                    }
                });
            });

            // Create main.go if it doesn't exist
            const mainPath = path.join(workspaceFolder.uri.fsPath, 'main.go');
            if (!fs.existsSync(mainPath)) {
                const mainContent = `package main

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
                fs.writeFileSync(mainPath, mainContent);

                // Open the file
                const doc = await vscode.workspace.openTextDocument(mainPath);
                await vscode.window.showTextDocument(doc);
            }

            vscode.window.showInformationMessage('TinyGo project initialized');
            projectTreeProvider.refresh();
        }),

        vscode.commands.registerCommand('tinygo.newProject', async () => {
            const uri = await vscode.window.showOpenDialog({
                canSelectFiles: false,
                canSelectFolders: true,
                canSelectMany: false,
                title: 'Select folder for new TinyGo project'
            });

            if (uri && uri[0]) {
                await vscode.commands.executeCommand('vscode.openFolder', uri[0]);
                // After opening, init will need to be called separately
            }
        }),

        vscode.commands.registerCommand('tinygo.openSettings', async () => {
            vscode.commands.executeCommand('workbench.action.openSettings', 'tinygo');
        }),

        vscode.commands.registerCommand('tinygo.generateMakefile', async () => {
            const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
            if (!workspaceFolder) {
                vscode.window.showErrorMessage('No workspace folder open');
                return;
            }

            const config = vscode.workspace.getConfiguration('tinygo');
            const target = config.get<string>('target', 'pico');
            const port = config.get<string>('port', '');

            const makefile = `# TinyGo Makefile
# Generated by TinyGo Toolkit

TARGET ?= ${target}
PORT ?= ${port || '/dev/ttyACM0'}
MAIN ?= main.go
BUILD_DIR ?= build

.PHONY: build flash clean monitor size

build:
\ttinygo build -target=$(TARGET) -o $(BUILD_DIR)/firmware $(MAIN)

flash:
\ttinygo flash -target=$(TARGET) -port=$(PORT) $(MAIN)

clean:
\trm -rf $(BUILD_DIR)

monitor:
\t@echo "Connecting to $(PORT) at 115200 baud..."
\t@stty -F $(PORT) 115200 raw -echo
\t@cat $(PORT)

size:
\ttinygo build -target=$(TARGET) -size=full -o /dev/null $(MAIN)
`;

            const makefilePath = path.join(workspaceFolder.uri.fsPath, 'Makefile');
            fs.writeFileSync(makefilePath, makefile);

            const doc = await vscode.workspace.openTextDocument(makefilePath);
            await vscode.window.showTextDocument(doc);

            vscode.window.showInformationMessage('Makefile generated');
        }),

        vscode.commands.registerCommand('tinygo.createProject', async () => {
            await projectService.showProjectWizard();
        }),

        vscode.commands.registerCommand('tinygo.updateProject', async () => {
            await projectService.updateProject();
        }),

        vscode.commands.registerCommand('tinygo.closeProject', async () => {
            await projectService.closeProject();
        }),

        vscode.commands.registerCommand('tinygo.configureIntelliSense', async () => {
            await projectService.configureIntelliSense();
        })
    );

    // Add disposables
    context.subscriptions.push(
        sdkService,
        buildService,
        serialService,
        boardService,
        driverService,
        projectService,
        exampleService,
        statusBarManager
    );
}

function getDriverInfoHtml(driver: Driver, markdown: string): string {
    const html = markdown
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/`(.+?)`/g, '<code>$1</code>')
        .replace(/```(\w+)?\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
        .replace(/\n\n/g, '</p><p>')
        .replace(/\n/g, '<br>');

    return `<!DOCTYPE html>
<html>
<head>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            padding: 20px;
            line-height: 1.6;
            color: var(--vscode-editor-foreground);
            background: var(--vscode-editor-background);
        }
        h1, h2 { color: var(--vscode-editor-foreground); }
        h2 { margin-top: 24px; border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 8px; }
        code {
            background: var(--vscode-textCodeBlock-background);
            padding: 2px 6px;
            border-radius: 3px;
            font-family: 'SF Mono', Monaco, Consolas, monospace;
        }
        pre {
            background: var(--vscode-textCodeBlock-background);
            padding: 16px;
            border-radius: 6px;
            overflow-x: auto;
        }
        pre code {
            padding: 0;
            background: none;
        }
        a { color: var(--vscode-textLink-foreground); }
        .badge {
            display: inline-block;
            padding: 2px 8px;
            margin: 2px;
            border-radius: 12px;
            background: var(--vscode-badge-background);
            color: var(--vscode-badge-foreground);
            font-size: 12px;
        }
        .tags { margin-top: 12px; }
    </style>
</head>
<body>
    <p>${html}</p>
    <div class="tags">
        ${driver.tags.map(tag => `<span class="badge">${tag}</span>`).join('')}
    </div>
</body>
</html>`;
}

function getExampleInfoHtml(example: Example, markdown: string): string {
    const html = markdown
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/`(.+?)`/g, '<code>$1</code>')
        .replace(/```(\w+)?\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
        .replace(/\n\n/g, '</p><p>')
        .replace(/\n/g, '<br>');

    return `<!DOCTYPE html>
<html>
<head>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            padding: 20px;
            line-height: 1.6;
            color: var(--vscode-editor-foreground);
            background: var(--vscode-editor-background);
        }
        h1, h2 { color: var(--vscode-editor-foreground); }
        h2 { margin-top: 24px; border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 8px; }
        code {
            background: var(--vscode-textCodeBlock-background);
            padding: 2px 6px;
            border-radius: 3px;
            font-family: 'SF Mono', Monaco, Consolas, monospace;
        }
        pre {
            background: var(--vscode-textCodeBlock-background);
            padding: 16px;
            border-radius: 6px;
            overflow-x: auto;
        }
        pre code {
            padding: 0;
            background: none;
        }
        a { color: var(--vscode-textLink-foreground); }
        .badge {
            display: inline-block;
            padding: 2px 8px;
            margin: 2px;
            border-radius: 12px;
            background: var(--vscode-badge-background);
            color: var(--vscode-badge-foreground);
            font-size: 12px;
        }
        .files { margin-top: 12px; }
    </style>
</head>
<body>
    <p>${html}</p>
    <div class="files">
        ${example.files.map(file => `<span class="badge">${file}</span>`).join('')}
    </div>
</body>
</html>`;
}

export function deactivate(): void {
    console.log('TinyGo Toolkit deactivated');
}
