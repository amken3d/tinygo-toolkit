import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { Board, TargetCategory, TinyGoTarget, TargetInfo } from '../types';
import { SDKService } from './sdkService';

// Interface for TinyGo target JSON structure
interface TargetSpec {
    inherits?: string[];
    'llvm-target'?: string;
    cpu?: string;
    features?: string;
    goos?: string;
    goarch?: string;
    'build-tags'?: string[];
    gc?: string;
    scheduler?: string;
    serial?: string;
    linker?: string;
    rtlib?: string;
    libc?: string;
    'default-stack-size'?: number;
    cflags?: string[];
    ldflags?: string[];
    'extra-files'?: string[];
    flash?: string;
    'flash-command'?: string;
    'flash-1200-bps-reset'?: string;
    'flash-method'?: string;
    'serial-port'?: string[];
    msd?: string;
    'msd-volume-name'?: string;
    'msd-firmware-name'?: string;
    uf2?: boolean;
    'openocd-interface'?: string;
    'openocd-target'?: string;
    'openocd-transport'?: string;
    'openocd-commands'?: string[];
    'jlink-device'?: string;
    rp2040?: object;
    // Memory sizes (some targets have these)
    'code-model'?: string;
    'relocation-model'?: string;
}

// Additional display metadata (friendly names, categories, board-specific features)
// This supplements what we get from target JSON files
const DISPLAY_METADATA: Record<string, { displayName?: string; category?: TargetCategory; features?: string[]; flashSize?: string; ramSize?: string }> = {
    // Arduino
    'arduino': { displayName: 'Arduino Uno', category: 'arduino', flashSize: '32KB', ramSize: '2KB' },
    'arduino-mega2560': { displayName: 'Arduino Mega 2560', category: 'arduino', flashSize: '256KB', ramSize: '8KB' },
    'arduino-nano': { displayName: 'Arduino Nano', category: 'arduino', flashSize: '32KB', ramSize: '2KB' },
    'arduino-nano33': { displayName: 'Arduino Nano 33 IoT', category: 'arduino', flashSize: '256KB', ramSize: '32KB' },
    'arduino-nano-rp2040': { displayName: 'Arduino Nano RP2040 Connect', category: 'arduino', flashSize: '16MB', ramSize: '264KB' },
    'arduino-mkr1000': { displayName: 'Arduino MKR1000', category: 'arduino', flashSize: '256KB', ramSize: '32KB' },
    'arduino-zero': { displayName: 'Arduino Zero', category: 'arduino', flashSize: '256KB', ramSize: '32KB' },

    // Raspberry Pi
    'pico': { displayName: 'Raspberry Pi Pico', category: 'raspberry-pi', flashSize: '2MB', ramSize: '264KB' },
    'pico-w': { displayName: 'Raspberry Pi Pico W', category: 'raspberry-pi', flashSize: '2MB', ramSize: '264KB', features: ['WiFi', 'Bluetooth'] },
    'pico2': { displayName: 'Raspberry Pi Pico 2', category: 'raspberry-pi', flashSize: '4MB', ramSize: '520KB' },

    // Espressif
    'esp32': { displayName: 'ESP32', category: 'espressif', flashSize: '4MB', ramSize: '520KB', features: ['WiFi', 'Bluetooth'] },
    'esp32-c3': { displayName: 'ESP32-C3', category: 'espressif', flashSize: '4MB', ramSize: '400KB', features: ['WiFi', 'Bluetooth LE'] },
    'esp32-c6': { displayName: 'ESP32-C6', category: 'espressif', flashSize: '4MB', ramSize: '512KB', features: ['WiFi 6', 'Bluetooth 5', 'Zigbee'] },
    'esp32-mini32': { displayName: 'ESP32 Mini32', category: 'espressif', flashSize: '4MB', ramSize: '520KB' },
    'esp8266': { displayName: 'ESP8266', category: 'espressif', flashSize: '4MB', ramSize: '80KB', features: ['WiFi'] },
    'm5stack': { displayName: 'M5Stack', category: 'espressif', flashSize: '16MB', ramSize: '520KB', features: ['WiFi', 'Bluetooth', 'Display', 'Speaker'] },
    'm5stack-core2': { displayName: 'M5Stack Core2', category: 'espressif', flashSize: '16MB', ramSize: '520KB', features: ['WiFi', 'Bluetooth', 'Touch Display'] },

    // Nordic
    'microbit': { displayName: 'BBC micro:bit', category: 'nordic', flashSize: '256KB', ramSize: '16KB', features: ['Bluetooth LE', 'LED Matrix', 'Accelerometer'] },
    'microbit-v2': { displayName: 'BBC micro:bit V2', category: 'nordic', flashSize: '512KB', ramSize: '128KB', features: ['Bluetooth LE', 'LED Matrix', 'Speaker', 'Microphone'] },
    'nrf52840': { displayName: 'nRF52840 DK', category: 'nordic', flashSize: '1MB', ramSize: '256KB', features: ['Bluetooth 5', 'USB'] },
    'nrf52840-mdk': { displayName: 'nRF52840 MDK', category: 'nordic', flashSize: '1MB', ramSize: '256KB' },
    'xiao-nrf52840': { displayName: 'Seeed XIAO nRF52840', category: 'nordic', flashSize: '1MB', ramSize: '256KB', features: ['Bluetooth 5'] },

    // STM32
    'feather-stm32f405': { displayName: 'Adafruit Feather STM32F405', category: 'stm32', flashSize: '1MB', ramSize: '192KB' },
    'nucleo-f103rb': { displayName: 'STM32 Nucleo F103RB', category: 'stm32', flashSize: '128KB', ramSize: '20KB' },
    'nucleo-f429zi': { displayName: 'STM32 Nucleo F429ZI', category: 'stm32', flashSize: '2MB', ramSize: '256KB' },
    'nucleo-l432kc': { displayName: 'STM32 Nucleo L432KC', category: 'stm32', flashSize: '256KB', ramSize: '64KB' },
    'stm32f4disco': { displayName: 'STM32F4 Discovery', category: 'stm32', flashSize: '1MB', ramSize: '192KB' },
    'bluepill': { displayName: 'Blue Pill', category: 'stm32', flashSize: '64KB', ramSize: '20KB' },

    // NXP/Teensy
    'teensy36': { displayName: 'Teensy 3.6', category: 'nxp', flashSize: '1MB', ramSize: '256KB' },
    'teensy40': { displayName: 'Teensy 4.0', category: 'nxp', flashSize: '2MB', ramSize: '1MB' },
    'teensy41': { displayName: 'Teensy 4.1', category: 'nxp', flashSize: '8MB', ramSize: '1MB' },

    // WASM
    'wasm': { displayName: 'WebAssembly (Browser)', category: 'wasm', features: ['Browser'] },
    'wasip1': { displayName: 'WASI Preview 1', category: 'wasm', features: ['WASI'] },
    'wasip2': { displayName: 'WASI Preview 2', category: 'wasm', features: ['WASI Component Model'] },
    'wasi': { displayName: 'WASI', category: 'wasm', features: ['WASI'] },

    // Adafruit
    'circuitplay-bluefruit': { displayName: 'Circuit Playground Bluefruit', category: 'nordic', flashSize: '1MB', ramSize: '256KB', features: ['NeoPixels', 'Speaker', 'Sensors'] },
    'circuitplay-express': { displayName: 'Circuit Playground Express', category: 'arduino', flashSize: '256KB', ramSize: '32KB', features: ['NeoPixels', 'Speaker', 'Sensors'] },
    'feather-m0': { displayName: 'Adafruit Feather M0', category: 'arduino', flashSize: '256KB', ramSize: '32KB' },
    'feather-m4': { displayName: 'Adafruit Feather M4', category: 'arduino', flashSize: '512KB', ramSize: '192KB' },
    'feather-nrf52840': { displayName: 'Adafruit Feather nRF52840', category: 'nordic', flashSize: '1MB', ramSize: '256KB', features: ['Bluetooth 5'] },
    'feather-rp2040': { displayName: 'Adafruit Feather RP2040', category: 'raspberry-pi', flashSize: '8MB', ramSize: '264KB' },
    'itsybitsy-m0': { displayName: 'Adafruit ItsyBitsy M0', category: 'arduino', flashSize: '256KB', ramSize: '32KB' },
    'itsybitsy-m4': { displayName: 'Adafruit ItsyBitsy M4', category: 'arduino', flashSize: '512KB', ramSize: '192KB' },
    'itsybitsy-nrf52840': { displayName: 'Adafruit ItsyBitsy nRF52840', category: 'nordic', flashSize: '1MB', ramSize: '256KB' },
    'metro-m4': { displayName: 'Adafruit Metro M4', category: 'arduino', flashSize: '512KB', ramSize: '192KB' },
    'pygamer': { displayName: 'Adafruit PyGamer', category: 'arduino', flashSize: '512KB', ramSize: '192KB', features: ['Display', 'Speaker', 'Buttons'] },
    'pyportal': { displayName: 'Adafruit PyPortal', category: 'arduino', flashSize: '512KB', ramSize: '192KB', features: ['Touch Display', 'WiFi'] },
    'trinket-m0': { displayName: 'Adafruit Trinket M0', category: 'arduino', flashSize: '256KB', ramSize: '32KB' },

    // Seeed
    'xiao': { displayName: 'Seeed XIAO SAMD21', category: 'arduino', flashSize: '256KB', ramSize: '32KB' },
    'xiao-rp2040': { displayName: 'Seeed XIAO RP2040', category: 'raspberry-pi', flashSize: '2MB', ramSize: '264KB' },
    'wioterminal': { displayName: 'Seeed Wio Terminal', category: 'arduino', flashSize: '4MB', ramSize: '192KB', features: ['Display', 'WiFi', 'Bluetooth'] },

    // Others
    'badger2040': { displayName: 'Pimoroni Badger 2040', category: 'raspberry-pi', flashSize: '2MB', ramSize: '264KB', features: ['E-Ink Display'] },
    'gopher-badge': { displayName: 'Gopher Badge', category: 'raspberry-pi', flashSize: '2MB', ramSize: '264KB', features: ['Display', 'Buttons'] },
    'macropad-rp2040': { displayName: 'Adafruit MacroPad RP2040', category: 'raspberry-pi', flashSize: '8MB', ramSize: '264KB', features: ['Display', 'Rotary Encoder', 'Keys'] },
    'thumby': { displayName: 'Thumby', category: 'raspberry-pi', flashSize: '2MB', ramSize: '264KB', features: ['OLED Display', 'Buttons'] },

    // Simulators
    'thumb': { displayName: 'ARM Thumb Simulator', category: 'simulator' },
    'riscv-qemu': { displayName: 'RISC-V QEMU', category: 'simulator' },
};

