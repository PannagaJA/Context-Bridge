/**
 * Context Bridge - Background Service Worker (Manifest V3)
 * Strict Privacy: Operates strictly within active tab scope, no telemetry, no tracking.
 */

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('[Context Bridge] Installed successfully.');
  }
});

// Listener for background actions if requested by popup
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'OPEN_NEW_CHAT') {
    chrome.tabs.create({ url: 'https://chatgpt.com/' }, (tab) => {
      sendResponse({ success: true, tabId: tab.id });
    });
    return true;
  }
});
