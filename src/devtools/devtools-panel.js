// DevTools Panel for API Redirector

// Store all requests
let allRequests = [];
let autoRefreshTimer = null;
let runtimeUnavailable = false;

// Wait for DOM
document.addEventListener('DOMContentLoaded', function() {
    function stopAutoRefresh() {
        if (autoRefreshTimer) {
            clearInterval(autoRefreshTimer);
            autoRefreshTimer = null;
        }
    }

    function isRuntimeInvalidationError(message) {
        const text = String(message || '').toLowerCase();
        return text.includes('extension context invalidated') ||
            text.includes('receiving end does not exist') ||
            text.includes('message port closed');
    }

    function showRuntimeUnavailableState(message) {
        updateStatus('Disconnected');
        const list = document.getElementById('requestList');
        if (list) {
            list.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">*</div>
                    <h3>Extension context is unavailable</h3>
                    <p>${escapeHtml(message || 'Please close and reopen DevTools panel after reloading the extension.')}</p>
                </div>
            `;
        }
        resetDetailsPanel();
    }

    function handleRuntimeFailure(message) {
        if (runtimeUnavailable) {
            return;
        }
        runtimeUnavailable = true;
        stopAutoRefresh();
        showRuntimeUnavailableState(message);
    }

    function sendRuntimeMessage(payload, onSuccess) {
        if (runtimeUnavailable) {
            return;
        }
        if (!chrome?.runtime?.id || typeof chrome.runtime.sendMessage !== 'function') {
            handleRuntimeFailure('Extension context invalidated.');
            return;
        }

        try {
            chrome.runtime.sendMessage(payload, (response) => {
                if (chrome.runtime.lastError) {
                    const message = chrome.runtime.lastError.message || 'Runtime message failed.';
                    if (isRuntimeInvalidationError(message)) {
                        handleRuntimeFailure(message);
                        return;
                    }
                    console.warn('Runtime message failed:', message);
                    return;
                }
                if (typeof onSuccess === 'function') {
                    onSuccess(response);
                }
            });
        } catch (error) {
            const message = error && error.message ? error.message : String(error);
            if (isRuntimeInvalidationError(message)) {
                handleRuntimeFailure(message);
                return;
            }
            console.warn('Runtime send error:', message);
        }
    }

    // Load real requests from background
    function mapRequestFromBackground(req = {}) {
        const rawStatus = (req.status || '').toLowerCase();
        let normalizedStatus = 'pending';
        if (req.error) {
            normalizedStatus = 'failed';
        } else if (rawStatus === 'success' || (req.statusCode >= 200 && req.statusCode < 300)) {
            normalizedStatus = 'success';
        } else if (rawStatus === 'failed') {
            normalizedStatus = 'failed';
        } else if (rawStatus === 'pending') {
            normalizedStatus = 'pending';
        }

        return {
            id: req.requestId || ('req_' + Date.now() + '_' + Math.random().toString(16).slice(2)),
            method: req.method || 'GET',
            source: req.sourceUrl || req.originalUrl || '',
            target: req.targetUrl || req.redirectUrl || '',
            status: normalizedStatus,
            code: req.statusCode || null,
            time: req.timestamp ? new Date(req.timestamp).toLocaleTimeString() : new Date().toLocaleTimeString(),
            headers: req.requestHeaders || {},
            responseHeaders: req.responseHeaders || {},
            requestBody: req.requestBody || null,
            body: req.responseBody || req.body || null,
            error: req.error || null
        };
    }

    function loadRealRequests() {
        sendRuntimeMessage({ action: 'getDetailedRequests' }, (response) => {
            const requests = Array.isArray(response && response.requests) ? response.requests : [];
            allRequests = requests.map(mapRequestFromBackground);
            showRequests();
            updateCounts();
            updateStatus('Live Data');
        });
    }
    
    // Auto refresh every 2 seconds
    function startAutoRefresh() {
        if (runtimeUnavailable) {
            return;
        }
        stopAutoRefresh();
        autoRefreshTimer = setInterval(loadRealRequests, 2000);
    }
    
    // Show requests
    function showRequests() {
        applyFilters(); // Use filter system instead of direct rendering
    }
    
    // Show details
    function showDetails(id) {
        const req = allRequests.find(r => r.id === id);
        if (!req) return;
        
        const details = document.getElementById('requestDetails');
        if (!details) return;
        
        details.innerHTML = `
            <div class="details-header">
                <h3>Request Details</h3>
                <span class="details-status ${req.status}">${req.status.toUpperCase()}</span>
            </div>
            <div class="details-content">
                <div class="details-section">
                    <h4>General Information</h4>
                    <div class="details-grid">
                        <div class="details-row">
                            <span class="label">Method:</span>
                            <span class="value method-badge ${req.method.toLowerCase()}">${escapeHtml(req.method)}</span>
                        </div>
                        <div class="details-row">
                            <span class="label">Status Code:</span>
                            <span class="value status-badge ${req.status}">${req.code || 'N/A'}</span>
                        </div>
                        <div class="details-row">
                            <span class="label">Timestamp:</span>
                            <span class="value">${escapeHtml(req.time)}</span>
                        </div>
                        <div class="details-row">
                            <span class="label">Request ID:</span>
                            <span class="value">${escapeHtml(req.id)}</span>
                        </div>
                    </div>
                </div>

                <div class="details-section">
                    <h4>URLs</h4>
                    <div class="details-grid">
                        <div class="details-row">
                            <span class="label">Source URL:</span>
                            <span class="value url-value" title="${escapeAttribute(req.source)}">${escapeHtml(req.source)}</span>
                        </div>
                        <div class="details-row">
                            <span class="label">Target URL:</span>
                            <span class="value url-value" title="${escapeAttribute(req.target)}">${escapeHtml(req.target)}</span>
                        </div>
                    </div>
                </div>
                
                ${req.headers && Object.keys(req.headers).length > 0 ? `
                <div class="details-section">
                    <h4>Request Headers <span class="header-count">(${Object.keys(req.headers).length})</span></h4>
                    <div class="headers-container">
                        ${renderHeaders(req.headers)}
                    </div>
                </div>
                ` : ''}
                
                ${req.responseHeaders && Object.keys(req.responseHeaders).length > 0 ? `
                <div class="details-section">
                    <h4>Response Headers <span class="header-count">(${Object.keys(req.responseHeaders).length})</span></h4>
                    <div class="headers-container">
                        ${renderHeaders(req.responseHeaders)}
                    </div>
                </div>
                ` : ''}
                
                ${req.requestBody ? `
                <div class="details-section">
                    <div class="section-header">
                        <h4>Request Payload</h4>
                        <button class="copy-btn" data-copy-target="request-payload-${req.id}">Copy</button>
                    </div>
                    <div class="payload-container" id="request-payload-${req.id}">
                        ${formatPayload(req.requestBody)}
                    </div>
                </div>
                ` : ''}
                
                ${req.body ? `
                <div class="details-section">
                    <div class="section-header">
                        <h4>Response Body</h4>
                        <button class="copy-btn" data-copy-target="response-body-${req.id}">Copy</button>
                    </div>
                    <div class="payload-container" id="response-body-${req.id}">
                        ${formatPayload(req.body)}
                    </div>
                </div>
                ` : ''}
                
                ${req.error ? `
                <div class="details-section error-section">
                    <h4>Error Details</h4>
                    <div class="error-message">
                        <div class="error-text">${req.error}</div>
                        <div class="error-time">Failed at: ${req.time}</div>
                    </div>
                </div>
                ` : ''}
                
            </div>
        `;
        bindDetailCopyButtons(details);
    }
    
    // Format payload/response body with JSON syntax highlighting
    function formatPayload(data) {
        if (!data) return '<div class="no-data">No data available</div>';
        
        try {
            // Try to parse as JSON
            const parsed = typeof data === 'string' ? JSON.parse(data) : data;
            const formatted = JSON.stringify(parsed, null, 2);
            return `<pre class="json-code"><code class="language-json">${syntaxHighlightJSON(formatted)}</code></pre>`;
        } catch (e) {
            // Not JSON, display as plain text
            const content = typeof data === 'string' ? data : JSON.stringify(data);
            return `<pre class="plain-code"><code>${escapeHtml(content)}</code></pre>`;
        }
    }
    
    // Simple JSON syntax highlighting
    function syntaxHighlightJSON(json) {
        return json.replace(/(&|<|>)/g, (match) => {
            return {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;'
            }[match];
        }).replace(/"(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?/g, (match) => {
            let cls = 'json-string';
            if (match.includes(':')) {
                cls = 'json-key';
            }
            return `<span class="${cls}">${match}</span>`;
        }).replace(/\b(-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)\b/g, '<span class="json-number">$1</span>')
        .replace(/\b(true|false)\b/g, '<span class="json-boolean">$1</span>')
        .replace(/\bnull\b/g, '<span class="json-null">null</span>');
    }
    
    // Escape HTML
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function truncateText(value, maxLength = 40) {
        const text = String(value ?? '');
        if (text.length <= maxLength) {
            return text;
        }
        return text.substring(0, maxLength) + '...';
    }
    
    function escapeAttribute(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    // Enhanced header rendering
    function renderHeaders(headers) {
        if (!headers || typeof headers !== 'object') {
            return '<div class="no-headers">No headers available</div>';
        }

        const headerEntries = Object.entries(headers);
        if (headerEntries.length === 0) {
            return '<div class="no-headers">No headers available</div>';
        }

        return headerEntries.map(([key, value]) => {
            const headerClass = getHeaderClass(key);
            const rawValue = String(value ?? '');
            return `
                <div class="header-row ${headerClass}">
                    <div class="header-key-container">
                        <span class="header-key" title="${escapeAttribute(key)}">${escapeHtml(key)}</span>
                        <span class="header-colon">:</span>
                    </div>
                    <div class="header-value-container">
                        <span class="header-value" title="${escapeAttribute(rawValue)}">${escapeHtml(formatHeaderValue(key, rawValue))}</span>
                        <button class="header-copy" data-copy-text="${escapeAttribute(`${key}: ${rawValue}`)}" title="Copy header">Copy</button>
                    </div>
                </div>
            `;
        }).join('');
    }

    // Get CSS class for header type
    function getHeaderClass(headerName) {
        const name = headerName.toLowerCase();
        if (name.includes('auth')) return 'header-auth';
        if (name.includes('content-type')) return 'header-content-type';
        if (name.includes('cache')) return 'header-cache';
        if (name.includes('cors') || name.includes('access-control')) return 'header-cors';
        if (name.includes('user-agent')) return 'header-user-agent';
        return 'header-standard';
    }
    
    // Format header values for better display
    function formatHeaderValue(key, value) {
        const keyLower = key.toLowerCase();
        
        // Truncate very long values
        if (value.length > 100) {
            return value.substring(0, 100) + '...';
        }
        
        // Format authorization headers
        if (keyLower.includes('authorization') && value.includes('Bearer')) {
            const parts = value.split(' ');
            if (parts.length === 2) {
                const token = parts[1];
                return `${parts[0]} ${token.substring(0, 10)}...${token.substring(token.length - 4)}`;
            }
        }
        
        return value;
    }
    
    // Copy helpers
    function fallbackCopyText(textToCopy) {
        return new Promise((resolve, reject) => {
            try {
                const textarea = document.createElement('textarea');
                textarea.value = textToCopy;
                textarea.setAttribute('readonly', 'readonly');
                textarea.style.position = 'fixed';
                textarea.style.opacity = '0';
                textarea.style.left = '-9999px';
                textarea.style.top = '0';
                document.body.appendChild(textarea);
                textarea.focus();
                textarea.select();
                const success = document.execCommand('copy');
                document.body.removeChild(textarea);
                if (success) {
                    resolve();
                } else {
                    reject(new Error('Fallback copy command failed'));
                }
            } catch (error) {
                reject(error);
            }
        });
    }

    async function copyText(textToCopy) {
        const value = String(textToCopy ?? '');
        if (!value) {
            throw new Error('Nothing to copy');
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
            try {
                await navigator.clipboard.writeText(value);
                return;
            } catch (error) {
                // Continue with legacy fallback when clipboard API is denied in DevTools context.
            }
        }

        await fallbackCopyText(value);
    }

    function updateCopyButtonState(button, success) {
        if (!button) {
            return;
        }
        const originalText = button.dataset.originalText || button.textContent || 'Copy';
        button.dataset.originalText = originalText;
        button.textContent = success ? 'Copied' : 'Failed';
        button.style.background = success ? '#10b981' : '#ef4444';
        setTimeout(() => {
            button.textContent = originalText;
            button.style.background = '';
        }, 900);
    }

    function copyToClipboard(elementIdOrText, isDirectText = false, trigger = null) {
        let textToCopy = '';

        if (isDirectText) {
            textToCopy = String(elementIdOrText || '');
        } else {
            const element = document.getElementById(elementIdOrText);
            if (!element) {
                updateCopyButtonState(trigger, false);
                return;
            }
            textToCopy = element.textContent || element.innerText || '';
        }

        copyText(textToCopy)
            .then(() => updateCopyButtonState(trigger, true))
            .catch((err) => {
                console.error('Failed to copy text:', err);
                updateCopyButtonState(trigger, false);
            });
    }

    function bindDetailCopyButtons(detailsRoot) {
        if (!detailsRoot) {
            return;
        }

        detailsRoot.querySelectorAll('[data-copy-target]').forEach((button) => {
            button.addEventListener('click', () => {
                const targetId = button.getAttribute('data-copy-target');
                copyToClipboard(targetId, false, button);
            });
        });

        detailsRoot.querySelectorAll('[data-copy-text]').forEach((button) => {
            button.addEventListener('click', () => {
                const text = button.getAttribute('data-copy-text') || '';
                copyToClipboard(text, true, button);
            });
        });
    }
    // Update counts
    function updateCounts() {
        const total = allRequests.length;
        const success = allRequests.filter(r => r.status === 'success').length;
        const failed = allRequests.filter(r => r.status === 'failed').length;
        const pending = allRequests.filter(r => r.status === 'pending').length;
        
        const countAll = document.getElementById('countAll');
        const countSuccess = document.getElementById('countSuccess'); 
        const countFailed = document.getElementById('countFailed');
        const countPending = document.getElementById('countPending');
        
        if (countAll) countAll.textContent = total;
        if (countSuccess) countSuccess.textContent = success;
        if (countFailed) countFailed.textContent = failed;
        if (countPending) countPending.textContent = pending;
    }
    
    // Update status badge
    function updateStatus(text) {
        const status = document.getElementById('statusBadge');
        if (status) status.textContent = text;
    }

    function resetDetailsPanel() {
        const details = document.getElementById('requestDetails');
        if (!details) {
            return;
        }
        details.innerHTML = `
            <div class="details-empty">
                <h3>Select a request</h3>
                <p>Choose a request from the list to view details.</p>
            </div>
        `;
    }
    
    // Clear all requests
    function clearRequests() {
        allRequests = [];
        showRequests();
        updateCounts();
        resetDetailsPanel();
        updateStatus('Cleared');
        
        // Also clear from background
        sendRuntimeMessage({ action: 'clearDetailedRequests' });
    }
    
    // Manual refresh
    function refreshData() {
        loadRealRequests();
        updateStatus('Refreshed');
    }
    
    // Apply filters
    function applyFilters() {
        const checkboxes = {
            all: document.getElementById('filterAll'),
            success: document.getElementById('filterSuccess'),
            failed: document.getElementById('filterFailed'),
            pending: document.getElementById('filterPending')
        };
        
        const searchInput = document.getElementById('searchInput');
        const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
        
        let filteredRequests = [...allRequests];
        
        // Apply status filter
        if (!checkboxes.all?.checked) {
            filteredRequests = filteredRequests.filter(req => {
                return (checkboxes[req.status]?.checked) || false;
            });
        }
        
        // Apply search filter
        if (searchTerm) {
            filteredRequests = filteredRequests.filter(req => {
                const searchableText = [
                    req.method,
                    req.source,
                    req.target,
                    req.status
                ].join(' ').toLowerCase();
                return searchableText.includes(searchTerm);
            });
        }
        
        // Render filtered results
        renderFilteredRequests(filteredRequests);
    }
    
    // Render filtered requests
    function renderFilteredRequests(requests) {
        const list = document.getElementById('requestList');
        if (!list) return;
        
        if (requests.length === 0) {
            list.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">*</div>
                    <h3>No matching requests</h3>
                    <p>Try adjusting your filters or search terms.</p>
                </div>
            `;
            return;
        }
        
        list.innerHTML = requests.map(req => {
            // Determine status color based on HTTP status code
            let statusClass = 'status-success';
            if (req.code) {
                if (req.code >= 500) {
                    statusClass = 'status-error';
                } else if (req.code >= 400) {
                    statusClass = 'status-warning';
                }
            }
            
            return `
            <div class="request-item" data-id="${req.id}">
                <div class="request-main">
                    <div class="request-method ${req.method.toLowerCase()}">${escapeHtml(req.method)}</div>
                    <div class="request-url" title="${escapeAttribute(req.source)}">${escapeHtml(truncateText(req.source, 40))}</div>
                    <div class="request-status ${statusClass}">${req.code || req.status}</div>
                    <div class="request-time">${escapeHtml(req.time)}</div>
                </div>
                <div class="request-meta">
                    <span title="${escapeAttribute(req.target)}">-> ${escapeHtml(truncateText(req.target, 40))}</span>
                </div>
            </div>
        `;
        }).join('');
        
        // Add event listeners after creating HTML
        list.querySelectorAll('.request-item').forEach(item => {
            item.addEventListener('click', function() {
                const id = this.getAttribute('data-id');
                showDetails(id);
                
                // Remove previous selection
                list.querySelectorAll('.request-item.selected').forEach(el => {
                    el.classList.remove('selected');
                });
                // Add selection to clicked item
                this.classList.add('selected');
            });
        });
    }

    // Bind buttons and filters
    function bindButtons() {
        const clearBtn = document.getElementById('clearRequests');
        const refreshBtn = document.getElementById('refreshRequests');
        
        if (clearBtn) {
            clearBtn.addEventListener('click', clearRequests);
        }
        
        if (refreshBtn) {
            refreshBtn.addEventListener('click', refreshData);
        }
        
        // Bind filter checkboxes
        const filterCheckboxes = document.querySelectorAll('input[type="checkbox"]');
        filterCheckboxes.forEach(checkbox => {
            checkbox.addEventListener('change', applyFilters);
        });
        
        // Bind search input
        const searchInput = document.getElementById('searchInput');
        if (searchInput) {
            searchInput.addEventListener('input', applyFilters);
        }
    }
    
    // Initialize
    bindButtons();
    showRequests();
    updateCounts();
    updateStatus('Monitoring');
    
    // Load real data and start auto-refresh
    loadRealRequests();
    startAutoRefresh();
    
    window.addEventListener('beforeunload', () => {
        stopAutoRefresh();
    });

});