export class BoardService {
    private boards: Board[] = [];
    private targetSpecCache: Map<string, TargetSpec> = new Map();
    private readonly onDidChangeBoardsEmitter = new vscode.EventEmitter<Board[]>();
    public readonly onDidChangeBoards = this.onDidChangeBoardsEmitter.event;

    constructor(
        private context: vscode.ExtensionContext,
        private sdkService: SDKService
    ) {
        // Listen for SDK changes
        sdkService.onDidChangeActiveSDK(() => {
            this.refreshBoards();
        });
    }

    async initialize(): Promise<void> {
        await this.refreshBoards();
    }

    async refreshBoards(): Promise<void> {
        const sdk = this.sdkService.getActiveSDK();
        if (!sdk) {
            this.boards = [];
            this.targetSpecCache.clear();
            this.onDidChangeBoardsEmitter.fire(this.boards);
            return;
        }

        // Load all target JSON files from the SDK for metadata
        await this.loadTargetSpecs(sdk.path);

        // Use SDK targets list (from `tinygo targets` command) as the authoritative
        // list of user-facing targets. JSON files contain both user-facing targets
        // AND internal/base targets used only for inheritance.
        const targets = sdk.targets.filter(target => {
            // Skip targets that start with underscore (internal convention)
            return !target.startsWith('_');
        });

        console.log(`[TinyGo] Using ${targets.length} targets from SDK (${this.targetSpecCache.size} JSON specs loaded for metadata)`);

        this.boards = targets.map(target => this.createBoard(target));

        // Sort by category and name
        this.boards.sort((a, b) => {
            if (a.category !== b.category) {
                return a.category.localeCompare(b.category);
            }
            return a.displayName.localeCompare(b.displayName);
        });

        this.onDidChangeBoardsEmitter.fire(this.boards);
    }

