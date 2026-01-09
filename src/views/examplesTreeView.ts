import * as vscode from 'vscode';
import { Example, ExampleCategory, EXAMPLE_CATEGORIES } from '../types';
import { ExampleService } from '../services/exampleService';

export class ExampleTreeItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly example?: Example,
        public readonly category?: ExampleCategory
    ) {
        super(label, collapsibleState);

        if (example) {
            this.description = example.files.filter(f => f.endsWith('.go')).length + ' files';
            this.tooltip = new vscode.MarkdownString([
                `**${example.displayName}**`,
                '',
                example.description,
                '',
                `Files: ${example.files.join(', ')}`,
                '',
                `Path: \`${example.path}\``
            ].join('\n'));
            this.contextValue = 'example';
            this.iconPath = new vscode.ThemeIcon('file-code');

            this.command = {
                command: 'tinygo.examples.open',
                title: 'Open Example',
                arguments: [example]
            };
        } else if (category) {
            this.contextValue = 'exampleCategory';
            const categoryInfo = EXAMPLE_CATEGORIES[category];
            this.iconPath = new vscode.ThemeIcon(categoryInfo?.icon || 'folder');
        }
    }
}

export class ExamplesTreeDataProvider implements vscode.TreeDataProvider<ExampleTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<ExampleTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private filter: string = '';

    constructor(private exampleService: ExampleService) {
        exampleService.onDidChangeExamples(() => {
            this._onDidChangeTreeData.fire();
        });
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    setFilter(filter: string): void {
        this.filter = filter.toLowerCase();
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: ExampleTreeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: ExampleTreeItem): Thenable<ExampleTreeItem[]> {
        const examples = this.exampleService.getExamples();

        if (examples.length === 0) {
            if (!element) {
                return Promise.resolve([
                    new ExampleTreeItem(
                        'No SDK selected',
                        vscode.TreeItemCollapsibleState.None
                    )
                ]);
            }
            return Promise.resolve([]);
        }

        // Apply filter
        const filteredExamples = this.filter
            ? examples.filter(e =>
                e.name.toLowerCase().includes(this.filter) ||
                e.displayName.toLowerCase().includes(this.filter) ||
                e.description.toLowerCase().includes(this.filter)
            )
            : examples;

        if (!element) {
            // Return categories
            const categories = new Set<ExampleCategory>();
            for (const example of filteredExamples) {
                categories.add(example.category);
            }

            const categoryOrder: ExampleCategory[] = [
                'basics', 'gpio', 'communication', 'usb', 'display', 'audio', 'wasm', 'other'
            ];

            const sortedCategories = [...categories].sort((a, b) =>
                categoryOrder.indexOf(a) - categoryOrder.indexOf(b)
            );

            return Promise.resolve(
                sortedCategories.map(category => {
                    const count = filteredExamples.filter(e => e.category === category).length;
                    return new ExampleTreeItem(
                        `${EXAMPLE_CATEGORIES[category]?.label || category} (${count})`,
                        vscode.TreeItemCollapsibleState.Collapsed,
                        undefined,
                        category
                    );
                })
            );
        } else if (element.category) {
            // Return examples in category
            const categoryExamples = filteredExamples.filter(e => e.category === element.category);
            return Promise.resolve(
                categoryExamples
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map(example =>
                        new ExampleTreeItem(
                            example.displayName,
                            vscode.TreeItemCollapsibleState.None,
                            example
                        )
                    )
            );
        }

        return Promise.resolve([]);
    }

    getParent(element: ExampleTreeItem): vscode.ProviderResult<ExampleTreeItem> {
        if (element.example) {
            return new ExampleTreeItem(
                EXAMPLE_CATEGORIES[element.example.category]?.label || element.example.category,
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                element.example.category
            );
        }
        return null;
    }
}
