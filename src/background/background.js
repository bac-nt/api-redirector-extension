// Store redirect rules and enabled sites configuration
let redirectRules = [];
let enabledSites = {};
let requestStats = { total: 0, success: 0, failed: 0 };
let extensionEnabled = false;
let recentRedirects = [];
// Detailed request storage for DevTools
let detailedRequests = [];
const MAX_DETAILED_REQUESTS = 100;
const DEFAULT_PREFERENCES = {
  showNotifications: true,
  showFloatingButton: true,
  collectStats: true,
  debugNetworkMode: false
};
let userPreferences = { ...DEFAULT_PREFERENCES };
const MAX_RECENT_REDIRECTS = 50;
const pendingRedirectRequests = new Map();
const WEB_REQUEST_FILTER = { urls: ['<all_urls>'] };


function normalizeStats(stats = {}) {
  return {
    total: Number(stats.total) || 0,
    success: Number(stats.success) || 0,
    failed: Number(stats.failed) || 0
  };
}

function shouldCollectStats() {
  return userPreferences.collectStats !== false;
}

function pushRecentRedirect(entry) {
  recentRedirects.unshift(entry);
  if (recentRedirects.length > MAX_RECENT_REDIRECTS) {
    const removed = recentRedirects.splice(MAX_RECENT_REDIRECTS);
    removed.forEach((item) => {
      if (item && item.requestId && item.status !== 'pending') {
        pendingRedirectRequests.delete(item.requestId);
      }
    });
  }
}

function finalizeTrackedRequest(requestId, status, updater) {
  if (!requestId) {
    return null;
  }

  const entry = pendingRedirectRequests.get(requestId);
  if (!entry) {
    return null;
  }

  entry.status = status;
  if (typeof updater === 'function') {
    updater(entry);
  } else if (updater && typeof updater === 'object') {
    Object.assign(entry, updater);
  }

  entry.completedAt = entry.completedAt || Date.now();
  pendingRedirectRequests.delete(requestId);

  if (Object.prototype.hasOwnProperty.call(requestStats, status)) {
    requestStats[status]++;
  }

  // Update detailed request entry
  const detailedIndex = detailedRequests.findIndex(req => req.requestId === requestId);
  if (detailedIndex !== -1) {
    Object.assign(detailedRequests[detailedIndex], entry);
  }

  persistTrackingState();
  return entry;
}

function trackProxyRequestStart(tracking = {}) {
  if (!tracking.requestId || !shouldCollectStats() || !extensionEnabled) {
    return;
  }
  const entry = {
    requestId: tracking.requestId,
    method: (tracking.method || 'GET').toUpperCase(),
    ruleName: tracking.ruleName || 'Proxy rule',
    site: tracking.site || 'unknown',
    sourceUrl: tracking.sourceUrl || tracking.targetUrl || '',
    targetUrl: tracking.targetUrl || '',
    status: 'pending',
    statusCode: null,
    timestamp: Date.now(),
    // Additional details for DevTools
    requestHeaders: tracking.requestHeaders || {},
    requestBody: tracking.requestBody || null,
    responseHeaders: null,
    responseBody: null,
    error: null
  };
  pendingRedirectRequests.set(tracking.requestId, entry);
  requestStats.total++;
  pushRecentRedirect(entry);
  addDetailedRequest(entry);
  persistTrackingState({ lastRequest: entry });
}

function trackProxyRequestSuccess(tracking = {}, statusCode = 200, responseUrl = '', responseHeaders = {}, responseBody = null) {
  if (!tracking.requestId) {
    return;
  }
  finalizeTrackedRequest(tracking.requestId, 'success', (entry) => {
    entry.statusCode = statusCode;
    entry.responseUrl = responseUrl || entry.targetUrl;
    entry.responseHeaders = responseHeaders || {};
    entry.responseBody = responseBody;
  });
}

function trackProxyRequestFailure(tracking = {}, errorMessage = 'Proxy request failed') {
  if (!tracking.requestId) {
    return;
  }
  finalizeTrackedRequest(tracking.requestId, 'failed', {
    statusCode: null,
    error: errorMessage
  });
}

function addDetailedRequest(entry) {
  // Update existing entry first to avoid duplicate request records.
  const existingIndex = detailedRequests.findIndex(req => req.requestId === entry.requestId);
  if (existingIndex >= 0) {
    detailedRequests[existingIndex] = { ...entry };
    return;
  }

  // Add to detailed requests for DevTools
  detailedRequests.unshift({ ...entry });
  if (detailedRequests.length > MAX_DETAILED_REQUESTS) {
    detailedRequests.splice(MAX_DETAILED_REQUESTS);
  }
}

function persistTrackingState(additional = {}) {
  chrome.storage.local.set({
    requestStats,
    recentRedirects,
    detailedRequests,
    ...additional
  }, () => {
    if (chrome.runtime.lastError) {
      console.error('Persist tracking state error:', chrome.runtime.lastError);
    }
  });
}

function resetTrackingState() {
  requestStats = { total: 0, success: 0, failed: 0 };
  recentRedirects = [];
  detailedRequests = [];
  pendingRedirectRequests.clear();
  persistTrackingState();
}

function updateUserPreferences(newPreferences) {
  const previousCollectStats = userPreferences.collectStats !== false;
  userPreferences = { ...DEFAULT_PREFERENCES, ...(newPreferences || {}) };
  const currentCollectStats = userPreferences.collectStats !== false;

  if (previousCollectStats && !currentCollectStats) {
    resetTrackingState();
  }
}

// Initialize extension
initialize();

function initialize() {
  console.log('API Redirector Pro initializing...');

  chrome.storage.sync.get(['redirectRules', 'enabledSites', 'extensionEnabled', 'userSettings'], (result) => {
    if (chrome.runtime.lastError) {
      console.error('Storage error:', chrome.runtime.lastError);
      return;
    }

    if (Array.isArray(result.redirectRules)) {
      redirectRules = result.redirectRules;
      if (redirectRules.length > 0) {
          // logRulesStatus();
      }
    }
    if (result.enabledSites) {
      enabledSites = result.enabledSites;
    }
    if (typeof result.extensionEnabled === 'boolean') {
      extensionEnabled = result.extensionEnabled;
    } else {
      chrome.storage.sync.set({ extensionEnabled });
    }
    if (result.userSettings) {
      updateUserPreferences(result.userSettings);
    }

      // console.log('Loaded config:', {
      //   rules: redirectRules.length,
      //   sites: Object.keys(enabledSites).filter(k => enabledSites[k]).length,
      //   extensionEnabled,
      //   userPreferences
      // });
    updateIcon();
    syncCorsBypassRules();
  });

  chrome.storage.local.get(['requestStats', 'recentRedirects', 'detailedRequests'], (result) => {
    if (chrome.runtime.lastError) {
      return;
    }
    requestStats = normalizeStats(result.requestStats);
    recentRedirects = Array.isArray(result.recentRedirects) ? result.recentRedirects.slice(0, MAX_RECENT_REDIRECTS) : [];
    detailedRequests = Array.isArray(result.detailedRequests) ? result.detailedRequests.slice(0, MAX_DETAILED_REQUESTS) : [];
  });
}

