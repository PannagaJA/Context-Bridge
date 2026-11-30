import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCode,
  FileText,
  Info,
  Layers,
  MessageSquare,
  Paperclip,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { CompletenessStatus, ContentResponse, ExtractionResult, SavedCapsule } from '../types';
import {
  buildCapsuleJson,
  buildCapsuleMarkdown,
  buildCleanContextPrompt,
  buildFullTranscriptMarkdown,
  generateContinuationPrompt,
  synthesizeCapsule,
} from '../utils/capsule-generator';
import {
  createChatCapsuleZip,
  downloadSingleFile,
  triggerDownload,
} from '../utils/zip-exporter';

type TransferTab = 'copy' | 'download' | 'newchat';

export const App: React.FC = () => {
  const [loading, setLoading] = useState<boolean>(false);
  const [activeTabInfo, setActiveTabInfo] = useState<{
    id?: number;
    url?: string;
    title?: string;
    isChatGPT: boolean;
  }>({ isChatGPT: false });

  const [extractionResult, setExtractionResult] = useState<ExtractionResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('Ready to extract active tab.');
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeTransferTab, setActiveTransferTab] = useState<TransferTab>('copy');

  // Check active tab on popup mount
  useEffect(() => {
    checkActiveTab();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  const copyToClipboard = async (text: string, label: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(`${label} copied to clipboard!`);
      setTimeout(() => setCopiedKey(null), 2500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Copy failed: ${msg}`);
    }
  };

  const checkActiveTab = async () => {
    if (typeof chrome === 'undefined' || !chrome.tabs) {
      // Mock for dev / non-extension test mode
      setActiveTabInfo({
        isChatGPT: true,
        title: 'Context Bridge Dev Session',
        url: 'https://chatgpt.com/c/mock-dev-id',
      });
      return;
    }

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.url) {
        setActiveTabInfo({ isChatGPT: false, title: 'No active tab' });
        return;
      }

      const isChatGPT = tab.url.includes('chatgpt.com') || tab.url.includes('chat.openai.com');
      setActiveTabInfo({
        id: tab.id,
        url: tab.url,
        title: tab.title || 'ChatGPT Tab',
        isChatGPT,
      });

      if (isChatGPT && tab.id) {
        // Try pinging content script
        chrome.tabs.sendMessage(tab.id, { type: 'GET_CHAT_INFO' }, (response: ContentResponse) => {
          if (chrome.runtime.lastError) {
            setStatusMessage('ChatGPT tab detected. Ready to extract.');
          } else if (response && response.type === 'CHAT_INFO') {
            setStatusMessage(
              `Connected to "${response.title || 'ChatGPT'}". Estimated ${response.messageEstimate || 0} visible turns.`
            );
          }
        });

        // Load cached extraction from chrome.storage if available
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(['lastExtraction'], (data) => {
            if (data.lastExtraction && data.lastExtraction.url === tab.url) {
              setExtractionResult(data.lastExtraction);
              setStatusMessage('Restored previous extraction for this chat.');
            }
          });
        }
      } else {
        setStatusMessage('Please switch to a ChatGPT tab to use Context Bridge.');
      }
    } catch (e) {
      console.error(e);
      setStatusMessage('Error querying active browser tab.');
    }
  };

  // 1. Primary Action: Extract This Chat
  const handleExtractChat = async () => {
    if (!activeTabInfo.isChatGPT) {
      showToast('Please open an active ChatGPT conversation first.');
      return;
    }

    setLoading(true);
    setStatusMessage('Scanning DOM and harvesting virtualized turns...');

    try {
      if (typeof chrome !== 'undefined' && chrome.tabs && activeTabInfo.id) {
        chrome.tabs.sendMessage(
          activeTabInfo.id,
          { type: 'EXTRACT_CHAT_REQUEST', autoScroll: true },
          (response: ContentResponse) => {
            setLoading(false);
            if (chrome.runtime.lastError) {
              setStatusMessage(`Content script error: ${chrome.runtime.lastError.message}`);
              showToast('Failed to reach ChatGPT page. Please reload the tab.');
              return;
            }

            if (response && response.type === 'EXTRACT_CHAT_SUCCESS') {
              const res = response.result;
              setExtractionResult(res);

              // Automatically synthesize capsule and clean context prompt
              const sum = synthesizeCapsule(res);
              const capMd = buildCapsuleMarkdown(res, sum);
              const pText = buildCleanContextPrompt(res, sum);

              const savedItem: SavedCapsule = {
                id: `capsule-${Date.now()}`,
                title: res.conversationTitle,
                conversationId: res.conversationId,
                url: res.url,
                extractedAt: res.extractedAt,
                completeness: res.completeness,
                counts: res.counts,
                summary: sum,
                promptText: pText,
                capsuleMd: capMd,
              };

              // Persist into chrome.storage.local (recentCapsules)
              if (chrome.storage && chrome.storage.local) {
                chrome.storage.local.get(['recentCapsules'], (data) => {
                  const existing: SavedCapsule[] = data.recentCapsules || [];
                  const filtered = existing.filter((c) => c.conversationId !== res.conversationId);
                  const updated = [savedItem, ...filtered].slice(0, 8);
                  chrome.storage.local.set({
                    lastExtraction: res,
                    recentCapsules: updated,
                  });
                });
              }

              setStatusMessage(
                `Extracted ${res.counts.total} turns (${res.completeness}). Capsule auto-generated!`
              );
              showToast(`Extracted & Capsule Auto-Generated!`);
            } else if (response && response.type === 'EXTRACT_CHAT_ERROR') {
              setStatusMessage(`Extraction error: ${response.error}`);
              showToast(response.error);
            }
          }
        );
      } else {
        // Fallback demo for standalone testing
        setTimeout(() => {
          const mockResult: ExtractionResult = {
            conversationId: 'demo-c-12345',
            conversationTitle: 'Context Bridge Extension Design',
            url: 'https://chatgpt.com/c/demo-c-12345',
            extractedAt: new Date().toISOString(),
            completeness: 'COMPLETE',
            messages: [
              {
                id: 'turn-0-user',
                index: 0,
                role: 'user',
                content: 'Build a Chrome extension called Context Bridge for single ChatGPT tab extraction.',
                rawText: 'Build a Chrome extension called Context Bridge for single ChatGPT tab extraction.',
                codeBlocks: [],
              },
              {
                id: 'turn-1-assistant',
                index: 1,
                role: 'assistant',
                content: 'Here is the plan for Context Bridge using React, TypeScript, and Manifest V3...',
                rawText: 'Here is the plan for Context Bridge using React, TypeScript, and Manifest V3...',
                codeBlocks: [{ language: 'typescript', code: 'export const run = () => {};' }],
              },
            ],
            counts: { total: 2, user: 1, assistant: 1, system: 0 },
            warnings: [],
          };
          setExtractionResult(mockResult);
          const sum = synthesizeCapsule(mockResult);
          const capMd = buildCapsuleMarkdown(mockResult, sum);
          const pText = buildCleanContextPrompt(mockResult, sum);
          if (chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({
              lastExtraction: mockResult,
              recentCapsules: [
                {
                  id: 'demo-capsule',
                  title: mockResult.conversationTitle,
                  conversationId: mockResult.conversationId,
                  url: mockResult.url,
                  extractedAt: mockResult.extractedAt,
                  completeness: mockResult.completeness,
                  counts: mockResult.counts,
                  summary: sum,
                  promptText: pText,
                  capsuleMd: capMd,
                },
              ],
            });
          }
          setLoading(false);
          setStatusMessage('Extracted 2 messages & Auto-generated Capsule (Mock Mode).');
          showToast('Extracted & Capsule Auto-Generated (Mock Mode)!');
        }, 600);
      }
    } catch (err) {
      setLoading(false);
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Error: ${msg}`);
      showToast(msg);
    }
  };

  // 2. Primary Action: Generate Capsule
  const handleGenerateCapsule = async () => {
    if (!extractionResult) {
      showToast('Please extract the chat first.');
      return;
    }

    setLoading(true);
    setStatusMessage('Compiling CAPSULE.md, FULL_TRANSCRIPT.md, and capsule.json...');

    try {
      const { blob, filename, sizeBytes } = await createChatCapsuleZip(extractionResult);
      triggerDownload(blob, filename);

      const kb = (sizeBytes / 1024).toFixed(1);
      const statusStr = `Saved to Downloads: ${filename} (${kb} KB)`;
      setDownloadStatus(statusStr);
      setStatusMessage(statusStr);
      showToast(`Capsule saved to your Downloads folder!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Failed to generate capsule: ${msg}`);
      showToast(msg);
    } finally {
      setLoading(false);
    }
  };

  // 3. Primary Action: Continue in New Chat
  const handleContinueInNewChat = async () => {
    if (!extractionResult) {
      showToast('Please extract the chat first to generate continuation context.');
      return;
    }

    try {
      const summary = synthesizeCapsule(extractionResult);
      const prompt = generateContinuationPrompt(extractionResult, summary);

      // Copy continuation prompt to clipboard
      await navigator.clipboard.writeText(prompt);
      setCopiedKey('prompt');

      showToast('Prompt copied! Opening clean ChatGPT...');

      // Open new tab
      if (typeof chrome !== 'undefined' && chrome.tabs) {
        chrome.tabs.create({ url: 'https://chatgpt.com/' });
      } else {
        window.open('https://chatgpt.com/', '_blank');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Clipboard error: ${msg}`);
    }
  };

  // Helpers for Option A: Copy
  const handleCopyCapsuleMarkdown = () => {
    if (!extractionResult) return;
    const summary = synthesizeCapsule(extractionResult);
    const md = buildCapsuleMarkdown(extractionResult, summary);
    copyToClipboard(md, 'CAPSULE.md', 'capsule-md');
  };

  const handleCopyPrompt = () => {
    if (!extractionResult) return;
    const summary = synthesizeCapsule(extractionResult);
    const prompt = generateContinuationPrompt(extractionResult, summary);
    copyToClipboard(prompt, 'Continuation Prompt', 'prompt');
  };

  const handleCopyFullTranscript = () => {
    if (!extractionResult) return;
    const transcript = buildFullTranscriptMarkdown(extractionResult);
    copyToClipboard(transcript, 'FULL_TRANSCRIPT.md', 'full-transcript');
  };

  // Helpers for Option B: Individual file downloads
  const handleDownloadSingleFile = (fileType: 'capsule' | 'transcript' | 'json') => {
    if (!extractionResult) return;
    const safeTitle = extractionResult.conversationTitle.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30);
    const summary = synthesizeCapsule(extractionResult);

    if (fileType === 'capsule') {
      const content = buildCapsuleMarkdown(extractionResult, summary);
      downloadSingleFile(content, `${safeTitle}_CAPSULE.md`, 'text/markdown;charset=utf-8');
      showToast('Downloaded CAPSULE.md to Downloads folder');
    } else if (fileType === 'transcript') {
      const content = buildFullTranscriptMarkdown(extractionResult);
      downloadSingleFile(content, `${safeTitle}_FULL_TRANSCRIPT.md`, 'text/markdown;charset=utf-8');
      showToast('Downloaded FULL_TRANSCRIPT.md to Downloads folder');
    } else if (fileType === 'json') {
      const content = JSON.stringify(buildCapsuleJson(extractionResult, summary), null, 2);
      downloadSingleFile(content, `${safeTitle}_capsule.json`, 'application/json;charset=utf-8');
      showToast('Downloaded capsule.json to Downloads folder');
    }
  };

  const getCompletenessBadge = (status: CompletenessStatus) => {
    switch (status) {
      case 'COMPLETE':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 className="w-3 h-3" />
            Complete
          </span>
        );
      case 'PARTIAL':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
            <AlertTriangle className="w-3 h-3" />
            Partial
          </span>
        );
      case 'UNVERIFIED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-400 border border-sky-500/30">
            <ShieldCheck className="w-3 h-3" />
            Unverified
          </span>
        );
    }
  };

  // Calculate transcript length warning
  const fullTranscriptLength = extractionResult
    ? extractionResult.messages.reduce((acc, m) => acc + m.content.length, 0)
    : 0;
  const isLargeTranscript = fullTranscriptLength > 16000;

  return (
    <div className="w-[380px] max-h-[580px] overflow-y-auto bg-slate-950 text-slate-100 flex flex-col justify-between p-3.5 selection:bg-cyan-500/30 select-none">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 bg-cyan-600 text-white text-xs font-medium px-3 py-1.5 rounded-full shadow-xl border border-cyan-400/40 animate-fade-in flex items-center gap-1.5 whitespace-nowrap">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Content Area */}
      <div>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 mb-2.5">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-md shadow-cyan-500/20">
              <Layers className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
                Context Bridge
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                  v1.1
                </span>
              </h1>
              <p className="text-[10px] text-slate-400">Single-Conversation Context Capsule</p>
            </div>
          </div>

          <button
            onClick={checkActiveTab}
            title="Refresh Tab Info"
            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Tab & Conversation Info Banner */}
        <div className="bg-slate-900/90 rounded-xl p-2.5 border border-slate-800 mb-2.5 shadow-inner">
          <div className="flex items-start justify-between gap-2 mb-1">
            <span className="text-[10px] font-medium tracking-wide uppercase text-slate-400">Active Chat</span>
            {extractionResult ? (
              getCompletenessBadge(extractionResult.completeness)
            ) : (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                {activeTabInfo.isChatGPT ? 'Ready' : 'Inactive Tab'}
              </span>
            )}
          </div>

          <div
            className="font-semibold text-xs text-slate-200 truncate"
            title={extractionResult?.conversationTitle || activeTabInfo.title}
          >
            {extractionResult?.conversationTitle || activeTabInfo.title || 'No active tab'}
          </div>

          <div className="text-[10px] text-slate-500 truncate mt-0.5">
            {extractionResult
              ? `ID: ${extractionResult.conversationId}`
              : activeTabInfo.url || 'Navigate to chatgpt.com'}
          </div>

          {/* Warning Banner if Partial or non-ChatGPT */}
          {!activeTabInfo.isChatGPT && (
            <div className="mt-2 p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Context Bridge works only on active ChatGPT conversation tabs.</span>
            </div>
          )}

          {extractionResult?.completeness === 'PARTIAL' && (
            <div className="mt-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-[10px]">Partial Extraction Warning</div>
                <div className="text-[10px] text-amber-400/80">{extractionResult.completenessReason}</div>
              </div>
            </div>
          )}
        </div>

        {/* Message Metrics Card */}
        {extractionResult && (
          <div className="grid grid-cols-3 gap-1.5 mb-2.5">
            <div className="bg-slate-900/80 rounded-lg p-1.5 border border-slate-800/80 text-center">
              <div className="text-[9px] text-slate-400">Total Turns</div>
              <div className="text-sm font-bold text-cyan-400">{extractionResult.counts.total}</div>
            </div>
            <div className="bg-slate-900/80 rounded-lg p-1.5 border border-slate-800/80 text-center">
              <div className="text-[9px] text-slate-400">User / AI</div>
              <div className="text-sm font-bold text-slate-200">
                {extractionResult.counts.user} / {extractionResult.counts.assistant}
              </div>
            </div>
            <div className="bg-slate-900/80 rounded-lg p-1.5 border border-slate-800/80 text-center">
              <div className="text-[9px] text-slate-400">Code Blocks</div>
              <div className="text-sm font-bold text-indigo-400">
                {extractionResult.messages.reduce((acc, m) => acc + m.codeBlocks.length, 0)}
              </div>
            </div>
          </div>
        )}

        {/* Primary Action 1 & 2 Workflow Buttons */}
        <div className="space-y-1.5 mb-2.5">
          {/* Action 1: Extract This Chat & Auto-Generate Capsule */}
          <button
            onClick={handleExtractChat}
            disabled={loading || !activeTabInfo.isChatGPT}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl font-semibold text-xs transition-all shadow-md bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 active:scale-[0.98] text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <MessageSquare className="w-3.5 h-3.5" />
            )}
            <span>1. Extract & Generate Capsule</span>
          </button>

          {/* Action 2: Generate Capsule */}
          <button
            onClick={handleGenerateCapsule}
            disabled={loading || !extractionResult}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl font-semibold text-xs transition-all shadow-md bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 active:scale-[0.98] text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>2. Generate Capsule (ZIP)</span>
          </button>
        </div>

        {/* Where Extracted Capsule is Saving Callout */}
        {downloadStatus && (
          <div className="mb-2.5 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px]">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-400 mb-0.5">
              <FileArchive className="w-3.5 h-3.5 shrink-0" />
              <span>Where is the capsule saved?</span>
            </div>
            <div className="text-[10px] text-slate-300">
              Downloaded to your computer's default <strong className="text-white">Downloads</strong> folder as{' '}
              <span className="text-emerald-400 font-mono">ChatCapsule.zip</span>.
            </div>
          </div>
        )}

        {/* DEDICATED MANUAL CAPSULE TRANSFER PANEL */}
        {extractionResult && (
          <div className="mt-2 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1">
                <Paperclip className="w-3 h-3" />
                Manual Capsule Transfer
              </span>
              <span className="text-[9px] text-slate-500">Pick transfer method</span>
            </div>

            {/* Transfer Tab Selectors */}
            <div className="grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800 mb-2.5">
              <button
                onClick={() => setActiveTransferTab('copy')}
                className={`text-[10px] font-medium py-1 px-1.5 rounded-md transition-all cursor-pointer ${
                  activeTransferTab === 'copy'
                    ? 'bg-cyan-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                Copy Capsule
              </button>
              <button
                onClick={() => setActiveTransferTab('download')}
                className={`text-[10px] font-medium py-1 px-1.5 rounded-md transition-all cursor-pointer ${
                  activeTransferTab === 'download'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                Download Files
              </button>
              <button
                onClick={() => setActiveTransferTab('newchat')}
                className={`text-[10px] font-medium py-1 px-1.5 rounded-md transition-all cursor-pointer ${
                  activeTransferTab === 'newchat'
                    ? 'bg-slate-700 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                Open New Chat
              </button>
            </div>

            {/* TAB CONTENT: OPTION A - COPY CAPSULE */}
            {activeTransferTab === 'copy' && (
              <div className="space-y-1.5 bg-slate-900/60 p-2 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 mb-1 flex items-center justify-between">
                  <span>Copy components to clipboard:</span>
                  {fullTranscriptLength > 0 && (
                    <span className="text-[9px] text-slate-500 font-mono">
                      ~{(fullTranscriptLength / 1024).toFixed(1)} KB
                    </span>
                  )}
                </div>

                {/* Copy Option 1: Copy CAPSULE.md */}
                <button
                  onClick={handleCopyCapsuleMarkdown}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Copy CAPSULE.md (Summary)</span>
                  </span>
                  {copiedKey === 'capsule-md' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                {/* Copy Option 2: Copy Continuation Prompt */}
                <button
                  onClick={handleCopyPrompt}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Copy Continuation Prompt</span>
                  </span>
                  {copiedKey === 'prompt' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                {/* Copy Option 3: Copy Full Transcript (Explicit Request) */}
                <button
                  onClick={handleCopyFullTranscript}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700/80 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <FileCode className="w-3.5 h-3.5 text-amber-400" />
                    <span>Copy Full Transcript</span>
                  </span>
                  {copiedKey === 'full-transcript' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                {/* Warning when content is too large for single message */}
                {isLargeTranscript && (
                  <div className="p-1.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[9px] flex items-start gap-1 mt-1">
                    <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                    <span>
                      Large transcript ({fullTranscriptLength.toLocaleString()} chars). Pasting directly may exceed ChatGPT message limits. Attach the downloaded files instead.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: OPTION B - DOWNLOAD AND MANUALLY ATTACH */}
            {activeTransferTab === 'download' && (
              <div className="space-y-2 bg-slate-900/60 p-2.5 rounded-xl border border-slate-800 text-[11px]">
                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">Download individual files or archive:</span>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={() => handleDownloadSingleFile('capsule')}
                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded border border-slate-700 text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      CAPSULE.md
                    </button>
                    <button
                      onClick={() => handleDownloadSingleFile('transcript')}
                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-indigo-300 rounded border border-slate-700 text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      TRANSCRIPT
                    </button>
                    <button
                      onClick={() => handleDownloadSingleFile('json')}
                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      capsule.json
                    </button>
                  </div>
                </div>

                {/* Clear Attachment Instructions */}
                <div className="bg-slate-950/80 p-2 rounded-lg border border-slate-800 text-[10px] space-y-1">
                  <div className="font-semibold text-slate-200 flex items-center gap-1">
                    <Info className="w-3 h-3 text-cyan-400" />
                    <span>How to attach in New Chat:</span>
                  </div>
                  <ol className="list-decimal list-inside text-slate-400 space-y-0.5">
                    <li>Open a new ChatGPT conversation.</li>
                    <li>Click the 📎 (Paperclip) button in ChatGPT prompt input.</li>
                    <li>
                      Attach <strong className="text-slate-200">CAPSULE.md</strong> and{' '}
                      <strong className="text-slate-200">FULL_TRANSCRIPT.md</strong>.
                    </li>
                    <li>Paste the ready-to-copy continuation prompt below.</li>
                  </ol>
                  <div className="text-[9px] text-amber-400/90 pt-0.5">
                    *Note: Do not attach the raw .ZIP archive directly unless using Advanced Analysis. Attaching .md files directly is recognized natively by ChatGPT.
                  </div>
                </div>

                {/* Ready-to-copy prompt button */}
                <button
                  onClick={handleCopyPrompt}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 text-xs font-semibold border border-indigo-500/30 transition-colors cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Ready Continuation Prompt</span>
                </button>
              </div>
            )}

            {/* TAB CONTENT: OPTION C - OPEN NEW CHAT */}
            {activeTransferTab === 'newchat' && (
              <div className="space-y-2 bg-slate-900/60 p-2.5 rounded-xl border border-slate-800 text-[11px]">
                <div className="text-[10px] text-slate-300">
                  Launches a fresh ChatGPT tab in your browser and automatically copies the continuation prompt with instructions for the assistant.
                </div>

                <button
                  onClick={handleContinueInNewChat}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl font-semibold text-xs transition-all shadow-md bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Launch New Chat & Copy Prompt</span>
                </button>

                <div className="p-2 rounded-lg bg-slate-950/80 border border-slate-800 text-[10px] text-slate-400 space-y-1">
                  <div className="font-medium text-slate-200">Next steps in new chat:</div>
                  <div>1. Press <kbd className="px-1 py-0.5 rounded bg-slate-800 text-slate-300">Cmd+V</kbd> / <kbd className="px-1 py-0.5 rounded bg-slate-800 text-slate-300">Ctrl+V</kbd> to paste the continuation prompt.</div>
                  <div>2. Attach your downloaded <span className="text-cyan-400 font-mono">CAPSULE.md</span> file.</div>
                  <div>3. Send the message to seamlessly pick up where you left off!</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Status Bar */}
      <div className="text-[10px] text-slate-500 text-center truncate pt-2 mt-2 border-t border-slate-900">
        {statusMessage}
      </div>
    </div>
  );
};