    private async loadTargetSpecs(sdkPath: string): Promise<void> {
        this.targetSpecCache.clear();
        const targetsDir = path.join(sdkPath, 'targets');

        if (!fs.existsSync(targetsDir)) {
            console.warn(`Targets directory not found: ${targetsDir}`);
            return;
        }

        try {
            const files = fs.readdirSync(targetsDir);
            for (const file of files) {
                if (file.endsWith('.json')) {
                    const targetName = file.replace('.json', '');
                    const filePath = path.join(targetsDir, file);
                    try {
                        const content = fs.readFileSync(filePath, 'utf8');
                        const spec = JSON.parse(content) as TargetSpec;
                        this.targetSpecCache.set(targetName, spec);
                    } catch (e) {
                        console.warn(`Failed to parse target file: ${filePath}`, e);
                    }
                }
            }
            console.log(`Loaded ${this.targetSpecCache.size} target specs from ${targetsDir}`);
        } catch (e) {
            console.error(`Failed to read targets directory: ${targetsDir}`, e);
        }
    }

    /**
     * Resolve a target spec with inheritance
     */
    private resolveTargetSpec(targetName: string, visited: Set<string> = new Set()): TargetSpec {
        if (visited.has(targetName)) {
            return {}; // Prevent circular inheritance
        }
        visited.add(targetName);

        const spec = this.targetSpecCache.get(targetName);
        if (!spec) {
            return {};
        }

        // Resolve inheritance (parents first, then override with current)
        let resolved: TargetSpec = {};
        if (spec.inherits && spec.inherits.length > 0) {
            for (const parentName of spec.inherits) {
                const parentSpec = this.resolveTargetSpec(parentName, new Set(visited));
                resolved = { ...resolved, ...parentSpec };
            }
        }

        // Override with current target's values (but don't include 'inherits')
        const { inherits, ...currentSpec } = spec;
        resolved = { ...resolved, ...currentSpec };
        return resolved;
    }

