# Design Draft: Context Bridge Chrome Extension

## 1. Executive Summary & Problem Definition

Developers and technical users frequently hit the practical context window or conversational degradation limits in long-running ChatGPT conversations. While OpenAI provides export features, they are global (dumping the entire account history across months/years), asynchronous (sent via email hours later), unformatted, and impossible to use for instant in-situ continuation in a clean session.

**Context Bridge** is a privacy-first, zero-backend Chrome Extension (Manifest V3) purpose-built to extract **ONLY** the specific ChatGPT conversation currently active in the user's frontmost browser tab, audit the extraction completeness, synthesize a structured **Context Capsule** (`CAPSULE.md`, `FULL_TRANSCRIPT.md`, `capsule.json`), package it as `ChatCapsule.zip`, and facilitate one-click continuation into a clean ChatGPT chat session.

---

## 2. Hard Architectural & Safety Constraints

1. **Strict Active-Tab Single Conversation Boundary**:
   - The extension operates strictly within the context of the active tab matching `https://chatgpt.com/*` or `https://chat.openai.com/*`.
   - No background crawling of history, sidebar chats, or account archives.
   - Conversation ID is verified from the active URL (`/c/<conversation-id>`).

2. **Zero Backend & Zero Paid AI APIs**:
   - All extraction, parsing, synthesis, and ZIP generation run entirely client-side inside the Chrome browser sandbox.
   - No third-party servers, no analytics beacons, and no telemetry.

3. **No Credential / Cookie Access**:
   - Does not request `cookies` permission.
   - Does not read `Authorization` headers or session tokens.
   - Operates strictly on rendered user-visible DOM nodes.

4. **Honest Completeness Verification**:
   - Virtualized message lists can omit offscreen messages. The extension must never falsely mark an extraction as "Complete" if earlier messages are unrendered or turn indices are discontinuous.
   - States: `COMPLETE`, `PARTIAL`, `UNVERIFIED`.

---

## 3. Component Architecture

```
+-----------------------------------------------------------------------------------+
|                                 Chrome Browser Tab                                |
|  https://chatgpt.com/c/<uuid>                                                     |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  | [Content Script: content.ts]                                                |  |
|  | - Virtual scroll scanner & scroll-to-top auto-harvester                     |  |
|  | - DOM selector engine (turns, author roles, code blocks, math, markdown)   |  |
|  | - Gap detection & completeness verifier                                     |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
                                         ^
                                         | chrome.tabs.sendMessage
                                         v
+-----------------------------------------------------------------------------------+
| [Popup UI: App.tsx] (Manifest V3 Popup - React + TypeScript + Tailwind)           |
|                                                                                   |
| Actions:                                                                          |
|   1. [Extract This Chat]       -> Triggers extraction & audits completeness       |
|   2. [Generate Capsule]        -> Synthesizes CAPSULE.md, FULL_TRANSCRIPT, ZIP    |
|   3. [Continue in New Chat]    -> Copies prompt & opens clean ChatGPT tab         |
|                                                                                   |
| Display:                                                                          |
|   - Conversation Title & ID                                                       |
|   - Status Badge (COMPLETE | PARTIAL | UNVERIFIED)                                |
|   - Message Counts (Total, User, Assistant)                                       |
|   - Virtualization / Missing message warnings                                     |
|   - Capsule download readiness                                                    |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| [Capsule Engine: capsule.ts]                                                      |
|   - Markdown formatting preservation engine (code fences, language, tables)       |
|   - Capsule Synthesizer: Objectives, Requirements, Tech Stack, Code Paths,        |
|     Decisions, Completed Work, Blockers, Next Steps, Assistant Instructions       |
|   - JSZip client-side packaging -> ChatCapsule.zip                                 |
+-----------------------------------------------------------------------------------+
```

---

## 4. ChatGPT DOM Extraction & Virtualization Strategy