// Log rules status with enabled/disabled info
function logRulesStatus() {
  // Removed logging of rules status
}

function broadcastToTabs(message) {
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach((tab) => {
      try {
        chrome.tabs.sendMessage(tab.id, message, () => {
          if (chrome.runtime.lastError) {
            return;
          }
        });
      } catch (error) {
        // Ignore individual tab errors
      }
    });
  });

  try {
    chrome.runtime.sendMessage(message, () => {
      if (chrome.runtime.lastError) {
        return;
      }
    });
  } catch (error) {
    // Ignore runtime message failures
  }
}
// Listen for configuration changes
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace !== 'sync') {
    return;
  }

  if (changes.redirectRules) {
    redirectRules = changes.redirectRules.newValue || [];
      // console.log('Rules updated:', redirectRules.length);
      // logRulesStatus();
    syncCorsBypassRules();
  }

  if (changes.enabledSites) {
    enabledSites = changes.enabledSites.newValue || {};
      // console.log('Enabled sites updated:', Object.keys(enabledSites).filter(k => enabledSites[k]).length);
    updateIcon();
    syncCorsBypassRules();
  }

  if (changes.extensionEnabled) {
    extensionEnabled = changes.extensionEnabled.newValue === true;
    updateIcon();
    broadcastToTabs({ action: 'extensionStateUpdated', enabled: extensionEnabled });
    syncCorsBypassRules();
  }

  if (changes.userSettings) {
    updateUserPreferences(changes.userSettings.newValue);
    broadcastToTabs({ action: 'settingsUpdated', preferences: userPreferences });
    syncCorsBypassRules();
    syncInterceptorStateForAllTabs({ injectIfNeeded: extensionEnabled });
  }
});

// Update icon
chrome.tabs.onActivated.addListener(() => {
  setTimeout(updateIcon, 100);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete') {
    setTimeout(updateIcon, 100);

    if (tab.url) {
      try {
        const url = new URL(tab.url);
        const hostname = url.hostname;

        if (isSiteEnabled(hostname) && redirectRules.length > 0) {
          console.log('Auto-injecting interceptor for:', hostname);
          const enabledRulesCount = redirectRules.filter(r => r.enabled).length;
          console.log(`   Active rules for this site: ${enabledRulesCount}`);
          setTimeout(() => injectHeaderForwarder(tabId, hostname), 500);
        }
      } catch (e) {
        console.error('URL parse error:', e);
      }
    }
  }
});

async function updateIcon() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) {
      return;
    }

    const url = new URL(tab.url);
    const hostname = url.hostname;

    if (!extensionEnabled) {
      await chrome.action.setBadgeText({ text: 'OFF', tabId: tab.id });
      await chrome.action.setBadgeBackgroundColor({ color: '#6b7280', tabId: tab.id });
      return;
    }

  const isEnabled = enabledSites[hostname] === true;
  await chrome.action.setBadgeText({ text: isEnabled ? 'ON' : '', tabId: tab.id });
  await chrome.action.setBadgeBackgroundColor({ color: isEnabled ? '#10b981' : '#6b7280', tabId: tab.id });
  } catch (error) {
    console.error('Icon update error:', error);
  }
}

function isSiteEnabled(hostname) {
  return extensionEnabled && enabledSites[hostname] === true;
}

function canInjectIntoTabUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return false;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch (error) {
    return false;
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    return false;
  }

  // Chrome Web Store and related domains are restricted even with <all_urls>.
  const restrictedHosts = new Set(['chromewebstore.google.com', 'chrome.google.com']);
  if (restrictedHosts.has(parsedUrl.hostname)) {
    return false;
  }

  return true;
}
async function injectHeaderForwarder(tabId, hostname) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!canInjectIntoTabUrl(tab.url)) {
      return;
    }

    // Filter only enabled rules
    const activeRules = redirectRules.filter(r => r.enabled);
    if (activeRules.length === 0) {
      return;
    }
    
    console.log(`Injecting ${activeRules.length} active rules to tab ${tabId}`);

    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: setupFetchInterceptor,
      args: [activeRules, hostname],
      world: 'MAIN'
    });
    console.log('Injected for:', hostname);
  } catch (error) {
    console.error('Inject failed:', {
      tabId,
      hostname,
      message: error && error.message ? error.message : 'Unknown error',
      url: (error && error.url) || null
    });
  }
}

function getRuntimeInterceptorState(hostname) {
  return {
    extensionEnabled: !!extensionEnabled,
    siteEnabled: !!(hostname && enabledSites[hostname]),
    currentHostname: hostname || '',
    rules: redirectRules.filter((rule) => rule && rule.enabled),
    forceDirectRequests: userPreferences.debugNetworkMode === true
  };
}

async function syncInterceptorStateToTab(tabId, hostname) {
  if (!tabId || !hostname) {
    return;
  }
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!canInjectIntoTabUrl(tab.url)) {
      return;
    }
    const runtimeState = getRuntimeInterceptorState(hostname);
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: (state) => {
        window.__apiRedirectorRuntimeState = {
          ...(window.__apiRedirectorRuntimeState || {}),
          ...state
        };
      },
      args: [runtimeState]
    });
  } catch (error) {
    // Ignore tab sync errors for pages where script cannot run.
  }
}

async function syncInterceptorStateForAllTabs({ injectIfNeeded = false } = {}) {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab || !tab.id || !canInjectIntoTabUrl(tab.url)) {
        continue;
      }
      let hostname;
      try {
        hostname = new URL(tab.url).hostname;
      } catch (error) {
        continue;
      }

      const siteEnabled = !!(hostname && enabledSites[hostname]);
      if (injectIfNeeded && extensionEnabled && siteEnabled) {
        await injectHeaderForwarder(tab.id, hostname);
      }
      await syncInterceptorStateToTab(tab.id, hostname);
    }
  } catch (error) {
    // Ignore best-effort sync failures.
  }
}

