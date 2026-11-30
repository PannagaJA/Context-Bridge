import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  History,
  Layers,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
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
  const [recentCapsules, setRecentCapsules] = useState<SavedCapsule[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>('Ready to extract active tab.');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeTransferTab, setActiveTransferTab] = useState<TransferTab>('copy');

  // Check active tab on mount
  useEffect(() => {
    checkActiveTab();
    loadRecentCapsules();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadRecentCapsules = () => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['recentCapsules'], (data) => {
        if (data.recentCapsules && Array.isArray(data.recentCapsules)) {
          setRecentCapsules(data.recentCapsules);
        }
      });
    }
  };

  const copyToClipboard = async (text: string, label: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(`${label} copied!`);
      setTimeout(() => setCopiedKey(null), 2500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Copy failed: ${msg}`);
    }
  };

  const handleDeleteCapsule = (id: string, title: string) => {
    const updated = recentCapsules.filter((c) => c.id !== id);
    setRecentCapsules(updated);
    if (chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ recentCapsules: updated });
    }
    showToast(`Deleted "${title}"`);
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
        chrome.tabs.sendMessage(tab.id, { type: 'GET_CHAT_INFO' }, (response: ContentResponse) => {
          if (chrome.runtime.lastError) {
            setStatusMessage('ChatGPT tab detected. Ready to extract.');
          } else if (response && response.type === 'CHAT_INFO') {
            setStatusMessage(
              `Connected to "${response.title || 'ChatGPT'}". ${response.messageEstimate || 0} visible turns.`
            );
          }
        });

        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(['lastExtraction', 'recentCapsules'], (data) => {
            if (data.recentCapsules) {
              setRecentCapsules(data.recentCapsules);
            }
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

  // Insert a capsule's context prompt directly into the current active ChatGPT tab
  const handleInsertIntoCurrentTab = async (promptText: string, title: string) => {
    if (!activeTabInfo.id) {
      showToast('No active tab connected.');
      return;
    }

    // 1. Always copy to clipboard immediately as immediate guarantee
    try {
      await navigator.clipboard.writeText(promptText);
    } catch {
      // ignore
    }

    // 2. Send insertion request to the active tab's content script
    chrome.tabs.sendMessage(
      activeTabInfo.id,
      { type: 'INSERT_CAPSULE_TEXT', text: promptText },
      (response: { success?: boolean } | undefined) => {
        if (chrome.runtime.lastError || !response || !response.success) {
          // If content script was detached or unmounted after extension reload, dynamically inject and retry
          if (typeof chrome !== 'undefined' && chrome.scripting && activeTabInfo.id) {
            chrome.scripting.executeScript(
              {
                target: { tabId: activeTabInfo.id },
                files: ['content.js'],
              },
              () => {
                setTimeout(() => {
                  chrome.tabs.sendMessage(
                    activeTabInfo.id!,
                    { type: 'INSERT_CAPSULE_TEXT', text: promptText },
                    (retryRes) => {
                      if (retryRes && retryRes.success) {
                        showToast(`✓ Inserted "${title}" into chatbox!`);
                        setTimeout(() => window.close(), 500);
                      } else {
                        showToast(`Context copied! Press ⌘V / Ctrl+V in chatbox.`);
                      }
                    }
                  );
                }, 150);
              }
            );
          } else {
            showToast(`Context copied! Press ⌘V / Ctrl+V in chatbox.`);
          }
        } else {
          showToast(`✓ Inserted "${title}" into chatbox!`);
          setTimeout(() => {
            window.close();
          }, 500);
        }
      }
    );
  };

  // Action 1: Extract and Auto-Generate Capsule
  const handleExtractChat = async () => {
    if (!activeTabInfo.isChatGPT) {
      showToast('Please open an active ChatGPT conversation first.');
      return;
    }

    setLoading(true);
    setStatusMessage('Harvesting turns & auto-synthesizing capsule...');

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

              if (chrome.storage && chrome.storage.local) {
                chrome.storage.local.get(['recentCapsules'], (data) => {
                  const existing: SavedCapsule[] = data.recentCapsules || [];
                  const filtered = existing.filter((c) => c.conversationId !== res.conversationId);
                  const updated = [savedItem, ...filtered].slice(0, 8);
                  chrome.storage.local.set({
                    lastExtraction: res,
                    recentCapsules: updated,
                  });
                  setRecentCapsules(updated);
                });
              }

              setStatusMessage(
                `Extracted ${res.counts.total} turns (${res.completeness}). Capsule automatically ready!`
              );
              showToast(`Extracted & Capsule Auto-Generated!`);
            } else if (response && response.type === 'EXTRACT_CHAT_ERROR') {
              setStatusMessage(`Extraction error: ${response.error}`);
              showToast(response.error);
            }
          }
        );
      } else {
        // Fallback demo for test mode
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
                content: 'Build Context Bridge extension.',
                rawText: 'Build Context Bridge extension.',
                codeBlocks: [],
              },
            ],
            counts: { total: 1, user: 1, assistant: 0, system: 0 },
            warnings: [],
          };
          setExtractionResult(mockResult);
          setLoading(false);
          showToast('Extracted & Capsule Auto-Generated (Mock)!');
        }, 500);
      }
    } catch (err) {
      setLoading(false);
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Error: ${msg}`);
      showToast(msg);
    }
  };

  // Action 2: Generate & Download Capsule ZIP
  const handleGenerateCapsule = async () => {
    if (!extractionResult) {
      showToast('Please extract the chat first.');
      return;
    }

    setLoading(true);
    setStatusMessage('Compiling ChatCapsule.zip...');

    try {
      const { blob, filename, sizeBytes } = await createChatCapsuleZip(extractionResult);
      triggerDownload(blob, filename);

      const kb = (sizeBytes / 1024).toFixed(1);
      const statusStr = `Saved to Downloads: ${filename} (${kb} KB)`;
      setStatusMessage(statusStr);
      showToast(`ChatCapsule.zip downloaded!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Download error: ${msg}`);
      showToast(msg);
    } finally {
      setLoading(false);
    }
  };

  // Action 3: Continue in New Chat
  const handleContinueInNewChat = async () => {
    if (extractionResult) {
      const summary = synthesizeCapsule(extractionResult);
      const prompt = buildCleanContextPrompt(extractionResult, summary);
      await navigator.clipboard.writeText(prompt);
      setCopiedKey('prompt');
      showToast('Context prompt copied! Opening clean ChatGPT...');
    }

    if (typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.create({ url: 'https://chatgpt.com/' });
    } else {
      window.open('https://chatgpt.com/', '_blank');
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
      showToast('Downloaded CAPSULE.md');
    } else if (fileType === 'transcript') {
      const content = buildFullTranscriptMarkdown(extractionResult);
      downloadSingleFile(content, `${safeTitle}_FULL_TRANSCRIPT.md`, 'text/markdown;charset=utf-8');
      showToast('Downloaded FULL_TRANSCRIPT.md');
    } else if (fileType === 'json') {
      const content = JSON.stringify(buildCapsuleJson(extractionResult, summary), null, 2);
      downloadSingleFile(content, `${safeTitle}_capsule.json`, 'application/json;charset=utf-8');
      showToast('Downloaded capsule.json');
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

  return (
    <div className="w-[380px] max-h-[580px] overflow-y-auto bg-slate-950 text-slate-100 flex flex-col p-3.5 selection:bg-cyan-500/30 select-none">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 bg-cyan-600 text-white text-xs font-medium px-3 py-1.5 rounded-full shadow-xl border border-cyan-400/40 animate-fade-in flex items-center gap-1.5 whitespace-nowrap">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-md shadow-cyan-500/20">
            <Layers className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
              Context Bridge
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                v1.2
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

        {!activeTabInfo.isChatGPT && (
          <div className="mt-2 p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Context Bridge works only on active ChatGPT conversation tabs.</span>
          </div>
        )}
      </div>

      {/* Primary Actions Buttons */}
      <div className="space-y-1.5 mb-2.5">
        <button
          onClick={handleExtractChat}
          disabled={loading || !activeTabInfo.isChatGPT}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl font-semibold text-xs transition-all shadow-md bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 active:scale-[0.98] text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <MessageSquare className="w-3.5 h-3.5" />
          )}
          <span>1. Extract & Generate Capsule</span>
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={handleGenerateCapsule}
            disabled={loading || !extractionResult}
            className="flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl font-semibold text-xs transition-all shadow-md bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 active:scale-[0.98] text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>2. Save ZIP</span>
          </button>

          <button
            onClick={handleContinueInNewChat}
            className="flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl font-semibold text-xs transition-all shadow-md bg-slate-800 hover:bg-slate-700 active:scale-[0.98] text-cyan-300 border border-slate-700 cursor-pointer"
          >
            <ArrowRightCircle className="w-3.5 h-3.5" />
            <span>3. New Chat</span>
          </button>
        </div>
      </div>

      {/* SECTION A: IF ACTIVE TAB HAS EXTRACTION RESULT -> SHOW TRANSFER OPTIONS */}
      {extractionResult && (
        <div className="bg-slate-900/90 rounded-xl border border-indigo-500/30 p-2.5 mb-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1">
              <Paperclip className="w-3 h-3" />
              Transfer Current Capsule
            </span>
            <span className="text-[9px] text-slate-400">
              {extractionResult.counts.total} turns captured
            </span>
          </div>

          {/* Quick Direct Insert Button for Current Tab */}
          <button
            onClick={() => {
              const summary = synthesizeCapsule(extractionResult);
              const prompt = buildCleanContextPrompt(extractionResult, summary);
              handleInsertIntoCurrentTab(prompt, extractionResult.conversationTitle);
            }}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 text-white font-semibold text-xs transition-all shadow-md cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>⚡ Insert into This Chatbox Now</span>
          </button>

          {/* Transfer Tabs */}
          <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[10px]">
            <button
              onClick={() => setActiveTransferTab('copy')}
              className={`py-1 rounded font-medium transition-colors ${
                activeTransferTab === 'copy' ? 'bg-indigo-600 text-white' : 'text-slate-400'
              }`}
            >
              Copy
            </button>
            <button
              onClick={() => setActiveTransferTab('download')}
              className={`py-1 rounded font-medium transition-colors ${
                activeTransferTab === 'download' ? 'bg-indigo-600 text-white' : 'text-slate-400'
              }`}
            >
              Files
            </button>
            <button
              onClick={() => setActiveTransferTab('newchat')}
              className={`py-1 rounded font-medium transition-colors ${
                activeTransferTab === 'newchat' ? 'bg-indigo-600 text-white' : 'text-slate-400'
              }`}
            >
              Guide
            </button>
          </div>

          {activeTransferTab === 'copy' && (
            <div className="space-y-1.5 pt-1">
              <button
                onClick={handleCopyCapsuleMarkdown}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] border border-slate-700 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <FileText className="w-3 h-3 text-cyan-400" />
                  <span>Copy CAPSULE.md</span>
                </span>
                {copiedKey === 'capsule-md' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
              </button>

              <button
                onClick={handleCopyPrompt}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] border border-slate-700 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-indigo-400" />
                  <span>Copy Continuation Prompt</span>
                </span>
                {copiedKey === 'prompt' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
              </button>

              <button
                onClick={handleCopyFullTranscript}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-[11px] border border-slate-700 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <FileText className="w-3 h-3 text-amber-400" />
                  <span>Copy Full Transcript</span>
                </span>
                {copiedKey === 'full-transcript' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
              </button>
            </div>
          )}

          {activeTransferTab === 'download' && (
            <div className="grid grid-cols-3 gap-1 pt-1">
              <button
                onClick={() => handleDownloadSingleFile('capsule')}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded border border-slate-700 text-[10px] flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" /> CAPSULE.md
              </button>
              <button
                onClick={() => handleDownloadSingleFile('transcript')}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-indigo-300 rounded border border-slate-700 text-[10px] flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" /> TRANSCRIPT
              </button>
              <button
                onClick={() => handleDownloadSingleFile('json')}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 text-[10px] flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" /> capsule.json
              </button>
            </div>
          )}

          {activeTransferTab === 'newchat' && (
            <div className="bg-slate-950 p-2 rounded-lg border border-slate-800 text-[10px] text-slate-300 space-y-1">
              <div className="font-semibold text-slate-200">How to attach in New Chat:</div>
              <div>1. Open new ChatGPT tab.</div>
              <div>2. Click the <strong>⚡ Insert into Chat</strong> bar right above ChatGPT's prompt box.</div>
              <div>3. ChatGPT immediately absorbs the full context without file uploading!</div>
            </div>
          )}
        </div>
      )}

      {/* SECTION B: RECENT EXTRACTED CAPSULES (Eliminates the empty void completely!) */}
      {recentCapsules.length > 0 && (
        <div className="bg-slate-900/70 rounded-xl border border-slate-800 p-2.5 mb-2 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <History className="w-3 h-3 text-cyan-400" />
              Recent Extracted Capsules
            </span>
            <span className="text-[9px] text-slate-500">{recentCapsules.length} ready</span>
          </div>

          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {recentCapsules.map((capsule) => (
              <div
                key={capsule.id}
                className="bg-slate-950 p-2 rounded-lg border border-slate-800 hover:border-slate-700 transition-all flex flex-col gap-1.5"
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="font-semibold text-[11px] text-slate-200 truncate flex-1" title={capsule.title}>
                    {capsule.title}
                  </div>
                  <span className="text-[9px] font-semibold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.2 rounded shrink-0">
                    {capsule.completeness}
                  </span>
                </div>

                <div className="text-[10px] text-slate-500 flex items-center justify-between">
                  <span>{capsule.counts.total} turns</span>
                  <span>{new Date(capsule.extractedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>

                {/* Instant Actions for each recent capsule */}
                <div className="flex items-center gap-1 pt-0.5">
                  <button
                    onClick={() => handleInsertIntoCurrentTab(capsule.promptText, capsule.title)}
                    className="flex-1 py-1 px-2 rounded bg-emerald-600/90 hover:bg-emerald-500 text-white text-[10px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  >
                    <Send className="w-2.5 h-2.5" />
                    <span>Insert into this Chat</span>
                  </button>

                  <button
                    onClick={() => copyToClipboard(capsule.promptText, `"${capsule.title}" prompt`, `p-${capsule.id}`)}
                    className="py-1 px-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    title="Copy Prompt"
                  >
                    {copiedKey === `p-${capsule.id}` ? <Check className="w-2.5 h-2.5 text-emerald-400" /> : <Copy className="w-2.5 h-2.5" />}
                    <span>Copy</span>
                  </button>

                  <button
                    onClick={() => handleDeleteCapsule(capsule.id, capsule.title)}
                    className="p-1 px-1.5 rounded bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 text-[10px] flex items-center justify-center transition-colors cursor-pointer"
                    title="Delete Capsule"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer Status Bar */}
      <div className="text-[10px] text-slate-500 text-center truncate pt-1 border-t border-slate-900 mt-1">
        {statusMessage}
      </div>
    </div>
  );
};