    /**
     * Get the resolved target spec for a target
     */
    getTargetSpec(target: string): TargetSpec | undefined {
        if (!this.targetSpecCache.has(target)) {
            return undefined;
        }
        return this.resolveTargetSpec(target);
    }

    private createBoard(target: string): Board {
        const displayMeta = DISPLAY_METADATA[target] || {};
        const spec = this.resolveTargetSpec(target);

        // Extract CPU from target spec
        let cpu = this.extractCPU(spec);

        // Build features list - combine static metadata with dynamic detection
        const features: string[] = displayMeta.features ? [...displayMeta.features] : [];
        this.addDynamicFeatures(features, spec);

        // Infer category from spec or name
        const category = displayMeta.category || this.inferCategory(target, spec);

        return {
            name: target,
            target: target,
            displayName: displayMeta.displayName || this.formatTargetName(target),
            description: this.generateDescription(spec),
            cpu: cpu,
            flashSize: displayMeta.flashSize,
            ramSize: displayMeta.ramSize,
            features: features,
            category: category,
            documentationUrl: `https://tinygo.org/docs/reference/microcontrollers/${target}/`
        };
    }

    private extractCPU(spec: TargetSpec): string {
        // First try the cpu field
        if (spec.cpu) {
            return this.formatCPUName(spec.cpu);
        }

        // Try to infer from llvm-target
        const llvmTarget = spec['llvm-target'] || '';
        if (llvmTarget.includes('cortex-m0')) {
            return 'Cortex-M0';
        } else if (llvmTarget.includes('cortex-m4')) {
            return 'Cortex-M4';
        } else if (llvmTarget.includes('cortex-m7')) {
            return 'Cortex-M7';
        } else if (llvmTarget.includes('cortex-m33')) {
            return 'Cortex-M33';
        } else if (llvmTarget.includes('riscv32')) {
            return 'RISC-V 32-bit';
        } else if (llvmTarget.includes('riscv64')) {
            return 'RISC-V 64-bit';
        } else if (llvmTarget.includes('xtensa')) {
            return 'Xtensa (ESP)';
        } else if (llvmTarget.includes('wasm32')) {
            return 'WebAssembly';
        } else if (llvmTarget.includes('avr')) {
            return 'AVR';
        } else if (llvmTarget.includes('thumbv6m')) {
            return 'Cortex-M0+';
        } else if (llvmTarget.includes('thumbv7em')) {
            return 'Cortex-M4/M7';
        }

        return 'Unknown';
    }

