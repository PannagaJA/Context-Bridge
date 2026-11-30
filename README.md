# Context Bridge 🌉

> **Privacy-First Chrome Extension (Manifest V3)**: Extract the active ChatGPT conversation, verify completeness against virtualized scrolling, synthesize a high-density Context Capsule, and seamlessly continue in a clean session.

---

## 📖 Overview

As ChatGPT conversations grow long during complex software development or research sessions, users frequently face:
1. **Context Window Degradation**: Early requirements, constraints, and architecture decisions get diluted or truncated.
2. **Slow Browser Performance**: Heavy DOMs with hundreds of rendered code blocks cause tab lag and sluggish typing.
3. **Flawed Native Exports**: Native export options are global (emailing your entire account history across months), asynchronous, unformatted, and unusable for instant continuation.

**Context Bridge** solves this with a **zero-backend, privacy-first Chrome Extension**. With a single click, it extracts **only** the active conversation in the frontmost browser tab, verifies that virtualized offscreen turns were captured without gaps, synthesizes a structured **Context Capsule** (`CAPSULE.md`, `FULL_TRANSCRIPT.md`, `capsule.json`), packages it into `ChatCapsule.zip`, and prepares a one-click continuation prompt to resume immediately in a fresh ChatGPT chat.

---

## 🔒 Privacy & Safety Boundaries

Context Bridge enforces strict technical constraints:

- 🛡️ **Active Tab Boundary Only**: Operates strictly on the single foreground tab matching `chatgpt.com/c/<uuid>` or `chat.openai.com/c/<uuid>`. It cannot access, read, or list other conversations, sidebar chats, or background tabs.
- 🚫 **No Account-Wide Extraction**: Does not crawl account history or access user profile data.
- 🚫 **No Authentication Token / Cookie Access**: Does not request the `cookies` permission and never inspects authorization headers or session cookies. It operates solely on user-visible DOM nodes.
- ⚡ **Zero Backend / Zero Paid AI APIs**: All DOM parsing, markdown conversion, heuristic context synthesis, and ZIP deflation run 100% locally in the browser sandbox.
- 🎯 **No False Completeness Claims**: Never pretends an extraction is complete if virtualized messages or sequence gaps are present.

---

## 🏗️ Architecture & Component Flow

```
+-----------------------------------------------------------------------------------+
|                            Active Browser Tab (ChatGPT)                           |
|                            https://chatgpt.com/c/<uuid>                           |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  | [Content Script: content.js]                                                |  |
|  |  • Scroll Container Detection (`main` / viewport)                           |  |
|  |  • Virtualization Harvester (progressive scroll-up hydration)               |  |
|  |  • DOM to Markdown Parser (headers, code fences, tables, quotes, math)      |  |
|  |  • Completeness Verifier (sequence gap detection: turn-0 .. turn-N)         |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
                                         │  chrome.tabs.sendMessage
                                         ▼
+-----------------------------------------------------------------------------------+
|                        Popup UI (React 19 + Tailwind CSS)                         |
|                                                                                   |
|  • Header: Active conversation title, conversation ID, and live connection status|
|  • Completeness Badge: [COMPLETE (Emerald) | PARTIAL (Amber) | UNVERIFIED (Sky)]  |
|  • Metrics Card: Total Turns, User / Assistant split, Code Blocks count           |
|                                                                                   |
|  • 3 Primary Actions:                                                             |
|    [1. Extract & Generate Capsule] -> Automatically harvests & synthesizes capsule|
|    [2. Download Capsule (ZIP)]    -> Downloads ChatCapsule.zip directly           |
|    [3. Continue in New Chat]      -> Opens clean ChatGPT tab with in-page dock    |
|                                                                                   |
|  • In-Page Floating Dock: Shows recent capsules on ChatGPT; drag & drop directly  |
|  • Local Cache: Preserves extraction state per tab using `chrome.storage.local`   |
+-----------------------------------------------------------------------------------+
                                         │
                                         ▼
+-----------------------------------------------------------------------------------+
|                        Context Capsule Engine & ZIP Bundler                       |
|                                                                                   |
|  • CAPSULE.md: High-density 13-section technical specification for next assistant |
|  • FULL_TRANSCRIPT.md: Chronological verbatim transcript with syntax preservation |
|  • capsule.json: Normalized machine-readable JSON schema                          |
|  • JSZip: Client-side Deflate compilation -> `[ChatTitle]_Capsule.zip`            |
+-----------------------------------------------------------------------------------+
```

---

## 🔄 In-Page Capsule Dock & Drag-and-Drop Transfer

