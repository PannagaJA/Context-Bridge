export type MessageRole = 'user' | 'assistant' | 'system';

export interface CodeBlock {
  language: string;
  code: string;
}

export interface ExtractedMessage {
  id: string;
  index: number;
  role: MessageRole;
  content: string; // Markdown formatted
  rawText: string;
  codeBlocks: CodeBlock[];
  timestamp?: string;
  inaccessible?: boolean;
  warning?: string;
}

export type CompletenessStatus = 'COMPLETE' | 'PARTIAL' | 'UNVERIFIED';

export interface MessageCounts {
  total: number;
  user: number;
  assistant: number;
  system: number;
}

export interface ExtractionResult {
  conversationId: string;
  conversationTitle: string;
  url: string;
  extractedAt: string;
  completeness: CompletenessStatus;
  completenessReason?: string;
  messages: ExtractedMessage[];
  counts: MessageCounts;
  warnings: string[];
}

export interface CapsuleSummary {
  objective: string;
  requirements: string[];
  techStack: string[];
  importantCodeAndFiles: string[];
  architecture: string;
  decisionsAndReasons: string[];
  completedWork: string[];
  verifiedFunctionality: string[];
  failedApproaches: string[];
  blockers: string[];
  pendingTasks: string[];
  nextStep: string;
  instructionsForNextAssistant: string;
}

export interface ContextCapsule {
  meta: {
    version: string;
    conversationId: string;
    conversationTitle: string;
    url: string;
    extractedAt: string;
    completeness: CompletenessStatus;
    completenessReason?: string;
    messageCounts: MessageCounts;
    warnings: string[];
    generator: string;
  };
  summary: CapsuleSummary;
  messages: ExtractedMessage[];
}

export interface SavedCapsule {
  id: string;
  title: string;
  conversationId: string;
  url: string;
  extractedAt: string;
  completeness: CompletenessStatus;
  counts: MessageCounts;
  summary: CapsuleSummary;
  promptText: string;
  capsuleMd: string;
}

export type ContentMessage =
  | { type: 'PING' }
  | { type: 'EXTRACT_CHAT_REQUEST'; autoScroll?: boolean }
  | { type: 'GET_CHAT_INFO' }
  | { type: 'INSERT_CAPSULE_TEXT'; text: string };

export type ContentResponse =
  | { type: 'PONG'; isChatGPT: boolean; conversationId?: string; title?: string }
  | { type: 'CHAT_INFO'; isChatGPT: boolean; conversationId?: string; title?: string; messageEstimate?: number }
  | { type: 'EXTRACT_CHAT_SUCCESS'; result: ExtractionResult }
  | { type: 'EXTRACT_CHAT_ERROR'; error: string };