ChatGPT's web interface changes dynamic classnames frequently, but maintains standard structural semantics:
- Turn containers: `article`, `[data-testid^="conversation-turn-"]`, `[data-message-author-role]`
- Roles: `[data-message-author-role="user"]` vs `[data-message-author-role="assistant"]`
- Content bodies: `div.markdown`, `div.whitespace-pre-wrap`
- Code blocks: `pre code`, copy code buttons with language tags
- Scroll container: `main`, `div[class*="react-scroll-to-bottom"]`, or parent with `overflow-y: auto`.

### Virtualization & Completeness Protocol:
1. **Container Detection**: Query scrollable ancestor of active `article` elements.
2. **Sequential Turn Audit**: Look for `data-testid="conversation-turn-N"`. If turn indices start at `0` and increment by `1` up to `N` with zero missing indices, sequence is continuous.
3. **Scroll Harvester**: If `conversation-turn-0` is not yet in DOM, scroll upwards in increments, yielding frame to let React hydrate virtualized nodes, collecting turns into a de-duplicated map keyed by `turn_id` or `role + content_hash`.
4. **Completeness Scoring**:
   - `COMPLETE`: Turn 0 is reached, continuous sequence verified, no unrendered gaps.
   - `PARTIAL`: Virtualization prevented loading earlier turns (e.g. rate limit, scroll cutoff, user aborted), or sequence has gaps.
   - `UNVERIFIED`: DOM turns lack sequential test IDs, but all currently visible turns were extracted.

---

## 5. Context Capsule Format Specification

The generated ZIP (`ChatCapsule.zip`) contains:

### 1. `CAPSULE.md`
Structured, high-density distillation for the next assistant:
- **Conversation Objective**: The root problem or goal of the user.
- **User Requirements**: Bulleted list of every explicit requirement.
- **Technical Stack & Environment**: Languages, frameworks, versions, OS.
- **Key Code & File Paths**: Modified, created, or discussed files.
- **Architecture & Design Decisions**: Why specific choices were made.
- **Completed Work**: Functionality built and verified.
- **Failed Approaches & Lessons**: Dead ends and bug fixes encountered.
- **Current Blockers & Pending Tasks**: Unfinished items.
- **Exact Next Step**: The immediate action the next assistant should take.
- **Instructions for Next Assistant**: Protocol for seamlessly picking up work.

### 2. `FULL_TRANSCRIPT.md`
Verbatim, chronological transcript of every extracted message:
- Header with conversation title, conversation ID, extraction date, completeness verdict.
- Formatted message blocks:
  ```markdown
  ### [Turn 1] User (2026-11-30 13:00)
  ...
  ---
  ### [Turn 2] Assistant (2026-11-30 13:01)
  ```

### 3. `capsule.json`
Normalized JSON schema for programmatic ingestion:
```json
{
  "version": "1.0",
  "meta": {
    "title": "...",
    "conversationId": "...",
    "url": "...",
    "extractedAt": "2026-11-30T13:00:00Z",
    "completeness": "COMPLETE",
    "messageCount": { "total": 12, "user": 6, "assistant": 6 },
    "warnings": []
  },
  "messages": [
    {
      "index": 0,
      "role": "user",
      "timestamp": "...",
      "content": "...",
      "codeBlocks": [{ "language": "ts", "code": "..." }]
    }
  ],
  "capsuleSummary": { ... }
}
```

---

## 6. User Interface Design

Popup dimensions: 380px wide × 520px high. Modern, clean UI built with Tailwind CSS:
- **Header**: Context Bridge logo/icon, status indicator, active conversation pill.
- **Live Status Card**:
  - Conversation Title
  - Completeness indicator (badge: green "Complete", amber "Partial", gray "Unverified")
  - Metric counters: Total turns, User prompts, Assistant responses
  - Warnings box (if missing turns or non-ChatGPT page detected)
- **Primary Actions (Exactly 3 Buttons)**:
  1. `[Extract This Chat]` - Triggers active tab DOM harvest with real-time progress.
  2. `[Generate Capsule]` - Synthesizes CAPSULE.md + FULL_TRANSCRIPT.md and triggers download of `ChatCapsule.zip`.
  3. `[Continue in New Chat]` - Copies instant resume prompt to clipboard and opens `https://chatgpt.com/`.
- **Status / Notification Footer**: Displays download confirmation or clipboard copy toast.
