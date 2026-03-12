let redirectRules = [];
let enabledSites = {};
let currentHostname = '';
let extensionEnabled = false;
let currentTabId = null;
let requestStatsState = { total: 0, success: 0, failed: 0 };
let redirectLog = [];
let currentLogFilter = 'total';
let statusTimer = null;
const DEFAULT_SETTINGS = {
  showNotifications: true,
  showFloatingButton: true,
  collectStats: true,
  debugNetworkMode: false
};
const SETTING_LABELS = {
  showNotifications: 'Notifications',
  showFloatingButton: 'Floating button',
  collectStats: 'Statistics tracking',
  debugNetworkMode: 'Debug Network Mode'
};
const STATUS_TYPES = {
  success: 'success',
  error: 'error',
  warning: 'warning'
};
let userSettings = { ...DEFAULT_SETTINGS };
let editingRuleIndex = null;
let ruleDraft = null;

const extensionToggle = document.getElementById('extensionToggle');
const extensionStateText = document.getElementById('extensionStateText');
const currentSiteToggle = document.getElementById('currentSiteToggle');
const currentSiteRulesList = document.getElementById('currentSiteRules');
const enabledSitesContainer = document.getElementById('enabledSitesList');
const rulesContainer = document.getElementById('rulesContainer');
const statusBanner = document.getElementById('status');
const logPanel = document.getElementById('redirectLogPanel');
const logList = document.getElementById('logList');
const logModalTitle = document.getElementById('logModalTitle');
const clearLogButton = document.getElementById('clearLog');
const statCards = document.querySelectorAll('.stat-card');
const activityFilters = document.getElementById('activityFilters');
const showNotificationsToggle = document.getElementById('showNotifications');
const showFloatingButtonToggle = document.getElementById('showFloatingButton');
const collectStatsToggle = document.getElementById('collectStats');
const debugNetworkModeToggle = document.getElementById('debugNetworkMode');
const importExportButton = document.getElementById('rulesImportExport');
const ruleModal = document.getElementById('ruleEditorModal');
const ruleModalTitle = document.getElementById('ruleModalTitle');
const ruleForm = document.getElementById('ruleForm');
const ruleModalSave = document.getElementById('ruleModalSave');
const ruleEnabledInput = document.getElementById('ruleEnabledInput');
const ruleEnabledCaption = document.getElementById('ruleEnabledCaption');
const ruleHeaderActions = document.querySelector('.rule-header-actions');
const closeRuleModalButton = document.getElementById('closeRuleModal');
const ruleAutoBypassCorsInput = document.getElementById('ruleAutoBypassCors');
const totalRulesCountLabel = document.getElementById('totalRulesCount');
const totalSitesCountLabel = document.getElementById('totalSitesCount');
const currentHostnameLabel = document.getElementById('currentHostname');
const importExportModal = document.getElementById('importExportModal');
const exportDataField = document.getElementById('exportData');
const importDataField = document.getElementById('importData');
const statsTotalNode = document.getElementById('statsTotal');
const statsSuccessNode = document.getElementById('statsSuccess');
const statsFailedNode = document.getElementById('statsFailed');
const activityTotalNode = document.getElementById('activityTotalValue');
const activitySuccessNode = document.getElementById('activitySuccessValue');
const activityFailedNode = document.getElementById('activityFailedValue');

initialize();

function bindIfExists(element, eventName, handler) {
  if (!element) {
    return;
  }
  element.addEventListener(eventName, handler);
}

function initialize() {
  bindStaticEvents();
  bindTextareaScrollLock();
  loadAllData();
}

function resetStatsState({ persist = false, skipRender = false } = {}) {
  requestStatsState = { total: 0, success: 0, failed: 0 };
  redirectLog = [];
  updateStatsUI();
  if (!skipRender) {
    renderLogList();
  }
  if (persist) {
    chrome.storage.local.set({ requestStats: requestStatsState, recentRedirects: [] });
  }
}

