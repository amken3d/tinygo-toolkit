import * as vscode from 'vscode';
import { Board, TargetCategory, TARGET_CATEGORIES } from '../types';
import { BoardService } from '../services/boardService';

export class BoardTreeItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly board?: Board,
        public readonly category?: TargetCategory
    ) {
        super(label, collapsibleState);

        if (board) {
            this.description = board.cpu;
            this.tooltip = new vscode.MarkdownString([
                `**${board.displayName}**`,
                '',
                `Target: \`${board.target}\``,
                '',
                `CPU: ${board.cpu}`,
                board.flashSize ? `Flash: ${board.flashSize}` : '',
                board.ramSize ? `RAM: ${board.ramSize}` : '',
                board.features?.length ? `Features: ${board.features.join(', ')}` : ''
            ].filter(Boolean).join('\n'));
            this.contextValue = 'board';
            this.iconPath = new vscode.ThemeIcon('circuit-board');

            this.command = {
                command: 'tinygo.setTargetFromBoard',
                title: 'Set Target',
                arguments: [board]
            };
        } else if (category) {
            this.contextValue = 'category';
            const categoryInfo = TARGET_CATEGORIES[category];
            this.iconPath = new vscode.ThemeIcon(categoryInfo?.icon || 'folder');
        }
    }
}

export class BoardsTreeDataProvider implements vscode.TreeDataProvider<BoardTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<BoardTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private filter: string = '';
    private groupByCategory: boolean = true;

    constructor(private boardService: BoardService) {
        boardService.onDidChangeBoards(() => {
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

    setGroupByCategory(group: boolean): void {
        this.groupByCategory = group;
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: BoardTreeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: BoardTreeItem): Thenable<BoardTreeItem[]> {
        const boards = this.boardService.getBoards();

        // Apply filter
        const filteredBoards = this.filter
            ? boards.filter(b =>
                b.displayName.toLowerCase().includes(this.filter) ||
                b.target.toLowerCase().includes(this.filter) ||
                b.cpu.toLowerCase().includes(this.filter) ||
                b.features?.some(f => f.toLowerCase().includes(this.filter))
            )
            : boards;

        if (!element) {
            if (this.groupByCategory) {
                // Return categories
                const categories = new Set<TargetCategory>();
                for (const board of filteredBoards) {
                    categories.add(board.category);
                }

                const categoryOrder: TargetCategory[] = [
                    'arduino', 'raspberry-pi', 'espressif', 'nordic', 'stm32', 'nxp', 'wasm', 'simulator', 'other'
                ];

                const sortedCategories = [...categories].sort((a, b) =>
                    categoryOrder.indexOf(a) - categoryOrder.indexOf(b)
                );

                return Promise.resolve(
                    sortedCategories.map(category =>
                        new BoardTreeItem(
                            TARGET_CATEGORIES[category]?.label || category,
                            vscode.TreeItemCollapsibleState.Collapsed,
                            undefined,
                            category
                        )
                    )
                );
            } else {
                // Flat list
                return Promise.resolve(
                    filteredBoards.map(board =>
                        new BoardTreeItem(
                            board.displayName,
                            vscode.TreeItemCollapsibleState.None,
                            board
                        )
                    )
                );
            }
        } else if (element.category) {
            // Return boards in category
            const categoryBoards = filteredBoards.filter(b => b.category === element.category);
            return Promise.resolve(
                categoryBoards.map(board =>
                    new BoardTreeItem(
                        board.displayName,
                        vscode.TreeItemCollapsibleState.None,
                        board
                    )
                )
            );
        }

        return Promise.resolve([]);
    }

    getParent(element: BoardTreeItem): vscode.ProviderResult<BoardTreeItem> {
        if (element.board && this.groupByCategory) {
            return new BoardTreeItem(
                TARGET_CATEGORIES[element.board.category]?.label || element.board.category,
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                element.board.category
            );
        }
        return null;
    }
}
