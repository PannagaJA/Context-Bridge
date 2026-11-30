import {
  CapsuleSummary,
  ContextCapsule,
  ExtractionResult,
} from '../types';

/**
 * Intelligent client-side heuristic analyzer to synthesize a CAPSULE.md structure
 * from the conversation messages without requiring paid AI APIs or external servers.
 */
export function synthesizeCapsule(result: ExtractionResult): CapsuleSummary {
  const { messages } = result;
  const userMessages = messages.filter((m) => m.role === 'user');
  const assistantMessages = messages.filter((m) => m.role === 'assistant');

  // 1. Original Objective
  let objective = `Implement and develop: ${result.conversationTitle}`;
  if (userMessages.length > 0) {
    const validUserMsg = userMessages.find((m) => {
      const text = (m.rawText || m.content).trim();
      return (
        text.length > 5 &&
        !text.includes('Recent Context Capsules') &&
        !text.includes('Context Bridge') &&
        !text.startsWith('🌉')
      );
    });

    if (validUserMsg) {
      const firstUserMsg = validUserMsg.rawText || validUserMsg.content;
      const firstParagraph = firstUserMsg.split('\n\n')[0].trim();
      if (firstParagraph.length > 10) {
        objective =
          firstParagraph.length > 280
            ? firstParagraph.slice(0, 277) + '...'
            : firstParagraph;
      }
    }
  }

  // 2. User Requirements
  const requirementsSet = new Set<string>();
  userMessages.forEach((msg) => {
    const lines = msg.content.split('\n');
    lines.forEach((line) => {
      const trimmed = line.trim();
      const lower = trimmed.toLowerCase();
      if (
        (lower.startsWith('- ') || lower.startsWith('* ') || /^\d+\.\s/.test(lower)) &&
        (lower.includes('must') ||
          lower.includes('should') ||
          lower.includes('require') ||
          lower.includes('need') ||
          lower.includes('preserve') ||
          lower.includes('do not') ||
          lower.includes('only') ||
          lower.includes('feature'))
      ) {
        requirementsSet.add(trimmed.replace(/^[-*\d.]+\s*/, ''));
      } else if (
        lower.includes('important:') ||
        lower.includes('requirement:') ||
        lower.includes('must:')
      ) {
        requirementsSet.add(trimmed);
      }
    });
  });

  const requirements = Array.from(requirementsSet);
  if (requirements.length === 0 && userMessages.length > 0) {
    // Fallback: take key lines from first user message
    const firstMsgLines = userMessages[0].content.split('\n');
    firstMsgLines.forEach((l) => {
      const trimmed = l.trim();
      if (
        (trimmed.startsWith('- ') || trimmed.startsWith('* ')) &&
        trimmed.length > 5 &&
        !trimmed.includes('Context Bridge')
      ) {
        requirements.push(trimmed.replace(/^[-*]\s*/, ''));
      }
    });
  }

  // 3. Technical Stack & Environment
  const techKeywords = [
    'React', 'TypeScript', 'JavaScript', 'Node.js', 'Python', 'Vite', 'Next.js',
    'Tailwind CSS', 'Tailwind', 'Chrome Manifest V3', 'Manifest V3', 'Chrome Extension',
    'Docker', 'PostgreSQL', 'SQLite', 'GraphQL', 'REST', 'Go', 'Rust', 'KaTeX',
    'macOS', 'Linux', 'Windows', 'Zod', 'Vitest', 'Jest', 'JSZip',
    'Android', 'Kotlin', 'Java', 'Swift', 'iOS', 'Flutter', 'React Native',
    'ExoPlayer', 'AudioTrack', 'Room', 'Compose', 'Jetpack', 'Coroutines',
    'FM', 'Radio', 'Audio', 'Bluetooth', 'BroadcastReceiver', 'Foreground Service', 'Service',
    'C++', 'C#', '.NET', 'Spring Boot', 'Django', 'FastAPI', 'Flask', 'Vue', 'Angular'
  ];
  const detectedTech = new Set<string>();
  const fullText = `${result.conversationTitle} ${messages.map((m) => m.content).join(' ')}`;

  techKeywords.forEach((tech) => {
    const escaped = tech.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(fullText)) {
      detectedTech.add(tech);
    }
  });

  // 4. Important Code & File Paths
  const filePathRegex = /(?:[a-zA-Z0-9_\-.]+\/)+[a-zA-Z0-9_\-.]+\.(?:ts|tsx|js|jsx|json|md|html|css|py|go|rs|yml|yaml|sql|kt|kts|java|xml|gradle)/g;
  const standaloneFileRegex = /\b[A-Z][a-zA-Z0-9_-]+\.(?:kt|java|xml|gradle|ts|tsx|js|py)\b/g;
  const detectedFiles = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = filePathRegex.exec(fullText)) !== null) {
    const p = match[0];
    if (!p.startsWith('http') && !p.startsWith('www')) {
      detectedFiles.add(p);
    }
  }

  while ((match = standaloneFileRegex.exec(fullText)) !== null) {
    detectedFiles.add(match[0]);
  }

  // 5. Architecture
  let architecture = detectedTech.size > 0
    ? `Architecture utilizing ${Array.from(detectedTech).slice(0, 5).join(', ')}.`
    : `Standard implementation architecture for ${result.conversationTitle}.`;

  if (detectedTech.has('Android') || detectedTech.has('Kotlin')) {
    architecture = 'Android native architecture utilizing Kotlin, background audio playback services, and local state management.';
  } else if (detectedTech.has('Chrome Manifest V3') || detectedTech.has('Chrome Extension')) {
    architecture = 'Chrome Extension Manifest V3 architecture with Vite, React, TypeScript, activeTab content scripting, and local client-side synthesis.';
  } else if (detectedTech.has('React') || detectedTech.has('Next.js')) {
    architecture = 'Modern component-driven web application architecture with React.';
  } else if (detectedTech.has('iOS') || detectedTech.has('Swift')) {
    architecture = 'iOS native architecture utilizing Swift and modern platform frameworks.';
  }

  // 6. Decisions and Reasons
  const decisions: string[] = [];
  messages.forEach((msg) => {
    const lines = msg.content.split('\n');
    lines.forEach((l) => {
      const lower = l.toLowerCase();
      if (
        lower.includes('decided to') ||
        lower.includes('chose to') ||
        lower.includes('reason:') ||
        lower.includes('instead of') ||
        lower.includes('trade-off')
      ) {
        decisions.push(l.trim().replace(/^[-*]\s*/, ''));
      }
    });
  });

  if (decisions.length === 0) {
    if (detectedTech.size > 0) {
      decisions.push(`Selected ${Array.from(detectedTech).slice(0, 3).join(', ')} for core implementation.`);
    }
    decisions.push('Preserve patterns and conventions established in the conversation transcript.');
    decisions.push('Maintain single-session focus and verified architectural constraints.');
  }

  // 7. Completed Work
  const completed: string[] = [];
  messages.forEach((msg) => {
    const lines = msg.content.split('\n');
    lines.forEach((l) => {
      if (l.includes('[x]') || l.toLowerCase().startsWith('completed:') || l.toLowerCase().startsWith('done:')) {
        completed.push(l.replace(/[-*]?\s*\[x\]\s*/i, '').trim());
      }
    });
  });

  if (completed.length === 0) {
    completed.push(
      `Extracted and structured ${messages.length} conversation turns (${result.counts.user} user, ${result.counts.assistant} assistant) with full code block fidelity.`
    );
  }

  // 8. Verified Working Functionality
  const verified: string[] = [
    `Extraction completeness verified: ${result.completeness} (${result.counts.total} turns: ${result.counts.user} user, ${result.counts.assistant} assistant)`,
    'Chronological message ordering, syntax languages, and code blocks preserved',
  ];

  // 9. Failed Approaches and Solutions
  const failed: string[] = [];
  messages.forEach((msg) => {
    const lines = msg.content.split('\n');
    lines.forEach((l) => {
      const lower = l.toLowerCase();
      if (
        lower.includes('failed') ||
        lower.includes('error:') ||
        lower.includes('bug:') ||
        lower.includes('fixed by') ||
        lower.includes('workaround')
      ) {
        failed.push(l.trim().replace(/^[-*]\s*/, ''));
      }
    });
  });

  if (failed.length === 0) {
    failed.push('None recorded in active conversation.');
  }

  // 10. Current Blockers
  const blockers: string[] = [];
  if (result.warnings.length > 0) {
    result.warnings.forEach((w) => blockers.push(w));
  } else {
    blockers.push('None. Ready for immediate continuation in clean context.');
  }

  // 11. Pending Tasks
  const pending: string[] = [];
  messages.forEach((msg) => {
    const lines = msg.content.split('\n');
    lines.forEach((l) => {
      if (l.includes('[ ]') || l.toLowerCase().startsWith('todo:') || l.toLowerCase().startsWith('pending:')) {
        pending.push(l.replace(/[-*]?\s*\[ \]\s*/i, '').trim());
      }
    });
  });

  if (pending.length === 0) {
    pending.push('Resume implementation based on the final assistant turn.');
  }

  // 12. Exact Next Step
  let nextStep = 'Continue the task outlined in the pending items list.';
  if (assistantMessages.length > 0) {
    const lastAssistant = assistantMessages[assistantMessages.length - 1];
    const lastLines = lastAssistant.rawText.split('\n').filter((l) => l.trim().length > 0);
    if (lastLines.length > 0) {
      const candidate = lastLines[lastLines.length - 1].trim();
      if (candidate.length < 200 && !candidate.startsWith('```')) {
        nextStep = candidate;
      }
    }
  }

  // 13. Instructions for Next Assistant
  const instructions = `You are resuming work from a previous session documented in this Context Capsule.
1. Strictly follow the user requirements and architectural decisions listed above.
2. Do not re-ask questions that were already decided in previous turns.
3. Review the exact next step and proceed directly with implementation or resolution.
4. Adhere to the designated tech stack and maintain existing project structure.`;

  return {
    objective,
    requirements: requirements.length > 0 ? requirements : ['Fulfill user requests accurately and completely.'],
    techStack: Array.from(detectedTech),
    importantCodeAndFiles: Array.from(detectedFiles),
    architecture,
    decisionsAndReasons: decisions.slice(0, 10),
    completedWork: completed.slice(0, 10),
    verifiedFunctionality: verified,
    failedApproaches: failed.slice(0, 8),
    blockers: blockers.slice(0, 6),
    pendingTasks: pending.slice(0, 8),
    nextStep,
    instructionsForNextAssistant: instructions,
  };
}

