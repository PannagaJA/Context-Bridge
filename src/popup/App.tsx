import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightCircle,
  CheckCircle2,
  Download,
  FileArchive,
  Layers,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { CompletenessStatus, ContentResponse, ExtractionResult } from '../types';
import { generateContinuationPrompt, synthesizeCapsule } from '../utils/capsule-generator';
import { createChatCapsuleZip, triggerDownload } from '../utils/zip-exporter';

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

  // Check active tab on popup mount
  useEffect(() => {
    checkActiveTab();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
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
            // Script might not be injected yet (e.g. if page loaded before extension installed)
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
              setExtractionResult(response.result);
              setStatusMessage(
                `Extracted ${response.result.counts.total} turns with status ${response.result.completeness}.`
              );
              showToast(`Extracted ${response.result.counts.total} messages successfully!`);

              // Cache in local storage
              if (chrome.storage && chrome.storage.local) {
                chrome.storage.local.set({ lastExtraction: response.result });
              }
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
          setLoading(false);
          setStatusMessage('Extracted 2 messages (Mock Mode).');
          showToast('Extracted 2 messages (Mock Mode)!');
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
      const statusStr = `Downloaded: ${filename} (${kb} KB)`;
      setDownloadStatus(statusStr);
      setStatusMessage(statusStr);
      showToast(`ChatCapsule.zip (${kb} KB) downloaded!`);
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

      // Copy to clipboard
      await navigator.clipboard.writeText(prompt);

      showToast('Continuation prompt copied! Opening clean ChatGPT...');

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

  const getCompletenessBadge = (status: CompletenessStatus) => {
    switch (status) {
      case 'COMPLETE':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Complete
          </span>
        );
      case 'PARTIAL':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
            <AlertTriangle className="w-3.5 h-3.5" />
            Partial
          </span>
        );
      case 'UNVERIFIED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-500/15 text-sky-400 border border-sky-500/30">
            <ShieldCheck className="w-3.5 h-3.5" />
            Unverified
          </span>
        );
    }
  };

  return (
    <div className="w-[380px] min-h-[520px] bg-slate-950 text-slate-100 flex flex-col justify-between p-4 selection:bg-cyan-500/30 select-none">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 bg-cyan-600 text-white text-xs font-medium px-3 py-1.5 rounded-full shadow-lg border border-cyan-400/30 animate-fade-in flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div>
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-3 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-md shadow-cyan-500/20">
              <Layers className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
                Context Bridge
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                  v1.0
                </span>
              </h1>
              <p className="text-[11px] text-slate-400">Single-Conversation Context Capsule</p>
            </div>
          </div>

          <button
            onClick={checkActiveTab}
            title="Refresh Tab Info"
            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Tab & Conversation Info Banner */}
        <div className="bg-slate-900/90 rounded-xl p-3 border border-slate-800 mb-3 shadow-inner">
          <div className="flex items-start justify-between gap-2 mb-1.5">
            <span className="text-[10px] font-medium tracking-wide uppercase text-slate-400">Active Chat</span>
            {extractionResult ? (
              getCompletenessBadge(extractionResult.completeness)
            ) : (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                {activeTabInfo.isChatGPT ? 'Ready' : 'Inactive Tab'}
              </span>
            )}
          </div>

          <div className="font-semibold text-xs text-slate-200 truncate" title={extractionResult?.conversationTitle || activeTabInfo.title}>
            {extractionResult?.conversationTitle || activeTabInfo.title || 'No active tab'}
          </div>

          <div className="text-[10px] text-slate-500 truncate mt-0.5">
            {extractionResult ? `ID: ${extractionResult.conversationId}` : activeTabInfo.url || 'Navigate to chatgpt.com'}
          </div>

          {/* Warning Banner if Partial or non-ChatGPT */}
          {!activeTabInfo.isChatGPT && (
            <div className="mt-2.5 p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Context Bridge works only on active ChatGPT conversation tabs.</span>
            </div>
          )}

          {extractionResult?.completeness === 'PARTIAL' && (
            <div className="mt-2.5 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div>
                <div className="font-medium">Partial Extraction Warning</div>
                <div className="text-[10px] text-amber-400/80">{extractionResult.completenessReason}</div>
              </div>
            </div>
          )}
        </div>

        {/* Message Metrics Card */}
        {extractionResult && (
          <div className="grid grid-cols-3 gap-2 mb-3">
            <div className="bg-slate-900/80 rounded-lg p-2 border border-slate-800/80 text-center">
              <div className="text-[10px] text-slate-400">Total Turns</div>
              <div className="text-base font-bold text-cyan-400">{extractionResult.counts.total}</div>
            </div>
            <div className="bg-slate-900/80 rounded-lg p-2 border border-slate-800/80 text-center">
              <div className="text-[10px] text-slate-400">User / AI</div>
              <div className="text-base font-bold text-slate-200">
                {extractionResult.counts.user} / {extractionResult.counts.assistant}
              </div>
            </div>
            <div className="bg-slate-900/80 rounded-lg p-2 border border-slate-800/80 text-center">
              <div className="text-[10px] text-slate-400">Code Blocks</div>
              <div className="text-base font-bold text-indigo-400">
                {extractionResult.messages.reduce((acc, m) => acc + m.codeBlocks.length, 0)}
              </div>
            </div>
          </div>
        )}

        {/* Capsule Download Status */}
        {downloadStatus && (
          <div className="mb-3 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] flex items-center justify-between">
            <div className="flex items-center gap-1.5 truncate">
              <FileArchive className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{downloadStatus}</span>
            </div>
            <span className="text-[10px] font-semibold text-emerald-400 shrink-0">ZIP Ready</span>
          </div>
        )}
      </div>

      {/* Primary Actions (Exactly Three Buttons) */}
      <div className="space-y-2 mt-auto pt-2 border-t border-slate-800/80">
        {/* Action 1: Extract This Chat */}
        <button
          onClick={handleExtractChat}
          disabled={loading || !activeTabInfo.isChatGPT}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl font-semibold text-xs transition-all shadow-md bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 active:scale-[0.98] text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <MessageSquare className="w-4 h-4" />
          )}
          <span>1. Extract This Chat</span>
        </button>

        {/* Action 2: Generate Capsule */}
        <button
          onClick={handleGenerateCapsule}
          disabled={loading || !extractionResult}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl font-semibold text-xs transition-all shadow-md bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 active:scale-[0.98] text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>2. Generate Capsule (ZIP)</span>
        </button>

        {/* Action 3: Continue in New Chat */}
        <button
          onClick={handleContinueInNewChat}
          disabled={loading || !extractionResult}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl font-semibold text-xs transition-all shadow-md bg-slate-800 hover:bg-slate-700 active:scale-[0.98] text-slate-100 border border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <ArrowRightCircle className="w-4 h-4 text-cyan-400" />
          <span>3. Continue in New Chat</span>
        </button>

        {/* Status Bar */}
        <div className="text-[10px] text-slate-500 text-center truncate pt-1">
          {statusMessage}
        </div>
      </div>
    </div>
  );
};