function bindStaticEvents() {
  bindIfExists(extensionToggle, 'change', handleExtensionToggle);
  bindIfExists(currentSiteToggle, 'change', handleCurrentSiteToggle);
  bindIfExists(document.getElementById('clearAllSites'), 'click', handleClearAllSites);
  const clearRulesButton = document.getElementById('clearAllRules');
  bindIfExists(clearRulesButton, 'click', handleClearAllRules);
  bindIfExists(document.getElementById('addRule'), 'click', addNewRule);
  bindIfExists(importExportButton, 'click', openImportExportModal);
  bindIfExists(document.getElementById('closeModal'), 'click', closeImportExportModal);
  bindIfExists(document.getElementById('copyExport'), 'click', copyExportedRules);
  bindIfExists(document.getElementById('doImport'), 'click', handleImportRules);
  if (importExportModal) {
    importExportModal.addEventListener('click', (event) => {
      if (event.target === importExportModal) {
        closeImportExportModal();
      }
    });
  }
  bindIfExists(document.getElementById('resetAll'), 'click', resetAllData);

  if (ruleForm) {
    ruleForm.addEventListener('submit', handleRuleModalSubmit);
  }
  if (ruleModalSave && ruleForm) {
    ruleModalSave.addEventListener('click', () => {
      if (typeof ruleForm.requestSubmit === 'function') {
        ruleForm.requestSubmit();
      } else {
        ruleForm.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      }
    });
  }
  if (ruleEnabledInput) {
    ruleEnabledInput.addEventListener('change', () => updateRuleModalToggle(ruleEnabledInput.checked));
    updateRuleModalToggle(ruleEnabledInput.checked);
  }
  bindIfExists(closeRuleModalButton, 'click', closeRuleModal);
  if (ruleModal) {
    ruleModal.addEventListener('click', (event) => {
      if (event.target === ruleModal) {
        closeRuleModal();
      }
    });
  }

  if (showNotificationsToggle) {
    showNotificationsToggle.addEventListener('change', (event) => {
      updateSetting('showNotifications', event.target.checked);
    });
  }
  if (showFloatingButtonToggle) {
    showFloatingButtonToggle.addEventListener('change', (event) => {
      updateSetting('showFloatingButton', event.target.checked);
    });
  }
  if (collectStatsToggle) {
    collectStatsToggle.addEventListener('change', (event) => {
      updateSetting('collectStats', event.target.checked);
    });
  }
  if (debugNetworkModeToggle) {
    debugNetworkModeToggle.addEventListener('change', (event) => {
      updateSetting('debugNetworkMode', event.target.checked);
    });
  }

  statCards.forEach((card) => {
    card.addEventListener('click', () => openLogModal(card.dataset.filter || 'total'));
  });

  if (clearLogButton) {
    clearLogButton.addEventListener('click', handleClearLog);
  }

  if (activityFilters) {
    activityFilters.querySelectorAll('button').forEach((button) => {
      button.addEventListener('click', () => openLogModal(button.dataset.filter || 'total'));
    });
  }

  document.querySelectorAll('.tab-btn').forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeImportExportModal();
      closeRuleModal();
    }
  });

  document.querySelectorAll('.setting-toggle-button').forEach((button) => {
    button.addEventListener('click', () => toggleSettingDescription(button));
  });

}

function bindTextareaScrollLock() {
  document.querySelectorAll('.modal textarea, #exportData, #importData').forEach((textarea) => {
    textarea.addEventListener('wheel', (event) => {
      const canScroll = textarea.scrollHeight > textarea.clientHeight;
      if (!canScroll) {
        return;
      }
      event.stopPropagation();
    }, { passive: true });
  });
}

function loadAllData() {
  loadSettings(() => {
    loadExtensionStatus();
    loadRules();
    loadStats();
    loadEnabledSites();
    getCurrentSite();
  });
}

function loadSettings(callback = () => { }) {
  chrome.storage.sync.get(['userSettings'], (result) => {
    userSettings = {
      ...DEFAULT_SETTINGS,
      ...(result.userSettings || {})
    };
    applySettingsToUI();
    callback();
  });
}

function applySettingsToUI() {
  if (showNotificationsToggle) {
    showNotificationsToggle.checked = userSettings.showNotifications !== false;
  }
  if (showFloatingButtonToggle) {
    showFloatingButtonToggle.checked = userSettings.showFloatingButton !== false;
  }
  if (collectStatsToggle) {
    collectStatsToggle.checked = userSettings.collectStats !== false;
  }
  if (debugNetworkModeToggle) {
    debugNetworkModeToggle.checked = userSettings.debugNetworkMode === true;
  }
}

function updateSetting(key, value) {
  if (userSettings[key] === value) {
    return;
  }
  userSettings = {
    ...userSettings,
    [key]: value
  };
  chrome.storage.sync.set({ userSettings }, () => {
    if (chrome.runtime.lastError) {
      showStatus('Failed to update settings.', 'error', { force: true });
      return;
    }

    applySettingsToUI();
    if (key === 'showNotifications' && !value) {
      if (statusBanner) {
        statusBanner.classList.add('hidden');
      }
    }
    if (key === 'collectStats') {
      if (!value) {
        resetStatsState({ persist: true });
      } else {
        resetStatsState();
        loadStats();
      }
    }
    const label = SETTING_LABELS[key] || key;
    const statusType = value ? 'success' : 'error';
    const shouldForceToast = key === 'showNotifications';
    showStatus(`${label} ${value ? 'enabled' : 'disabled'}.`, statusType, { force: shouldForceToast });
  });
  chrome.runtime.sendMessage({ action: 'settingsUpdated', preferences: userSettings });
}
function loadExtensionStatus() {
  chrome.storage.sync.get(['extensionEnabled'], (result) => {
    const stored = result.extensionEnabled;
    extensionEnabled = typeof stored === 'boolean' ? stored : false;
    if (stored === undefined) {
      chrome.storage.sync.set({ extensionEnabled });
    }
    if (extensionToggle) {
      extensionToggle.checked = extensionEnabled;
    }
    updateExtensionToggleUI();
  });
}