// Function to inject into page
function setupFetchInterceptor(rules, currentHostname) {
  if (window.__apiRedirectorInstalled) {
    window.__apiRedirectorRuntimeState = {
      ...(window.__apiRedirectorRuntimeState || {}),
      currentHostname,
      rules: Array.isArray(rules) ? rules : [],
      forceDirectRequests: false
    };
    console.log('Interceptor already installed');
    return;
  }
  window.__apiRedirectorInstalled = true;
  window.__apiRedirectorRuntimeState = {
    extensionEnabled: true,
    siteEnabled: true,
    currentHostname,
    rules: Array.isArray(rules) ? rules : [],
    forceDirectRequests: false
  };

  console.log('API Redirector Interceptor installed for:', currentHostname);
  console.log(`Active rules: ${rules.length}`);
  
  // Log all rules
  console.log('Rules to be applied:');
  rules.forEach((rule, index) => {
    console.log(`  ${index + 1}. ${rule.enabled ? 'ON' : 'OFF'} ${rule.name || 'Unnamed'}`);
    console.log(`     ${rule.sourceProtocol}://${rule.sourceDomain}${rule.sourcePort ? ':' + rule.sourcePort : ''}${rule.sourcePath}`);
    console.log(`     -> ${rule.targetProtocol}://${rule.targetDomain}${rule.targetPort ? ':' + rule.targetPort : ''}${rule.targetPath}`);
  });
  console.log('');

  function createProxyRequestId() {
    return `proxy_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  }

  function resolveFetchMethod(fetchArgs) {
    if (fetchArgs[0] instanceof Request) {
      return fetchArgs[0].method || 'GET';
    }
    if (fetchArgs[1] && typeof fetchArgs[1] === 'object' && fetchArgs[1].method) {
      return fetchArgs[1].method || 'GET';
    }
    return 'GET';
  }

  const originalFetch = window.fetch;
  const originalXHROpen = XMLHttpRequest.prototype.open;
  const originalXHRSend = XMLHttpRequest.prototype.send;
  const originalXHRSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  const originalXHRAddEventListener = XMLHttpRequest.prototype.addEventListener;
  const originalXHRRemoveEventListener = XMLHttpRequest.prototype.removeEventListener;

  function resolveTargetUrl(rule, urlObj) {
    try {
      const sourceProtocol = rule.sourceProtocol || 'https';
      const sourcePort = rule.sourcePort ? `:${rule.sourcePort}` : '';
      if (urlObj.protocol !== `${sourceProtocol}:` || urlObj.host !== `${rule.sourceDomain}${sourcePort}`) {
        return null;
      }

      const sourcePath = rule.sourcePath || '/*';
      const pathRegex = new RegExp('^' + sourcePath.replace(/\*/g, '.*') + '$');
      if (!pathRegex.test(urlObj.pathname)) {
        return null;
      }

      const targetProtocol = rule.targetProtocol || 'https';
      const targetPort = rule.targetPort ? `:${rule.targetPort}` : '';
      const targetPath = rule.targetPath || '/*';

      let finalPath = urlObj.pathname;
      if (sourcePath.includes('*') && targetPath.includes('*')) {
        const sourceRegex = new RegExp('^' + sourcePath.replace(/\*/g, '(.*)') + '$');
        const matches = urlObj.pathname.match(sourceRegex);
        if (matches) {
          let newPath = targetPath;
          for (let i = 1; i < matches.length; i++) {
            newPath = newPath.replace('*', matches[i]);
          }
          finalPath = newPath;
        }
      } else if (!targetPath.includes('*')) {
        finalPath = targetPath;
      }

      return `${targetProtocol}://${rule.targetDomain}${targetPort}${finalPath}${urlObj.search}`;
    } catch (error) {
      return null;
    }
  }

  function initializeProxyBridge() {
    if (window.__apiRedirectorProxyBridge) {
      return window.__apiRedirectorProxyBridge;
    }

    const CHANNEL = 'api-redirector-proxy';
    const pending = new Map();

    window.addEventListener('message', (event) => {
      if (event.source !== window) {
        return;
      }
      const data = event.data;
      if (!data || data.channel !== CHANNEL || data.kind !== 'response') {
        return;
      }
      const entry = pending.get(data.requestId);
      if (!entry) {
        return;
      }
      pending.delete(data.requestId);
      clearTimeout(entry.timeout);
      const response = data.response;
      if (response && response.success !== false) {
        entry.resolve(response);
      } else {
        entry.reject(new Error(response && response.error ? response.error : 'Proxy request failed.'));
      }
    });

    function send(payload) {
      return new Promise((resolve, reject) => {
        const requestId = `proxy_${Date.now()}_${Math.random().toString(16).slice(2)}`;
        const timeout = setTimeout(() => {
          pending.delete(requestId);
          reject(new Error('Proxy request timed out.'));
        }, 30000);
        pending.set(requestId, { resolve, reject, timeout });
        window.postMessage({ channel: CHANNEL, kind: 'request', requestId, payload }, '*');
      });
    }

    const bridge = { send };
    window.__apiRedirectorProxyBridge = bridge;
    return bridge;
  }

  async function buildProxyPayloadFromFetchArgs(args, targetUrl) {
    let request;
    try {
      request = args[0] instanceof Request ? new Request(args[0], args[1]) : new Request(args[0], args[1]);
    } catch (error) {
      request = new Request(String(args[0]), args[1]);
    }

    const method = (request.method || 'GET').toUpperCase();
    const headers = [];
    request.headers.forEach((value, key) => headers.push([key, value]));

    let body;
    if (!['GET', 'HEAD'].includes(method)) {
      try {
        body = await request.clone().text();
      } catch (error) {
        body = undefined;
      }
    }

    return {
      url: targetUrl,
      method,
      headers,
      body,
      credentials: request.credentials || 'same-origin'
    };
  }

  function buildResponseFromProxyPayload(payload) {
    if (!payload || payload.success === false) {
      throw new Error(payload && payload.error ? payload.error : 'Proxy request failed.');
    }
    const headers = new Headers(payload.headers || []);
    return new Response(payload.body || '', {
      status: payload.status,
      statusText: payload.statusText,
      headers
    });
  }

  const proxyBridge = initializeProxyBridge();

  window.fetch = function (...args) {
    return handleInterceptedFetch(this, args);
  };

  function handleInterceptedFetch(context, args) {
    const runtimeState = window.__apiRedirectorRuntimeState || {};
    const activeHostname = runtimeState.currentHostname || currentHostname;
    const activeRules = Array.isArray(runtimeState.rules) ? runtimeState.rules : rules;
    const forceDirectRequests = runtimeState.forceDirectRequests === true;
    if (runtimeState.extensionEnabled === false || runtimeState.siteEnabled === false || window.location.hostname !== activeHostname) {
      return originalFetch.apply(context, args);
    }

    let requestUrl = args[0] instanceof Request ? args[0].url : args[0];
    if (typeof requestUrl !== 'string') {
      return originalFetch.apply(context, args);
    }

    let urlObj;
    try {
      urlObj = new URL(requestUrl, window.location.href);
    } catch (error) {
      return originalFetch.apply(context, args);
    }

    for (const rule of activeRules) {
      if (!rule || !rule.enabled) {
        continue;
      }
      const targetUrl = resolveTargetUrl(rule, urlObj);
      if (!targetUrl) {
        continue;
      }

      const shouldProxyThroughExtension = !forceDirectRequests && rule.autoBypassCors !== false;
      if (!shouldProxyThroughExtension) {
        console.log('[Fetch] Redirect applied:');
        console.log(`   Rule: ${rule.name}`);
        console.log(`   From: ${urlObj.href}`);
        console.log(`   To:   ${targetUrl}`);
        const updatedArgs = [...args];
        updatedArgs[0] = targetUrl;
        return originalFetch.apply(context, updatedArgs);
      }

      const trackingContext = {
        requestId: createProxyRequestId(),
        site: currentHostname,
        sourceUrl: urlObj.href,
        targetUrl,
        ruleName: rule.name || '',
        ruleId: rule.id,
        method: resolveFetchMethod(args)
      };
      return proxyFetchThroughExtension(args, targetUrl, rule, trackingContext);
    }

    return originalFetch.apply(context, args);
  }

  function proxyFetchThroughExtension(fetchArgs, targetUrl, rule, trackingContext = null) {
    return buildProxyPayloadFromFetchArgs(fetchArgs, targetUrl)
      .then((payload) => {
        payload.requestKind = 'fetch';
        payload.ruleName = rule.name || '';
        payload.origin = window.location.origin;
        if (trackingContext) {
          payload.tracking = { ...trackingContext };
        }
        return proxyBridge.send(payload);
      })
      .then((proxyResponse) => buildResponseFromProxyPayload(proxyResponse));
  }

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__apiRedirectorProxyState = null;
    const isAsync = rest.length === 0 ? true : rest[0] !== false;

    const runtimeState = window.__apiRedirectorRuntimeState || {};
    const activeHostname = runtimeState.currentHostname || currentHostname;
    const activeRules = Array.isArray(runtimeState.rules) ? runtimeState.rules : rules;
    const forceDirectRequests = runtimeState.forceDirectRequests === true;
    if (runtimeState.extensionEnabled === false || runtimeState.siteEnabled === false || window.location.hostname !== activeHostname) {
      return originalXHROpen.call(this, method, url, ...rest);
    }

    let urlObj;
    try {
      urlObj = new URL(url, window.location.href);
    } catch (error) {
      return originalXHROpen.call(this, method, url, ...rest);
    }

    for (const rule of activeRules) {
      if (!rule || !rule.enabled) {
        continue;
      }
      const targetUrl = resolveTargetUrl(rule, urlObj);
      if (!targetUrl) {
        continue;
      }

      const shouldProxyThroughExtension = !forceDirectRequests && rule.autoBypassCors !== false;
      if (!shouldProxyThroughExtension) {
        console.log('[XHR] Redirect applied:');
        console.log(`   Rule: ${rule.name}`);
        console.log(`   From: ${url}`);
        console.log(`   To:   ${targetUrl}`);
        return originalXHROpen.call(this, method, targetUrl, ...rest);
      }

      if (!isAsync) {
        console.warn('API Redirector: synchronous XHR cannot be proxied, falling back to direct redirect.');
        return originalXHROpen.call(this, method, targetUrl, ...rest);
      }

      this.__apiRedirectorProxyState = {
        method,
        url: targetUrl,
        headers: {},
        ruleName: rule.name || '',
        originalUrl: urlObj.href,
        tracking: {
          requestId: createProxyRequestId(),
          site: currentHostname,
          sourceUrl: urlObj.href,
          targetUrl,
          ruleName: rule.name || '',
          ruleId: rule.id,
          method
        }
      };
      defineProxyProperty(this, 'readyState', 1);
      dispatchProxyEvent(this, 'readystatechange');
      return;
    }

    return originalXHROpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (this.__apiRedirectorProxyState) {
      this.__apiRedirectorProxyState.headers[name] = value;
      return;
    }
    return originalXHRSetRequestHeader.call(this, name, value);
  };

  XMLHttpRequest.prototype.addEventListener = function (type, listener, options) {
    recordProxyListener(this, type, listener);
    return originalXHRAddEventListener.call(this, type, listener, options);
  };

  XMLHttpRequest.prototype.removeEventListener = function (type, listener, options) {
    removeProxyListener(this, type, listener);
    return originalXHRRemoveEventListener.call(this, type, listener, options);
  };

  XMLHttpRequest.prototype.send = function (body) {
    if (!this.__apiRedirectorProxyState) {
      return originalXHRSend.call(this, body);
    }

    defineProxyProperty(this, 'readyState', 2);
    dispatchProxyEvent(this, 'readystatechange');

    serializeBody(body)
      .then((serializedBody) => {
        const payload = {
          url: this.__apiRedirectorProxyState.url,
          method: (this.__apiRedirectorProxyState.method || 'GET').toUpperCase(),
          headers: Object.entries(this.__apiRedirectorProxyState.headers || {}),
          body: serializedBody,
          credentials: this.withCredentials ? 'include' : 'omit',
          responseType: this.responseType || '',
          requestKind: 'xhr',
          ruleName: this.__apiRedirectorProxyState.ruleName,
          origin: window.location.origin,
          tracking: this.__apiRedirectorProxyState.tracking
        };

        return proxyBridge.send(payload)
          .then((result) => applyProxyXhrResult(this, result))
          .catch((error) => applyProxyXhrError(this, error))
          .finally(() => {
            this.__apiRedirectorProxyState = null;
          });
      })
      .catch((error) => {
        applyProxyXhrError(this, error);
        this.__apiRedirectorProxyState = null;
      });
  };

  function applyProxyXhrResult(xhrInstance, result) {
    if (!result || result.success === false) {
      applyProxyXhrError(xhrInstance, new Error(result && result.error ? result.error : 'Proxy request failed.'));
      return;
    }

    defineProxyProperty(xhrInstance, 'status', result.status || 200);
    defineProxyProperty(xhrInstance, 'statusText', result.statusText || '');
    defineProxyProperty(xhrInstance, 'responseURL', result.url || xhrInstance.__apiRedirectorProxyState?.url || '');
    const responseText = result.body || '';
    defineProxyProperty(xhrInstance, 'responseText', responseText);

    let responseValue = responseText;
    switch (xhrInstance.responseType) {
      case 'json':
        try {
          responseValue = responseText ? JSON.parse(responseText) : null;
        } catch (error) {
          responseValue = null;
        }
        break;
      case 'document':
        try {
          const parser = new DOMParser();
          responseValue = parser.parseFromString(responseText, 'text/html');
        } catch (error) {
          responseValue = null;
        }
        break;
      case 'arraybuffer':
        responseValue = new TextEncoder().encode(responseText).buffer;
        break;
      case 'blob':
        responseValue = new Blob([responseText]);
        break;
      default:
        responseValue = responseText;
    }

    defineProxyProperty(xhrInstance, 'response', responseValue);
    defineProxyProperty(xhrInstance, 'readyState', 4);
    dispatchProxyEvent(xhrInstance, 'readystatechange');
    dispatchProxyEvent(xhrInstance, 'load');
    dispatchProxyEvent(xhrInstance, 'loadend');
    xhrInstance.__apiRedirectorProxyListeners = [];
  }

  function applyProxyXhrError(xhrInstance, error) {
    defineProxyProperty(xhrInstance, 'status', 0);
    defineProxyProperty(xhrInstance, 'statusText', (error && error.message) || 'Proxy error');
    defineProxyProperty(xhrInstance, 'responseText', '');
    defineProxyProperty(xhrInstance, 'response', null);
    defineProxyProperty(xhrInstance, 'readyState', 4);
    dispatchProxyEvent(xhrInstance, 'readystatechange');
    dispatchProxyEvent(xhrInstance, 'error');
    dispatchProxyEvent(xhrInstance, 'loadend');
    xhrInstance.__apiRedirectorProxyListeners = [];
  }

  function defineProxyProperty(target, key, value) {
    try {
      Object.defineProperty(target, key, {
        configurable: true,
        enumerable: key === 'response' ? false : true,
        writable: true,
        value
      });
    } catch (error) {
      try {
        target[key] = value;
      } catch (assignError) {
        // Ignore
      }
    }
  }

  function recordProxyListener(xhrInstance, type, listener) {
    if (!listener) {
      return;
    }
    if (!xhrInstance.__apiRedirectorProxyListeners) {
      Object.defineProperty(xhrInstance, '__apiRedirectorProxyListeners', {
        configurable: true,
        enumerable: false,
        writable: true,
        value: []
      });
    }
    xhrInstance.__apiRedirectorProxyListeners.push({ type, listener });
  }

  function removeProxyListener(xhrInstance, type, listener) {
    if (!xhrInstance.__apiRedirectorProxyListeners || !listener) {
      return;
    }
    xhrInstance.__apiRedirectorProxyListeners = xhrInstance.__apiRedirectorProxyListeners.filter(
      (entry) => !(entry.type === type && entry.listener === listener)
    );
  }

  function dispatchProxyEvent(xhrInstance, type) {
    const event = new Event(type);
    Object.defineProperty(event, 'target', { value: xhrInstance, enumerable: true });
    Object.defineProperty(event, 'currentTarget', { value: xhrInstance, enumerable: true });

    const handler = xhrInstance["on" + type];
    if (typeof handler === 'function') {
      try {
        handler.call(xhrInstance, event);
      } catch (error) {
        console.error('API Redirector proxy handler error:', error);
      }
    }

    if (xhrInstance.__apiRedirectorProxyListeners) {
      xhrInstance.__apiRedirectorProxyListeners
        .filter((entry) => entry.type === type)
        .forEach((entry) => {
          try {
            if (typeof entry.listener === 'function') {
              entry.listener.call(xhrInstance, event);
            } else if (entry.listener && typeof entry.listener.handleEvent === 'function') {
              entry.listener.handleEvent(event);
            }
          } catch (error) {
            console.error('API Redirector proxy listener error:', error);
          }
        });
    }
  }

  function serializeBody(body) {
    if (body === undefined || body === null) {
      return Promise.resolve(undefined);
    }
    if (typeof body === 'string') {
      return Promise.resolve(body);
    }
    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
      return Promise.resolve(body.toString());
    }
    if (typeof Blob !== 'undefined' && body instanceof Blob) {
      return body.text();
    }
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      const pairs = [];
      body.forEach((value, key) => {
        const encodedKey = encodeURIComponent(key);
        const encodedValue = encodeURIComponent(typeof value === 'string' ? value : value.name || '');
        pairs.push(`${encodedKey}=${encodedValue}`);
      });
      return Promise.resolve(pairs.join('&'));
    }
    if (body instanceof ArrayBuffer) {
      return Promise.resolve(new TextDecoder().decode(body));
    }
    if (ArrayBuffer.isView(body)) {
      return Promise.resolve(new TextDecoder().decode(body.buffer));
    }
    return Promise.resolve(String(body));
  }

  console.log('Interceptor ready!');
}

