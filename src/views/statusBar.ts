import * as vscode from 'vscode';
import { SDKService } from '../services/sdkService';
import { SerialService } from '../services/serialService';
import { StatusBarItems } from '../types';

export class StatusBarManager {
    private items: StatusBarItems;

    constructor(
        private context: vscode.ExtensionContext,
        private sdkService: SDKService,
        private serialService: SerialService
    ) {
        // Create status bar items (right to left, higher priority = more left)
        this.items = {
            sdk: vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100),
            target: vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99),
            port: vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 98),
            build: vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 97)
        };

        this.setupItems();
        this.registerListeners();
    }

    private setupItems(): void {
        // SDK item
        this.items.sdk.command = 'tinygo.selectSDK';
        this.items.sdk.tooltip = 'Click to select TinyGo SDK';
        this.items.sdk.name = 'TinyGo SDK';

        // Target item
        this.items.target.command = 'tinygo.selectTarget';
        this.items.target.tooltip = 'Click to select target board';
        this.items.target.name = 'TinyGo Target';

        // Port item
        this.items.port.command = 'tinygo.selectPort';
        this.items.port.tooltip = 'Click to select serial port';
        this.items.port.name = 'TinyGo Port';

        // Build item
        this.items.build.command = 'tinygo.build';
        this.items.build.tooltip = 'Click to build';
        this.items.build.name = 'TinyGo Build';

        // Initial update
        this.update();

        // Show items
        this.items.sdk.show();
        this.items.target.show();
        this.items.port.show();
        this.items.build.show();
    }

    private registerListeners(): void {
        // Listen for SDK changes
        this.sdkService.onDidChangeActiveSDK(() => {
            this.update();
        });

        // Listen for port changes
        this.serialService.onDidChangePort(() => {
            this.update();
        });

        // Listen for configuration changes
        vscode.workspace.onDidChangeConfiguration(e => {
            if (e.affectsConfiguration('tinygo')) {
                this.update();
            }
        });
    }

    update(): void {
        const config = vscode.workspace.getConfiguration('tinygo');
        const sdk = this.sdkService.getActiveSDK();
        const port = this.serialService.getCurrentPort();
        const target = config.get<string>('target', '');

        // Update SDK item
        if (sdk) {
            this.items.sdk.text = `$(package) TinyGo ${sdk.version}`;
            this.items.sdk.backgroundColor = undefined;
        } else {
            this.items.sdk.text = '$(package) TinyGo: No SDK';
            this.items.sdk.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        }

        // Update target item
        if (target) {
            this.items.target.text = `$(circuit-board) ${target}`;
            this.items.target.backgroundColor = undefined;
        } else {
            this.items.target.text = '$(circuit-board) No Target';
            this.items.target.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        }

        // Update port item
        const portPath = port?.path || config.get<string>('port', '');
        if (portPath) {
            this.items.port.text = `$(plug) ${portPath}`;
            this.items.port.backgroundColor = undefined;
        } else {
            this.items.port.text = '$(plug) No Port';
            this.items.port.backgroundColor = undefined;
        }

        // Update build item
        this.items.build.text = '$(gear) Build';

        // Update context for conditional commands
        vscode.commands.executeCommand('setContext', 'tinygo.hasSDK', !!sdk);
        vscode.commands.executeCommand('setContext', 'tinygo.hasTarget', !!target);
        vscode.commands.executeCommand('setContext', 'tinygo.hasPort', !!portPath);
    }

    showBuilding(): void {
        this.items.build.text = '$(loading~spin) Building...';
        this.items.build.command = undefined;
    }

    showBuildSuccess(): void {
        this.items.build.text = '$(check) Build OK';
        this.items.build.command = 'tinygo.build';
        setTimeout(() => {
            this.items.build.text = '$(gear) Build';
        }, 3000);
    }

    showBuildError(): void {
        this.items.build.text = '$(error) Build Failed';
        this.items.build.command = 'tinygo.build';
        this.items.build.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
        setTimeout(() => {
            this.items.build.text = '$(gear) Build';
            this.items.build.backgroundColor = undefined;
        }, 5000);
    }

    showFlashing(): void {
        this.items.build.text = '$(loading~spin) Flashing...';
        this.items.build.command = undefined;
    }

    dispose(): void {
        this.items.sdk.dispose();
        this.items.target.dispose();
        this.items.port.dispose();
        this.items.build.dispose();
    }
}
