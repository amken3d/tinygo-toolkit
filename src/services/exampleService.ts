import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { Example, ExampleCategory } from '../types';
import { SDKService } from './sdkService';

// Example metadata for categorization and descriptions
const EXAMPLE_METADATA: Record<string, { description: string; category: ExampleCategory }> = {
    // Basics
    'blinky1': { description: 'Basic LED blink example', category: 'basics' },
    'blinky2': { description: 'LED blink with multiple LEDs', category: 'basics' },
    'blinkm': { description: 'BlinkM I2C RGB LED', category: 'basics' },
    'button': { description: 'Button input example', category: 'basics' },
    'button2': { description: 'Button with debounce', category: 'basics' },
    'empty': { description: 'Empty template project', category: 'basics' },
    'test': { description: 'Test example', category: 'basics' },
    'memstats': { description: 'Memory statistics', category: 'basics' },
    'rand': { description: 'Random number generation', category: 'basics' },
    'time-offset': { description: 'Time offset handling', category: 'basics' },

    // GPIO & Peripherals
    'adc': { description: 'Analog-to-digital converter', category: 'gpio' },
    'dac': { description: 'Digital-to-analog converter', category: 'gpio' },
    'pwm': { description: 'PWM output example', category: 'gpio' },
    'pininterrupt': { description: 'Pin interrupt handling', category: 'gpio' },
    'rtcinterrupt': { description: 'RTC interrupt handling', category: 'gpio' },
    'systick': { description: 'SysTick timer example', category: 'gpio' },
    'watchdog': { description: 'Watchdog timer example', category: 'gpio' },
    'flash': { description: 'Flash memory operations', category: 'gpio' },
    'ram-func': { description: 'Execute code from RAM', category: 'gpio' },
    'device-id': { description: 'Read device unique ID', category: 'gpio' },
    'mcp3008': { description: 'MCP3008 ADC chip', category: 'gpio' },
    'temp': { description: 'Temperature sensor reading', category: 'gpio' },
    'machinetest': { description: 'Machine package test', category: 'gpio' },
    'bench-goro': { description: 'Goroutine benchmarks', category: 'gpio' },

    // Communication
    'serial': { description: 'Serial port communication', category: 'communication' },
    'uart': { description: 'UART communication', category: 'communication' },
    'echo': { description: 'Serial echo example', category: 'communication' },
    'echo2': { description: 'Serial echo with buffer', category: 'communication' },
    'can': { description: 'CAN bus communication', category: 'communication' },
    'caninterrupt': { description: 'CAN bus with interrupts', category: 'communication' },
    'i2c-target': { description: 'I2C target device mode', category: 'communication' },
    'i2s': { description: 'I2S audio interface', category: 'communication' },
    'pdm': { description: 'PDM microphone input', category: 'communication' },

    // USB
    'hid-keyboard': { description: 'USB HID keyboard', category: 'usb' },
    'hid-mouse': { description: 'USB HID mouse', category: 'usb' },
    'hid-joystick': { description: 'USB HID joystick', category: 'usb' },
    'usb-midi': { description: 'USB MIDI device', category: 'usb' },
    'usb-storage': { description: 'USB mass storage', category: 'usb' },

    // Display
    'gba-display': { description: 'Game Boy Advance display', category: 'display' },
    'microbit-blink': { description: 'micro:bit LED matrix', category: 'display' },

    // WebAssembly
    'wasm': { description: 'WebAssembly example', category: 'wasm' },
    'hello-wasm-unknown': { description: 'WASM unknown target', category: 'wasm' },
};

export class ExampleService {
    private examples: Example[] = [];
    private readonly onDidChangeExamplesEmitter = new vscode.EventEmitter<Example[]>();
    public readonly onDidChangeExamples = this.onDidChangeExamplesEmitter.event;

    constructor(
        private context: vscode.ExtensionContext,
        private sdkService: SDKService
    ) {
        // Refresh examples when SDK changes
        sdkService.onDidChangeActiveSDK(() => {
            this.refreshExamples();
        });
    }

    async initialize(): Promise<void> {
        await this.refreshExamples();
    }

    async refreshExamples(): Promise<void> {
        const sdk = this.sdkService.getActiveSDK();
        if (!sdk) {
            this.examples = [];
            this.onDidChangeExamplesEmitter.fire(this.examples);
            return;
        }

        const examplesDir = path.join(sdk.path, 'src', 'examples');
        if (!fs.existsSync(examplesDir)) {
            this.examples = [];
            this.onDidChangeExamplesEmitter.fire(this.examples);
            return;
        }

        this.examples = this.discoverExamples(examplesDir);
        this.onDidChangeExamplesEmitter.fire(this.examples);
    }