// Reconstruct source URL from target URL
function reconstructSourceUrl(targetUrl, rule) {
  try {
    const urlObj = new URL(targetUrl);

    const targetPath = rule.targetPath || '/*';
    const sourcePath = rule.sourcePath || '/*';

    let originalPath = urlObj.pathname;

    if (targetPath.includes('*') && sourcePath.includes('*')) {
      const targetRegex = new RegExp('^' + targetPath.replace(/\*/g, '(.*)') + '$');
      const matches = urlObj.pathname.match(targetRegex);
      if (matches) {
        let reconstructedPath = sourcePath;
        for (let i = 1; i < matches.length; i++) {
          reconstructedPath = reconstructedPath.replace('*', matches[i]);
        }
        originalPath = reconstructedPath;
      }
    } else if (!sourcePath.includes('*')) {
      originalPath = sourcePath;
    }

    const sourceProtocol = rule.sourceProtocol || 'https';
    const sourcePort = rule.sourcePort ? `:${rule.sourcePort}` : '';
    return `${sourceProtocol}://${rule.sourceDomain}${sourcePort}${originalPath}${urlObj.search}`;
  } catch (e) {
    console.error('Reconstruct URL error:', e);
    return 'Unknown source URL';
  }
}

function resolveRequestHostname(details) {
  const candidates = [details.initiator, details.documentUrl, details.originUrl];
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    try {
      return new URL(candidate).hostname;
    } catch (error) {
      continue;
    }
  }
  return '';
}

