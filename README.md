# Seichan

![Social preview banner for Seichan](docs/assets/social-card.png)

[![GitHub stars](https://img.shields.io/github/stars/RedKaiser505/Seichan?style=flat-square)](https://github.com/RedKaiser505/Seichan/stargazers)
[![GitHub last commit](https://img.shields.io/github/last-commit/RedKaiser505/Seichan?style=flat-square)](https://github.com/RedKaiser505/Seichan/commits/main)
[![GitHub top language](https://img.shields.io/github/languages/top/RedKaiser505/Seichan?style=flat-square)](https://github.com/RedKaiser505/Seichan)
[![License](https://img.shields.io/github/license/RedKaiser505/Seichan?style=flat-square)](https://github.com/RedKaiser505/Seichan)

**Seichan** is a modern TypeScript rewrite of classic chan image boards. Built with **React 19**, **Vite**, **Express**, **WebSockets (`ws`)**, and **Tailwind CSS v4**, it delivers a clean, real-time, PWA-ready imageboard architecture for developers and self-hosters.

## Table of Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Quick Start](#quick-start)
- [Usage](#usage)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Contributing](#contributing)
- [License](#license)

## Features

- **Modern Frontend Stack**: Powered by React 19, Vite, TypeScript, and Tailwind CSS v4.
- **Real-Time Communication**: Built-in WebSocket support via `ws` alongside an Express backend (`server.ts`).
- **Progressive Web App (PWA)**: Configured with `vite-plugin-pwa` for installable, app-like browsing.
- **Shared Full-Stack Types**: Organized `src/`, `server/`, and `shared/` directories for clean full-stack development.
- **Developer-Friendly Tooling**: Fast local development with `tsx`, strict type checking via `tsc --noEmit`, and Bun lockfile support.
- **Optional Environment Config**: Includes `.env.example` and `dotenv` support, plus `@google/genai` integration ready in dependencies.

## Screenshots

![Social preview banner for Seichan](docs/assets/social-card.png)

## Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) (v22+ recommended) or [Bun](https://bun.sh/)

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/RedKaiser505/Seichan.git
   cd Seichan
   ```

2. Install dependencies:

   ```bash
   npm install
   # or with Bun
   bun install
   ```

3. Configure environment variables:

   ```bash
   cp .env.example .env
   ```

4. Start the development server:

   ```bash
   npm run dev
   ```

## Usage

All available scripts from `package.json`:

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the development server using `tsx server.ts`. |
| `npm run build` | Builds the frontend production bundle with `vite build`. |
| `npm run start` | Runs the server with `node server.ts`. |
| `npm run preview` | Previews the production Vite build locally. |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`). |
| `npm run clean` | Removes build artifacts (`rm -rf dist server.js`). |

## Tech Stack

- **Language**: TypeScript
- **Frontend**: React 19, Vite 8, Tailwind CSS 4, Lucide React
- **Backend**: Express 4, WebSockets (`ws`), dotenv
- **PWA & Build**: `vite-plugin-pwa`, esbuild, tsx
- **AI SDK**: `@google/genai`

## Project Structure

```text
Seichan/
├── data/            # Local data storage
├── public/          # Static public assets
├── server/          # Backend modules
├── shared/          # Shared code and types
├── src/             # React frontend source
├── server.ts        # Express & WebSocket entry point
├── vite.config.ts   # Vite and PWA configuration
├── tsconfig.json    # TypeScript configuration
└── .env.example     # Environment variable template
```

## Contributing

Contributions are welcome! To contribute to Seichan:

1. Fork the repository.
2. Create a feature branch (`git checkout -b feature/your-feature`).
3. Run `npm run lint` to verify TypeScript types.
4. Commit your changes and open a Pull Request.

## License

No license file is currently detected in this repository. Please check back or open an issue to clarify licensing terms.
