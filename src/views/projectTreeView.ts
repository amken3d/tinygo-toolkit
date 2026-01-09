import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { SDKService } from '../services/sdkService';
import { SerialService } from '../services/serialService';

interface ProjectInfo {
    name: string;
    target: string;
    sdk: string;
    port: string;
    mainFile: string;
    hasGoMod: boolean;
}

export class ProjectTreeItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly value: string,
        public readonly itemType: 'info' | 'action' | 'header',
        public readonly command?: vscode.Command
    ) {
        super(label, vscode.TreeItemCollapsibleState.None);

        this.description = value;

        if (itemType === 'header') {
            this.iconPath = new vscode.ThemeIcon('folder-opened');
        } else if (itemType === 'action') {
            this.iconPath = new vscode.ThemeIcon('play');
        } else {
            this.iconPath = new vscode.ThemeIcon('symbol-property');
        }

        if (command) {
            this.command = command;
        }

        this.contextValue = itemType;
    }
}

export class ProjectTreeDataProvider implements vscode.TreeDataProvider<ProjectTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<ProjectTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    constructor(
        private sdkService: SDKService,
        private serialService: SerialService
    ) {
        sdkService.onDidChangeActiveSDK(() => {
            this._onDidChangeTreeData.fire();
        });

        serialService.onDidChangePort(() => {
            this._onDidChangeTreeData.fire();
        });

        // Watch for configuration changes
        vscode.workspace.onDidChangeConfiguration(e => {
            if (e.affectsConfiguration('tinygo')) {
                this._onDidChangeTreeData.fire();
            }
        });
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: ProjectTreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: ProjectTreeItem): Promise<ProjectTreeItem[]> {
        if (element) {
            return [];
        }

        const items: ProjectTreeItem[] = [];
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];

        if (!workspaceFolder) {
            items.push(new ProjectTreeItem('No workspace open', '', 'info'));
            return items;
        }

        const config = vscode.workspace.getConfiguration('tinygo');
        const sdk = this.sdkService.getActiveSDK();
        const port = this.serialService.getCurrentPort();

        // Project name
        items.push(new ProjectTreeItem(
            'Project',
            path.basename(workspaceFolder.uri.fsPath),
            'header'
        ));

        // SDK
        items.push(new ProjectTreeItem(
            'SDK',
            sdk ? `TinyGo ${sdk.version}` : 'Not selected',
            'info',
            { command: 'tinygo.selectSDK', title: 'Select SDK' }
        ));

        // Target
        const target = config.get<string>('target', '');
        items.push(new ProjectTreeItem(
            'Target',
            target || 'Not selected',
            'info',
            { command: 'tinygo.selectTarget', title: 'Select Target' }
        ));

        // Port
        items.push(new ProjectTreeItem(
            'Port',
            port?.path || config.get<string>('port', '') || 'Not selected',
            'info',
            { command: 'tinygo.selectPort', title: 'Select Port' }
        ));

        // Baud rate
        const baudRate = config.get<number>('serialBaudRate', 115200);
        items.push(new ProjectTreeItem(
            'Baud Rate',
            baudRate.toString(),
            'info',
            { command: 'tinygo.selectBaudRate', title: 'Select Baud Rate' }
        ));

        // Build options
        items.push(new ProjectTreeItem(
            'Scheduler',
            config.get<string>('build.scheduler', 'tasks'),
            'info',
            { command: 'tinygo.selectScheduler', title: 'Select Scheduler' }
        ));

        items.push(new ProjectTreeItem(
            'GC',
            config.get<string>('build.gc', 'conservative'),
            'info',
            { command: 'tinygo.selectGC', title: 'Select GC' }
        ));

        items.push(new ProjectTreeItem(
            'Optimization',
            `-O${config.get<string>('build.opt', 'z')}`,
            'info',
            { command: 'tinygo.selectOptimization', title: 'Select Optimization' }
        ));

        // Check for go.mod
        const goModPath = path.join(workspaceFolder.uri.fsPath, 'go.mod');
        const hasGoMod = fs.existsSync(goModPath);

        if (!hasGoMod) {
            items.push(new ProjectTreeItem(
                'Initialize go.mod',
                '',
                'action',
                { command: 'tinygo.initProject', title: 'Initialize Project' }
            ));
        }

        // Quick actions header
        items.push(new ProjectTreeItem(
            'Actions',
            '',
            'header'
        ));

        items.push(new ProjectTreeItem(
            'Build',
            '',
            'action',
            { command: 'tinygo.build', title: 'Build' }
        ));

        items.push(new ProjectTreeItem(
            'Flash',
            '',
            'action',
            { command: 'tinygo.flash', title: 'Flash' }
        ));

        items.push(new ProjectTreeItem(
            'Run',
            '',
            'action',
            { command: 'tinygo.run', title: 'Run' }
        ));

        items.push(new ProjectTreeItem(
            'Serial Monitor',
            '',
            'action',
            { command: 'tinygo.serialMonitor.start', title: 'Start Serial Monitor' }
        ));

        // Analysis tools
        items.push(new ProjectTreeItem(
            'Analysis',
            '',
            'header'
        ));

        items.push(new ProjectTreeItem(
            'Binary Size',
            '',
            'action',
            { command: 'tinygo.showSize', title: 'Show Binary Size' }
        ));

        items.push(new ProjectTreeItem(
            'Heap Allocations',
            '',
            'action',
            { command: 'tinygo.showHeap', title: 'Analyze Heap Allocations' }
        ));

        items.push(new ProjectTreeItem(
            'Target Info',
            '',
            'action',
            { command: 'tinygo.showInfo', title: 'Show Target Info' }
        ));

        // Project management
        items.push(new ProjectTreeItem(
            'Project',
            '',
            'header'
        ));

        items.push(new ProjectTreeItem(
            'Configure IntelliSense',
            '',
            'action',
            { command: 'tinygo.configureIntelliSense', title: 'Configure IntelliSense' }
        ));

        items.push(new ProjectTreeItem(
            'Update Dependencies',
            '',
            'action',
            { command: 'tinygo.updateProject', title: 'Update Project' }
        ));

        items.push(new ProjectTreeItem(
            'Generate Makefile',
            '',
            'action',
            { command: 'tinygo.generateMakefile', title: 'Generate Makefile' }
        ));

        return items;
    }

    getParent(): vscode.ProviderResult<ProjectTreeItem> {
        return null;
    }
}