function updateExtensionToggleUI() {
  extensionStateText.textContent = extensionEnabled ? 'ON' : 'OFF';
  extensionStateText.classList.toggle('text-muted', !extensionEnabled);
  document.body.classList.toggle('extension-off', !extensionEnabled);
}

function handleExtensionToggle(event) {
  extensionEnabled = event.target.checked;
  updateExtensionToggleUI();

  chrome.runtime.sendMessage(
    { action: 'setExtensionEnabled', enabled: extensionEnabled },
    (response) => {
      if (!response || !response.success) {
        // Revert UI if background failed to handle request.
        extensionEnabled = !extensionEnabled;
        extensionToggle.checked = extensionEnabled;
        updateExtensionToggleUI();
        showStatus('Unable to update extension state.', 'error');
      } else {
        showStatus(`Extension ${extensionEnabled ? 'enabled' : 'disabled'}.`, extensionEnabled ? 'success' : 'error');
      }
    }
  );
}

function loadRules() {
  chrome.storage.sync.get(['redirectRules'], (result) => {
    redirectRules = Array.isArray(result.redirectRules)
      ? result.redirectRules.map(applyRuleDefaults)
      : [];
    renderRules();
  });
}

function loadStats() {
  chrome.storage.local.get(['requestStats'], (result) => {
    if (result.requestStats) {
      requestStatsState = {
        total: result.requestStats.total || 0,
        success: result.requestStats.success || 0,
        failed: result.requestStats.failed || 0
      };
      updateStatsUI();
    } else {
      resetStatsState();
    }
  });
}

function updateStatsUI() {
  if (statsTotalNode) {
    statsTotalNode.textContent = requestStatsState.total;
  }
  if (statsSuccessNode) {
    statsSuccessNode.textContent = requestStatsState.success;
  }
  if (statsFailedNode) {
    statsFailedNode.textContent = requestStatsState.failed;
  }
  if (activityTotalNode) {
    activityTotalNode.textContent = requestStatsState.total;
  }
  if (activitySuccessNode) {
    activitySuccessNode.textContent = requestStatsState.success;
  }
  if (activityFailedNode) {
    activityFailedNode.textContent = requestStatsState.failed;
  }
}

function loadEnabledSites() {
  chrome.runtime.sendMessage({ action: 'getEnabledSites' }, (response) => {
    if (response && response.enabledSites) {
      enabledSites = response.enabledSites;
      renderEnabledSites();
    }
  });
}

function getCurrentSite() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs || !tabs[0] || !tabs[0].url) {
      if (currentHostnameLabel) {
        currentHostnameLabel.textContent = 'Unavailable';
      }
      return;
    }

    try {
      const url = new URL(tabs[0].url);
      currentTabId = tabs[0].id || null;
      currentHostname = url.hostname;
      if (currentHostnameLabel) {
        currentHostnameLabel.textContent = currentHostname;
      }

      chrome.runtime.sendMessage(
        { action: 'getSiteStatus', hostname: currentHostname },
        (response) => {
          if (response) {
            currentSiteToggle.checked = response.enabled;
          }
        }
      );
    } catch (error) {
      if (currentHostnameLabel) {
        currentHostnameLabel.textContent = 'Invalid URL';
      }
    }
  });
}

function renderEnabledSites() {
  if (!enabledSitesContainer) {
    return;
  }
  const sites = Object.keys(enabledSites).filter((site) => enabledSites[site]);
  updateCountLabel(totalSitesCountLabel, sites.length, 'site');

  if (sites.length === 0) {
    enabledSitesContainer.innerHTML = '<div class="pill-empty">No sites enabled yet. Use the toggle above to add this domain.</div>';
    return;
  }

  enabledSitesContainer.innerHTML = '';
  sites.forEach((site) => {
    const pill = document.createElement('div');
    pill.className = 'pill';

    const label = document.createElement('span');
    label.className = 'pill-label';
    label.textContent = site;
    pill.appendChild(label);

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'pill-remove';
    removeButton.textContent = 'Remove';
    removeButton.addEventListener('click', () => removeSite(site));
    pill.appendChild(removeButton);

    enabledSitesContainer.appendChild(pill);
  });
}

function handleCurrentSiteToggle(event) {
  chrome.runtime.sendMessage(
    { action: 'toggleSite', hostname: currentHostname, tabId: currentTabId },
    (response) => {
      if (response && response.success) {
        enabledSites[currentHostname] = response.enabled;
        renderEnabledSites();
        const statusType = response.enabled ? 'success' : 'error';
        showStatus(
          `${response.enabled ? 'Enabled' : 'Disabled'} redirect rules for ${currentHostname}.`,
          statusType
        );
      } else {
        // Revert toggle if update fails.
        event.target.checked = !event.target.checked;
        showStatus('Unable to update this site.', 'error');
      }
    }
  );
}