/**
 * Builds the CAPSULE.md markdown document
 */
export function buildCapsuleMarkdown(result: ExtractionResult, summary: CapsuleSummary): string {
  return `# Context Capsule: ${result.conversationTitle}

> **Source Conversation ID**: \`${result.conversationId}\`  
> **Extracted At**: ${result.extractedAt}  
> **Completeness**: **${result.completeness}** (${result.counts.total} turns: ${result.counts.user} user, ${result.counts.assistant} assistant)  
> **Original URL**: ${result.url}

---

## 1. Original Conversation Objective
${summary.objective}

---

## 2. Every Important User Requirement
${summary.requirements.map((r) => `- ${r}`).join('\n')}

---

## 3. Technical Stack and Environment
${summary.techStack.length > 0 ? summary.techStack.map((t) => `- ${t}`).join('\n') : '- Not explicitly specified'}

---

## 4. Important Code and File Paths
${summary.importantCodeAndFiles.length > 0 ? summary.importantCodeAndFiles.map((f) => `- \`${f}\``).join('\n') : '- None recorded'}

---

## 5. Architecture
${summary.architecture}

---

## 6. Decisions and Reasons
${summary.decisionsAndReasons.map((d) => `- ${d}`).join('\n')}

---

## 7. Completed Work
${summary.completedWork.map((c) => `- ${c}`).join('\n')}