const CORS_DNR_RULE_ID_START = 1000;
const CORS_DNR_RULE_CAPACITY = 5000;
const CORS_DNR_RULE_ID_END = CORS_DNR_RULE_ID_START + CORS_DNR_RULE_CAPACITY;
let activeCorsDnrRuleIds = new Set();
let corsDnrStateInitialized = false;
let nextCorsDnrRuleId = CORS_DNR_RULE_ID_START;

function buildCorsResponseHeaders(allowOrigin = '*') {
  const headers = [
    {
      header: 'Access-Control-Allow-Origin',
      operation: 'set',
      value: allowOrigin
    },
    {
      header: 'Access-Control-Allow-Methods',
      operation: 'set',
      value: 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD'
    },
    {
      header: 'Access-Control-Allow-Headers',
      operation: 'set',
      value: '*'
    },
    {
      header: 'Access-Control-Expose-Headers',
      operation: 'set',
      value: '*'
    },
    {
      header: 'Access-Control-Max-Age',
      operation: 'set',
      value: '600'
    },
    {
      header: 'Access-Control-Allow-Private-Network',
      operation: 'set',
      value: 'true'
    }
  ];

  if (allowOrigin !== '*') {
    headers.push({
      header: 'Access-Control-Allow-Credentials',
      operation: 'set',
      value: 'true'
    });
    headers.push({
      header: 'Vary',
      operation: 'set',
      value: 'Origin'
    });
  }

  return headers;
}