function removeSite(site) {
  enabledSites[site] = false;
  chrome.storage.sync.set({ enabledSites }, () => {
    if (chrome.runtime.lastError) {
      showStatus('Failed to update sites.', 'error');
      return;
    }

    if (site === currentHostname) {
      currentSiteToggle.checked = false;
    }
    renderEnabledSites();
    showStatus(`Removed ${site} from enabled sites.`, 'error');
  });
}

function handleClearAllSites() {
  if (!confirm('Clear all enabled sites?')) {
    return;
  }

  enabledSites = {};
  chrome.storage.sync.set({ enabledSites }, () => {
    currentSiteToggle.checked = false;
    renderEnabledSites();
    showStatus('All enabled sites cleared.', 'warning');
  });
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-content').forEach((content) => {
    content.classList.toggle('hidden', content.dataset.content !== tabName);
  });
}

function addNewRule() {
  openRuleModal();
}

function renderRules() {
  rulesContainer.innerHTML = '';

  if (redirectRules.length === 0) {
    rulesContainer.innerHTML = `
      <div class="empty-state">
        <span>No redirect rules yet.</span>
        <button class="primary-button create-rule">Create your first rule</button>
      </div>
    `;
    const createButton = rulesContainer.querySelector('.create-rule');
    if (createButton) {
      createButton.addEventListener('click', addNewRule);
    }
    updateCurrentRuleSummary();
    return;
  }

  const rankedRules = redirectRules
    .map((rule, index) => ({ rule, index }))
    .sort((a, b) => {
      const aPinned = a.rule.pinned === true;
      const bPinned = b.rule.pinned === true;
      if (aPinned && bPinned) {
        return (a.rule.pinnedAt || 0) - (b.rule.pinnedAt || 0);
      }
      if (aPinned !== bPinned) {
        return aPinned ? -1 : 1;
      }
      return a.index - b.index;
    });

  rankedRules.forEach(({ rule, index }) => {
    const ruleCard = document.createElement('div');
    ruleCard.className = 'rule-card';

    const sourcePreview = buildUrlPreview(
      rule.sourceProtocol,
      rule.sourceDomain,
      rule.sourcePort,
      rule.sourcePath
    );
    const targetPreview = buildUrlPreview(
      rule.targetProtocol,
      rule.targetDomain,
      rule.targetPort,
      rule.targetPath
    );

    const title = escapeHTML(rule.name || `Rule #${index + 1}`);
    const pinTitle = escapeHTML(rule.pinned ? 'Unpin rule' : 'Pin rule to top');
    const isExpanded = rule.showDetails === true;
    ruleCard.innerHTML = `
      <div class="rule-card-inner">
        <div class="rule-card-header">
          <div class="rule-header-left">
            <button class="rule-pin ${rule.pinned ? 'active' : ''}" type="button" title="${pinTitle}" aria-pressed="${rule.pinned ? 'true' : 'false'}" data-index="${index}">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3.25l2.16 4.37 4.82.7-3.49 3.4.82 4.78L12 14.88l-4.31 2.26.82-4.78-3.49-3.4 4.82-.7z" />
              </svg>
            </button>
            <button class="rule-name-toggle" type="button" data-index="${index}" aria-expanded="${isExpanded ? 'true' : 'false'}" aria-controls="rule-details-${index}">
              <span class="rule-title">${title}</span>
              <span class="caret" aria-hidden="true">${isExpanded ? 'v' : '>'}</span>
            </button>
          </div>
          <div class="rule-controls">
            <label class="switch rule-toggle" data-index="${index}">
              <input type="checkbox" ${rule.enabled ? 'checked' : ''}>
              <span class="switch-track">
                <span class="switch-thumb"></span>
              </span>
            </label>
            <button type="button" class="rule-edit" data-index="${index}">Edit</button>
            <button type="button" class="rule-delete" data-index="${index}">Delete</button>
          </div>
        </div>
        <div class="rule-preview ${isExpanded ? 'visible' : 'collapsed'}" id="rule-details-${index}" data-index="${index}">
          <div class="rule-preview-line" data-label="Source">
            <span class="rule-preview-url">${escapeHTML(sourcePreview)}</span>
          </div>
          <div class="rule-preview-line" data-label="Target">
            <span class="rule-preview-arrow" aria-hidden="true">&rarr;</span>
            <span class="rule-preview-url">${escapeHTML(targetPreview)}</span>
          </div>
        </div>
      </div>
    `;
    const toggleInput = ruleCard.querySelector('.rule-toggle input');
    toggleInput.addEventListener('change', (event) => handleRuleToggle(event, index));

    const editButton = ruleCard.querySelector('.rule-edit');
    editButton.addEventListener('click', () => openRuleModal(index));

    const deleteButton = ruleCard.querySelector('.rule-delete');
    deleteButton.addEventListener('click', () => deleteRule(index));

    const pinButton = ruleCard.querySelector('.rule-pin');
    if (pinButton) {
      pinButton.addEventListener('click', () => toggleRulePin(index));
    }

    const detailsToggle = ruleCard.querySelector('.rule-name-toggle');
    if (detailsToggle) {
      detailsToggle.addEventListener('click', () => toggleRuleDetails(index));
    }

    rulesContainer.appendChild(ruleCard);
  });

  updateCurrentRuleSummary();
}

