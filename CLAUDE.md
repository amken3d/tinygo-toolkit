# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

TinyGo Toolkit is a VS Code extension for TinyGo development. It provides SDK management, target/board selection, driver browsing, build tools, and serial monitoring for embedded Go development.

## Build Commands

```bash
npm install          # Install dependencies
npm run compile      # Build the extension (TypeScript to JavaScript)
npm run watch        # Compile in watch mode for development
npm run lint         # Run ESLint on src/**/*.ts
npm run test         # Run tests (requires compile first)
npm run package      # Create .vsix package using vsce
```

## Architecture

The extension follows a service-oriented architecture with tree view providers for the UI:

### Services (`src/services/`)
- **SDKService**: Manages TinyGo SDK detection, configuration, and Go extension integration. Auto-detects SDKs from common paths and PATH. Configures workspace GOROOT and build tags for IntelliSense.
- **BuildService**: Handles `tinygo build`, `flash`, `run`, `clean` commands. Parses errors and populates VS Code diagnostics. Manages output channel display.
- **BoardService**: Discovers boards using `tinygo targets` command output (authoritative list of user-facing targets). Loads JSON specs from SDK's `targets/` directory for metadata only. The JSON directory contains both user-facing targets AND internal/base targets used for inheritance.
- **DriverService**: Manages TinyGo driver catalog for sensors, displays, communication modules, etc.
- **SerialService**: Serial port detection and monitoring using the `serialport` library.
- **ProjectService**: Project initialization, IntelliSense configuration, and project wizard.

### Views (`src/views/`)
- **SDKTreeDataProvider**: Tree view for SDK versions
- **BoardsTreeDataProvider**: Tree view for boards grouped by manufacturer category
- **DriversTreeDataProvider**: Tree view for drivers grouped by type
- **ProjectTreeDataProvider**: Tree view for current project info
- **StatusBarManager**: Status bar items showing SDK version, target, and port

### Types (`src/types.ts`)
Shared TypeScript interfaces for SDK, target, board, driver, build options, and build results.

### Entry Point (`src/extension.ts`)
- Initializes all services on activation
- Registers commands (prefixed with `tinygo.`)
- Sets up tree views and status bar
- Manages VS Code context variables (`tinygo.hasSDK`, `tinygo.hasTarget`, `tinygo.hasPort`)

## Key Patterns

- Services implement `dispose()` for cleanup and are added to `context.subscriptions`
- Services expose `EventEmitter` patterns for state changes (e.g., `onDidChangeSDKs`)
- Tree providers implement `TreeDataProvider<T>` with `getTreeItem()` and `getChildren()`
- Build errors parsed from TinyGo output use pattern: `file.go:line:column: message`
- Board discovery uses `tinygo targets` output as source of truth; JSON files provide metadata only
- IntelliSense uses TinyGo's cached GOROOT (`~/.cache/tinygo/goroot-<hash>`) which contains the `machine` package

## Extension Dependencies

- Requires `golang.go` extension (declared in `extensionDependencies`)
- Uses `serialport` for serial communication
- Uses `semver` for version comparison

## Testing the Extension

Press F5 in VS Code to launch Extension Development Host with the extension loaded.
