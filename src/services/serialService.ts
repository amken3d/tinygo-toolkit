import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { SerialPortInfo } from '../types';

export class SerialService {
    private terminal: vscode.Terminal | null = null;
    private writeEmitter = new vscode.EventEmitter<string>();
    private currentPort: SerialPortInfo | null = null;
    private serialProcess: cp.ChildProcess | null = null;
    private readonly onDidChangePortEmitter = new vscode.EventEmitter<SerialPortInfo | null>();

    public readonly onDidChangePort = this.onDidChangePortEmitter.event;

    constructor(private context: vscode.ExtensionContext) {}

    async listPorts(): Promise<SerialPortInfo[]> {
        const platform = process.platform;
        const ports: SerialPortInfo[] = [];

        if (platform === 'linux') {
            ports.push(...await this.listPortsLinux());
        } else if (platform === 'darwin') {
            ports.push(...await this.listPortsMacOS());
        } else if (platform === 'win32') {
            ports.push(...await this.listPortsWindows());
        }

        return ports;
    }

    private async listPortsLinux(): Promise<SerialPortInfo[]> {
        const ports: SerialPortInfo[] = [];

        // Check /dev for tty devices
        const devPath = '/dev';
        try {
            const entries = fs.readdirSync(devPath);

            for (const entry of entries) {
                // Common serial port patterns
                if (
                    entry.startsWith('ttyACM') ||
                    entry.startsWith('ttyUSB') ||
                    entry.startsWith('ttyS') ||
                    entry.startsWith('ttyAMA')
                ) {
                    const portPath = path.join(devPath, entry);
                    const info = await this.getPortInfoLinux(portPath, entry);
                    ports.push(info);
                }
            }
        } catch {
            // Ignore errors
        }

        return ports;
    }

    private async getPortInfoLinux(portPath: string, name: string): Promise<SerialPortInfo> {
        const info: SerialPortInfo = {
            path: portPath,
            friendlyName: name
        };

        // Try to get USB device info from sysfs
        try {
            const sysPath = `/sys/class/tty/${name}/device`;
            if (fs.existsSync(sysPath)) {
                // Get manufacturer
                const manufacturerPath = path.join(sysPath, '..', 'manufacturer');
                if (fs.existsSync(manufacturerPath)) {
                    info.manufacturer = fs.readFileSync(manufacturerPath, 'utf8').trim();
                }

                // Get product
                const productPath = path.join(sysPath, '..', 'product');
                if (fs.existsSync(productPath)) {
                    info.friendlyName = fs.readFileSync(productPath, 'utf8').trim();
                }

                // Get vendor ID and product ID
                const idVendorPath = path.join(sysPath, '..', 'idVendor');
                const idProductPath = path.join(sysPath, '..', 'idProduct');
                if (fs.existsSync(idVendorPath)) {
                    info.vendorId = fs.readFileSync(idVendorPath, 'utf8').trim();
                }
                if (fs.existsSync(idProductPath)) {
                    info.productId = fs.readFileSync(idProductPath, 'utf8').trim();
                }
            }
        } catch {
            // Ignore errors
        }

        return info;
    }

    private async listPortsMacOS(): Promise<SerialPortInfo[]> {
        const ports: SerialPortInfo[] = [];

        // Check /dev for tty devices
        const devPath = '/dev';
        try {
            const entries = fs.readdirSync(devPath);

            for (const entry of entries) {
                if (
                    entry.startsWith('tty.usb') ||
                    entry.startsWith('tty.usbmodem') ||
                    entry.startsWith('tty.usbserial') ||
                    entry.startsWith('cu.usb') ||
                    entry.startsWith('cu.usbmodem') ||
                    entry.startsWith('cu.usbserial')
                ) {
                    const portPath = path.join(devPath, entry);
                    ports.push({
                        path: portPath,
                        friendlyName: entry
                    });
                }
            }
        } catch {
            // Ignore errors
        }

        // Try to get more info using system_profiler
        try {
            const result = await this.execCommand('system_profiler SPUSBDataType -json');
            const data = JSON.parse(result);
            // Parse USB data if needed
        } catch {
            // Ignore errors
        }

        return ports;
    }

    private async listPortsWindows(): Promise<SerialPortInfo[]> {
        const ports: SerialPortInfo[] = [];

        // Use PowerShell to list COM ports
        try {
            const result = await this.execCommand(
                'powershell -Command "Get-WmiObject Win32_SerialPort | Select-Object DeviceID, Description, Manufacturer | ConvertTo-Json"'
            );

            const data = JSON.parse(result);
            const items = Array.isArray(data) ? data : [data];

            for (const item of items) {
                if (item.DeviceID) {
                    ports.push({
                        path: item.DeviceID,
                        friendlyName: item.Description || item.DeviceID,
                        manufacturer: item.Manufacturer
                    });
                }
            }
        } catch {
            // Fallback: try mode command
            try {
                const result = await this.execCommand('mode');
                const lines = result.split('\n');
                for (const line of lines) {
                    const match = line.match(/^(COM\d+)/i);
                    if (match) {
                        ports.push({
                            path: match[1],
                            friendlyName: match[1]
                        });
                    }
                }
            } catch {
                // Ignore
            }
        }

        return ports;
    }

