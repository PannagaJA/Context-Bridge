import { SavedCapsule } from '../types';

/**
 * In-Page Context Bridge Capsule Dock for ChatGPT
 * Injects a floating draggable capsule transfer widget into https://chatgpt.com/
 */
export function initInPageCapsuleDock() {
  // Only inject on ChatGPT pages
  if (!window.location.hostname.includes('chatgpt.com') && !window.location.hostname.includes('chat.openai.com')) {
    return;
  }

  // Avoid duplicate injection
  if (document.getElementById('context-bridge-dock-host')) {
    return;
  }

  const host = document.createElement('div');
  host.id = 'context-bridge-dock-host';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });

  // Styles for the dock (isolated inside Shadow DOM)
  const style = document.createElement('style');
  style.textContent = `
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    .cb-dock-container {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 99999;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 8px;
    }

    .cb-pill-trigger {
      display: flex;
      align-items: center;
      gap: 8px;
      background: linear-gradient(135deg, #0f172a, #1e1b4b);
      color: #f8fafc;
      padding: 8px 14px;
      border-radius: 9999px;
      border: 1px solid rgba(99, 102, 241, 0.4);
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 0 15px rgba(99, 102, 241, 0.25);
      cursor: pointer;
      font-size: 12px;
      font-weight: 600;
      transition: all 0.2s ease;
      user-select: none;
    }

    .cb-pill-trigger:hover {
      transform: translateY(-2px);
      box-shadow: 0 12px 30px -5px rgba(0, 0, 0, 0.6), 0 0 20px rgba(99, 102, 241, 0.4);
      border-color: rgba(129, 140, 248, 0.6);
    }

    .cb-badge {
      background: #4f46e5;
      color: #fff;
      font-size: 10px;
      padding: 1px 6px;
      border-radius: 9999px;
    }

    .cb-panel {
      width: 340px;
      max-height: 460px;
      background: #090d16;
      border: 1px solid rgba(99, 102, 241, 0.3);
      border-radius: 16px;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.7);
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      color: #e2e8f0;
      animation: fadeIn 0.2s ease;
    }

    @keyframes fadeIn {
      from { opacity: 0; transform: scale(0.96) translateY(8px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }

    .cb-panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #1e293b;
      padding-bottom: 8px;
    }

    .cb-panel-title {
      font-size: 12px;
      font-weight: 700;
      color: #f1f5f9;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .cb-close-btn {
      background: none;
      border: none;
      color: #94a3b8;
      cursor: pointer;
      font-size: 14px;
      padding: 2px 6px;
      border-radius: 4px;
    }

    .cb-close-btn:hover {
      color: #fff;
      background: #1e293b;
    }

    .cb-capsules-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      overflow-y: auto;
      max-height: 340px;
      padding-right: 4px;
    }

    .cb-capsules-list::-webkit-scrollbar {
      width: 4px;
    }
    .cb-capsules-list::-webkit-scrollbar-thumb {
      background: #334155;
      border-radius: 4px;
    }

    .cb-capsule-card {
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 10px;
      padding: 10px;
      cursor: grab;
      transition: all 0.2s ease;
      display: flex;
      flex-direction: column;
      gap: 6px;
      user-select: none;
    }

    .cb-capsule-card:hover {
      border-color: #6366f1;
      background: #131d38;
      transform: translateY(-1px);
    }

    .cb-capsule-card:active {
      cursor: grabbing;
    }

    .cb-card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 6px;
    }

    .cb-card-title {
      font-size: 11px;
      font-weight: 600;
      color: #f8fafc;
      line-height: 1.3;
      word-break: break-word;
    }

    .cb-card-meta {
      font-size: 9px;
      color: #94a3b8;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .cb-tag-complete {
      color: #34d399;
      background: rgba(52, 211, 153, 0.12);
      padding: 1px 5px;
      border-radius: 4px;
      font-weight: 600;
    }

    .cb-drag-hint {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 4px;
      padding-top: 6px;
      border-top: 1px solid #1e293b;
    }

    .cb-drag-label {
      font-size: 9px;
      color: #818cf8;
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .cb-insert-btn {
      background: #4f46e5;
      color: #fff;
      border: none;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 600;
      padding: 3px 8px;
      cursor: pointer;
      transition: background 0.15s ease;
    }

    .cb-insert-btn:hover {
      background: #4338ca;
    }

    .cb-toast {
      position: fixed;
      bottom: 80px;
      right: 24px;
      background: #059669;
      color: #fff;
      font-size: 11px;
      font-weight: 600;
      padding: 8px 14px;
      border-radius: 8px;
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.4);
      z-index: 100000;
      animation: fadeIn 0.2s ease;
    }
  `;
  shadow.appendChild(style);

  const container = document.createElement('div');
  container.className = 'cb-dock-container';
  shadow.appendChild(container);

  let isOpen = false;
  let capsules: SavedCapsule[] = [];

  function showInPageToast(message: string) {
    const toast = document.createElement('div');
    toast.className = 'cb-toast';
    toast.textContent = message;
    shadow.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3000);
  }

  /**
   * Directly inserts capsule context prompt into ChatGPT's input box
   */
  function insertContextIntoChatGPT(promptText: string) {
    // Locate ChatGPT prompt input (div[contenteditable="true"] or textarea or #prompt-textarea)
    const promptInput =
      document.querySelector<HTMLElement>('#prompt-textarea') ||
      document.querySelector<HTMLElement>('div[contenteditable="true"]') ||
      document.querySelector<HTMLTextAreaElement>('textarea');

    if (!promptInput) {
      alert('ChatGPT prompt input not found on page. Please click into the message box.');
      return;
    }

    promptInput.focus();

    if (promptInput.getAttribute('contenteditable') === 'true' || promptInput.tagName === 'DIV') {
      // Contenteditable div
      // ChatGPT React input listens to input events
      promptInput.innerHTML = '';
      const p = document.createElement('p');
      p.innerText = promptText;
      promptInput.appendChild(p);

      // Trigger standard React input event
      promptInput.dispatchEvent(new Event('input', { bubbles: true }));
      promptInput.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (promptInput.tagName === 'TEXTAREA') {
      const textarea = promptInput as HTMLTextAreaElement;
      textarea.value = promptText;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(new Event('change', { bubbles: true }));
    }

    showInPageToast('🌉 Context Bridge: Capsule cleanly inserted into chat!');
  }

  // Setup Global Drag & Drop on page prompt container
  function setupPageDropTarget() {
    window.addEventListener('dragover', (e) => {
      const target = e.target as HTMLElement;
      if (
        target &&
        (target.closest('#prompt-textarea') ||
          target.closest('form') ||
          target.getAttribute('contenteditable') === 'true')
      ) {
        e.preventDefault();
        if (e.dataTransfer) {
          e.dataTransfer.dropEffect = 'copy';
        }
      }
    });

    window.addEventListener('drop', (e) => {
      const target = e.target as HTMLElement;
      if (
        target &&
        (target.closest('#prompt-textarea') ||
          target.closest('form') ||
          target.getAttribute('contenteditable') === 'true')
      ) {
        const text = e.dataTransfer?.getData('text/plain');
        if (text && text.includes('RESUMING CONTEXT CAPSULE')) {
          e.preventDefault();
          e.stopPropagation();
          insertContextIntoChatGPT(text);
        }
      }
    });
  }

  setupPageDropTarget();

  function render() {
    container.innerHTML = '';

    if (capsules.length === 0) {
      return; // Nothing to show if no capsules saved yet
    }

    if (!isOpen) {
      // Render Pill Trigger
      const pill = document.createElement('div');
      pill.className = 'cb-pill-trigger';
      pill.innerHTML = `
        <span>🌉 Context Bridge</span>
        <span class="cb-badge">${capsules.length}</span>
      `;
      pill.onclick = () => {
        isOpen = true;
        render();
      };
      container.appendChild(pill);
      return;
    }

    // Render Expanded Panel
    const panel = document.createElement('div');
    panel.className = 'cb-panel';

    panel.innerHTML = `
      <div class="cb-panel-header">
        <div class="cb-panel-title">
          <span>🌉 Recent Context Capsules</span>
        </div>
        <button class="cb-close-btn" id="cb-close">✕</button>
      </div>
      <div style="font-size: 10px; color: #94a3b8; line-height: 1.3;">
        Drag a capsule card into the message box, or click <strong>Drop into Chat</strong> to seamlessly resume context.
      </div>
      <div class="cb-capsules-list" id="cb-list"></div>
    `;

    const closeBtn = panel.querySelector('#cb-close') as HTMLElement;
    closeBtn.onclick = () => {
      isOpen = false;
      render();
    };

    const listContainer = panel.querySelector('#cb-list') as HTMLElement;

    capsules.forEach((capsule) => {
      const card = document.createElement('div');
      card.className = 'cb-capsule-card';
      card.setAttribute('draggable', 'true');

      // Native Drag events
      card.ondragstart = (e) => {
        if (e.dataTransfer) {
          e.dataTransfer.setData('text/plain', capsule.promptText);
          e.dataTransfer.setData('application/json', JSON.stringify(capsule));
          e.dataTransfer.effectAllowed = 'copy';
        }
        card.style.opacity = '0.5';
      };

      card.ondragend = () => {
        card.style.opacity = '1';
      };

      const dateStr = new Date(capsule.extractedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      card.innerHTML = `
        <div class="cb-card-top">
          <div class="cb-card-title">${capsule.title}</div>
          <span class="cb-tag-complete">${capsule.completeness}</span>
        </div>
        <div class="cb-card-meta">
          <span>${capsule.counts.total} turns</span>
          <span>•</span>
          <span>${dateStr}</span>
        </div>
        <div class="cb-drag-hint">
          <span class="cb-drag-label">⠿ Drag into chatbox</span>
          <button class="cb-insert-btn" id="insert-btn">⚡ Drop into Chat</button>
        </div>
      `;

      const insertBtn = card.querySelector('#insert-btn') as HTMLButtonElement;
      insertBtn.onclick = (e) => {
        e.stopPropagation();
        insertContextIntoChatGPT(capsule.promptText);
      };

      listContainer.appendChild(card);
    });

    container.appendChild(panel);
  }

  // Load capsules from chrome storage
  function refreshCapsules() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['recentCapsules'], (data) => {
        capsules = data.recentCapsules || [];
        render();
      });
    }
  }

  refreshCapsules();

  // Listen for storage updates
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.recentCapsules) {
        capsules = changes.recentCapsules.newValue || [];
        render();
      }
    });
  }
}
