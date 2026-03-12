// Content script to inject notifications and controls
(function () {
  'use strict';

  const hostname = window.location.hostname;
  const DEFAULT_PREFERENCES = {
    showNotifications: true,
    showFloatingButton: true,
    collectStats: true,
    debugNetworkMode: false
  };
  const UI_THEME = Object.freeze({
    fontFamily: "'Bahnschrift', 'Segoe UI Variable Display', 'Trebuchet MS', sans-serif",
    buttonEnabledBg: 'linear-gradient(135deg, #476f84 0%, #5f879a 100%)',
    buttonDisabledBg: 'linear-gradient(135deg, #141d2a 0%, #1d2a3b 100%)',
    buttonDefaultBg: 'linear-gradient(135deg, #44687b 0%, #5a8092 100%)',
    buttonEnabledText: '#edf4fa',
    buttonDisabledText: '#b4c3d0',
    buttonDefaultShadow: '0 6px 12px rgba(2, 10, 18, 0.4), 0 0 0 1px rgba(96, 121, 141, 0.2)',
    buttonHoverShadow: '0 8px 14px rgba(3, 14, 24, 0.46), 0 0 6px rgba(110, 137, 158, 0.18)',
    notificationEnabledBg: 'linear-gradient(145deg, rgba(67, 95, 114, 0.95), rgba(87, 118, 135, 0.9))',
    notificationDisabledBg: 'linear-gradient(145deg, rgba(12, 21, 32, 0.95), rgba(10, 17, 27, 0.94))',
    notificationEnabledText: '#e8f1f8',
    notificationDisabledText: '#bdcbd6',
    notificationEnabledBorder: 'rgba(132, 155, 173, 0.5)',
    notificationDisabledBorder: 'rgba(94, 115, 132, 0.42)'
  });

  let preferences = { ...DEFAULT_PREFERENCES };
  let button = null;
  let isExtensionValid = true;
  let extensionActive = true;
  let siteEnabled = false;
  let contextCheckTimer = null;
  let notificationStyleApplied = false;
  let listenersRegistered = false;

  function removeFloatingButton() {
    if (button && button.parentNode) {
      button.remove();
    }
    button = null;
  }

  function checkExtensionContext() {
    try {
      chrome.runtime.sendMessage({ action: 'ping' }, () => {
        if (chrome.runtime.lastError) {
          isExtensionValid = false;
          removeFloatingButton();
        } else {
          isExtensionValid = true;
        }
      });
    } catch (error) {
      isExtensionValid = false;
      removeFloatingButton();
    }
  }

  function safeSendMessage(message, callback) {
    if (!isExtensionValid) {
      return;
    }
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
      isExtensionValid = false;
      removeFloatingButton();
      return;
    }

    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          isExtensionValid = false;
          removeFloatingButton();
          return;
        }
        if (callback) {
          callback(response);
        }
      });
    } catch (error) {
      isExtensionValid = false;
      removeFloatingButton();
    }
  }

  function createFloatingToggle() {
    if (button) {
      return button;
    }

    const btn = document.createElement('button');
    btn.id = 'api-redirector-toggle';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Toggle API Redirector for this site');
    btn.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      width: 56px;
      height: 56px;
      border-radius: 50%;
      border: 1px solid rgba(124, 246, 255, 0.65);
      outline: none;
      background: ${UI_THEME.buttonDefaultBg};
      box-shadow: ${UI_THEME.buttonDefaultShadow};
      cursor: pointer;
      z-index: 999999;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 24px;
      transition: all 0.3s ease;
      user-select: none;
      color: ${UI_THEME.buttonEnabledText};
      font-family: ${UI_THEME.fontFamily};
    `;
    btn.innerHTML = '<span style="pointer-events:none;">ON</span>';
    btn.title = 'Toggle API Redirector';

    btn.addEventListener('mouseenter', () => {
      btn.style.transform = 'scale(1.08)';
      btn.style.boxShadow = UI_THEME.buttonHoverShadow;
    });

    btn.addEventListener('mouseleave', () => {
      btn.style.transform = 'scale(1)';
      btn.style.boxShadow = UI_THEME.buttonDefaultShadow;
    });

    btn.addEventListener('click', () => {
      safeSendMessage({ action: 'toggleSite', hostname }, (response) => {
        if (!response || !response.success) {
          return;
        }
        if (response.preferences) {
          preferences = { ...preferences, ...response.preferences };
        }
        extensionActive = response.extensionEnabled !== false;
        siteEnabled = !!response.enabled;
        updateButtonState(btn, siteEnabled);
        applyFloatingButtonState();
        showNotification(siteEnabled);
      });
    });

    document.body.appendChild(btn);
    button = btn;
    return button;
  }

  function updateButtonState(btn, enabled) {
    if (!btn) {
      return;
    }

    if (enabled) {
      btn.style.background = UI_THEME.buttonEnabledBg;
      btn.style.color = UI_THEME.buttonEnabledText;
      btn.innerHTML = '<span style="pointer-events:none; font-size:14px; font-weight:700; letter-spacing:0.04em;">ON</span>';
      btn.title = 'API Redirector: ON (Click to disable)';
    } else {
      btn.style.background = UI_THEME.buttonDisabledBg;
      btn.style.color = UI_THEME.buttonDisabledText;
      btn.innerHTML = '<span style="pointer-events:none; font-size:14px; font-weight:700; letter-spacing:0.04em;">OFF</span>';
      btn.title = 'API Redirector: OFF (Click to enable)';
    }
  }

  function ensureNotificationStyles() {
    if (notificationStyleApplied) {
      return;
    }
    const style = document.createElement('style');
    style.id = 'api-redirector-notification-style';
    style.textContent = `
      @keyframes apiRedirectorSlideIn {
        from {
          opacity: 0;
          transform: translateX(100px);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }
    `;
    document.head.appendChild(style);
    notificationStyleApplied = true;
  }

  function showNotification(enabled) {
    if (preferences.showNotifications === false) {
      return;
    }

    ensureNotificationStyles();

    const notification = document.createElement('div');
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: ${enabled
        ? UI_THEME.notificationEnabledBg
        : UI_THEME.notificationDisabledBg};
      color: ${enabled ? UI_THEME.notificationEnabledText : UI_THEME.notificationDisabledText};
      padding: 16px 24px;
      border-radius: 12px;
      box-shadow: 0 16px 32px rgba(1, 18, 44, 0.58);
      border: 1px solid ${enabled ? UI_THEME.notificationEnabledBorder : UI_THEME.notificationDisabledBorder};
      z-index: 1000000;
      font-family: ${UI_THEME.fontFamily};
      font-size: 14px;
      font-weight: 600;
      animation: apiRedirectorSlideIn 0.3s ease;
    `;

    notification.innerHTML = `
      <div style="display: flex; align-items: center; gap: 12px;">
        <span style="font-size: 14px; font-weight: 600;">${enabled ? 'ON' : 'OFF'}</span>
        <div>
          <div>API Redirector ${enabled ? 'ENABLED' : 'DISABLED'}</div>
          <div style="font-size: 11px; opacity: 0.9; margin-top: 2px;">for ${hostname}</div>
        </div>
      </div>
    `;

    document.body.appendChild(notification);

    setTimeout(() => {
      notification.style.animation = 'apiRedirectorSlideIn 0.3s ease reverse';
      setTimeout(() => {
        if (notification.parentNode) {
          notification.remove();
        }
      }, 300);
    }, 3000);
  }

  function applyFloatingButtonState() {
    if (!extensionActive || preferences.showFloatingButton === false) {
      removeFloatingButton();
      return;
    }

    const btn = createFloatingToggle();
    updateButtonState(btn, siteEnabled);
  }

  function refreshSiteStatus() {
    safeSendMessage({ action: 'getSiteStatus', hostname }, (response) => {
      if (response) {
        siteEnabled = !!response.enabled;
        extensionActive = response.extensionEnabled !== false;
        preferences = {
          ...DEFAULT_PREFERENCES,
          ...(response.preferences || {})
        };
      }
      applyFloatingButtonState();
    });
  }

  function handleSettingsUpdate(newPreferences) {
    preferences = { ...preferences, ...newPreferences };
    applyFloatingButtonState();
  }

  function registerRuntimeListeners() {
    if (listenersRegistered) {
      return;
    }
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) {
      return;
    }

    chrome.runtime.onMessage.addListener((message) => {
      if (!message || !message.action) {
        return;
      }

      if (message.action === 'settingsUpdated' && message.preferences) {
        handleSettingsUpdate(message.preferences);
      }

      if (message.action === 'extensionStateUpdated') {
        extensionActive = !!message.enabled;
        if (extensionActive) {
          refreshSiteStatus();
        } else {
          applyFloatingButtonState();
        }
      }

      if (message.action === 'siteStatusUpdated' && message.hostname === hostname) {
        siteEnabled = !!message.enabled;
        if (message.preferences) {
          handleSettingsUpdate(message.preferences);
        } else {
          applyFloatingButtonState();
        }
        if (button) {
          updateButtonState(button, siteEnabled);
        }
      }
    });

    listenersRegistered = true;
  }

  function initializeProxyBridge() {
    if (window.__apiRedirectorProxyBridgeInitialized) {
      return;
    }
    window.__apiRedirectorProxyBridgeInitialized = true;
    const CHANNEL = 'api-redirector-proxy';

    window.addEventListener('message', (event) => {
      if (event.source !== window) {
        return;
      }
      const data = event.data;
      if (!data || data.channel !== CHANNEL || data.kind !== 'request') {
        return;
      }

      if (!extensionActive || !siteEnabled) {
        window.postMessage(
          {
            channel: CHANNEL,
            kind: 'response',
            requestId: data.requestId,
            response: { success: false, error: 'Proxy bridge is disabled for this site.' }
          },
          '*'
        );
        return;
      }

      if (!isExtensionContextAvailable()) {
        window.postMessage(
          {
            channel: CHANNEL,
            kind: 'response',
            requestId: data.requestId,
            response: { success: false, error: 'Extension context unavailable.' }
          },
          '*'
        );
        return;
      }

      try {
        chrome.runtime.sendMessage(
          { action: 'proxyHttpRequest', payload: data.payload },
          (response) => {
            if (chrome.runtime.lastError) {
              window.postMessage(
                {
                  channel: CHANNEL,
                  kind: 'response',
                  requestId: data.requestId,
                  response: { success: false, error: chrome.runtime.lastError.message }
                },
                '*'
              );
              return;
            }
            window.postMessage(
              { channel: CHANNEL, kind: 'response', requestId: data.requestId, response },
              '*'
            );
          }
        );
      } catch (error) {
        window.postMessage(
          {
            channel: CHANNEL,
            kind: 'response',
            requestId: data.requestId,
            response: { success: false, error: error.message || 'Proxy request failed.' }
          },
          '*'
        );
      }
    });
  }

  function isExtensionContextAvailable() {
    return typeof chrome !== 'undefined' &&
      chrome.runtime &&
      typeof chrome.runtime.sendMessage === 'function';
  }

  function init() {
    if (!document.body) {
      setTimeout(init, 100);
      return;
    }

    checkExtensionContext();
    if (!isExtensionValid) {
      return;
    }

    registerRuntimeListeners();
    initializeProxyBridge();
    refreshSiteStatus();

    if (!contextCheckTimer) {
      contextCheckTimer = setInterval(checkExtensionContext, 5000);
    }
  }

  window.addEventListener('beforeunload', removeFloatingButton);

  if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})();