    private execCommand(command: string): Promise<string> {
        return new Promise((resolve, reject) => {
            cp.exec(command, (error, stdout, stderr) => {
                if (error) {
                    reject(error);
                } else {
                    resolve(stdout);
                }
            });
        });
    }

    async selectPort(): Promise<SerialPortInfo | null> {
        const ports = await this.listPorts();

        if (ports.length === 0) {
            vscode.window.showWarningMessage('No serial ports found');
            return null;
        }

        const items = ports.map(port => ({
            label: port.path,
            description: port.friendlyName !== port.path ? port.friendlyName : undefined,
            detail: port.manufacturer,
            port
        }));

        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: 'Select a serial port'
        });

        if (selected) {
            this.currentPort = selected.port;

            // Save to configuration
            const config = vscode.workspace.getConfiguration('tinygo');
            await config.update('port', selected.port.path, vscode.ConfigurationTarget.Workspace);

            this.onDidChangePortEmitter.fire(this.currentPort);
            return this.currentPort;
        }

        return null;
    }

    async startMonitor(port?: string, baudRate?: number): Promise<void> {
        const config = vscode.workspace.getConfiguration('tinygo');
        const portPath = port || this.currentPort?.path || config.get<string>('port', '');
        const baud = baudRate || config.get<number>('serialBaudRate', 115200);

        if (!portPath) {
            const selectedPort = await this.selectPort();
            if (!selectedPort) {
                return;
            }
        }

        const finalPort = portPath || this.currentPort?.path;
        if (!finalPort) {
            return;
        }

        // Close existing terminal if any
        await this.stopMonitor();

        // Create a pseudo terminal
        const pty: vscode.Pseudoterminal = {
            onDidWrite: this.writeEmitter.event,
            open: () => {
                this.writeEmitter.fire(`\r\nConnecting to ${finalPort} at ${baud} baud...\r\n\r\n`);
                this.startSerialConnection(finalPort, baud);
            },
            close: () => {
                this.stopSerialProcess();
            },
            handleInput: (data: string) => {
                // Send data to serial port
                if (this.serialProcess?.stdin) {
                    this.serialProcess.stdin.write(data);
                }
            }
        };

        this.terminal = vscode.window.createTerminal({
            name: `TinyGo Serial: ${finalPort}`,
            pty
        });

        this.terminal.show();
    }

    private startSerialConnection(port: string, baudRate: number): void {
        const platform = process.platform;

        let command: string;
        let args: string[];

        if (platform === 'linux' || platform === 'darwin') {
            // Try to use screen, minicom, or a simple cat approach
            // Using stty + cat for basic serial monitoring
            command = 'bash';
            args = ['-c', `stty -F ${port} ${baudRate} raw -echo && cat ${port}`];

            // On macOS, use different stty syntax
            if (platform === 'darwin') {
                args = ['-c', `stty -f ${port} ${baudRate} raw && cat ${port}`];
            }
        } else {
            // Windows - use PowerShell
            command = 'powershell';
            args = ['-Command', `
                $port = new-Object System.IO.Ports.SerialPort ${port},${baudRate},None,8,One
                $port.Open()
                while ($true) {
                    if ($port.BytesToRead -gt 0) {
                        Write-Host -NoNewline $port.ReadExisting()
                    }
                    Start-Sleep -Milliseconds 10
                }
            `];
        }

        this.serialProcess = cp.spawn(command, args);

        this.serialProcess.stdout?.on('data', (data: Buffer) => {
            // Convert to string and handle special characters
            const text = data.toString().replace(/\n/g, '\r\n');
            this.writeEmitter.fire(text);
        });

        this.serialProcess.stderr?.on('data', (data: Buffer) => {
            this.writeEmitter.fire(`\r\n[Error] ${data.toString()}\r\n`);
        });

        this.serialProcess.on('close', (code) => {
            this.writeEmitter.fire(`\r\n[Disconnected with code ${code}]\r\n`);
        });

        this.serialProcess.on('error', (error) => {
            this.writeEmitter.fire(`\r\n[Error] ${error.message}\r\n`);
        });
    }

    private stopSerialProcess(): void {
        if (this.serialProcess) {
            this.serialProcess.kill();
            this.serialProcess = null;
        }
    }

    async stopMonitor(): Promise<void> {
        this.stopSerialProcess();

        if (this.terminal) {
            this.terminal.dispose();
            this.terminal = null;
        }
    }

    getCurrentPort(): SerialPortInfo | null {
        return this.currentPort;
    }

    setCurrentPort(port: SerialPortInfo): void {
        this.currentPort = port;
        this.onDidChangePortEmitter.fire(port);
    }

    dispose(): void {
        this.stopMonitor();
        this.writeEmitter.dispose();
        this.onDidChangePortEmitter.dispose();
    }
}
