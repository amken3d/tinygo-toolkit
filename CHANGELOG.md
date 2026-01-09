# Changelog

All notable changes to the TinyGo Toolkit extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2025-01-09

### Added

- **SDK Management**
  - Multiple TinyGo SDK support
  - Auto-detection of TinyGo installations
  - Easy switching between SDK versions
  - Manual SDK path configuration

- **Target/Board Selection**
  - Support for 170+ TinyGo targets (dynamically loaded from SDK)
  - Categorized board browser (Arduino, Raspberry Pi, ESP32, Nordic, STM32, etc.)
  - Board information panel with specs
  - Search and filter functionality

- **Driver Browser**
  - Dynamic driver discovery from GitHub (tinygo-org/drivers)
  - 24-hour caching to reduce API calls
  - Fallback to static list when offline
  - Categorized by type (Sensors, Displays, Motors, Communication, etc.)
  - One-click driver installation
  - Quick access to documentation and examples
  - Support for TMC2209, TMC5160, and many more drivers

- **Examples Browser** 
  - Browse 40+ examples from the TinyGo SDK
  - Categorized by type (Basics, GPIO, Communication, USB, Display, Audio, WASM)
  - Click to preview example code
  - Copy examples to your workspace with one click
  - Search and filter functionality

- **Build System**
  - Build command with keyboard shortcut (`Ctrl+Shift+B`)
  - Flash command for direct programming (`Ctrl+Shift+F`)
  - Run command for simulator targets
  - Error highlighting in editor
  - Binary size analysis
  - Heap allocation analysis
  - Configurable build options:
    - Scheduler (tasks, asyncify, none)
    - Garbage Collector (conservative, precise, leaking, none)
    - Optimization level (O0, O1, O2, Os, Oz)

- **Serial Monitor**
  - Integrated serial terminal
  - Port auto-detection
  - Configurable baud rate (9600 to 921600)

- **Project Management**
  - Project initialization command
  - Go module setup
  - Makefile generation
  - IntelliSense auto-configuration for TinyGo
  - Uses TinyGo's cached GOROOT for proper `machine` package support
  - Update dependencies command with confirmation dialog

- **Status Bar Integration**
  - SDK version display
  - Current target display
  - Serial port indicator
  - Build status indicator

- **Code Snippets**
  - 15+ TinyGo-specific snippets
  - Common patterns for GPIO, I2C, SPI, UART
  - Driver setup templates

- **UI/UX**
  - Organized sidebar with 5 sections: SDKs, Boards, Drivers, Project, Examples


### Known Issues

- Serial monitor requires system serial tools (stty, cat) on Linux/macOS
- Windows serial monitor uses PowerShell which may have limitations
- Some older TinyGo versions may not support all features

## Future Plans

- Debugging support with CMSIS-DAP/J-Link
- Code completion for machine package
- Pin mapping visualizations
- Memory usage graphs
- OTA update support for WiFi boards