function normalizePathPatternForFilter(pathPattern = '/*') {
  let normalized = pathPattern || '/*';
  if (!normalized.startsWith('/')) {
    normalized = `/${normalized}`;
  }
  normalized = normalized.replace(/\*+/g, '*');
  if (!normalized.endsWith('*')) {
    normalized = `${normalized}*`;
  }
  return normalized;
}

function buildCorsUrlFilter(rule) {
  if (!rule || !rule.targetDomain) {
    return '';
  }
  const protocol = (rule.targetProtocol || 'https').toLowerCase();
  const domain = rule.targetDomain.toLowerCase();
  const port = rule.targetPort ? `:${rule.targetPort}` : '';
  const pathFilter = normalizePathPatternForFilter(rule.targetPath || '/*');
  return `${protocol}://${domain}${port}${pathFilter}`;
}

function getEnabledHostnames() {
  return Object.keys(enabledSites)
    .filter((hostname) => enabledSites[hostname] === true)
    .map((hostname) => (hostname || '').toLowerCase())
    .filter(Boolean);
}

function buildCorsBypassRules() {
  if (!extensionEnabled) {
    return [];
  }

  if (userPreferences.debugNetworkMode === true) {
    return [];
  }

  const enabledHostnames = getEnabledHostnames();
  if (enabledHostnames.length === 0) {
    return [];
  }

  const activeRules = redirectRules.filter((rule) => rule && rule.enabled && rule.autoBypassCors !== false);
  if (activeRules.length === 0) {
    return [];
  }

  const resourceTypes = ['xmlhttprequest', 'other'];
  const rules = [];
  const sessionAllocatedIds = new Set();

  function allocateRuleId() {
    let attempts = 0;
    while (attempts < CORS_DNR_RULE_CAPACITY) {
      const candidate = nextCorsDnrRuleId++;
      if (nextCorsDnrRuleId >= CORS_DNR_RULE_ID_END) {
        nextCorsDnrRuleId = CORS_DNR_RULE_ID_START;
      }
      if (sessionAllocatedIds.has(candidate)) {
        attempts++;
        continue;
      }
      sessionAllocatedIds.add(candidate);
      return candidate;
    }
    console.warn('CORS bypass rule limit reached. Some rules will not be applied.');
    return null;
  }

  activeRules.forEach((rule) => {
    const urlFilter = buildCorsUrlFilter(rule);
    if (!urlFilter) {
      return;
    }

    enabledHostnames.forEach((siteHostname) => {
      const normalizedHost = (siteHostname || '').toLowerCase();
      if (!normalizedHost) {
        return;
      }
      const ruleId = allocateRuleId();
      if (ruleId === null) {
        return;
      }
      const allowOrigin = `https://${normalizedHost}`;
      rules.push({
        id: ruleId,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          responseHeaders: buildCorsResponseHeaders(allowOrigin)
        },
        condition: {
          urlFilter,
          initiatorDomains: [normalizedHost],
          resourceTypes
        }
      });
    });
  });

  return rules;
}

function syncCorsBypassRules() {
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateSessionRules) {
    return;
  }

  const applyRules = () => {
    const removeRuleIds = Array.from(activeCorsDnrRuleIds);
    const newRules = buildCorsBypassRules();
    chrome.declarativeNetRequest.updateSessionRules(
      {
        removeRuleIds,
        addRules: newRules
      },
      () => {
        if (chrome.runtime.lastError) {
          console.error('CORS bypass rule sync failed:', chrome.runtime.lastError.message);
          return;
        }
        activeCorsDnrRuleIds = new Set(newRules.map((rule) => rule.id));
        corsDnrStateInitialized = true;
        console.log(`CORS bypass rules active: ${activeCorsDnrRuleIds.size}`);
      }
    );
  };

  if (corsDnrStateInitialized || !chrome.declarativeNetRequest.getSessionRules) {
    applyRules();
    return;
  }

  chrome.declarativeNetRequest.getSessionRules((existingRules) => {
    if (chrome.runtime.lastError) {
      console.error('Failed to inspect existing CORS rules:', chrome.runtime.lastError.message);
      activeCorsDnrRuleIds.clear();
      corsDnrStateInitialized = true;
      applyRules();
      return;
    }
    const ownedRules = existingRules.filter(
      (rule) => rule.id >= CORS_DNR_RULE_ID_START && rule.id < CORS_DNR_RULE_ID_END
    );
    activeCorsDnrRuleIds = new Set(ownedRules.map((rule) => rule.id));
    corsDnrStateInitialized = true;
    applyRules();
  });
}