function updateCurrentRuleSummary() {
  if (!currentSiteRulesList) {
    return;
  }
  const enabledRulesList = redirectRules.filter((rule) => rule.enabled !== false);
  updateCountLabel(totalRulesCountLabel, enabledRulesList.length, 'rule');
  if (enabledRulesList.length === 0) {
    currentSiteRulesList.innerHTML = '<div class="pill-empty">No enabled rules yet. Create a rule to start redirecting.</div>';
    return;
  }

  currentSiteRulesList.innerHTML = '';
  enabledRulesList.slice(0, 6).forEach((rule) => {
    const pill = document.createElement('div');
    pill.className = 'pill';
    const label = document.createElement('span');
    label.className = 'pill-label';
    const ruleIndex = redirectRules.indexOf(rule);
    const fallbackName = rule.name || `Rule #${ruleIndex + 1}`;
    label.textContent = fallbackName;
    pill.appendChild(label);

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'pill-remove';
    removeButton.textContent = 'Remove';
    removeButton.addEventListener('click', (event) => {
      event.stopPropagation();
      deleteRule(ruleIndex);
    });
    pill.appendChild(removeButton);
    const sourcePreview = buildUrlPreview(
      rule.sourceProtocol,
      rule.sourceDomain,
      rule.sourcePort,
      rule.sourcePath
    );
    const targetPreview = buildUrlPreview(
      rule.targetProtocol,
      rule.targetDomain,
      rule.targetPort,
      rule.targetPath
    );
    pill.title = `${sourcePreview} => ${targetPreview}`;
    currentSiteRulesList.appendChild(pill);
  });

  if (enabledRulesList.length > 6) {
    const remaining = enabledRulesList.length - 6;
    const morePill = document.createElement('div');
    morePill.className = 'pill';
    morePill.textContent = `+${remaining} more`;
    currentSiteRulesList.appendChild(morePill);
  }
}

function updateCountLabel(node, value, label) {
  if (!node) {
    return;
  }
  const suffix = value === 1 ? '' : 's';
  node.textContent = `${value} ${label}${suffix}`;
}

function handleClearAllRules() {
  if (!confirm('Remove all enabled rules? This cannot be undone.')) {
    return;
  }
  redirectRules = [];
  currentSiteRulesList.innerHTML = '<div class="pill-empty">No enabled rules yet. Create a rule to start redirecting.</div>';
  updateCountLabel(totalRulesCountLabel, 0, 'rule');
  renderRules();
  handleSaveAllRules('All rules cleared.', 'warning');
}

function buildUrlPreview(protocol = 'https', domain = '', port = '', path = '/*') {
  const safeDomain = domain || 'domain';
  const safePath = path || '/*';
  const portSegment = port ? `:${port}` : '';
  const safeProtocol = protocol || 'https';
  return `${safeProtocol}://${safeDomain}${portSegment}${safePath}`;
}

function applyRuleDefaults(rule = {}) {
  const normalized = { ...rule };
  if (typeof normalized.autoBypassCors === 'undefined') {
    normalized.autoBypassCors = true;
  }
  normalized.pinned = normalized.pinned === true;
  normalized.pinnedAt = normalized.pinned ? (normalized.pinnedAt || Date.now()) : null;
  normalized.showDetails = normalized.showDetails === true;
  return normalized;
}

function createEmptyRule() {
  const nextIndex = redirectRules.length + 1;
  return {
    id: Date.now(),
    name: `Rule #${nextIndex}`,
    enabled: true,
    sourceProtocol: 'https',
    sourceDomain: '',
    sourcePort: '',
    sourcePath: '/*',
    targetProtocol: 'https',
    targetDomain: '',
    targetPort: '',
    targetPath: '/*',
    autoBypassCors: true,
    pinned: false,
    pinnedAt: null,
    showDetails: false
  };
}

function toggleRulePin(index) {
  const targetRule = redirectRules[index];
  if (!targetRule) {
    return;
  }
  const shouldPin = !(targetRule.pinned === true);
  targetRule.pinned = shouldPin;
  targetRule.pinnedAt = shouldPin ? Date.now() : null;
  renderRules();
  const message = `Rule "${targetRule.name || `Rule #${index + 1}`}" ${shouldPin ? 'pinned to top' : 'unpinned'}.`;
  handleSaveAllRules(message, 'success');
}

function toggleRuleDetails(index) {
  const targetRule = redirectRules[index];
  if (!targetRule) {
    return;
  }
  targetRule.showDetails = !(targetRule.showDetails === true);
  renderRules();
}