    private formatCPUName(cpu: string): string {
        // Format common CPU names
        const cpuMap: Record<string, string> = {
            'cortex-m0': 'Cortex-M0',
            'cortex-m0plus': 'Cortex-M0+',
            'cortex-m4': 'Cortex-M4',
            'cortex-m7': 'Cortex-M7',
            'cortex-m33': 'Cortex-M33',
            'esp32': 'Xtensa LX6',
            'esp32c3': 'RISC-V',
            'atmega328p': 'ATmega328P',
            'atmega2560': 'ATmega2560',
            'nrf52840': 'nRF52840',
            'rp2040': 'RP2040',
        };

        const lower = cpu.toLowerCase();
        return cpuMap[lower] || cpu;
    }

    private addDynamicFeatures(features: string[], spec: TargetSpec): void {
        // Add features based on target spec
        if (spec['flash-method'] === 'msd' && !features.includes('USB Mass Storage')) {
            features.push('USB Mass Storage');
        }
        if (spec.uf2 && !features.includes('UF2 Bootloader')) {
            features.push('UF2 Bootloader');
        }
        if (spec['jlink-device'] && !features.includes('J-Link')) {
            features.push('J-Link Debug');
        }
        if (spec['openocd-interface'] && !features.includes('OpenOCD')) {
            features.push('OpenOCD Debug');
        }
    }

    private generateDescription(spec: TargetSpec): string {
        const parts: string[] = [];

        if (spec.gc) {
            parts.push(`GC: ${spec.gc}`);
        }
        if (spec.scheduler) {
            parts.push(`Scheduler: ${spec.scheduler}`);
        }
        if (spec['flash-method']) {
            parts.push(`Flash: ${spec['flash-method']}`);
        }

        return parts.join(' | ');
    }

    private formatTargetName(target: string): string {
        return target
            .split('-')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    }

    private inferCategory(target: string, spec: TargetSpec): TargetCategory {
        const lower = target.toLowerCase();
        const llvmTarget = spec['llvm-target'] || '';
        const buildTags = spec['build-tags'] || [];

        // Check build tags first (most reliable)
        const tagsStr = buildTags.join(' ').toLowerCase();
        if (tagsStr.includes('nrf') || tagsStr.includes('nordic')) {
            return 'nordic';
        }
        if (tagsStr.includes('stm32')) {
            return 'stm32';
        }
        if (tagsStr.includes('esp32') || tagsStr.includes('esp8266')) {
            return 'espressif';
        }
        if (tagsStr.includes('rp2040') || tagsStr.includes('rp2350')) {
            return 'raspberry-pi';
        }
        if (tagsStr.includes('sam') || tagsStr.includes('atsamd') || tagsStr.includes('atsam')) {
            return 'arduino';
        }
        if (tagsStr.includes('k210') || tagsStr.includes('kendryte')) {
            return 'other';
        }
        if (tagsStr.includes('avr') || tagsStr.includes('atmega')) {
            return 'arduino';
        }
        if (tagsStr.includes('fe310') || tagsStr.includes('sifive')) {
            return 'other';
        }

        // Check target name patterns
        if (lower.includes('arduino') || lower.includes('feather') || lower.includes('trinket') ||
            lower.includes('itsybitsy') || lower.includes('metro') || lower.includes('circuitplay')) {
            return 'arduino';
        }
        if (lower.includes('pico') || lower.includes('rp2040') || lower.includes('rp2350') ||
            lower.includes('badger') || lower.includes('macropad') || lower.includes('thumby')) {
            return 'raspberry-pi';
        }
        if (lower.includes('esp32') || lower.includes('esp8266') || lower.includes('m5stack') ||
            lower.includes('qtpy-esp')) {
            return 'espressif';
        }
        if (lower.includes('nrf') || lower.includes('microbit') || lower.includes('bluefruit') ||
            lower.includes('clue')) {
            return 'nordic';
        }
        if (lower.includes('stm32') || lower.includes('nucleo') || lower.includes('bluepill') ||
            lower.includes('disco')) {
            return 'stm32';
        }
        if (lower.includes('teensy') || lower.includes('nxp') || lower.includes('mimxrt') ||
            lower.includes('lpc')) {
            return 'nxp';
        }
        if (lower.includes('wasm') || lower.includes('wasi') || llvmTarget.includes('wasm')) {
            return 'wasm';
        }
        if (lower.includes('qemu') || lower.includes('simulator') || lower === 'thumb' ||
            lower.includes('cortex-m')) {
            return 'simulator';
        }

        // Check LLVM target for architecture hints
        if (llvmTarget.includes('avr')) {
            return 'arduino';
        }

        return 'other';
    }