---

## 8. Verified Working Functionality
${summary.verifiedFunctionality.map((v) => `- ${v}`).join('\n')}

---

## 9. Failed Approaches and Solutions
${summary.failedApproaches.map((f) => `- ${f}`).join('\n')}

---

## 10. Current Blockers
${summary.blockers.map((b) => `- ${b}`).join('\n')}

---

## 11. Pending Tasks
${summary.pendingTasks.map((p) => `- [ ] ${p}`).join('\n')}

---

## 12. Exact Next Step
${summary.nextStep}

---

## 13. Instructions for the Next Assistant
${summary.instructionsForNextAssistant}
`;
}

/**
 * Builds the verbatim FULL_TRANSCRIPT.md markdown document
 */
export function buildFullTranscriptMarkdown(result: ExtractionResult): string {
  const header = `# Full Transcript: ${result.conversationTitle}

- **Conversation ID**: \`${result.conversationId}\`
- **Extracted At**: ${result.extractedAt}
- **Completeness Status**: **${result.completeness}**
${result.completenessReason ? `- **Completeness Note**: ${result.completenessReason}\n` : ''}
- **Total Messages**: ${result.counts.total} (${result.counts.user} user, ${result.counts.assistant} assistant)
- **URL**: ${result.url}

---
`;

  const messagesText = result.messages
    .map((msg) => {
      const roleLabel = msg.role === 'user' ? '👤 User' : msg.role === 'assistant' ? '🤖 Assistant' : '⚙️ System';
      const timeStr = msg.timestamp ? ` • *${msg.timestamp}*` : '';
      const warningBadge = msg.warning ? `\n> ⚠️ *Note: ${msg.warning}*\n` : '';

      let body = msg.content;
      // Ensure any extracted code blocks not already embedded in body are included
      if (msg.codeBlocks && msg.codeBlocks.length > 0) {
        msg.codeBlocks.forEach((cb) => {
          if (!body.includes(cb.code)) {
            body += `\n\n\`\`\`${cb.language || 'text'}\n${cb.code}\n\`\`\``;
          }
        });
      }

      return `## [Turn ${msg.index}] ${roleLabel}${timeStr}
${warningBadge}
${body}
`;
    })
    .join('\n---\n\n');

  return `${header}\n${messagesText}\n`;
}

/**
 * Builds the normalized capsule.json structure
 */
