# Context Bridge

> **Privacy-first Chrome Extension for ChatGPT**: Extract the active conversation, verify completeness against virtualized scrolling, synthesize a high-density Context Capsule, and continue in a clean session.

---

## Key Highlights

- **Strict Single-Conversation Isolation**: Operates **only** on the particular ChatGPT tab currently active in the foreground (`chatgpt.com/c/<id>`). No background history reading, no multi-chat queries, and no account-wide exports.
- **Virtualization & Completeness Verification**: ChatGPT virtualizes long chats by unmounting offscreen turns. Context Bridge dynamically harvests turns via progressive scroll hydration, verifies contiguous sequence indices (`0..N`), and flags any gaps as `COMPLETE`, `PARTIAL`, or `UNVERIFIED`.
- **Zero Backend & Zero AI Cost**: Generates everything client-side in the browser using pure TypeScript and JSZip. No servers, no telemetry, and no paid LLM API calls.
- **Three-Action Popup UI**:
  1. `Extract This Chat`
  2. `Generate Capsule (ZIP)`
  3. `Continue in New Chat`

---

## Capsule Package Structure (`ChatCapsule.zip`)

When clicking **Generate Capsule**, a self-contained ZIP archive is generated containing:

1. **`CAPSULE.md`**: High-density distillation containing 13 structured sections:
   - Original conversation objective
   - Every important user requirement
   - Technical stack and environment
   - Important code and file paths
   - Architecture
   - Decisions and reasons
   - Completed work
   - Verified working functionality
   - Failed approaches and solutions
   - Current blockers
   - Pending tasks
   - Exact next step
   - Instructions for the next assistant
2. **`FULL_TRANSCRIPT.md`**: Verbatim chronological transcript preserving user and assistant roles, Markdown formatting, code block fences, syntax languages, and timestamps.
3. **`capsule.json`**: Machine-readable JSON schema for programmatic ingestion.

---

## Installation & Setup

### Prerequisites
- Node.js 18+ (tested with Node v26)
- Google Chrome or any Chromium-based browser (Brave, Edge, Arc)

### 1. Build the Extension
```bash
# Install dependencies
npm install

# Run unit and integration tests
npm test

# Build production extension package
npm run build
```

The production extension files will be created in the `dist/` directory:
```
dist/
├── manifest.json       # Chrome Manifest V3
├── index.html          # Popup UI
├── assets/             # Bundled React + Tailwind CSS
├── content.js          # Standalone IIFE content script
├── background.js       # Background service worker
└── icons/              # Extension icons (16, 48, 128)
```

### 2. Load into Chrome
1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top right).
3. Click **Load unpacked**.
4. Select the `dist/` folder in this repository.
5. The **Context Bridge** icon will appear in your Chrome toolbar.

---

## Usage Workflow

1. Open any ChatGPT conversation tab on [chatgpt.com](https://chatgpt.com).
2. Click the **Context Bridge** icon in your toolbar:
   - The popup detects the conversation title, URL, and estimated turns.
3. Click **1. Extract This Chat**:
   - The content script scans visible turns, progressively scrolls up if older turns were virtualized by React, and gathers all messages.
   - The completeness auditor checks indices `0..N` and displays message counts and verification status.
4. Click **2. Generate Capsule (ZIP)**:
   - Synthesizes `CAPSULE.md`, `FULL_TRANSCRIPT.md`, and `capsule.json`.
   - Downloads `[ChatTitle]_Capsule.zip` directly to your downloads folder.
5. Click **3. Continue in New Chat**:
   - Copies an optimized resumption prompt to your clipboard.
   - Automatically opens a clean ChatGPT tab ready for immediate continuation.

---

## Architecture & Technology Stack

- **Framework**: React 19 + TypeScript
- **Bundler**: Vite 6
- **Styling**: Tailwind CSS v4
- **Manifest**: Chrome Manifest V3 (`activeTab`, `storage`)
- **Packaging**: JSZip (client-side deflation)
- **Testing**: Vitest with JSDOM