    private discoverExamples(examplesDir: string): Example[] {
        const examples: Example[] = [];

        try {
            const entries = fs.readdirSync(examplesDir, { withFileTypes: true });

            for (const entry of entries) {
                if (!entry.isDirectory() || entry.name.startsWith('.')) {
                    continue;
                }

                const examplePath = path.join(examplesDir, entry.name);
                const files = this.getExampleFiles(examplePath);

                if (files.length === 0) {
                    continue;
                }

                const metadata = EXAMPLE_METADATA[entry.name];
                const example: Example = {
                    name: entry.name,
                    displayName: this.formatExampleName(entry.name),
                    description: metadata?.description || `${this.formatExampleName(entry.name)} example`,
                    path: examplePath,
                    category: metadata?.category || 'other',
                    files
                };

                examples.push(example);
            }

            // Sort by category, then by name
            examples.sort((a, b) => {
                if (a.category !== b.category) {
                    return a.category.localeCompare(b.category);
                }
                return a.name.localeCompare(b.name);
            });
        } catch (error) {
            console.error('Failed to discover examples:', error);
        }

        return examples;
    }

    private getExampleFiles(examplePath: string): string[] {
        try {
            return fs.readdirSync(examplePath)
                .filter(file => file.endsWith('.go') || file === 'go.mod' || file === 'go.sum');
        } catch {
            return [];
        }
    }

    private formatExampleName(name: string): string {
        // Convert kebab-case to Title Case
        return name
            .split('-')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    }

    getExamples(): Example[] {
        return [...this.examples];
    }

    getExamplesByCategory(category: ExampleCategory): Example[] {
        return this.examples.filter(e => e.category === category);
    }

    getExample(name: string): Example | undefined {
        return this.examples.find(e => e.name === name);
    }

    async openExample(example: Example): Promise<void> {
        // Find the main .go file
        const mainFile = example.files.find(f => f.endsWith('.go'));
        if (mainFile) {
            const filePath = path.join(example.path, mainFile);
            const doc = await vscode.workspace.openTextDocument(filePath);
            await vscode.window.showTextDocument(doc, { preview: true });
        }
    }

    async copyExampleToWorkspace(example: Example): Promise<boolean> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            vscode.window.showErrorMessage('No workspace folder open');
            return false;
        }

        // Ask user for target directory name
        const targetName = await vscode.window.showInputBox({
            prompt: 'Enter folder name for the example',
            value: example.name,
            validateInput: (value) => {
                if (!value || value.trim() === '') {
                    return 'Folder name is required';
                }
                if (/[<>:"/\\|?*]/.test(value)) {
                    return 'Invalid characters in folder name';
                }
                return null;
            }
        });

        if (!targetName) {
            return false;
        }

        const targetDir = path.join(workspaceFolder.uri.fsPath, targetName);

        // Check if directory already exists
        if (fs.existsSync(targetDir)) {
            const overwrite = await vscode.window.showWarningMessage(
                `Folder "${targetName}" already exists. Overwrite?`,
                { modal: true },
                'Overwrite'
            );
            if (overwrite !== 'Overwrite') {
                return false;
            }
        }

        try {
            // Create target directory
            if (!fs.existsSync(targetDir)) {
                fs.mkdirSync(targetDir, { recursive: true });
            }

            // Copy all files
            for (const file of example.files) {
                const srcPath = path.join(example.path, file);
                const dstPath = path.join(targetDir, file);
                fs.copyFileSync(srcPath, dstPath);
            }

            vscode.window.showInformationMessage(`Example "${example.displayName}" copied to ${targetName}/`);

            // Open the main file
            const mainFile = example.files.find(f => f.endsWith('.go'));
            if (mainFile) {
                const doc = await vscode.workspace.openTextDocument(path.join(targetDir, mainFile));
                await vscode.window.showTextDocument(doc);
            }

            return true;
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to copy example: ${error}`);
            return false;
        }
    }

    getExampleInfo(example: Example): string {
        const lines = [
            `# ${example.displayName}`,
            '',
            example.description,
            '',
            `**Category:** ${example.category}`,
            '',
            `**Files:** ${example.files.join(', ')}`,
            '',
            `**Path:** \`${example.path}\``,
        ];

        return lines.join('\n');
    }

    dispose(): void {
        this.onDidChangeExamplesEmitter.dispose();
    }
}