function toggleSettingDescription(button) {
  if (!button) {
    return;
  }
  const card = button.closest('.setting-card');
  if (!card) {
    return;
  }
  const expanded = card.classList.toggle('expanded');
  button.setAttribute('aria-expanded', expanded ? 'true' : 'false');
}

function populateRuleForm(rule) {
  if (!ruleForm) {
    return;
  }
  document.getElementById('ruleNameInput').value = rule.name || '';
  if (ruleEnabledInput) {
    ruleEnabledInput.checked = rule.enabled !== false;
    updateRuleModalToggle(ruleEnabledInput.checked);
  }
  document.getElementById('ruleSourceProtocol').value = rule.sourceProtocol || 'https';
  document.getElementById('ruleSourceDomain').value = rule.sourceDomain || '';
  document.getElementById('ruleSourcePort').value = rule.sourcePort || '';
  document.getElementById('ruleSourcePath').value = rule.sourcePath || '/*';
  document.getElementById('ruleTargetProtocol').value = rule.targetProtocol || 'https';
  document.getElementById('ruleTargetDomain').value = rule.targetDomain || '';
  document.getElementById('ruleTargetPort').value = rule.targetPort || '';
  document.getElementById('ruleTargetPath').value = rule.targetPath || '/*';
  if (ruleAutoBypassCorsInput) {
    ruleAutoBypassCorsInput.checked = rule.autoBypassCors !== false;
  }
}

function readRuleForm() {
  if (!ruleForm) {
    return null;
  }
  return {
    name: document.getElementById('ruleNameInput').value.trim(),
    enabled: ruleEnabledInput ? ruleEnabledInput.checked : true,
    sourceProtocol: document.getElementById('ruleSourceProtocol').value || 'https',
    sourceDomain: document.getElementById('ruleSourceDomain').value.trim(),
    sourcePort: document.getElementById('ruleSourcePort').value.trim(),
    sourcePath: document.getElementById('ruleSourcePath').value.trim() || '/*',
    targetProtocol: document.getElementById('ruleTargetProtocol').value || 'https',
    targetDomain: document.getElementById('ruleTargetDomain').value.trim(),
    targetPort: document.getElementById('ruleTargetPort').value.trim(),
    targetPath: document.getElementById('ruleTargetPath').value.trim() || '/*',
    autoBypassCors: ruleAutoBypassCorsInput ? ruleAutoBypassCorsInput.checked : true
  };
}

function openRuleModal(index = null) {
  if (!ruleModal) {
    return;
  }
  editingRuleIndex = index;
  if (index !== null && redirectRules[index]) {
    ruleDraft = applyRuleDefaults({ ...redirectRules[index] });
    ruleModalTitle.textContent = 'Edit redirect rule';
  } else {
    ruleDraft = createEmptyRule();
    ruleModalTitle.textContent = 'New rule';
  }
  if (ruleModalSave) {
    ruleModalSave.textContent = index !== null ? 'Update' : 'Save';
  }
  populateRuleForm(ruleDraft);
  ruleModal.classList.remove('hidden');
}

function closeRuleModal() {
  if (!ruleModal) {
    return;
  }
  ruleModal.classList.add('hidden');
  editingRuleIndex = null;
  ruleDraft = null;
  if (ruleForm) {
    ruleForm.reset();
  }
  if (ruleEnabledInput) {
    ruleEnabledInput.checked = true;
    updateRuleModalToggle(true);
  }
  if (ruleAutoBypassCorsInput) {
    ruleAutoBypassCorsInput.checked = true;
  }
  if (ruleModalSave) {
    ruleModalSave.textContent = 'Save';
  }
}

function updateRuleModalToggle(isEnabled) {
  if (ruleEnabledCaption) {
    ruleEnabledCaption.textContent = isEnabled ? 'ENABLED' : 'DISABLED';
    ruleEnabledCaption.classList.toggle('is-disabled', !isEnabled);
  }
  if (ruleHeaderActions) {
    ruleHeaderActions.classList.toggle('is-disabled', !isEnabled);
  }
}

function handleRuleModalSubmit(event) {
  if (event) {
    event.preventDefault();
  }
  if (!ruleForm) {
    return;
  }

  const formValues = readRuleForm();
  if (!formValues) {
    return;
  }

  if (!formValues.sourceDomain || !formValues.targetDomain) {
    showStatus('Source and target domains are required.', 'warning', { force: true });
    return;
  }

  const payload = {
    ...(ruleDraft || {}),
    ...formValues,
    name: formValues.name || (ruleDraft ? ruleDraft.name : '') || `Rule #${redirectRules.length + 1}`
  };

  if (editingRuleIndex === null) {
    payload.id = Date.now();
    redirectRules.push(payload);
    renderRules();
    handleSaveAllRules(`Rule "${payload.name}" created.`, 'success');
  } else if (redirectRules[editingRuleIndex]) {
    payload.id = redirectRules[editingRuleIndex].id || payload.id || Date.now();
    redirectRules[editingRuleIndex] = payload;
    renderRules();
    handleSaveAllRules(`Rule "${payload.name}" updated.`, 'success');
  }

  closeRuleModal();
}

