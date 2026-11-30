import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { ExtractionResult } from '../src/types';
import {
  buildCapsuleJson,
  buildCapsuleMarkdown,
  buildCleanContextPrompt,
  buildFullTranscriptMarkdown,
  generateContinuationPrompt,
  synthesizeCapsule,
} from '../src/utils/capsule-generator';
import { createChatCapsuleZip } from '../src/utils/zip-exporter';

const mockExtraction: ExtractionResult = {
  conversationId: 'chat-uuid-12345',
  conversationTitle: 'Migrating Auth to OAuth2 PKCE',
  url: 'https://chatgpt.com/c/chat-uuid-12345',
  extractedAt: '2026-11-30T10:00:00.000Z',
  completeness: 'COMPLETE',
  counts: { total: 4, user: 2, assistant: 2, system: 0 },
  warnings: [],
  messages: [
    {
      id: 'turn-0-user',
      index: 0,
      role: 'user',
      content: 'We need to migrate our React frontend to OAuth2 PKCE using Vite and TypeScript.\n\nRequirements:\n- Must store tokens securely in memory.\n- Do not use localStorage for refresh tokens.\n- Important: Maintain compatibility with Node.js backend.\n- File path src/auth/pkce.ts must be created.',
      rawText: 'We need to migrate our React frontend to OAuth2 PKCE using Vite and TypeScript...',
      codeBlocks: [],
    },
    {
      id: 'turn-1-assistant',
      index: 1,
      role: 'assistant',
      content: 'Here is the plan for OAuth2 PKCE in React with Vite and TypeScript.\n\nWe decided to use Web Crypto API for SHA-256 code challenge generation instead of external crypto libraries.',
      rawText: 'Here is the plan for OAuth2 PKCE in React with Vite and TypeScript...',
      codeBlocks: [
        {
          language: 'typescript',
          code: 'export async function generateCodeChallenge(verifier: string): Promise<string> { return ""; }',
        },
      ],
    },
    {
      id: 'turn-2-user',
      index: 2,
      role: 'user',
      content: 'The first implementation failed because base64url encoding had padding issues. Can we fix that?',
      rawText: 'The first implementation failed because base64url encoding had padding issues.',
      codeBlocks: [],
    },
    {
      id: 'turn-3-assistant',
      index: 3,
      role: 'assistant',
      content: 'Completed: Fixed base64url encoding padding bug by stripping trailing equals signs.\n\nVerified working functionality: Token exchange succeeds on staging.\n\nPending: [ ] Implement token refresh timer in background.\n\nNext step: Implement silent token refresh in src/auth/token-manager.ts.',
      rawText: 'Completed: Fixed base64url encoding padding bug.\nVerified working functionality: Token exchange succeeds on staging.\nNext step: Implement silent token refresh in src/auth/token-manager.ts.',
      codeBlocks: [],
    },
  ],
};

