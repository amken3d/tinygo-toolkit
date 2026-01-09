import * as vscode from 'vscode';

export interface TinyGoSDK {
    path: string;
    version: string;
    goVersion: string;
    targets: string[];
    isActive: boolean;
}

export interface TinyGoTarget {
    name: string;
    displayName: string;
    cpu: string;
    features?: string[];
    buildTags: string[];
    goos: string;
    goarch: string;
    scheduler?: string;
    gc?: string;
    flashMethod?: string;
    flashCommand?: string;
    serialPort?: string;
    category: TargetCategory;
    documentationUrl?: string;
}

export type TargetCategory =
    | 'arduino'
    | 'raspberry-pi'
    | 'espressif'
    | 'nordic'
    | 'stm32'
    | 'nxp'
    | 'wasm'
    | 'simulator'
    | 'other';

export interface Board {
    name: string;
    target: string;
    displayName: string;
    description?: string;
    cpu: string;
    flashSize?: string;
    ramSize?: string;
    features: string[];
    pinout?: string;
    documentationUrl?: string;
    purchaseUrl?: string;
    imageUrl?: string;
    category: TargetCategory;
}

export interface Driver {
    name: string;
    package: string;
    description: string;
    category: DriverCategory;
    interfaces: string[];
    compatibleBoards?: string[];
    documentationUrl: string;
    exampleUrl?: string;
    tags: string[];
}

export type DriverCategory =
    | 'sensors'
    | 'displays'
    | 'motors'
    | 'communication'
    | 'storage'
    | 'audio'
    | 'input'
    | 'leds'
    | 'other';

export interface SerialPortInfo {
    path: string;
    manufacturer?: string;
    vendorId?: string;
    productId?: string;
    serialNumber?: string;
    pnpId?: string;
    friendlyName?: string;
}

export interface BuildOptions {
    target: string;
    file: string;
    output?: string;
    scheduler?: 'none' | 'tasks' | 'asyncify';
    gc?: 'none' | 'leaking' | 'conservative';
    opt?: '0' | '1' | '2' | 's' | 'z';
    printIR?: boolean;
    printCommands?: boolean;
    size?: 'none' | 'short' | 'full';
    extraFlags?: string[];
}

export interface FlashOptions extends BuildOptions {
    port?: string;
    programmer?: string;
}

export interface BuildResult {
    success: boolean;
    output: string;
    errors: BuildError[];
    binaryPath?: string;
    binarySize?: number;
}

export interface BuildError {
    file: string;
    line: number;
    column: number;
    message: string;
    severity: 'error' | 'warning';
}

export interface ProjectConfig {
    name: string;
    target: string;
    main: string;
    sdk?: string;
    buildOptions?: Partial<BuildOptions>;
}

export interface TinyGoInfo {
    version: string;
    goVersion: string;
    goRoot: string;
    goCache: string;
    goos: string;
    goarch: string;
    targets: string[];
}

export interface TargetInfo {
    llvmTriple: string;
    goos: string;
    goarch: string;
    buildTags: string[];
    gc: string;
    scheduler: string;
    flashMethod: string;
    cflags: string[];
    ldflags: string[];
}

export interface ExtensionState {
    currentSDK: TinyGoSDK | null;
    currentTarget: TinyGoTarget | null;
    currentPort: SerialPortInfo | null;
    sdks: TinyGoSDK[];
    boards: Board[];
    drivers: Driver[];
}

export interface StatusBarItems {
    sdk: vscode.StatusBarItem;
    target: vscode.StatusBarItem;
    port: vscode.StatusBarItem;
    build: vscode.StatusBarItem;
}

export interface TreeItemData {
    type: 'sdk' | 'board' | 'driver' | 'category' | 'project';
    data: TinyGoSDK | Board | Driver | string;
}

export const TARGET_CATEGORIES: Record<TargetCategory, { label: string; icon: string }> = {
    'arduino': { label: 'Arduino', icon: 'circuit-board' },
    'raspberry-pi': { label: 'Raspberry Pi', icon: 'circuit-board' },
    'espressif': { label: 'Espressif (ESP32/ESP8266)', icon: 'circuit-board' },
    'nordic': { label: 'Nordic (nRF)', icon: 'circuit-board' },
    'stm32': { label: 'STM32', icon: 'circuit-board' },
    'nxp': { label: 'NXP', icon: 'circuit-board' },
    'wasm': { label: 'WebAssembly', icon: 'globe' },
    'simulator': { label: 'Simulator', icon: 'vm' },
    'other': { label: 'Other', icon: 'circuit-board' }
};

export const DRIVER_CATEGORIES: Record<DriverCategory, { label: string; icon: string }> = {
    'sensors': { label: 'Sensors', icon: 'pulse' },
    'displays': { label: 'Displays', icon: 'device-desktop' },
    'motors': { label: 'Motors & Actuators', icon: 'settings-gear' },
    'communication': { label: 'Communication', icon: 'radio-tower' },
    'storage': { label: 'Storage', icon: 'database' },
    'audio': { label: 'Audio', icon: 'unmute' },
    'input': { label: 'Input Devices', icon: 'keyboard' },
    'leds': { label: 'LEDs & Lighting', icon: 'lightbulb' },
    'other': { label: 'Other', icon: 'package' }
};

export interface Example {
    name: string;
    displayName: string;
    description: string;
    path: string;
    category: ExampleCategory;
    files: string[];
}

export type ExampleCategory =
    | 'basics'
    | 'gpio'
    | 'communication'
    | 'usb'
    | 'display'
    | 'audio'
    | 'wasm'
    | 'other';

export const EXAMPLE_CATEGORIES: Record<ExampleCategory, { label: string; icon: string }> = {
    'basics': { label: 'Basics', icon: 'lightbulb' },
    'gpio': { label: 'GPIO & Peripherals', icon: 'circuit-board' },
    'communication': { label: 'Communication', icon: 'radio-tower' },
    'usb': { label: 'USB', icon: 'plug' },
    'display': { label: 'Display', icon: 'device-desktop' },
    'audio': { label: 'Audio', icon: 'unmute' },
    'wasm': { label: 'WebAssembly', icon: 'globe' },
    'other': { label: 'Other', icon: 'file-code' }
};