// Log proxy request/response in background
async function proxyHttpRequest(payload = {}) {
  const url = payload.url;
  if (!url) {
    throw new Error('Missing proxy URL.');
  }

  const method = (payload.method || 'GET').toUpperCase();
  const headersArray = Array.isArray(payload.headers) ? payload.headers : [];
  const headers = new Headers(headersArray);
  const fetchOptions = {
    method,
    headers,
    credentials: payload.credentials === 'include' ? 'include' : 'omit',
    redirect: 'follow',
    cache: 'no-cache',
    mode: 'cors'
  };

  if (payload.body !== undefined && payload.body !== null && method !== 'GET' && method !== 'HEAD') {
    fetchOptions.body = payload.body;
  }

  const tracking = payload.tracking || null;
  
  // Enhanced tracking with request details
  if (tracking) {
    tracking.requestHeaders = Object.fromEntries(headersArray);
    tracking.requestBody = fetchOptions.body;
  }
  
  trackProxyRequestStart(tracking || {});

  console.log('[ProxyHttpRequest] Request:', { url, method });

  try {
    const response = await fetch(url, fetchOptions);
    
    // Check if response is ok
    if (!response.ok) {
      trackProxyRequestFailure(tracking || {}, `HTTP ${response.status}: ${response.statusText}`);
      console.warn('[ProxyHttpRequest] Response not OK:', { status: response.status, statusText: response.statusText, url });
    }
    
    const responseBody = await response.text();
    
    // Capture response headers for tracking
    const responseHeaders = Object.fromEntries(response.headers.entries());

    trackProxyRequestSuccess(tracking || {}, response.status, response.url, responseHeaders, responseBody);

    console.log('[ProxyHttpRequest] Response:', { status: response.status, statusText: response.statusText, url });

    return {
      success: true,
      status: response.status,
      statusText: response.statusText,
      headers: Array.from(response.headers.entries()),
      body: responseBody,
      url
    };
  } catch (error) {
    const errorMessage = error.message || 'Proxy request failed';
    trackProxyRequestFailure(tracking || {}, errorMessage);
    
    // Return error response instead of throwing
    return {
      success: false,
      error: errorMessage,
      status: 0,
      statusText: 'Network Error',
      headers: [],
      body: '',
      url
    };
  }
}

// Track success
chrome.webRequest.onCompleted.addListener(
  (details) => {
    try {
      if (!shouldCollectStats() || !extensionEnabled) {
        return;
      }

      finalizeTrackedRequest(details.requestId, 'success', {
        statusCode: details.statusCode
      });
    } catch (error) {
      console.error('Track success error:', error);
    }
  },
  WEB_REQUEST_FILTER
);

// Track errors
chrome.webRequest.onErrorOccurred.addListener(
  (details) => {
    try {
      if (!shouldCollectStats() || !extensionEnabled) {
        return;
      }

      finalizeTrackedRequest(details.requestId, 'failed', {
        statusCode: null,
        error: details.error
      });
    } catch (error) {
      // Ignore
    }
  },
  WEB_REQUEST_FILTER
);

const ACTIONS = Object.freeze({
  settingsUpdated: 'settingsUpdated',
  setExtensionEnabled: 'setExtensionEnabled',
  getExtensionStatus: 'getExtensionStatus',
  proxyHttpRequest: 'proxyHttpRequest',
  toggleSite: 'toggleSite',
  getSiteStatus: 'getSiteStatus',
  getEnabledSites: 'getEnabledSites',
  getRedirectLog: 'getRedirectLog',
  clearRedirectLog: 'clearRedirectLog',
  getDetailedRequests: 'getDetailedRequests',
  clearDetailedRequests: 'clearDetailedRequests',
  ping: 'ping',
  getRules: 'getRules'
});

const actionHandlers = {
  [ACTIONS.settingsUpdated]: handleSettingsUpdated,
  [ACTIONS.setExtensionEnabled]: handleSetExtensionEnabled,
  [ACTIONS.getExtensionStatus]: handleGetExtensionStatus,
  [ACTIONS.proxyHttpRequest]: handleProxyHttpRequest,
  [ACTIONS.toggleSite]: handleToggleSite,
  [ACTIONS.getSiteStatus]: handleGetSiteStatus,
  [ACTIONS.getEnabledSites]: handleGetEnabledSites,
  [ACTIONS.getRedirectLog]: handleGetRedirectLog,
  [ACTIONS.clearRedirectLog]: handleClearRedirectLog,
  [ACTIONS.getDetailedRequests]: handleGetDetailedRequests,
  [ACTIONS.clearDetailedRequests]: handleClearDetailedRequests,
  [ACTIONS.ping]: handlePing,
  [ACTIONS.getRules]: handleGetRules
};

function sendSafeResponse(sendResponse, payload) {
  if (typeof sendResponse === 'function') {
    sendResponse(payload);
  }
}

function handleStorageError(sendResponse, fallback = { success: false }) {
  if (chrome.runtime.lastError) {
    sendSafeResponse(sendResponse, fallback);
    return true;
  }
  return false;
}

function handleSettingsUpdated(request, _sender, sendResponse) {
  updateUserPreferences(request.preferences);
  broadcastToTabs({ action: ACTIONS.settingsUpdated, preferences: userPreferences });
  syncCorsBypassRules();
  syncInterceptorStateForAllTabs({ injectIfNeeded: extensionEnabled });
  sendSafeResponse(sendResponse, { success: true });
  return false;
}

function handleSetExtensionEnabled(request, _sender, sendResponse) {
  extensionEnabled = !!request.enabled;
  chrome.storage.sync.set({ extensionEnabled }, () => {
    if (handleStorageError(sendResponse)) {
      return;
    }
    updateIcon();
    broadcastToTabs({ action: 'extensionStateUpdated', enabled: extensionEnabled });
    syncCorsBypassRules();
    syncInterceptorStateForAllTabs({ injectIfNeeded: extensionEnabled });
    sendSafeResponse(sendResponse, { success: true, enabled: extensionEnabled });
  });
  return true;
}

function handleGetExtensionStatus(_request, _sender, sendResponse) {
  sendSafeResponse(sendResponse, { enabled: extensionEnabled });
  return false;
}