describe('Context Capsule Synthesizer & Generator', () => {
  it('synthesizes capsule summary with all critical attributes', () => {
    const summary = synthesizeCapsule(mockExtraction);

    expect(summary.objective).toContain('migrate our React frontend');
    expect(summary.requirements.length).toBeGreaterThan(0);
    expect(summary.techStack).toContain('React');
    expect(summary.techStack).toContain('TypeScript');
    expect(summary.techStack).toContain('Vite');
    expect(summary.importantCodeAndFiles).toContain('src/auth/pkce.ts');
    expect(summary.verifiedFunctionality.length).toBeGreaterThan(0);
    expect(summary.failedApproaches.some((f) => f.includes('base64url'))).toBe(true);
    expect(summary.instructionsForNextAssistant).toBeTruthy();
  });

  it('builds CAPSULE.md containing all required sections', () => {
    const summary = synthesizeCapsule(mockExtraction);
    const md = buildCapsuleMarkdown(mockExtraction, summary);

    // Verify all 13 critical sections explicitly required:
    expect(md).toContain('## 1. Original Conversation Objective');
    expect(md).toContain('## 2. Every Important User Requirement');
    expect(md).toContain('## 3. Technical Stack and Environment');
    expect(md).toContain('## 4. Important Code and File Paths');
    expect(md).toContain('## 5. Architecture');
    expect(md).toContain('## 6. Decisions and Reasons');
    expect(md).toContain('## 7. Completed Work');
    expect(md).toContain('## 8. Verified Working Functionality');
    expect(md).toContain('## 9. Failed Approaches and Solutions');
    expect(md).toContain('## 10. Current Blockers');
    expect(md).toContain('## 11. Pending Tasks');
    expect(md).toContain('## 12. Exact Next Step');
    expect(md).toContain('## 13. Instructions for the Next Assistant');

    // Verify metadata presence
    expect(md).toContain('chat-uuid-12345');
    expect(md).toContain('COMPLETE');
  });

  it('builds FULL_TRANSCRIPT.md preserving chronological order, roles, and code blocks', () => {
    const transcript = buildFullTranscriptMarkdown(mockExtraction);

    expect(transcript).toContain('## [Turn 0] 👤 User');
    expect(transcript).toContain('## [Turn 1] 🤖 Assistant');
    expect(transcript).toContain('## [Turn 2] 👤 User');
    expect(transcript).toContain('## [Turn 3] 🤖 Assistant');
    expect(transcript).toContain('generateCodeChallenge');
    expect(transcript).toContain('```typescript');
  });

  it('builds normalized capsule.json matching ContextCapsule interface', () => {
    const summary = synthesizeCapsule(mockExtraction);
    const json = buildCapsuleJson(mockExtraction, summary);

    expect(json.meta.version).toBe('1.0.0');
    expect(json.meta.completeness).toBe('COMPLETE');
    expect(json.meta.conversationId).toBe('chat-uuid-12345');
    expect(json.messages).toHaveLength(4);
    expect(json.summary.objective).toBeTruthy();
  });

  it('generates a concise continuation prompt for new chats with all 7 assistant instructions', () => {
    const summary = synthesizeCapsule(mockExtraction);
    const prompt = generateContinuationPrompt(mockExtraction, summary);

    expect(prompt).toContain('resuming work');
    expect(prompt).toContain('1. Read CAPSULE.md first');
    expect(prompt).toContain('2. Read FULL_TRANSCRIPT.md');
    expect(prompt).toContain('3. Read capsule.json');
    expect(prompt).toContain('4. Understand the original conversation objective');
    expect(prompt).toContain('5. Identify the exact point where the previous conversation ended');
    expect(prompt).toContain('6. Continue directly from the exact next step without repeating');
    expect(prompt).toContain('7. Never invent missing information');
    expect(prompt).toContain('Exact Next Step');
  });

  it('generates a clean context prompt formatted for in-page drag and drop', () => {
    const summary = synthesizeCapsule(mockExtraction);
    const cleanPrompt = buildCleanContextPrompt(mockExtraction, summary);

    expect(cleanPrompt).toContain('### 🌉 RESUMING CONTEXT CAPSULE');
    expect(cleanPrompt).toContain('1. Conversation Objective');
    expect(cleanPrompt).toContain('2. Tech Stack & Environment');
    expect(cleanPrompt).toContain('4. Architecture & Design Decisions');
    expect(cleanPrompt).toContain('8. Exact Next Step');
    expect(cleanPrompt).toContain('SESSION INSTRUCTIONS FOR ASSISTANT');
    expect(cleanPrompt).toContain('Continue directly from the **Exact Next Step**');
  });

  it('creates ChatCapsule.zip containing exactly CAPSULE.md, FULL_TRANSCRIPT.md, and capsule.json', async () => {
    const { blob, filename } = await createChatCapsuleZip(mockExtraction);

    expect(filename).toContain('Migrating_Auth_to_OAuth2_PKCE_Capsule.zip');
    expect(blob.size).toBeGreaterThan(100);

    // Unpack ZIP to verify contents
    const arrayBuffer = await blob.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);

    expect(zip.file('CAPSULE.md')).toBeDefined();
    expect(zip.file('FULL_TRANSCRIPT.md')).toBeDefined();
    expect(zip.file('capsule.json')).toBeDefined();

    const capsuleMdContent = await zip.file('CAPSULE.md')!.async('string');
    expect(capsuleMdContent).toContain('## 1. Original Conversation Objective');

    const transcriptContent = await zip.file('FULL_TRANSCRIPT.md')!.async('string');
    expect(transcriptContent).toContain('👤 User');

    const jsonContent = await zip.file('capsule.json')!.async('string');
    const parsed = JSON.parse(jsonContent);
    expect(parsed.meta.conversationId).toBe('chat-uuid-12345');
  });
});