function handleRuleToggle(event, index) {
  const isEnabled = event.target.checked;
  redirectRules[index].enabled = isEnabled;

  handleSaveAllRules(
    `Rule "${redirectRules[index].name || `Rule #${index + 1}`}" ${isEnabled ? 'enabled' : 'disabled'}.`,
    isEnabled ? 'success' : 'error'
  );

  updateCurrentRuleSummary();
}

function deleteRule(index) {
  if (!confirm('Delete this rule?')) {
    return;
  }
  const removedRule = redirectRules.splice(index, 1)?.[0];
  renderRules();
  handleSaveAllRules(`Rule "${removedRule?.name || `Rule #${index + 1}`}" removed.`, 'error');
}

function handleSaveAllRules(messageOverride = null, statusType = 'success') {
  const payload = redirectRules || [];

  chrome.storage.sync.set({ redirectRules }, () => {
    if (chrome.runtime.lastError) {
      showStatus('Failed to save rules.', 'error');
      return;
    }
    const defaultMessage = `Saved ${payload.length} rule${payload.length === 1 ? '' : 's'}.`;
    showStatus(messageOverride || defaultMessage, statusType);
    chrome.runtime.sendMessage({ action: 'getRules' });
  });
}

function openLogModal(filter = 'total') {
  if (!logPanel || !logList) {
    return;
  }

  switchTab('activity');
  currentLogFilter = filter;
  updateLogModalTitle();
  syncActivityFilterChips();
  logList.innerHTML = '<div class="log-empty">Loading...</div>';
  if (clearLogButton) {
    clearLogButton.disabled = true;
  }

  chrome.runtime.sendMessage({ action: 'getRedirectLog' }, (response) => {
    if (chrome.runtime.lastError) {
      redirectLog = [];
      renderLogList();
      return;
    }

    const payload = response || {};
    redirectLog = Array.isArray(payload.recentRedirects) ? payload.recentRedirects : [];

    if (payload.requestStats) {
      requestStatsState = {
        total: payload.requestStats.total || 0,
        success: payload.requestStats.success || 0,
        failed: payload.requestStats.failed || 0
      };
      updateStatsUI();
    }

    renderLogList();
  });
}

function handleClearLog() {
  chrome.runtime.sendMessage({ action: 'clearRedirectLog' }, (response) => {
    if (!response || !response.success) {
      showStatus('Unable to clear redirect log.', 'error');
      return;
    }
    redirectLog = [];
    renderLogList();
    showStatus('Redirect log cleared.', 'warning');
  });
}

function renderLogList() {
  if (!logList) {
    return;
  }
  if (userSettings.collectStats === false) {
    if (clearLogButton) {
      clearLogButton.disabled = true;
    }
    logList.innerHTML = '<div class="log-empty">Enable "Collect statistics" to start logging redirects.</div>';
    return;
  }

  const total = redirectLog.length;
  const filtered = getFilteredRedirects();

  if (clearLogButton) {
    clearLogButton.disabled = total === 0;
  }

  if (total === 0) {
    logList.innerHTML = '<div class="log-empty">Redirect activity will appear here.</div>';
    return;
  }

  if (filtered.length === 0) {
    const emptyMessage = currentLogFilter === 'success'
      ? 'No successful redirects yet.'
      : 'No failed redirects yet.';
    logList.innerHTML = `<div class="log-empty">${emptyMessage}</div>`;
    return;
  }

  logList.innerHTML = filtered.map(buildLogItem).join('');
  logList.scrollTop = 0;
}

function getFilteredRedirects() {
  if (currentLogFilter === 'success') {
    return redirectLog.filter((entry) => entry.status === 'success');
  }
  if (currentLogFilter === 'failed') {
    return redirectLog.filter((entry) => entry.status === 'failed');
  }
  return redirectLog;
}

function syncActivityFilterChips() {
  if (!activityFilters) {
    return;
  }
  activityFilters.querySelectorAll('button').forEach((button) => {
    button.classList.toggle('active', button.dataset.filter === currentLogFilter);
  });
}

function buildLogItem(entry) {
  const status = entry.status || 'pending';
  const statusLabel = formatStatusLabel(status);
  const timeAgo = formatTimeAgo(entry.timestamp);
  const statusCodeNote = entry.statusCode ? ` | Status: ${escapeHTML(String(entry.statusCode))}` : '';
  const errorNote = status === 'failed' && entry.error
    ? `<div class="log-note">Error: ${escapeHTML(entry.error)}</div>`
    : '';

  return `
    <div class="log-item">
      <div class="log-header">
        <span class="log-title">${escapeHTML((entry.method || 'GET').toUpperCase())} - ${escapeHTML(entry.ruleName || 'Unnamed rule')}</span>
        <span class="log-status ${status}">${statusLabel}</span>
      </div>
      <div class="log-meta">
        <span>Site: ${escapeHTML(entry.site || 'unknown')}</span>
        <span>${timeAgo}</span>${statusCodeNote}
      </div>
      <div class="log-path">
        <span class="log-url log-source">${escapeHTML(entry.sourceUrl || '')}</span>
        <span class="log-url log-target">${escapeHTML(entry.targetUrl || '')}</span>
      </div>
      ${errorNote}
    </div>
  `;
}

function updateLogModalTitle() {
  if (!logModalTitle) {
    return;
  }
  logModalTitle.textContent = 'Redirect Activity';
}

function escapeHTML(value) {
  return (value ?? '').toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatStatusLabel(status) {
  if (status === 'success') {
    return 'Success';
  }
  if (status === 'failed') {
    return 'Failed';
  }
  return 'Pending';
}

function formatTimeAgo(timestamp) {
  if (!timestamp) {
    return 'Unknown time';
  }
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 5) {
    return 'Just now';
  }
  if (seconds < 60) {
    return `${seconds}s ago`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function showStatus(message, type = 'success', options = {}) {
  if (!statusBanner) {
    return;
  }

  const force = typeof options === 'object' && options.force === true;
  if (userSettings.showNotifications === false && !force) {
    return;
  }

  if (statusTimer) {
    clearTimeout(statusTimer);
  }

  const statusClass = STATUS_TYPES[type] || STATUS_TYPES.success;
  statusBanner.textContent = message;
  statusBanner.className = `status ${statusClass}`;
  statusBanner.classList.remove('hidden');

  statusTimer = setTimeout(() => {
    statusBanner.classList.add('hidden');
  }, 3000);
}

function resetAllData() {
  if (!confirm('This will delete all rules, enabled sites, and statistics. Continue?')) {
    return;
  }

  chrome.storage.sync.clear(() => {
    chrome.storage.local.clear(() => {
      redirectRules = [];
      enabledSites = {};
      userSettings = { ...DEFAULT_SETTINGS };
      extensionEnabled = false;
      chrome.storage.sync.set({ userSettings, enabledSites: {}, extensionEnabled, redirectRules: [] });
      if (extensionToggle) {
        extensionToggle.checked = extensionEnabled;
      }
      updateExtensionToggleUI();
      if (currentSiteToggle) {
        currentSiteToggle.checked = false;
      }
      resetStatsState();
      renderRules();
      renderEnabledSites();
      applySettingsToUI();
      chrome.runtime.sendMessage({ action: 'settingsUpdated', preferences: userSettings });
      showStatus('All extension data has been cleared.', 'warning');
    });
  });
}

function openImportExportModal() {
  if (!importExportModal || !exportDataField) {
    return;
  }

  exportDataField.value = JSON.stringify(redirectRules, null, 2);
  importExportModal.classList.remove('hidden');
}

function closeImportExportModal() {
  if (importExportModal) {
    importExportModal.classList.add('hidden');
  }
}

function copyExportedRules() {
  if (!exportDataField) {
    return;
  }
  const value = exportDataField.value;

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(value).then(() => {
      showStatus('Copied export data to clipboard.', 'success');
    }).catch(() => {
      fallbackCopy(exportDataField);
    });
  } else {
    fallbackCopy(exportDataField);
  }
}

function fallbackCopy(textarea) {
  textarea.select();
  document.execCommand('copy');
  showStatus('Copied export data to clipboard.', 'success');
}

function handleImportRules() {
  if (!importDataField) {
    showStatus('Import field is unavailable.', 'error');
    return;
  }
  const raw = importDataField.value.trim();

  if (!raw) {
    showStatus('Paste rule JSON to import.', 'error');
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error('Invalid format');
    }

    redirectRules = parsed.map((rule, index) => applyRuleDefaults({
      id: rule.id || Date.now() + index,
      name: rule.name || `Imported rule #${index + 1}`,
      enabled: rule.enabled !== false,
      collapsed: rule.collapsed !== undefined ? rule.collapsed : true,
      sourceProtocol: rule.sourceProtocol || 'https',
      sourceDomain: rule.sourceDomain || '',
      sourcePort: rule.sourcePort || '',
      sourcePath: rule.sourcePath || '/*',
      targetProtocol: rule.targetProtocol || 'https',
      targetDomain: rule.targetDomain || '',
      targetPort: rule.targetPort || '',
      targetPath: rule.targetPath || '/*',
      autoBypassCors: rule.autoBypassCors !== false,
      pinned: rule.pinned === true,
      pinnedAt: rule.pinned ? (rule.pinnedAt || Date.now()) : null,
      showDetails: rule.showDetails === true
    }));

    renderRules();
    closeImportExportModal();
    handleSaveAllRules('Rules imported and saved.', 'success');
  } catch (error) {
    showStatus('Invalid JSON format. Please check your data.', 'error');
  }
}
