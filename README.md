# jobshop-ui-carbon

IBM Carbon Design System Desk UI for [Jobshop](https://github.com/gfx-labs/jobshop), communicating over the versioned ConnectRPC `jobshop.desk.v1.DeskService` API.

## Stack

- **UI**: `@carbon/react`, `@carbon/icons-react`, `@carbon/charts-react`, `@fontsource/ibm-plex-sans`
- **State & Data**: `@tanstack/react-query`, `jotai`, `@connectrpc/connect-web` + vendored `jobshop.desk.v1` protobuf definitions
- **Routing**: `wouter`
- **Build & Tooling**: React 19, Vite, TypeScript, Vitest, oxlint, oxfmt

## Development

```sh
npm install
npm run dev
```

By default Vite proxies `/api` and `/jobshop.desk.v1.DeskService` to `http://127.0.0.1:7480` (override with `JOBSHOP_DESK_TARGET`).

## Build & Check

```sh
npm run check
npm test
npm run build
```

Serve the built `dist/` directory with Jobshop Desk:

```sh
jobshop desk --ui-dir ./dist
```