Context Bridge injects a sleek, native-feeling floating dock directly into [chatgpt.com](https://chatgpt.com) to make resuming conversations frictionless:

1. **Auto-Extraction on Click**: Clicking **1. Extract & Generate Capsule** immediately harvests turns and synthesizes the full Context Capsule into local storage.
2. **Floating In-Page Dock**: On any ChatGPT page (or when opening a new chat), a floating **`🌉 Context Bridge`** badge appears in the bottom-right corner.
3. **Drag-and-Drop into Chat**:
   - Each recent capsule card can be **dragged directly over ChatGPT's message input box** (`#prompt-textarea` or `contenteditable` container).
   - Dropping it cleanly inserts the structured Context Capsule resume prompt and enables the send button.
4. **1-Click "⚡ Drop into Chat" Button**:
   - If you prefer clicking rather than dragging, simply click the **⚡ Drop into Chat** button on any capsule card to instantly populate the prompt box.
5. **No File Upload Hassle**:
   - The inserted prompt contains the full, high-density context (Objective, Requirements, Tech Stack, Key Code/Files, Architecture Decisions, Blockers, Completed Work, and Exact Next Step) formatted so ChatGPT cleanly understands everything without requiring manual file uploads.

---

## 📦 Capsule Package Structure (`ChatCapsule.zip`)

When clicking **2. Generate Capsule (ZIP)**, Context Bridge client-side bundles:

```
ChatCapsule.zip
├── CAPSULE.md
├── FULL_TRANSCRIPT.md
└── capsule.json
```

> **Where does it save?**  
> The generated capsule downloads directly into your browser's default **Downloads** directory (e.g., `~/Downloads/[ChatTitle]_Capsule.zip`).

---

## 🔄 Manual Capsule Transfer Panel

Once a conversation is extracted and a capsule is generated, a dedicated **Manual Capsule Transfer** panel appears with three clearly distinguishable options:

### Option A — Copy Capsule (Clipboard Transfer)
- **Copy CAPSULE.md**: Copies the complete 13-section summary directly to clipboard for pasting into the chat prompt.
- **Copy Continuation Prompt**: Copies a compact resumption prompt preloaded with explicit session protocol instructions.
- **Copy Full Transcript**: Explicit button to copy the raw verbatim history.
- **Smart Warnings**: Automatically warns if the content is large (>15k characters), advising file attachment instead of direct pasting to avoid exceeding token/message boundaries.
- **Copied Feedback**: Displays immediate visual confirmation ("Copied!") on each button.

### Option B — Download & Manually Attach
- **Download Archive**: Direct one-click download for `ChatCapsule.zip`.
- **Individual File Downloads**: Download uncompressed `CAPSULE.md`, `FULL_TRANSCRIPT.md`, or `capsule.json` individually.
- **Attachment Instructions**: Clear step-by-step guidance showing how to click the 📎 (paperclip) icon in ChatGPT to attach the markdown files.
- **Honest AI File Support**: Explains that ChatGPT reads `.md` and `.json` files natively, whereas raw `.zip` archives should be unzipped first unless using Advanced Data Analysis.

### Option C — Open New Chat
- **Instant Launcher**: Opens `https://chatgpt.com/` in a fresh browser tab and automatically copies the continuation prompt to your clipboard.
- **Seamless Continuity**: Paste with `Cmd+V` / `Ctrl+V`, attach your `CAPSULE.md` file, and resume without repetition.

---

## 🤖 New Chat Assistant Instructions

The continuation prompt generated by Context Bridge strictly instructs the receiving ChatGPT session:
1. **Read CAPSULE.md first** to absorb the core objective, requirements, architecture, and current state.
2. **Read FULL_TRANSCRIPT.md** when historical details, verbatim assistant output, or prior code revisions are needed.
3. **Read capsule.json** for structured message metadata and completeness verification.
4. **Understand the original conversation objective** and technical constraints thoroughly.
5. **Identify the exact point** where the previous conversation ended.
6. **Continue directly** from the exact next step without repeating already completed work.
7. **Never invent missing information**—ask for clarification if any prior context is ambiguous.

Where is it saved?  
Your browser downloads the archive directly to your default **Downloads** directory (e.g. `~/Downloads/`) as `[ConversationTitle]_Capsule.zip`.

---

## 🔀 Manual Capsule Transfer (Options A, B, and C)

Once extraction and capsule compilation are complete, the **Manual Capsule Transfer** panel provides three distinct ways to transfer context into a new conversation:

### OPTION A — Copy Capsule to Clipboard
- **Copy CAPSULE.md Content**: One-click copy of the high-density 13-section specification.
- **Copy Continuation Prompt**: Copies the compact 7-rule directive for the new assistant.
- **Copy Full Transcript**: Dedicated action to copy the entire verbatim transcript (only on explicit user request).
- **Large Content Warning**: Alerts you if the transcript exceeds 16,000 characters, recommending file attachment instead of direct pasting to avoid token truncation.
- **Visual Feedback**: Real-time "Copied!" checkmark indicators for every action.

### OPTION B — Download and Manually Attach
- **Download ChatCapsule.zip**: Full archive containing all 3 files.
- **Download Individual Files**: One-click download buttons for `CAPSULE.md`, `FULL_TRANSCRIPT.md`, and `capsule.json`.
- **Clear Attachment Instructions**: Step-by-step guidance on how to click the 📎 (paperclip) icon in ChatGPT to attach `CAPSULE.md` directly.
- **Realistic Guidance**: Explicitly notes that ChatGPT reads markdown (`.md`) and text files natively, whereas raw `.zip` archives should be unzipped prior to attachment.
- **Ready Continuation Prompt**: Companion button to copy the continuation prompt ready for pasting alongside the attached files.

### OPTION C — Open New Chat
- **Launch Clean Session**: Automatically opens `https://chatgpt.com/` in a fresh browser tab.
- **Auto-Copy Prompt**: Simultaneously copies the 7-rule continuation prompt to your clipboard.
- **Seamless Handoff**: Once the new tab opens, simply press `Cmd+V` (or `Ctrl+V`), attach your `CAPSULE.md`, and send.

---

## 📋 Continuation Prompt Protocol

The generated prompt instructs the receiving ChatGPT session to strictly execute the following protocol:

1. **Read CAPSULE.md first** to absorb the core objective, requirements, architecture, and current state.
2. **Read FULL_TRANSCRIPT.md** when historical details, verbatim assistant output, or prior code revisions are needed.
3. **Read capsule.json** for structured message metadata and completeness verification.
4. **Understand the original conversation objective** and technical constraints thoroughly.
5. **Identify the exact point** where the previous conversation ended.
6. **Continue directly from the exact next step** without repeating already completed work.
7. **Never invent missing information**—ask for clarification if any prior context is ambiguous.

### 1. `CAPSULE.md`
A structured, high-density distillation specifically formatted for a receiving AI assistant. It synthesizes 13 critical sections:
1. **Original Conversation Objective**: Core problem statement or initial goal.
2. **Every Important User Requirement**: All explicit user constraints, instructions, and rules.
3. **Technical Stack and Environment**: Detected languages, frameworks, libraries, versions, and OS.
4. **Important Code and File Paths**: Modified, created, or discussed files (e.g. `src/auth/pkce.ts`).
5. **Architecture**: Core patterns (Manifest V3, client-side, microservices, etc.).
6. **Decisions and Reasons**: Explicit architectural choices and trade-offs.
7. **Completed Work**: Functionality already implemented and verified.
8. **Verified Working Functionality**: Confirmed working features and passing tests.
9. **Failed Approaches and Solutions**: Dead ends, bugs encountered, and how they were resolved.
10. **Current Blockers**: Active warnings, sequence gaps, or pending dependencies.
11. **Pending Tasks**: Uncompleted checklist items and remaining tasks.
12. **Exact Next Step**: The immediate action the next assistant should take.
13. **Instructions for the Next Assistant**: Standard operating protocol to resume work without redundant questioning.

### 2. `FULL_TRANSCRIPT.md`
Verbatim, chronological record of every extracted message:
- Preserves user (`👤 User`) and assistant (`🤖 Assistant`) roles.
- Preserves code blocks with language annotations (e.g. ```` ```typescript ````).
- Preserves tables, blockquotes, lists, links, and available timestamps.
- Annotates any inaccessible or interrupted turns.

### 3. `capsule.json`
A normalized, programmatic schema containing:
```json
{
  "meta": {
    "version": "1.0.0",
    "conversationId": "c-uuid",
    "conversationTitle": "My Chat",
    "url": "https://chatgpt.com/c/c-uuid",
    "extractedAt": "2026-11-30T10:00:00.000Z",
    "completeness": "COMPLETE",
    "messageCounts": { "total": 24, "user": 12, "assistant": 12, "system": 0 },
    "warnings": []
  },
  "summary": { ... },
  "messages": [ ... ]
}
```

---

## 🔍 Completeness Verification & Virtualization Handling

ChatGPT implements **virtualized list rendering**: in conversations with dozens of turns, older messages at the top of the chat are unmounted from the DOM to save memory. A simple DOM query only captures the visible window.

Context Bridge guarantees honest extraction via a multi-stage protocol:

| Status | Badge | Meaning |
| :--- | :--- | :--- |
| **`COMPLETE`** | 🟢 Emerald | Turn 0 was reached, all indices `0, 1, 2, ... N` are sequential without missing turns, and all code blocks were parsed. |
| **`PARTIAL`** | 🟡 Amber | Virtualization cutoff prevented loading earlier turns (e.g. chat begins at turn 12 instead of 0), or sequence gaps were detected. A detailed warning explains which turns are missing. |
| **`UNVERIFIED`** | 🔵 Sky | All currently visible messages were extracted, but the DOM structure lacked sequential test IDs to mathematically prove zero unrendered turns exist. |

### How Progressive Scroll Recovery Works:
1. The content script locates the main scrolling container (`main` or scrollable parent).
2. It snapshots the user's current scroll position.
3. If `conversation-turn-0` is not yet present, it scrolls upwards in calculated increments (`Math.max(400, clientHeight * 0.7)`), yielding frames for React to hydrate earlier turns into the DOM.
4. Newly rendered turns are harvested into a de-duplicated map.
5. Once turn 0 is reached (or the top of the container is hit), the user's original scroll position is smoothly restored.

---

## 💻 Tech Stack

- **Extension Platform**: Chrome Manifest V3
- **Language**: TypeScript 5.7
- **UI Framework**: React 19
- **Bundler**: Vite 6 (multi-target build for Popup, IIFE Content Script, and ESM Service Worker)
- **Styling**: Tailwind CSS v4
- **Packaging**: JSZip
- **Icons**: Lucide React
- **Testing**: Vitest with JSDOM

---

## 🚀 Installation & Local Development

### Prerequisites
- Node.js 18+ (tested on Node v26)
- Chromium-based browser (Google Chrome, Brave, Arc, Microsoft Edge)

### 1. Clone & Install Dependencies
```bash
cd Context-Bridge
npm install
```

### 2. Run Test Suite
Context Bridge includes comprehensive unit and integration tests covering DOM extraction, markdown generation, the 13-section capsule synthesis, and simulated 50-turn virtualized conversations:
```bash
npm test
```

### 3. Build Extension Package
```bash
npm run build
```
This generates the self-contained production bundle in `dist/`:
- `dist/manifest.json`: Manifest V3 configuration
- `dist/index.html`: Popup entry point
- `dist/assets/`: Bundled React application and compiled Tailwind CSS
- `dist/content.js`: Self-contained IIFE content script (8.8 KB)
- `dist/background.js`: Background service worker
- `dist/icons/`: High-resolution extension icons (16px, 48px, 128px)

### 4. Load Unpacked into Chrome
1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** using the toggle switch in the upper-right corner.
3. Click the **Load unpacked** button.
4. Select the `dist/` directory inside this repository.
5. The **Context Bridge** icon will appear in your Chrome toolbar. Pin it for easy access.

---

## 📱 How to Use

1. Open any existing conversation on [ChatGPT](https://chatgpt.com).
2. Click the **Context Bridge** extension icon in your Chrome toolbar.
3. Observe the active conversation title, ID, and connection status in the popup.
4. Click **1. Extract This Chat**:
   - The extension harvests all messages and audits completeness.
   - The status badge updates to `Complete`, `Partial`, or `Unverified`.
5. Click **2. Generate Capsule (ZIP)**:
   - Downloads `[ChatTitle]_Capsule.zip` containing `CAPSULE.md`, `FULL_TRANSCRIPT.md`, and `capsule.json`.
6. Click **3. Continue in New Chat**:
   - Copies an optimized resumption prompt to your clipboard.
   - Automatically opens a clean ChatGPT tab ready for you to paste and continue.

---

## 📁 Repository Structure

```
Context-Bridge/
├── public/
│   ├── icons/                  # 16x16, 48x48, 128x128 PNG icons
│   └── manifest.json           # Chrome Manifest V3 manifest
├── scripts/
│   ├── build.mjs               # Vite programmatic multi-target compiler
│   └── generate-icons.mjs      # Pure Node.js PNG icon generator
├── src/
│   ├── background/
│   │   └── index.ts            # Manifest V3 service worker
│   ├── content/
│   │   ├── dom-parser.ts       # HTML to Markdown & code block parser
│   │   └── index.ts            # Harvester, virtual scroller & message router
│   ├── popup/
│   │   ├── App.tsx             # 3-action compact popup interface
│   │   ├── index.css           # Tailwind CSS styles & animations
│   │   └── main.tsx            # React root mount
│   ├── types/
│   │   └── index.ts            # TypeScript interfaces & message types
│   └── utils/
│   │   ├── capsule-generator.ts# 13-section synthesizer & prompt generator
│   │   └── zip-exporter.ts     # Client-side JSZip packaging & downloader
├── tests/
│   ├── capsule.test.ts         # Tests for capsule synthesizer and ZIP creation
│   ├── dom-parser.test.ts      # Tests for DOM-to-Markdown parser
│   └── real-chat-virtualization.test.ts # 50-turn virtualized scroll test
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 📄 License

Apache-2.0
