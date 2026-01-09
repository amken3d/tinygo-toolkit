import * as vscode from 'vscode';
import { TinyGoSDK } from '../types';
import { SDKService } from '../services/sdkService';

export class SDKTreeItem extends vscode.TreeItem {
    constructor(
        public readonly sdk: TinyGoSDK,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState
    ) {
        super(sdk.version, collapsibleState);

        this.description = sdk.isActive ? '(active)' : '';
        this.tooltip = new vscode.MarkdownString([
            `**TinyGo ${sdk.version}**`,
            '',
            `Path: \`${sdk.path}\``,
            '',
            `Go Version: ${sdk.goVersion}`,
            '',
            `Targets: ${sdk.targets.length}`
        ].join('\n'));

        this.contextValue = sdk.isActive ? 'sdk-active' : 'sdk';
        this.iconPath = new vscode.ThemeIcon(sdk.isActive ? 'check' : 'package');

        this.command = {
            command: 'tinygo.selectSDK',
            title: 'Select SDK',
            arguments: [sdk]
        };
    }
}

export class SDKTreeDataProvider implements vscode.TreeDataProvider<SDKTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<SDKTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    constructor(private sdkService: SDKService) {
        sdkService.onDidChangeSDKs(() => {
            this._onDidChangeTreeData.fire();
        });

        sdkService.onDidChangeActiveSDK(() => {
            this._onDidChangeTreeData.fire();
        });
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: SDKTreeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: SDKTreeItem): Thenable<SDKTreeItem[]> {
        if (element) {
            // No children for SDK items
            return Promise.resolve([]);
        }

        const sdks = this.sdkService.getSDKs();
        const items = sdks.map(sdk =>
            new SDKTreeItem(sdk, vscode.TreeItemCollapsibleState.None)
        );

        return Promise.resolve(items);
    }

    getParent(): vscode.ProviderResult<SDKTreeItem> {
        return null;
    }
}