    getBoards(): Board[] {
        return [...this.boards];
    }

    getBoardsByCategory(category: TargetCategory): Board[] {
        return this.boards.filter(b => b.category === category);
    }

    getBoard(target: string): Board | undefined {
        return this.boards.find(b => b.target === target);
    }

    async selectTarget(): Promise<TinyGoTarget | null> {
        const sdk = this.sdkService.getActiveSDK();
        if (!sdk) {
            vscode.window.showErrorMessage('No TinyGo SDK selected');
            return null;
        }

        // Group boards by category
        const categories = new Map<TargetCategory, Board[]>();
        for (const board of this.boards) {
            if (!categories.has(board.category)) {
                categories.set(board.category, []);
            }
            categories.get(board.category)!.push(board);
        }

        // Create quick pick items
        interface BoardQuickPickItem extends vscode.QuickPickItem {
            board?: Board;
        }

        const items: BoardQuickPickItem[] = [];

        const categoryOrder: TargetCategory[] = [
            'arduino', 'raspberry-pi', 'espressif', 'nordic', 'stm32', 'nxp', 'wasm', 'simulator', 'other'
        ];

        for (const category of categoryOrder) {
            const boards = categories.get(category);
            if (!boards || boards.length === 0) {
                continue;
            }

            // Add category separator
            items.push({
                label: this.getCategoryLabel(category),
                kind: vscode.QuickPickItemKind.Separator
            });

            // Add boards in category
            for (const board of boards) {
                items.push({
                    label: board.displayName,
                    description: board.cpu,
                    detail: [
                        board.flashSize ? `Flash: ${board.flashSize}` : '',
                        board.ramSize ? `RAM: ${board.ramSize}` : '',
                        board.features?.length ? board.features.join(', ') : ''
                    ].filter(Boolean).join(' | '),
                    board
                });
            }
        }

        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: 'Select a target board',
            matchOnDescription: true,
            matchOnDetail: true
        });

        if (selected?.board) {
            const config = vscode.workspace.getConfiguration('tinygo');
            await config.update('target', selected.board.target, vscode.ConfigurationTarget.Workspace);

            // Update Go extension configuration
            await this.updateGoConfiguration(selected.board.target);

            vscode.window.showInformationMessage(`Target set to ${selected.board.displayName}`);

            const spec = this.getTargetSpec(selected.board.target);

            const target: TinyGoTarget = {
                name: selected.board.target,
                displayName: selected.board.displayName,
                cpu: selected.board.cpu,
                features: selected.board.features,
                buildTags: spec?.['build-tags'] || [],
                goos: spec?.goos || '',
                goarch: spec?.goarch || '',
                category: selected.board.category,
                gc: spec?.gc,
                scheduler: spec?.scheduler,
                flashMethod: spec?.['flash-method']
            };

            return target;
        }

        return null;
    }

    private async updateGoConfiguration(target: string): Promise<void> {
        const sdk = this.sdkService.getActiveSDK();
        if (!sdk) {
            return;
        }

        try {
            const info = await this.sdkService.getTargetInfo(sdk.path, target);
            const goConfig = vscode.workspace.getConfiguration('go');

            const buildTags = info.buildTags.join(',');
            await goConfig.update('buildTags', buildTags, vscode.ConfigurationTarget.Workspace);

            const goEnv: Record<string, string> = {
                'GOOS': info.goos,
                'GOARCH': info.goarch
            };
            await goConfig.update('toolsEnvVars', goEnv, vscode.ConfigurationTarget.Workspace);
        } catch (error) {
            console.error('Failed to update Go configuration:', error);
        }
    }

    private getCategoryLabel(category: TargetCategory): string {
        const labels: Record<TargetCategory, string> = {
            'arduino': 'Arduino & SAMD',
            'raspberry-pi': 'Raspberry Pi',
            'espressif': 'Espressif (ESP32/ESP8266)',
            'nordic': 'Nordic (nRF)',
            'stm32': 'STM32',
            'nxp': 'NXP/Teensy',
            'wasm': 'WebAssembly',
            'simulator': 'Simulators',
            'other': 'Other'
        };
        return labels[category] || category;
    }

    async showBoardInfo(target: string): Promise<void> {
        const board = this.getBoard(target);
        if (!board) {
            vscode.window.showErrorMessage(`Board not found: ${target}`);
            return;
        }

        // Get target spec for detailed info
        const spec = this.getTargetSpec(target);

        // Create markdown content
        const lines = [
            `# ${board.displayName}`,
            '',
            `**Target:** \`${board.target}\``,
            `**CPU:** ${board.cpu}`,
        ];

        if (board.flashSize) {
            lines.push(`**Flash:** ${board.flashSize}`);
        }
        if (board.ramSize) {
            lines.push(`**RAM:** ${board.ramSize}`);
        }
        if (board.features?.length) {
            lines.push(`**Features:** ${board.features.join(', ')}`);
        }

        if (spec) {
            lines.push('', '## Build Configuration (from target JSON)', '');

            if (spec.goos) {
                lines.push(`**GOOS:** ${spec.goos}`);
            }
            if (spec.goarch) {
                lines.push(`**GOARCH:** ${spec.goarch}`);
            }
            if (spec.gc) {
                lines.push(`**GC:** ${spec.gc}`);
            }
            if (spec.scheduler) {
                lines.push(`**Scheduler:** ${spec.scheduler}`);
            }
            if (spec['flash-method']) {
                lines.push(`**Flash Method:** ${spec['flash-method']}`);
            }
            if (spec['build-tags'] && spec['build-tags'].length) {
                lines.push(`**Build Tags:** \`${spec['build-tags'].join(', ')}\``);
            }
            if (spec['llvm-target']) {
                lines.push(`**LLVM Triple:** ${spec['llvm-target']}`);
            }
            if (spec['default-stack-size']) {
                lines.push(`**Default Stack Size:** ${spec['default-stack-size']} bytes`);
            }
            if (spec.linker) {
                lines.push(`**Linker:** ${spec.linker}`);
            }

            // Flash/Debug configuration
            if (spec['flash-command'] || spec['openocd-interface'] || spec['jlink-device']) {
                lines.push('', '## Flash/Debug Configuration', '');

                if (spec['flash-command']) {
                    lines.push(`**Flash Command:** \`${spec['flash-command']}\``);
                }
                if (spec['openocd-interface']) {
                    lines.push(`**OpenOCD Interface:** ${spec['openocd-interface']}`);
                }
                if (spec['openocd-target']) {
                    lines.push(`**OpenOCD Target:** ${spec['openocd-target']}`);
                }
                if (spec['jlink-device']) {
                    lines.push(`**J-Link Device:** ${spec['jlink-device']}`);
                }
            }
        }

        if (board.documentationUrl) {
            lines.push('', `[View Documentation](${board.documentationUrl})`);
        }

        const content = lines.join('\n');

        // Show in webview
        const panel = vscode.window.createWebviewPanel(
            'tinygo.boardInfo',
            `Board: ${board.displayName}`,
            vscode.ViewColumn.Beside,
            {}
        );

        panel.webview.html = this.getWebviewContent(content);
    }

    private getWebviewContent(markdown: string): string {
        // Simple markdown to HTML conversion
        const html = markdown
            .replace(/^# (.+)$/gm, '<h1>$1</h1>')
            .replace(/^## (.+)$/gm, '<h2>$1</h2>')
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/`(.+?)`/g, '<code>$1</code>')
            .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>')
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
        h1 { color: var(--vscode-editor-foreground); border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 8px; }
        h2 { color: var(--vscode-editor-foreground); margin-top: 24px; }
        code {
            background: var(--vscode-textCodeBlock-background);
            padding: 2px 6px;
            border-radius: 3px;
            font-family: 'SF Mono', Monaco, Consolas, monospace;
        }
        a { color: var(--vscode-textLink-foreground); }
        strong { color: var(--vscode-editor-foreground); }
    </style>
</head>
<body>
    <p>${html}</p>
</body>
</html>`;
    }

    dispose(): void {
        this.onDidChangeBoardsEmitter.dispose();
    }
}