function toPathRegex(pattern = '/*') {
  const escaped = String(pattern || '/*').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

function isAllowedProxyTargetForSender(payload, sender) {
  if (userPreferences.debugNetworkMode === true) {
    return false;
  }
  if (!extensionEnabled || !payload || typeof payload.url !== 'string') {
    return false;
  }
  if (!sender || !sender.tab || !sender.tab.url) {
    return false;
  }

  let senderUrl;
  let targetUrl;
  try {
    senderUrl = new URL(sender.tab.url);
    targetUrl = new URL(payload.url);
  } catch (error) {
    return false;
  }

  const senderHostname = (senderUrl.hostname || '').toLowerCase();
  if (!enabledSites[senderHostname]) {
    return false;
  }

  if (payload.origin && payload.origin !== senderUrl.origin) {
    return false;
  }

  const activeRules = redirectRules.filter((rule) => rule && rule.enabled && rule.autoBypassCors !== false);
  if (activeRules.length === 0) {
    return false;
  }

  return activeRules.some((rule) => {
    const targetProtocol = `${(rule.targetProtocol || 'https').toLowerCase()}:`;
    const targetDomain = (rule.targetDomain || '').toLowerCase();
    const targetPort = rule.targetPort ? String(rule.targetPort) : '';
    const targetPathPattern = rule.targetPath || '/*';

    if (!targetDomain) {
      return false;
    }
    if (targetUrl.protocol !== targetProtocol) {
      return false;
    }
    if ((targetUrl.hostname || '').toLowerCase() !== targetDomain) {
      return false;
    }
    if (targetPort !== '' && targetUrl.port !== targetPort) {
      return false;
    }
    if (targetPort === '' && targetUrl.port !== '') {
      return false;
    }

    return toPathRegex(targetPathPattern).test(targetUrl.pathname || '/');
  });
}

function handleProxyHttpRequest(request, sender, sendResponse) {
  const payload = request && request.payload ? request.payload : {};
  const maxBodySizeBytes = 1024 * 1024;
  if (typeof payload.body === 'string' && payload.body.length > maxBodySizeBytes) {
    sendSafeResponse(sendResponse, { success: false, error: 'Request body too large for proxy.' });
    return false;
  }
  if (!isAllowedProxyTargetForSender(payload, sender)) {
    sendSafeResponse(sendResponse, { success: false, error: 'Blocked by proxy security policy.' });
    return false;
  }

  proxyHttpRequest(payload)
    .then((result) => sendSafeResponse(sendResponse, result))
    .catch((error) => sendSafeResponse(sendResponse, { success: false, error: error.message || 'Proxy request failed.' }));
  return true;
}

function handleToggleSite(request, sender, sendResponse) {
  const hostname = request.hostname;
  if (!hostname) {
    sendSafeResponse(sendResponse, { success: false, enabled: false });
    return false;
  }

  enabledSites[hostname] = !enabledSites[hostname];
  chrome.storage.sync.set({ enabledSites }, () => {
    if (handleStorageError(sendResponse)) {
      return;
    }

    const isEnabled = enabledSites[hostname];
    const senderTabId = sender && sender.tab ? sender.tab.id : null;
    const targetTabId = request.tabId || senderTabId || null;
    updateIcon();
    broadcastToTabs({
      action: 'siteStatusUpdated',
      hostname,
      enabled: isEnabled,
      extensionEnabled,
      preferences: userPreferences
    });
    syncCorsBypassRules();
    if (targetTabId) {
      if (extensionEnabled && isEnabled) {
        injectHeaderForwarder(targetTabId, hostname).finally(() => {
          syncInterceptorStateToTab(targetTabId, hostname);
        });
      } else {
        syncInterceptorStateToTab(targetTabId, hostname);
      }
    }
    sendSafeResponse(sendResponse, {
      success: true,
      enabled: isEnabled,
      extensionEnabled,
      preferences: userPreferences
    });
  });
  return true;
}

function handleGetSiteStatus(request, _sender, sendResponse) {
  const hostname = request.hostname;
  sendSafeResponse(sendResponse, {
    enabled: !!(enabledSites && hostname && enabledSites[hostname]),
    hostname,
    extensionEnabled,
    preferences: userPreferences
  });
  return false;
}

function handleGetEnabledSites(_request, _sender, sendResponse) {
  sendSafeResponse(sendResponse, { enabledSites });
  return false;
}

function handleGetRedirectLog(_request, _sender, sendResponse) {
  chrome.storage.local.get(['recentRedirects', 'requestStats'], (result) => {
    const stats = result && result.requestStats ? normalizeStats(result.requestStats) : requestStats;
    const redirects = Array.isArray(result && result.recentRedirects) ? result.recentRedirects : recentRedirects;
    sendSafeResponse(sendResponse, { recentRedirects: redirects, requestStats: stats });
  });
  return true;
}

function handleClearRedirectLog(_request, _sender, sendResponse) {
  recentRedirects = [];
  chrome.storage.local.set({ recentRedirects, requestStats }, () => {
    if (handleStorageError(sendResponse)) {
      return;
    }
    sendSafeResponse(sendResponse, { success: true });
  });
  return true;
}

function handleGetDetailedRequests(_request, _sender, sendResponse) {
  sendSafeResponse(sendResponse, { success: true, requests: detailedRequests || [] });
  return false;
}

function handleClearDetailedRequests(_request, _sender, sendResponse) {
  detailedRequests = [];
  chrome.storage.local.set({ detailedRequests }, () => {
    if (handleStorageError(sendResponse)) {
      return;
    }
    sendSafeResponse(sendResponse, { success: true });
  });
  return true;
}

function handlePing(_request, _sender, sendResponse) {
  sendSafeResponse(sendResponse, { success: true });
  return false;
}

function handleGetRules(_request, _sender, sendResponse) {
  console.log('Reloading rules from storage...');
  chrome.storage.sync.get(['redirectRules'], (result) => {
    if (Array.isArray(result.redirectRules)) {
      redirectRules = result.redirectRules;
      logRulesStatus();
      syncCorsBypassRules();
      syncInterceptorStateForAllTabs({ injectIfNeeded: extensionEnabled });
    }
    sendSafeResponse(sendResponse, { rules: redirectRules });
  });
  return true;
}

// Message handler
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const action = request && request.action;
  const handler = action && actionHandlers[action];
  if (!handler) {
    return false;
  }

  try {
    return handler(request, sender, sendResponse);
  } catch (error) {
    console.error(`Message handler failed for action "${action}":`, error);
    sendSafeResponse(sendResponse, { success: false, error: error.message || 'Unexpected error.' });
    return false;
  }
});