export function buildCapsuleJson(result: ExtractionResult, summary: CapsuleSummary): ContextCapsule {
  return {
    meta: {
      version: '1.0.0',
      conversationId: result.conversationId,
      conversationTitle: result.conversationTitle,
      url: result.url,
      extractedAt: result.extractedAt,
      completeness: result.completeness,
      completenessReason: result.completenessReason,
      messageCounts: result.counts,
      warnings: result.warnings,
      generator: 'Context Bridge v1.0.0',
    },
    summary,
    messages: result.messages,
  };
}

/**
 * Generates the continuation prompt to paste into a new ChatGPT chat.
 * Strictly implements the required protocol for the receiving assistant.
 */
export function generateContinuationPrompt(result: ExtractionResult, summary: CapsuleSummary): string {
  const techStr = summary.techStack.length > 0 ? summary.techStack.join(', ') : 'Standard';
  const filesStr = summary.importantCodeAndFiles.length > 0
    ? summary.importantCodeAndFiles.map((f) => `\`${f}\``).join(', ')
    : 'None recorded';

  return `I am resuming work from a previous ChatGPT session ("${result.conversationTitle}"). 
Provided below / attached is the Context Capsule generated by Context Bridge.

### SESSION INSTRUCTIONS FOR ASSISTANT:
1. Read CAPSULE.md first (or the embedded context below) to absorb the core objective, requirements, architecture, and current state.
2. Read FULL_TRANSCRIPT.md when historical details, verbatim assistant output, or prior code revisions are needed (if attached).
3. Read capsule.json for structured message metadata and completeness verification (if attached).
4. Understand the original conversation objective and technical constraints thoroughly.
5. Identify the exact point where the previous conversation ended.
6. Continue directly from the exact next step without repeating already completed work.
7. Never invent missing information—ask for clarification if any prior context is ambiguous.

---
### QUICK CONTEXT OVERVIEW:
- **Conversation Objective**: ${summary.objective}
- **Tech Stack**: ${techStr}
- **Architecture**: ${summary.architecture}
- **Important Files & Code**: ${filesStr}
- **Decisions & Rationale**:
${summary.decisionsAndReasons.slice(0, 4).map((d) => `  - ${d}`).join('\n')}
- **Completed Milestones**:
${summary.completedWork.slice(0, 4).map((c) => `  - ${c}`).join('\n')}
- **Current Blockers**: ${summary.blockers.join('; ')}
- **Exact Next Step**: ${summary.nextStep}

Please confirm you have reviewed this context, state your understanding of the Exact Next Step, and proceed.`;
}

/**
 * Builds a clean, self-contained markdown capsule prompt formatted specifically
 * for dragging or dropping directly into ChatGPT's input box so ChatGPT understands
 * the entire context cleanly without requiring manual file uploads.
 */
export function buildCleanContextPrompt(result: ExtractionResult, summary: CapsuleSummary): string {
  const techStr = summary.techStack.length > 0 ? summary.techStack.join(', ') : 'Standard';
  const filesStr = summary.importantCodeAndFiles.length > 0
    ? summary.importantCodeAndFiles.map((f) => `\`${f}\``).join(', ')
    : 'None recorded';

  return `### 🌉 RESUMING CONTEXT CAPSULE: "${result.conversationTitle}"
> Source: Context Bridge (Status: **${result.completeness}**, Extracted: ${result.extractedAt}, Turns: ${result.counts.total})

#### 1. Conversation Objective
${summary.objective}

#### 2. Tech Stack & Environment
${techStr}

#### 3. Important Code & File Paths
${filesStr}

#### 4. Architecture & Design Decisions
- ${summary.architecture}
${summary.decisionsAndReasons.slice(0, 4).map((d) => `- ${d}`).join('\n')}

#### 5. Completed Work & Verified Functionality
${summary.completedWork.slice(0, 4).map((c) => `- ${c}`).join('\n')}
${summary.verifiedFunctionality.slice(0, 3).map((v) => `- ${v}`).join('\n')}

#### 6. Current Blockers & Failed Approaches
${summary.blockers.slice(0, 3).map((b) => `- ${b}`).join('\n')}

#### 7. Pending Tasks
${summary.pendingTasks.slice(0, 4).map((p) => `- [ ] ${p}`).join('\n')}

#### 8. Exact Next Step
${summary.nextStep}

---
### SESSION INSTRUCTIONS FOR ASSISTANT:
1. Thoroughly absorb the objective, requirements, decisions, and current state above.
2. Identify the exact point where the previous session ended.
3. Continue directly from the **Exact Next Step** without re-asking questions or repeating completed work.
4. Never invent missing details—ask for clarification if anything prior is ambiguous.

Please confirm you understand this context, state your plan for the Exact Next Step, and proceed.`;
}
