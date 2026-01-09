import * as vscode from 'vscode';
import { Driver, DriverCategory, DRIVER_CATEGORIES } from '../types';
import { DriverService } from '../services/driverService';

export class DriverTreeItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly driver?: Driver,
        public readonly category?: DriverCategory
    ) {
        super(label, collapsibleState);

        if (driver) {
            this.description = driver.interfaces.join(', ');
            this.tooltip = new vscode.MarkdownString([
                `**${driver.name}**`,
                '',
                driver.description,
                '',
                `Package: \`${driver.package}\``,
                '',
                `Interfaces: ${driver.interfaces.join(', ')}`,
                driver.tags.length ? `Tags: ${driver.tags.join(', ')}` : ''
            ].filter(Boolean).join('\n'));
            this.contextValue = 'driver';
            this.iconPath = this.getDriverIcon(driver.category);

            this.command = {
                command: 'tinygo.drivers.showInfo',
                title: 'Show Driver Info',
                arguments: [driver]
            };
        } else if (category) {
            this.contextValue = 'driverCategory';
            const categoryInfo = DRIVER_CATEGORIES[category];
            this.iconPath = new vscode.ThemeIcon(categoryInfo?.icon || 'folder');
        }
    }

    private getDriverIcon(category: DriverCategory): vscode.ThemeIcon {
        const icons: Record<DriverCategory, string> = {
            'sensors': 'pulse',
            'displays': 'device-desktop',
            'motors': 'settings-gear',
            'communication': 'radio-tower',
            'storage': 'database',
            'audio': 'unmute',
            'input': 'keyboard',
            'leds': 'lightbulb',
            'other': 'package'
        };
        return new vscode.ThemeIcon(icons[category] || 'package');
    }
}

export class DriversTreeDataProvider implements vscode.TreeDataProvider<DriverTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<DriverTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private filter: string = '';

    constructor(private driverService: DriverService) {
        driverService.onDidChangeDrivers(() => {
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

    getTreeItem(element: DriverTreeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: DriverTreeItem): Thenable<DriverTreeItem[]> {
        const drivers = this.driverService.getDrivers();

        // Apply filter
        const filteredDrivers = this.filter
            ? drivers.filter(d =>
                d.name.toLowerCase().includes(this.filter) ||
                d.description.toLowerCase().includes(this.filter) ||
                d.tags.some(t => t.toLowerCase().includes(this.filter)) ||
                d.interfaces.some(i => i.toLowerCase().includes(this.filter))
            )
            : drivers;

        if (!element) {
            // Return categories
            const categories = new Set<DriverCategory>();
            for (const driver of filteredDrivers) {
                categories.add(driver.category);
            }

            const categoryOrder: DriverCategory[] = [
                'sensors', 'displays', 'motors', 'communication', 'storage', 'audio', 'input', 'leds', 'other'
            ];

            const sortedCategories = [...categories].sort((a, b) =>
                categoryOrder.indexOf(a) - categoryOrder.indexOf(b)
            );

            return Promise.resolve(
                sortedCategories.map(category => {
                    const count = filteredDrivers.filter(d => d.category === category).length;
                    return new DriverTreeItem(
                        `${DRIVER_CATEGORIES[category]?.label || category} (${count})`,
                        vscode.TreeItemCollapsibleState.Collapsed,
                        undefined,
                        category
                    );
                })
            );
        } else if (element.category) {
            // Return drivers in category
            const categoryDrivers = filteredDrivers.filter(d => d.category === element.category);
            return Promise.resolve(
                categoryDrivers
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map(driver =>
                        new DriverTreeItem(
                            driver.name,
                            vscode.TreeItemCollapsibleState.None,
                            driver
                        )
                    )
            );
        }

        return Promise.resolve([]);
    }

    getParent(element: DriverTreeItem): vscode.ProviderResult<DriverTreeItem> {
        if (element.driver) {
            return new DriverTreeItem(
                DRIVER_CATEGORIES[element.driver.category]?.label || element.driver.category,
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                element.driver.category
            );
        }
        return null;
    }
}
