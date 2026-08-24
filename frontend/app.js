const searchInput = document.getElementById('search-bar');
const skillsContainer = document.getElementById('skills-container');
const statsContainer = document.getElementById('stats-container');
const filterContainer = document.getElementById('filter-tabs-container');
const counterBadge = document.getElementById('results-counter');
const noResults = document.getElementById('no-results-element');
const loadingSpinner = document.getElementById('loading-spinner');

let skills = [];
let skillVulnerabilities = {};
let installedGemini = new Set();
let installedClaude = new Set();
let installedMeta = {};
let activeSystem = 'gemini';
let currentStatusFilter = 'all';
let currentFilters = new Set();
let currentRepoFilter = 'all';
let searchQuery = '';
let projectPath = '';
let installedGeminiProject = new Set();
let installedClaudeProject = new Set();
let installedGeminiKeys = new Set();
let installedClaudeKeys = new Set();
let installedGeminiProjectKeys = new Set();
let installedClaudeProjectKeys = new Set();
let installedDetails = {};
let skillNameCounts = {};
let skillsByUniqueKey = {};
let isSkillEditorDirty = false;
let allRepositories = [];

function escapeHtml(text) {
    if (!text && text !== 0) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function formatStars(count) {
    if (!count && count !== 0) return '0';
    if (count >= 1000000) return (count / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (count >= 1000) return (count / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return count.toString();
}

async function copyEditorSkillPath() {
    const pathEl = document.getElementById('editor-file-path');
    if (!pathEl) return;
    const rawPath = pathEl.getAttribute('data-raw-path') || pathEl.textContent.replace(/^Ścieżka:\s*/, '').trim();
    if (!rawPath) return;
    try {
        await navigator.clipboard.writeText(rawPath);
        const btn = document.getElementById('editor-copy-path-btn');
        if (btn) {
            const originalHtml = btn.innerHTML;
            btn.innerHTML = '✅ Skopiowano!';
            btn.style.color = '#10b981';
            btn.style.borderColor = 'rgba(16, 185, 129, 0.4)';
            setTimeout(() => {
                btn.innerHTML = originalHtml;
                btn.style.color = '';
                btn.style.borderColor = '';
            }, 2000);
        }
    } catch (err) {
        console.warn("Błąd kopiowania do schowka:", err);
    }
}

function updateNetworkStatus() {
    const badge = document.getElementById('network-status-badge');
    if (!badge) return;
    const isOnline = navigator.onLine;
    if (isOnline) {
        badge.className = 'network-status-badge';
        badge.innerHTML = '<span class="net-dot"></span><span class="net-text">Online</span>';
        badge.title = 'Połączono z siecią (API GitHub aktywne)';
    } else {
        badge.className = 'network-status-badge offline';
        badge.innerHTML = '<span class="net-dot"></span><span class="net-text">Baza lokalna</span>';
        badge.title = 'Tryb offline: pracujesz na lokalnej bazie skilli';
    }
}

window.addEventListener('online', updateNetworkStatus);
window.addEventListener('offline', updateNetworkStatus);

function getSkillInstallStatus(s) {
    const uniqueKey = `${s.repo_name}:${s.path}`;

    // Precyzyjne dopasowanie unikalnego klucza (repozytorium + ścieżka)
    const isGlobalGemini = installedGeminiKeys.has(uniqueKey);
    const isProjGemini = installedGeminiProjectKeys.has(uniqueKey);
    const isInstalledGemini = isGlobalGemini || isProjGemini;

    const isGlobalClaude = installedClaudeKeys.has(uniqueKey);
    const isProjClaude = installedClaudeProjectKeys.has(uniqueKey);
    const isInstalledClaude = isGlobalClaude || isProjClaude;

    const isInstalled = activeSystem === 'gemini' ? isInstalledGemini : isInstalledClaude;
    const isProj = activeSystem === 'gemini' ? isProjGemini : isProjClaude;
    const isGlobal = activeSystem === 'gemini' ? isGlobalGemini : isGlobalClaude;

    // Sprawdzenie czy w systemie zainstalowano wersję tego skilla z innego repozytorium
    let conflictRepo = null;
    if (!isInstalled) {
        const candKeys = [
            `gemini_project:${s.name}`, `gemini_global:${s.name}`,
            `claude_project:${s.name}`, `claude_global:${s.name}`
        ];
        for (const ck of candKeys) {
            const detail = installedDetails[ck];
            if (detail && detail.unique_key && detail.unique_key !== uniqueKey) {
                conflictRepo = detail.repo_name;
                break;
            }
        }
    }

    return {
        uniqueKey,
        isGlobalGemini,
        isProjGemini,
        isInstalledGemini,
        isGlobalClaude,
        isProjClaude,
        isInstalledClaude,
        isInstalled,
        isProj,
        isGlobal,
        conflictRepo
    };
}

// Scroll Lock Management Helper
function updateBodyScrollLock() {
    const activeModals = document.querySelectorAll('.modal-overlay.active, .custom-modal-overlay.active');
    if (activeModals.length > 0) {
        document.body.classList.add('modal-open');
    } else {
        document.body.classList.remove('modal-open');
    }
}

// Custom Theme Alert/Confirm Dialog Helper Functions
function showCustomAlert(title, message, type = 'info') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const okBtn = document.getElementById('custom-dialog-ok');
        const cancelBtn = document.getElementById('custom-dialog-cancel');
        const iconEl = modal.querySelector('.custom-dialog-icon');
        
        let icon = 'ℹ️';
        if (type === 'error') icon = '❌';
        else if (type === 'warning') icon = '⚠️';
        else if (type === 'success') icon = '✅';
        
        if (iconEl) iconEl.textContent = icon;
        titleEl.textContent = title;
        msgEl.textContent = message;
        
        cancelBtn.style.display = 'none';
        modal.classList.add('active');
        updateBodyScrollLock();
        
        const handleOk = () => {
            modal.classList.remove('active');
            updateBodyScrollLock();
            okBtn.removeEventListener('click', handleOk);
            resolve();
        };
        okBtn.addEventListener('click', handleOk);
    });
}

function showCustomConfirm(title, message, okLabel = 'Tak', cancelLabel = 'Nie') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const okBtn = document.getElementById('custom-dialog-ok');
        const cancelBtn = document.getElementById('custom-dialog-cancel');
        const iconEl = modal.querySelector('.custom-dialog-icon');
        
        if (iconEl) iconEl.textContent = '❓';
        titleEl.textContent = title;
        msgEl.textContent = message;
        
        okBtn.textContent = okLabel;
        cancelBtn.textContent = cancelLabel;
        
        cancelBtn.style.display = 'block';
        modal.classList.add('active');
        updateBodyScrollLock();
        
        const handleOk = () => {
            modal.classList.remove('active');
            updateBodyScrollLock();
            cleanup();
            resolve(true);
        };
        
        const handleCancel = () => {
            modal.classList.remove('active');
            updateBodyScrollLock();
            cleanup();
            resolve(false);
        };
        
        const cleanup = () => {
            okBtn.removeEventListener('click', handleOk);
            cancelBtn.removeEventListener('click', handleCancel);
        };
        
        okBtn.addEventListener('click', handleOk);
        cancelBtn.addEventListener('click', handleCancel);
    });
}

function showCustomPrompt(title, message, defaultValue = '') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const okBtn = document.getElementById('custom-dialog-ok');
        const cancelBtn = document.getElementById('custom-dialog-cancel');
        const iconEl = modal.querySelector('.custom-dialog-icon');
        
        if (iconEl) iconEl.textContent = '✏️';
        titleEl.textContent = title;
        
        msgEl.innerHTML = `
            <div style="margin-bottom: 12px;">${message}</div>
            <input type="text" id="custom-prompt-input" value="${defaultValue.replace(/"/g, '&quot;')}" style="width: 100%; padding: 10px; border-radius: 8px; border: 1px solid var(--border-color); background: rgba(0,0,0,0.2); color: #fff; font-size: 0.9rem; outline: none; box-sizing: border-box;">
        `;
        
        cancelBtn.style.display = 'block';
        modal.classList.add('active');
        updateBodyScrollLock();
        
        const inputEl = document.getElementById('custom-prompt-input');
        if (inputEl) {
            inputEl.focus();
            inputEl.select();
            inputEl.addEventListener('keyup', (e) => {
                if (e.key === 'Enter') handleOk();
            });
        }
        
        const handleOk = () => {
            const val = inputEl ? inputEl.value.trim() : '';
            modal.classList.remove('active');
            updateBodyScrollLock();
            cleanup();
            resolve(val);
        };
        
        const handleCancel = () => {
            modal.classList.remove('active');
            updateBodyScrollLock();
            cleanup();
            resolve(null);
        };
        
        const cleanup = () => {
            okBtn.removeEventListener('click', handleOk);
            cancelBtn.removeEventListener('click', handleCancel);
        };
        
        okBtn.addEventListener('click', handleOk);
        cancelBtn.addEventListener('click', handleCancel);
    });
}

// Vulnerability Detail Modal Logic
function showVulnerabilityDetails(skillName) {
    const modal = document.getElementById('vulnerability-modal');
    const listContainer = document.getElementById('vulnerability-list-container');
    const findings = skillVulnerabilities[skillName] || [];
    
    listContainer.innerHTML = '';
    
    if (findings.length === 0) {
        listContainer.innerHTML = '<div style="color: var(--text-secondary); text-align: center; padding: 20px;">Brak szczegółów podatności.</div>';
    } else {
        findings.forEach(f => {
            const severityClass = (f.severity || 'low').toLowerCase();
            const severityLabel = severityClass === 'high' ? 'Wysoki' : (severityClass === 'medium' ? 'Średni' : 'Niski');
            
            listContainer.innerHTML += `
                <div class="vuln-item">
                    <div class="vuln-item-header">
                        <span class="vuln-severity ${severityClass}">${severityLabel}</span>
                        <span class="vuln-meta">${f.issue_code || 'CODE'}</span>
                    </div>
                    <h4 class="vuln-title">${f.title || 'Podatność'}</h4>
                    <p class="vuln-desc">${f.description || ''}</p>
                    <div class="vuln-meta" style="margin-top: 4px;">
                        Plik: ${f.file || 'SKILL.md'} | Linia: ${f.line || '?'}
                    </div>
                </div>
            `;
        });
    }
    
    modal.classList.add('active');
    updateBodyScrollLock();
}

function closeVulnerabilityModal() {
    const modal = document.getElementById('vulnerability-modal');
    if (modal) {
        modal.classList.remove('active');
        updateBodyScrollLock();
    }
}

// Fetch data from FastAPI backend
async function init() {
    try {
        projectPath = localStorage.getItem('catalog_projectPath') || '';
        const projectInput = document.getElementById('project-path-input');
        if (projectInput) {
            projectInput.value = projectPath;
        }

        const installedUrl = projectPath ? `/api/installed?project_path=${encodeURIComponent(projectPath)}` : '/api/installed';

        // Parallel fetch
        const metaUrl = projectPath ? `/api/installed-meta?project_path=${encodeURIComponent(projectPath)}` : '/api/installed-meta';
        const [skillsRes, installedRes, metaRes] = await Promise.all([
            fetch('/api/skills'),
            fetch(installedUrl),
            fetch(metaUrl)
        ]);
        
        skills = await skillsRes.json();
        skillNameCounts = {};
        skillsByUniqueKey = {};
        skills.forEach(s => {
            skillNameCounts[s.name] = (skillNameCounts[s.name] || 0) + 1;
            const key = `${s.repo_name}:${s.path}`;
            skillsByUniqueKey[key] = s;
        });
        const installedData = await installedRes.json();
        installedGemini = new Set(installedData.gemini || []);
        installedClaude = new Set(installedData.claude || []);
        installedGeminiKeys = new Set(installedData.gemini_keys || []);
        installedClaudeKeys = new Set(installedData.claude_keys || []);

        installedGeminiProject = new Set(installedData.gemini_project || []);
        installedClaudeProject = new Set(installedData.claude_project || []);
        installedGeminiProjectKeys = new Set(installedData.gemini_project_keys || []);
        installedClaudeProjectKeys = new Set(installedData.claude_project_keys || []);
        installedDetails = installedData.installed_details || {};
        
        // Update project status indicator dot/text & clear button in UI
        const dot = document.getElementById('project-status-dot');
        const text = document.getElementById('project-status-text');
        const clearBtn = document.getElementById('clear-project-btn');
        if (clearBtn) {
            clearBtn.style.display = projectPath ? 'inline-flex' : 'none';
        }
        if (dot && text) {
            if (projectPath) {
                dot.style.backgroundColor = '#10b981'; // green
                text.textContent = `Projekt: ${projectPath.split(/[\\/]/).pop()}`;
                text.style.color = '#10b981';
                text.title = projectPath;
            } else {
                dot.style.backgroundColor = '#64748b'; // grey
                text.textContent = 'Instalacja globalna';
                text.style.color = 'var(--text-muted)';
                text.title = 'Brak aktywnego projektu';
            }
        }
        
        try {
            installedMeta = await metaRes.json();
        } catch (e) {
            console.error("Failed parsing installed-meta", e);
        }
        
        loadingSpinner.style.display = 'none';
        searchInput.disabled = false;

        // Restore search context
        const savedQuery = localStorage.getItem('catalog_searchQuery');
        const savedFilters = localStorage.getItem('catalog_currentFilters');
        const savedStatusFilter = localStorage.getItem('catalog_currentStatusFilter');
        const savedRepoFilter = localStorage.getItem('catalog_currentRepoFilter');
        const savedSystem = localStorage.getItem('catalog_activeSystem');
        if (savedQuery) {
            searchQuery = savedQuery;
            searchInput.value = savedQuery;
            updateClearBtnVisibility();
        }
        if (savedFilters) {
            try {
                currentFilters = new Set(JSON.parse(savedFilters));
            } catch (e) {
                currentFilters = new Set();
            }
        } else {
            currentFilters = new Set();
        }
        if (savedStatusFilter) {
            currentStatusFilter = savedStatusFilter;
        }
        if (savedRepoFilter) {
            currentRepoFilter = savedRepoFilter;
        }
        if (savedSystem) {
            activeSystem = savedSystem;
        }
        
        try {
            const reposCheck = await fetch('/api/repositories');
            if (reposCheck.ok) {
                const reposData = await reposCheck.json();
                if (Array.isArray(reposData)) {
                    allRepositories = reposData;
                    if (reposData.some(r => r.snyk_status === 'scanning')) {
                        startScanPolling();
                    }
                }
            }
        } catch (e) {}
        
        updateNetworkStatus();
        renderStats();
        renderFilters();
        renderRepoFilters();
        
        // Set the active class on header buttons and render
        selectSystem(activeSystem);

        updateClearBtnVisibility();

        // Update active class on filter-btn
        document.querySelectorAll('.filter-btn').forEach(btn => {
            const f = btn.getAttribute('data-filter');
            if (f === 'all') {
                if (currentFilters.size === 0) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            } else {
                if (currentFilters.has(f)) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            }
        });

        if (savedStatusFilter) {
            document.querySelectorAll('#status-tabs-container .status-btn').forEach(btn => {
                if (btn.getAttribute('data-status') === savedStatusFilter) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            });
        }
        
        if (savedRepoFilter) {
            const container = document.getElementById('repo-filter-tabs-container');
            if (container) {
                container.querySelectorAll('.status-btn').forEach(btn => {
                    if (btn.getAttribute('data-repo') === savedRepoFilter) {
                        btn.classList.add('active');
                    } else {
                        btn.classList.remove('active');
                    }
                });
            }
        }
    } catch (err) {
        console.error("Inicjalizacja nie powiodła się:", err);
        loadingSpinner.innerHTML = '<span style="color: #ef4444;">❌ Błąd ładowania danych z serwera FastAPI. Upewnij się, że aplikacja app.py działa poprawnie.</span>';
    }
}

function showToast(message, type = 'info', duration = 3500) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast-notification ${type}`;

    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    else if (type === 'error') icon = '⚠️';

    toast.innerHTML = `
        <span style="font-size: 1rem;">${icon}</span>
        <span style="flex: 1;">${escapeHtml(message)}</span>
    `;

    container.appendChild(toast);

    requestAnimationFrame(() => {
        toast.classList.add('show');
    });

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 350);
    }, duration);
}

function animateCounter(element, target, duration = 600) {
    if (!element || target <= 0) {
        if (element) element.textContent = target;
        return;
    }
    const startTime = performance.now();
    const startVal = 0;

    function step(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const ease = 1 - (1 - progress) * (1 - progress);
        const currentVal = Math.round(startVal + (target - startVal) * ease);
        element.textContent = currentVal.toLocaleString();

        if (progress < 1) {
            requestAnimationFrame(step);
        } else {
            element.textContent = target.toLocaleString();
        }
    }

    requestAnimationFrame(step);
}

let hasStatsAnimated = false;

// Render counters at top
function renderStats() {
    const allGroups = {};
    skills.forEach(s => {
        (s.groups || []).forEach(g => {
            allGroups[g] = (allGroups[g] || 0) + 1;
        });
    });

    statsContainer.innerHTML = `
        <div class="stat-card">
            <div class="stat-val" data-target="${skills.length}">${hasStatsAnimated ? skills.length : 0}</div>
            <div class="stat-lbl">Wszystkie</div>
        </div>
    `;

    // Sort categories by count descending, then alphabetically
    const sortedGroups = Object.entries(allGroups).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    sortedGroups.forEach(([name, val]) => {
        statsContainer.innerHTML += `
            <div class="stat-card">
                <div class="stat-val" data-target="${val}">${hasStatsAnimated ? val : 0}</div>
                <div class="stat-lbl">${escapeHtml(name)}</div>
            </div>
        `;
    });

    if (!hasStatsAnimated) {
        hasStatsAnimated = true;
        statsContainer.querySelectorAll('.stat-val').forEach(el => {
            const tgt = parseInt(el.getAttribute('data-target') || '0', 10);
            animateCounter(el, tgt, 700);
        });
    }
}

// Render filter tabs dynamically
function renderFilters() {
    const counts = {};
    skills.forEach(s => {
        (s.groups || []).forEach(g => {
            counts[g] = (counts[g] || 0) + 1;
        });
    });

    filterContainer.innerHTML = '<button class="filter-btn active" data-filter="all">Wszystkie</button>';
    
    // Sort categories alphabetically
    const sortedCategories = Object.keys(counts).sort((a, b) => a.localeCompare(b));
    sortedCategories.forEach(name => {
        filterContainer.innerHTML += `
            <button class="filter-btn" data-filter="${name}">${name} (${counts[name]})</button>
        `;
    });

    // Bind click events
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const filterVal = btn.getAttribute('data-filter');
            if (filterVal === 'all') {
                currentFilters.clear();
                document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            } else {
                document.querySelector('.filter-btn[data-filter="all"]').classList.remove('active');
                if (currentFilters.has(filterVal)) {
                    currentFilters.delete(filterVal);
                    btn.classList.remove('active');
                } else {
                    currentFilters.add(filterVal);
                    btn.classList.add('active');
                }
                if (currentFilters.size === 0) {
                    document.querySelector('.filter-btn[data-filter="all"]').classList.add('active');
                }
            }
            localStorage.setItem('catalog_currentFilters', JSON.stringify([...currentFilters]));
            filterSkills();
        });
    });
}

// Render repository filter tabs dynamically
function renderRepoFilters() {
    const container = document.getElementById('repo-filter-tabs-container');
    if (!container) return;
    
    // Get unique repository items from allRepositories OR skills
    let repoItems = [];
    if (allRepositories && allRepositories.length > 0) {
        repoItems = allRepositories.map(r => ({
            name: r.name,
            stars: r.stars || 0
        }));
    } else {
        const uniqueNames = [...new Set(skills.map(s => s.repo_name).filter(Boolean))];
        repoItems = uniqueNames.map(name => ({ name, stars: 0 }));
    }
    
    // Clear and add title span
    container.innerHTML = '<span style="color: var(--text-muted); font-size: 0.8rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin-right: 8px;">Repozytorium:</span>';
    
    // Add "Wszystkie" button
    const activeAll = currentRepoFilter === 'all' ? 'active' : '';
    container.innerHTML += `<button class="status-btn ${activeAll}" data-repo="all">Wszystkie (${skills.length})</button>`;
    
    repoItems.forEach(repo => {
        const active = currentRepoFilter === repo.name ? 'active' : '';
        const count = skills.filter(s => s.repo_name === repo.name).length;
        const starHtml = repo.stars ? ` <span style="color: #fbbf24; font-size: 0.72rem; font-weight: 700; margin-left: 2px;">⭐${formatStars(repo.stars)}</span>` : '';
        container.innerHTML += `<button class="status-btn ${active}" data-repo="${repo.name}">${repo.name} (${count})${starHtml}</button>`;
    });
    
    // Bind click events
    container.querySelectorAll('.status-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            container.querySelectorAll('.status-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentRepoFilter = btn.getAttribute('data-repo');
            localStorage.setItem('catalog_currentRepoFilter', currentRepoFilter);
            filterSkills();
        });
    });
}

// --- HIGH-PERFORMANCE CHUNKED / VIRTUAL RENDERING ---
let currentFilteredSkills = [];
let renderedSkillsCount = 0;
const SKILLS_PAGE_CHUNK = 60;
let skillsIntersectionObserver = null;

function createSkillCardElement(s) {
    const card = document.createElement('div');
    card.id = `skill-card-${s.name.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const uniqueKey = `${s.repo_name}:${s.path}`;
    card.setAttribute('data-unique-key', uniqueKey);
    card.setAttribute('data-name-original', s.name);
    card.setAttribute('data-version', s.version);
    card.setAttribute('data-repo', s.repo_name || 'community');
    card.setAttribute('data-security', s.security_status || 'clean');
    
    skillVulnerabilities[s.name] = s.vulnerabilities || [];
    
    const status = getSkillInstallStatus(s);
    const meta = installedMeta[uniqueKey] || {};
    const hasUpdate = meta.version && meta.version !== s.version;
    const isInstalled = status.isInstalled;
    
    card.className = (isInstalled && hasUpdate) ? 'skill-card has-update' : 'skill-card';

    let updateBadgeHtml = '';
    if (isInstalled && hasUpdate) {
        updateBadgeHtml = `<span class="update-badge" style="font-size: 0.7rem; color: #f59e0b; font-weight: 700; background: rgba(245, 158, 11, 0.1); padding: 2px 6px; border-radius: 4px; margin-left: 6px;" title="Zainstalowana wersja: v${meta.version}, dostępna: v${s.version}">Dostępna aktualizacja</span>`;
    }

    let customBadgeHtml = '';
    if (isInstalled && meta.is_customized) {
        customBadgeHtml = `<span class="custom-badge" style="font-size: 0.7rem; color: #a78bfa; font-weight: 700; background: rgba(167, 139, 250, 0.15); border: 1px solid rgba(167, 139, 250, 0.3); padding: 2px 6px; border-radius: 4px; margin-left: 6px;" title="Ten skill zawiera Twoje autorskie modyfikacje. Podczas aktualizacji zostaną one scalone (3-Way Merge).">✏️ Zmiany własne</span>`;
    }

    const isBatchActive = currentStatusFilter === 'installed';
    let checkboxHtml = '';
    if (isInstalled) {
        checkboxHtml = `
            <div class="skill-checkbox-wrapper" style="display: ${isBatchActive ? 'block' : 'none'}; position: absolute; top: 22px; left: 24px; z-index: 10;">
                <input type="checkbox" class="skill-batch-checkbox" data-name="${s.name}" style="width: 18px; height: 18px; cursor: pointer;">
            </div>
        `;
    }

    let buttonGroupHtml = '';
    const escapedName = s.name.replace(/'/g, "\\'");
    const escapedPath = s.path.replace(/'/g, "\\'");
    const repoName = s.repo_name || 'agentic-awesome-skills';

    if (isInstalled) {
        if (hasUpdate) {
            buttonGroupHtml = `
                <div class="button-group four-btn">
                    <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">Eksploruj</a>
                    <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="Edytuj instrukcję SKILL.md">Edytuj</button>
                    <button class="action-btn update-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'install')" title="Zaktualizuj skill do nowszej wersji">Aktualizuj</button>
                    <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall')" title="Odinstaluj skill">Odinstaluj</button>
                </div>
            `;
        } else {
            buttonGroupHtml = `
                <div class="button-group three-btn">
                    <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">Eksploruj</a>
                    <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="Edytuj instrukcję SKILL.md">Edytuj</button>
                    <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall')" title="Odinstaluj skill">Odinstaluj</button>
                </div>
            `;
        }
    } else {
        buttonGroupHtml = `
            <div class="button-group three-btn">
                <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">Eksploruj</a>
                <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="Edytuj instrukcję SKILL.md">Edytuj</button>
                <button class="action-btn install-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'install')" title="Zainstaluj skill">Instaluj</button>
            </div>
        `;
    }

    let securityBadgeHtml = '';
    if (s.security_status === 'vulnerable') {
        securityBadgeHtml = `
            <div class="security-badge vulnerable" onclick="showVulnerabilityDetails('${escapedName}')" title="Kliknij, aby zobaczyć wykryte podatności">
                ⚠️ Wykryto podatności (${s.vulnerabilities ? s.vulnerabilities.length : 0})
            </div>
        `;
    } else {
        securityBadgeHtml = `
            <div class="security-badge clean">✅ Bezpieczny</div>
        `;
    }

    const starsBadgeHtml = s.repo_stars ? `
        <span class="skill-stars-badge" title="Liczba gwiazdek repozytorium na GitHubie: ${s.repo_stars.toLocaleString()}">
            ⭐ ${formatStars(s.repo_stars)}
        </span>
    ` : '';

    const safeName = escapeHtml(s.name);
    const safeDesc = escapeHtml(s.description);
    const safeRepo = escapeHtml(s.repo_name || 'community');
    const safeVersion = escapeHtml(s.version);
    const safeCategoryPills = (s.groups && s.groups.length > 0 ? s.groups : [s.category || 'uncategorized'])
        .map(g => `<span class="skill-cat-pill">${escapeHtml(g)}</span>`)
        .join('');

    const isDuplicateName = (skillNameCounts[s.name] || 0) > 1;
    const repoDistinguishBadge = isDuplicateName ? `
        <span class="repo-distinguish-tag" title="Ten skill występuje w wielu repozytoriach. Źródło: ${safeRepo}">
            ${safeRepo}
        </span>
    ` : '';

    const conflictBadgeHtml = status.conflictRepo && !isInstalled ? `
        <div class="skill-conflict-badge" title="W systemie zainstalowano wersję tego skilla z repozytorium: ${escapeHtml(status.conflictRepo)}">
            ⚠️ Zainstalowano z: ${escapeHtml(status.conflictRepo)}
        </div>
    ` : '';

    const catMargin = (isBatchActive && isInstalled) ? 'margin-left: 24px;' : '';

    card.innerHTML = `
        ${checkboxHtml}
        <div class="skill-header">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; gap: 8px;">
                <div class="skill-cat-container" style="display: flex; flex-wrap: wrap; gap: 4px; ${catMargin}">
                    ${safeCategoryPills}
                </div>
                <div style="font-size: 0.75rem; color: var(--text-muted); font-weight: 600; white-space: nowrap;">v${safeVersion}</div>
            </div>
            <div class="skill-name">${safeName} ${repoDistinguishBadge} ${updateBadgeHtml} ${customBadgeHtml}</div>
            <div class="skill-desc" title="${safeDesc}">${safeDesc}</div>
            ${securityBadgeHtml}
            ${conflictBadgeHtml}
        </div>
        <div class="card-footer" style="display: flex; flex-direction: column; gap: 8px; width: 100%;">
            <!-- Linia 1 (wyżej): Nazwa repozytorium i gwiazdki z GitHuba w jednej linii -->
            <div class="skill-source-row">
                <span class="skill-source" title="Repozytorium źródłowe: ${safeRepo}">
                    📁 ${safeRepo}
                </span>
                ${starsBadgeHtml}
            </div>
            <!-- Linia 2 (niżej): Miejsce instalacji (wskaźniki systemowe) -->
            <div class="skill-location-row">
                <div class="system-indicators-group" style="display: flex; gap: 6px; width: 100%; justify-content: space-between;">
                    <span class="sys-indicator-badge" style="flex: 1; justify-content: center; text-align: center;" title="AGY - Globalnie: ${status.isGlobalGemini ? 'Tak' : 'Nie'}${projectPath ? ', W projekcie: ' + (status.isProjGemini ? 'Tak' : 'Nie') : ''}">
                        AGY G${status.isGlobalGemini ? '🟢' : '⚪'}${projectPath ? ' P' + (status.isProjGemini ? '🟢' : '⚪') : ''}
                    </span>
                    <span class="sys-indicator-badge" style="flex: 1; justify-content: center; text-align: center;" title="Claude - Globalnie: ${status.isGlobalClaude ? 'Tak' : 'Nie'}${projectPath ? ', W projekcie: ' + (status.isProjClaude ? 'Tak' : 'Nie') : ''}">
                        CLAUDE G${status.isGlobalClaude ? '🟢' : '⚪'}${projectPath ? ' P' + (status.isProjClaude ? '🟢' : '⚪') : ''}
                    </span>
                </div>
            </div>
            <!-- Linia 3: Przyciski akcji -->
            ${buttonGroupHtml}
        </div>
    `;
    return card;
}

function renderNextSkillsChunk(reset = false) {
    if (reset) {
        skillsContainer.innerHTML = '';
        renderedSkillsCount = 0;
    }
    
    const loadMoreContainer = document.getElementById('load-more-container');
    const loadMoreInfo = document.getElementById('load-more-info');
    const noResultsEl = document.getElementById('no-results-element') || document.getElementById('no-results');

    if (currentFilteredSkills.length === 0) {
        if (noResultsEl) noResultsEl.style.display = 'block';
        if (loadMoreContainer) loadMoreContainer.style.display = 'none';
        return;
    }
    
    if (noResultsEl) noResultsEl.style.display = 'none';

    const fragment = document.createDocumentFragment();
    const nextChunk = currentFilteredSkills.slice(renderedSkillsCount, renderedSkillsCount + SKILLS_PAGE_CHUNK);
    
    nextChunk.forEach(s => {
        fragment.appendChild(createSkillCardElement(s));
    });
    
    skillsContainer.appendChild(fragment);
    renderedSkillsCount += nextChunk.length;
    
    if (loadMoreContainer && loadMoreInfo) {
        if (renderedSkillsCount < currentFilteredSkills.length) {
            loadMoreContainer.style.display = 'flex';
            loadMoreInfo.textContent = `Wyświetlono ${renderedSkillsCount} z ${currentFilteredSkills.length} umiejętności (kolejne doładują się automatycznie po przewinięciu)`;
        } else {
            loadMoreContainer.style.display = 'none';
        }
    }
}

function setupInfiniteScrollObserver() {
    const loadMoreContainer = document.getElementById('load-more-container');
    if (!loadMoreContainer) return;
    
    if (skillsIntersectionObserver) {
        skillsIntersectionObserver.disconnect();
    }
    
    skillsIntersectionObserver = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting) {
            if (renderedSkillsCount < currentFilteredSkills.length) {
                renderNextSkillsChunk(false);
            }
        }
    }, { rootMargin: '400px' });
    
    skillsIntersectionObserver.observe(loadMoreContainer);
}

// Master Render function
function renderSkills() {
    updateStatusFilterCounts();
    filterSkills();
}

function updateStatusFilterCounts() {
    let installedCount = 0;
    let installedProjectCount = 0;
    let installedGlobalCount = 0;
    let notInstalledCount = 0;
    let toUpdateCount = 0;
    let vulnerableCount = 0;
    let cleanCount = 0;

    const filteredRepoSkills = skills.filter(s => currentRepoFilter === 'all' || s.repo_name === currentRepoFilter);

    filteredRepoSkills.forEach(s => {
        const {
            uniqueKey,
            isInstalled,
            isProj,
            isGlobal
        } = getSkillInstallStatus(s);

        const meta = installedMeta[uniqueKey] || {};
        const hasUpdate = meta.version && meta.version !== s.version;
        const needsUpdate = isInstalled && hasUpdate;

        if (isInstalled) installedCount++;
        else notInstalledCount++;

        if (isProj) installedProjectCount++;
        if (isGlobal) installedGlobalCount++;

        if (needsUpdate) toUpdateCount++;

        if (s.security_status === 'vulnerable') vulnerableCount++;
        else if (s.security_status === 'clean') cleanCount++;
    });

    const btnAll = document.querySelector('#status-tabs-container .status-btn[data-status="all"]');
    const btnInstalled = document.querySelector('#status-tabs-container .status-btn[data-status="installed"]');
    const btnInstalledProj = document.querySelector('#status-tabs-container .status-btn[data-status="installed-project"]');
    const btnInstalledGlobal = document.querySelector('#status-tabs-container .status-btn[data-status="installed-global"]');
    const btnNotInstalled = document.querySelector('#status-tabs-container .status-btn[data-status="not-installed"]');
    const btnToUpdate = document.querySelector('#status-tabs-container .status-btn[data-status="to-update"]');
    const btnVulnerable = document.querySelector('#status-tabs-container .status-btn[data-status="vulnerable"]');
    const btnClean = document.querySelector('#status-tabs-container .status-btn[data-status="clean"]');

    if (!projectPath && (currentStatusFilter === 'installed-project' || currentStatusFilter === 'installed-global')) {
        currentStatusFilter = 'all';
        localStorage.setItem('catalog_currentStatusFilter', 'all');
        document.querySelectorAll('#status-tabs-container .status-btn').forEach(b => {
            b.classList.toggle('active', b.getAttribute('data-status') === 'all');
        });
    }

    if (btnInstalledProj) btnInstalledProj.style.display = projectPath ? 'inline-flex' : 'none';
    if (btnInstalledGlobal) btnInstalledGlobal.style.display = projectPath ? 'inline-flex' : 'none';

    if (btnAll) btnAll.innerHTML = `Wszystkie (${filteredRepoSkills.length})`;
    if (btnInstalled) btnInstalled.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #10b981; border-radius: 50%; margin-right: 6px;"></span>Zainstalowane (${installedCount})`;
    if (btnInstalledProj) btnInstalledProj.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #3b82f6; border-radius: 50%; margin-right: 6px;"></span>W projekcie (${installedProjectCount})`;
    if (btnInstalledGlobal) btnInstalledGlobal.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #8b5cf6; border-radius: 50%; margin-right: 6px;"></span>Globalnie (${installedGlobalCount})`;
    if (btnNotInstalled) btnNotInstalled.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #64748b; border-radius: 50%; margin-right: 6px;"></span>Niezainstalowane (${notInstalledCount})`;
    if (btnToUpdate) btnToUpdate.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #f59e0b; border-radius: 50%; margin-right: 6px;"></span>Do aktualizacji (${toUpdateCount})`;
    if (btnVulnerable) btnVulnerable.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #ef4444; border-radius: 50%; margin-right: 6px;"></span>Uwaga: podatność! (${vulnerableCount})`;
    if (btnClean) btnClean.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #10b981; border-radius: 50%; margin-right: 6px;"></span>Skille bez podatności (${cleanCount})`;
}

// Search & Filter execution (In-Memory + Chunk Render)
function filterSkills() {
    const categoryStats = {
        "all": { found: 0, total: 0 }
    };
    
    currentFilteredSkills = [];

    skills.forEach(s => {
        (s.groups || []).forEach(g => {
            if (!categoryStats[g]) {
                categoryStats[g] = { found: 0, total: 0 };
            }
            categoryStats[g].total++;
        });
        categoryStats["all"].total++;
        
        const {
            uniqueKey,
            isInstalled,
            isProj,
            isGlobal
        } = getSkillInstallStatus(s);

        const meta = installedMeta[uniqueKey] || {};
        const hasUpdate = meta.version && meta.version !== s.version;
        const needsUpdate = isInstalled && hasUpdate;
        
        let matchesStatus = true;
        if (currentStatusFilter === 'installed') {
            matchesStatus = isInstalled;
        } else if (currentStatusFilter === 'installed-project') {
            matchesStatus = isProj;
        } else if (currentStatusFilter === 'installed-global') {
            matchesStatus = isGlobal;
        } else if (currentStatusFilter === 'not-installed') {
            matchesStatus = !isInstalled;
        } else if (currentStatusFilter === 'to-update') {
            matchesStatus = needsUpdate;
        } else if (currentStatusFilter === 'vulnerable') {
            matchesStatus = s.security_status === 'vulnerable';
        } else if (currentStatusFilter === 'clean') {
            matchesStatus = s.security_status === 'clean';
        }

        const matchesRepo = (currentRepoFilter === 'all' || s.repo_name === currentRepoFilter);
        const matchesSearch = searchQuery === '' || 
            s.name.toLowerCase().includes(searchQuery) || 
            s.description.toLowerCase().includes(searchQuery);

        const groups = s.groups || [];
        const matchesCategory = currentFilters.size === 0 || groups.some(g => currentFilters.has(g));
            
        if (matchesSearch && matchesStatus && matchesRepo) {
            groups.forEach(g => {
                if (!categoryStats[g]) {
                    categoryStats[g] = { found: 0, total: 0 };
                }
                categoryStats[g].found++;
            });
            categoryStats["all"].found++;
            
            if (matchesCategory) {
                currentFilteredSkills.push(s);
            }
        }
    });

    counterBadge.textContent = `${currentFilteredSkills.length} / ${skills.length}`;

    document.querySelectorAll('.filter-btn').forEach(btn => {
        const filter = btn.getAttribute('data-filter');
        if (filter === 'all') {
            btn.textContent = `Wszystkie (${categoryStats["all"].found} / ${categoryStats["all"].total})`;
        } else {
            const stats = categoryStats[filter] || { found: 0, total: 0 };
            btn.textContent = `${filter} (${stats.found} / ${stats.total})`;
        }
    });

    const batchBar = document.getElementById('batch-actions-bar');
    if (currentStatusFilter === 'installed') {
        if (batchBar) batchBar.style.display = 'flex';
    } else {
        if (batchBar) batchBar.style.display = 'none';
        document.querySelectorAll('.skill-batch-checkbox').forEach(cb => cb.checked = false);
        const selectAll = document.getElementById('batch-select-all');
        if (selectAll) selectAll.checked = false;
        if (typeof updateBatchSelectionCount === 'function') {
            updateBatchSelectionCount();
        }
    }

    renderNextSkillsChunk(true);
    setupInfiniteScrollObserver();
}

async function handleSkillAction(name, path, repo_name, btn, action) {
    const isUninstall = action === 'uninstall';
    btn.disabled = true;
    
    if (isUninstall) {
        const isGlobal = (activeSystem === 'gemini' ? installedGemini : installedClaude).has(name);
        const isProj = (activeSystem === 'gemini' ? installedGeminiProject : installedClaudeProject).has(name);
        
        let targetProjPath = null;
        if (isGlobal && isProj && projectPath) {
            const choice = await showCustomConfirm(
                "Lokalizacja deinstalacji",
                `Umiejętność '${name}' jest zainstalowana zarówno w projekcie jak i globalnie. Skąd chcesz ją usunąć?`,
                "Z projektu",
                "Globalnie"
            );
            if (choice) {
                targetProjPath = projectPath;
            }
        } else if (isProj && projectPath) {
            targetProjPath = projectPath;
        }

        const locationLabel = targetProjPath ? "z projektu" : "globalnie";
        const confirmMsg = `Czy na pewno chcesz odinstalować umiejętność '${name}' ${locationLabel} z systemu ${activeSystem === 'gemini' ? 'Gemini (agy)' : 'Claude (Claude Code)'}?`;
        if (!await showCustomConfirm('Potwierdź deinstalację', confirmMsg)) {
            btn.disabled = false;
            return;
        }
        
        btn.textContent = 'Odinstalowywanie...';
        try {
            let url = `/api/uninstall?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path)}&repo_name=${encodeURIComponent(repo_name)}&targets=${activeSystem}`;
            if (targetProjPath) {
                url += `&project_path=${encodeURIComponent(targetProjPath)}`;
            }
            const res = await fetch(url, { method: 'POST' });
            const data = await res.json();
            
            if (data.status === 'success') {
                btn.className = 'action-btn success';
                btn.textContent = 'Usunięto!';
                
                await showCustomAlert('Sukces', `Pomyślnie odinstalowano umiejętność '${name}'.`, 'success');
                init();
            } else {
                throw new Error(data.detail || "Nieznany błąd");
            }
        } catch (err) {
            btn.className = 'action-btn error';
            btn.textContent = 'Błąd!';
            await showCustomAlert('Błąd deinstalacji', err.message, 'error');
            setTimeout(() => {
                renderSkills();
            }, 3000);
        }
    } else {
        const skillItem = skills.find(s => s.name === name && s.repo_name === repo_name);
        if (skillItem) {
            const skillStatus = getSkillInstallStatus(skillItem);
            if (skillStatus.conflictRepo) {
                const proceed = await showCustomConfirm(
                    "Konflikt nazwy umiejętności",
                    `W systemie jest już zainstalowana umiejętność o nazwie '${name}' pochodząca z repozytorium '${skillStatus.conflictRepo}'.\n\nCzy chcesz ją zastąpić wersją z '${repo_name}'?`,
                    "Zastąp wersję",
                    "Anuluj"
                );
                if (!proceed) {
                    btn.disabled = false;
                    return;
                }
            }
        }

        let targetProjPath = null;
        if (projectPath) {
            const choice = await showCustomConfirm(
                "Wybór lokalizacji instalacji",
                `Gdzie chcesz zainstalować umiejętność '${name}'?\n\n- W projekcie: ${projectPath.split(/[\\/]/).pop()}\n- Globalnie: domyślny folder systemu`,
                "W projekcie",
                "Globalnie"
            );
            if (choice) {
                targetProjPath = projectPath;
            }
        }

        btn.textContent = btn.classList.contains('update-btn') ? 'Aktualizowanie...' : 'Instalowanie...';
        try {
            let url = `/api/install?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path)}&repo_name=${encodeURIComponent(repo_name)}&targets=${activeSystem}`;
            if (targetProjPath) {
                url += `&project_path=${encodeURIComponent(targetProjPath)}`;
            }
            const res = await fetch(url, { method: 'POST' });
            const data = await res.json();
            
            if (data.status === 'success') {
                btn.className = 'action-btn success';
                btn.textContent = btn.classList.contains('update-btn') ? 'Zaktualizowano!' : 'Zainstalowano!';
                
                init();
                await showCustomAlert('Sukces', `Pomyślnie zainstalowano umiejętność '${name}' ${targetProjPath ? 'w projekcie' : 'globalnie'}.`, 'success');
            } else {
                throw new Error(data.detail || "Nieznany błąd");
            }
        } catch (err) {
            btn.className = 'action-btn error';
            btn.textContent = 'Błąd!';
            await showCustomAlert('Błąd instalacji', err.message, 'error');
            setTimeout(() => {
                renderSkills();
            }, 3000);
        }
    }
}
const clearBtn = document.getElementById('search-clear-btn');

function debounce(func, wait = 100) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

const debouncedFilterSkills = debounce(() => {
    filterSkills();
}, 100);

function updateClearBtnVisibility() {
    if (searchInput.value) {
        clearBtn.style.display = 'flex';
    } else {
        clearBtn.style.display = 'none';
    }
}

searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    localStorage.setItem('catalog_searchQuery', searchQuery);
    updateClearBtnVisibility();
    debouncedFilterSkills();
});

clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    localStorage.setItem('catalog_searchQuery', searchQuery);
    updateClearBtnVisibility();
    filterSkills();
    searchInput.focus();
});

// --- GLOBAL KEYBOARD SHORTCUTS (/, Ctrl+K, Ctrl+F, Escape) ---
window.addEventListener('keydown', (e) => {
    // 1. Close open modals on Escape key
    if (e.key === 'Escape') {
        const folderPickerModal = document.getElementById('folder-picker-modal');
        if (folderPickerModal && folderPickerModal.classList.contains('active')) {
            closeFolderPickerModal();
            return;
        }
        const skillEditorModal = document.getElementById('skill-editor-modal');
        if (skillEditorModal && skillEditorModal.classList.contains('active')) {
            closeSkillEditorModal();
            return;
        }
        const vulnModal = document.getElementById('vuln-modal');
        if (vulnModal && vulnModal.classList.contains('active')) {
            closeVulnModal();
            return;
        }
        const repoModal = document.getElementById('repo-modal');
        if (repoModal && repoModal.classList.contains('active')) {
            toggleRepoModal();
            return;
        }
        const alertModal = document.getElementById('custom-alert-modal');
        if (alertModal && alertModal.classList.contains('active')) {
            const okBtn = document.getElementById('custom-alert-ok-btn');
            if (okBtn) okBtn.click();
            return;
        }
        const confirmModal = document.getElementById('custom-confirm-modal');
        if (confirmModal && confirmModal.classList.contains('active')) {
            const cancelBtn = document.getElementById('custom-confirm-cancel-btn');
            if (cancelBtn) cancelBtn.click();
            return;
        }
    }

    // 2. Global search shortcut: '/' or 'Ctrl+K' or 'Ctrl+F'
    const isEditing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if ((e.key === '/' && !isEditing) || ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'f'))) {
        e.preventDefault();
        if (searchInput) {
            searchInput.focus();
            searchInput.select();
        }
    }
});

const statusBtns = document.querySelectorAll('#status-tabs-container .status-btn');
statusBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        statusBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentStatusFilter = btn.getAttribute('data-status');
        localStorage.setItem('catalog_currentStatusFilter', currentStatusFilter);
        filterSkills();
    });
});

function selectSystem(sys) {
    activeSystem = sys;
    localStorage.setItem('catalog_activeSystem', sys);
    
    document.querySelectorAll('.system-header-btn').forEach(btn => {
        const target = btn.id === 'sys-btn-gemini' ? 'gemini' : 'claude';
        if (target === sys) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    
    renderSkills();
}

// Repository modal management functions
function toggleRepoModal() {
    const modal = document.getElementById('repo-modal');
    modal.classList.toggle('active');
    updateBodyScrollLock();
    if (modal.classList.contains('active')) {
        loadRepositories();
    }
}

let scanPollInterval = null;

function startScanPolling() {
    if (scanPollInterval) return;
    
    scanPollInterval = setInterval(async () => {
        try {
            const res = await fetch('/api/repositories');
            if (!res.ok) return;
            const repos = await res.json();
            
            const isScanning = repos.some(r => r.snyk_status === 'scanning');
            
            const listEl = document.getElementById('repo-list');
            if (listEl && listEl.children.length > 0) {
                renderRepositoriesList(repos);
            }
            
            if (!isScanning) {
                clearInterval(scanPollInterval);
                scanPollInterval = null;
                
                const skillsRes = await fetch('/api/skills');
                if (skillsRes.ok) {
                    skills = await skillsRes.json();
                    renderSkills();
                    updateStatusFilterCounts();
                    filterSkills();
                }
            }
        } catch (e) {
            console.error("Błąd podczas odpytywania statusu skanowania:", e);
        }
    }, 2000);
}

function renderRepositoriesList(repos) {
    const list = document.getElementById('repo-list');
    if (!list || !Array.isArray(repos)) return;
    list.innerHTML = '';
    repos.forEach(r => {
        const removeBtn = `<button onclick="removeRepository('${r.name}')" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #ef4444; padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; cursor: pointer;">Usuń</button>`;
        const updateBtn = `<button onclick="updateRepository('${r.name}', this)" style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.3); color: #10b981; padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; cursor: pointer; margin-right: 6px;">Aktualizuj</button>`;
        
        let snykStatusHtml = '';
        if (r.snyk_status === 'scanning') {
            snykStatusHtml = `<span style="font-size: 0.7rem; color: #f59e0b; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><span style="display: inline-block; width: 6px; height: 6px; background: #f59e0b; border-radius: 50%;"></span> Skanowanie Snyk...</span>`;
        } else if (r.snyk_status === 'vulnerable') {
            const scanTime = r.snyk_scan_time ? ` (${r.snyk_scan_time})` : '';
            const vulnSkills = r.snyk_vulnerable_skills || 0;
            const totalFindings = r.snyk_vulnerabilities || 0;
            snykStatusHtml = `<span style="font-size: 0.7rem; color: #ef4444; font-weight: 600;" title="Wykryte luki bezpieczeństwa w repozytorium">⚠️ Podatności: ${vulnSkills} skilli (${totalFindings} wykryć)${scanTime}</span>`;
        } else if (r.snyk_status === 'clean') {
            const scanTime = r.snyk_scan_time ? ` (${r.snyk_scan_time})` : '';
            snykStatusHtml = `<span style="font-size: 0.7rem; color: #10b981; font-weight: 600;">✅ Przeskanowano: Bezpieczne${scanTime}</span>`;
        } else {
            snykStatusHtml = `<span style="font-size: 0.7rem; color: var(--text-muted);">Status: Nieznany</span>`;
        }

        list.innerHTML += `
            <div class="repo-item" style="display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; margin-bottom: 4px; border: 1px solid var(--border-color); border-radius: 8px;" title="Ścieżka lokalna: ${r.path}">
                <div class="repo-info" style="display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; margin-right: 12px;">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <h4 style="margin: 0; font-size: 0.85rem; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${r.name}</h4>
                        <span onclick="renameRepositoryPrompt('${r.name.replace(/'/g, "\\'")}')" style="cursor: pointer; font-size: 0.75rem; color: var(--text-muted); opacity: 0.6; transition: opacity 0.2s;" onmouseover="this.style.opacity=1" onmouseout="this.style.opacity=0.6" title="Zmień przyjazną nazwę">✏️</span>
                        ${r.stars ? `<span class="repo-stars-badge" title="Liczba gwiazdek na GitHubie: ${r.stars.toLocaleString()}">⭐ ${formatStars(r.stars)}</span>` : ''}
                    </div>
                    <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
                        <a href="${r.url}" target="_blank" rel="noopener noreferrer" class="repo-url-link" style="font-family: var(--font-mono); font-size: 0.7rem; color: #60a5fa; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; max-width: 345px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: color 0.2s;" onmouseover="this.style.color='#93c5fd'; this.style.textDecoration='underline';" onmouseout="this.style.color='#60a5fa'; this.style.textDecoration='none';" title="Otwórz repozytorium na GitHubie (${r.url})">
                            <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                            ${r.url}
                        </a>
                        ${snykStatusHtml}
                    </div>
                </div>
                <div style="display: flex; align-items: center; flex-shrink: 0;">
                    ${updateBtn}
                    ${removeBtn}
                </div>
            </div>
        `;
    });
}

async function loadRepositories() {
    const list = document.getElementById('repo-list');
    if (!list) return;
    list.innerHTML = '<div style="color: var(--text-muted); font-size: 0.9rem; padding: 10px;">Ładowanie listy repozytoriów...</div>';
    try {
        const res = await fetch('/api/repositories');
        if (!res.ok) {
            throw new Error(`Błąd serwera (HTTP ${res.status})`);
        }
        const repos = await res.json();
        allRepositories = repos;
        renderRepositoriesList(repos);
        if (Array.isArray(repos) && repos.some(r => r.snyk_status === 'scanning')) {
            startScanPolling();
        }
    } catch (err) {
        list.innerHTML = `<div style="color: #ef4444; font-size: 0.9rem; padding: 10px;">Błąd ładowania: ${err.message}</div>`;
    }
}

async function updateRepository(name, btn) {
    const originalText = btn.innerHTML;
    btn.innerHTML = 'Aktualizowanie...';
    btn.disabled = true;
    try {
        const res = await fetch(`/api/repositories/update?name=${encodeURIComponent(name)}`, { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
            btn.innerHTML = 'Zaktualizowano!';
            btn.style.background = 'rgba(16, 185, 129, 0.3)';
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.disabled = false;
                btn.style.background = '';
            }, 2000);
            init();
            startScanPolling();
        } else {
            await showCustomAlert("Błąd aktualizacji", "Błąd aktualizacji repozytorium: " + data.detail, "error");
            btn.innerHTML = 'Błąd!';
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.disabled = false;
            }, 2000);
        }
    } catch (err) {
        await showCustomAlert("Błąd", "Błąd: " + err.message, "error");
        btn.innerHTML = 'Błąd!';
        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }, 2000);
    }
}

async function removeRepository(name) {
    if (!await showCustomConfirm("Potwierdź usunięcie", `Czy na pewno chcesz usunąć repozytorium '${name}'?`)) return;
    try {
        const res = await fetch(`/api/repositories/remove?name=${encodeURIComponent(name)}`, { method: 'POST' });
        const data = await res.json();
        if (data.status === 'success') {
            await showCustomAlert("Sukces", `Pomyślnie usunięto repozytorium '${name}'.`, "success");
            loadRepositories();
            init();
        } else {
            await showCustomAlert("Błąd", "Błąd: " + data.detail, "error");
        }
    } catch (err) {
        await showCustomAlert("Błąd", "Błąd podczas usuwania: " + err.message, "error");
    }
}

async function renameRepositoryPrompt(oldName) {
    const newName = await showCustomPrompt("Zmień przyjazną nazwę", `Podaj nową nazwę dla repozytorium '${oldName}':`, oldName);
    if (!newName || newName === oldName) return;
    
    try {
        const res = await fetch(`/api/repositories/rename?old_name=${encodeURIComponent(oldName)}&new_name=${encodeURIComponent(newName)}`, { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
            loadRepositories();
            init();
        } else {
            await showCustomAlert("Błąd", "Błąd zmiany nazwy: " + data.detail, "error");
        }
    } catch (err) {
        await showCustomAlert("Błąd", "Błąd: " + err.message, "error");
    }
}

document.getElementById('add-repo-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const urlInput = document.getElementById('repo-url');
    const nameInput = document.getElementById('repo-name');
    const btn = document.getElementById('add-repo-btn');
    
    const originalText = btn.innerHTML;
    btn.innerHTML = 'Klonowanie repozytorium... (może to zająć chwilę)';
    btn.disabled = true;
    
    try {
        const res = await fetch(`/api/repositories/add?url=${encodeURIComponent(urlInput.value)}&name=${encodeURIComponent(nameInput.value)}`, { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
            urlInput.value = '';
            nameInput.value = '';
            await showCustomAlert("Sukces", `Pomyślnie sklonowano i dodano repozytorium. Skanowanie bezpieczeństwa Snyk zostało uruchomione w tle.`, "success");
            loadRepositories();
            init();
            startScanPolling();
        } else {
            await showCustomAlert("Błąd", "Błąd dodawania repozytorium: " + data.detail, "error");
        }
    } catch (err) {
        await showCustomAlert("Błąd", "Błąd: " + err.message, "error");
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
});

async function updateAllRepositories(btn) {
    const originalText = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '🔄 Pobieranie listy...';

    try {
        const reposRes = await fetch('/api/repositories');
        const repos = await reposRes.json();

        if (!Array.isArray(repos) || repos.length === 0) {
            btn.innerHTML = 'Brak repozytoriów!';
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.disabled = false;
            }, 2000);
            return;
        }

        let updatedCount = 0;
        showBatchProgress('Aktualizacja repozytoriów...', 0, repos.length);

        for (let i = 0; i < repos.length; i++) {
            const r = repos[i];
            btn.innerHTML = `🔄 Aktualizowanie (${i + 1}/${repos.length})...`;
            updateBatchProgress(i + 1, repos.length, `Aktualizacja: ${r.name}...`);
            try {
                const res = await fetch(`/api/repositories/update?name=${encodeURIComponent(r.name)}`, { method: 'POST' });
                if (res.ok) {
                    updatedCount++;
                }
            } catch (e) {
                console.error(`Failed to update repo ${r.name}:`, e);
            }
        }

        hideBatchProgress();
        btn.innerHTML = `✅ Zaktualizowano (${updatedCount}/${repos.length})!`;
        btn.style.background = 'rgba(16, 185, 129, 0.3)';
        
        loadRepositories();
        init();
        startScanPolling();

        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.disabled = false;
            btn.style.background = '';
        }, 2500);
    } catch (err) {
        hideBatchProgress();
        btn.innerHTML = 'Błąd!';
        await showCustomAlert("Błąd", "Błąd podczas aktualizowania repozytoriów: " + err.message, "error");
        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }, 2000);
    }
}

// Batch Actions Selection & Execution
function updateBatchSelectionCount() {
    const checked = document.querySelectorAll('.skill-batch-checkbox:checked');
    const countSpan = document.getElementById('batch-selection-count');
    const uninstallBtn = document.getElementById('batch-uninstall-btn');
    
    if (countSpan) {
        countSpan.textContent = `Wybrano: ${checked.length}`;
    }
    
    if (uninstallBtn) {
        if (checked.length > 0) {
            uninstallBtn.disabled = false;
            uninstallBtn.style.cursor = 'pointer';
            uninstallBtn.style.opacity = '1';
        } else {
            uninstallBtn.disabled = true;
            uninstallBtn.style.cursor = 'not-allowed';
            uninstallBtn.style.opacity = '0.6';
        }
    }
}

document.getElementById('batch-select-all').addEventListener('change', (e) => {
    const isChecked = e.target.checked;
    document.querySelectorAll('.skill-card').forEach(card => {
        if (card.style.display !== 'none') {
            const cb = card.querySelector('.skill-batch-checkbox');
            if (cb) {
                cb.checked = isChecked;
            }
        }
    });
    updateBatchSelectionCount();
});

document.getElementById('skills-container').addEventListener('change', (e) => {
    if (e.target.classList.contains('skill-batch-checkbox')) {
        updateBatchSelectionCount();
        
        // Update select all checkbox state
        const allVisible = [];
        const allVisibleChecked = [];
        document.querySelectorAll('.skill-card').forEach(card => {
            if (card.style.display !== 'none') {
                const cb = card.querySelector('.skill-batch-checkbox');
                if (cb) {
                    allVisible.push(cb);
                    if (cb.checked) {
                        allVisibleChecked.push(cb);
                    }
                }
            }
        });
        
        const selectAll = document.getElementById('batch-select-all');
        if (selectAll) {
            selectAll.checked = allVisible.length > 0 && allVisible.length === allVisibleChecked.length;
        }
    }
});

function showBatchProgress(title, current, total) {
    const el = document.getElementById('floating-batch-progress');
    const titleEl = document.getElementById('batch-progress-title');
    const counterEl = document.getElementById('batch-progress-counter');
    const fillEl = document.getElementById('batch-progress-fill');
    if (!el) return;
    
    if (titleEl) titleEl.textContent = title;
    if (counterEl) counterEl.textContent = `${current} / ${total}`;
    if (fillEl) {
        const pct = total > 0 ? Math.round((current / total) * 100) : 0;
        fillEl.style.width = `${pct}%`;
    }
    el.classList.add('active');
}

function updateBatchProgress(current, total, detailTitle = null) {
    const titleEl = document.getElementById('batch-progress-title');
    const counterEl = document.getElementById('batch-progress-counter');
    const fillEl = document.getElementById('batch-progress-fill');
    if (titleEl && detailTitle) titleEl.textContent = detailTitle;
    if (counterEl) counterEl.textContent = `${current} / ${total}`;
    if (fillEl) {
        const pct = total > 0 ? Math.round((current / total) * 100) : 0;
        fillEl.style.width = `${pct}%`;
    }
}

function hideBatchProgress() {
    const el = document.getElementById('floating-batch-progress');
    if (el) el.classList.remove('active');
}

async function handleBatchUninstall() {
    const checked = document.querySelectorAll('.skill-batch-checkbox:checked');
    if (checked.length === 0) return;
    
    const names = Array.from(checked).map(cb => cb.getAttribute('data-name'));
    const confirmMsg = `Czy na pewno chcesz odinstalować te umiejętności (${names.length}) z systemu ${activeSystem === 'gemini' ? 'Gemini (agy)' : 'Claude (Claude Code)'}?`;
    if (!await showCustomConfirm("Potwierdź deinstalację grupową", confirmMsg)) return;
    
    const uninstallBtn = document.getElementById('batch-uninstall-btn');
    const originalText = uninstallBtn.textContent;
    uninstallBtn.disabled = true;
    uninstallBtn.textContent = 'Odinstalowywanie...';
    
    let successCount = 0;
    showBatchProgress(`Usuwanie umiejętności...`, 0, names.length);
    
    try {
        for (let i = 0; i < names.length; i++) {
            const name = names[i];
            updateBatchProgress(i + 1, names.length, `Usuwanie: ${name}...`);
            
            const cardId = `skill-card-${name.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
            const card = document.getElementById(cardId);
            if (card) {
                const cardBtn = card.querySelector('.uninstall-btn');
                if (cardBtn) {
                    cardBtn.disabled = true;
                    cardBtn.textContent = 'Usuwanie...';
                }
            }
            
            const res = await fetch(`/api/uninstall?name=${encodeURIComponent(name)}&targets=${activeSystem}`, { method: 'POST' });
            const data = await res.json();
            if (data.status === 'success') {
                if (activeSystem === 'gemini') installedGemini.delete(name);
                else installedClaude.delete(name);
                successCount++;
            }
        }
        
        hideBatchProgress();
        await showCustomAlert("Sukces", `Pomyślnie odinstalowano ${successCount} z ${names.length} wybranych umiejętności.`, "success");
    } catch (error) {
        hideBatchProgress();
        console.error("Batch uninstall error:", error);
        await showCustomAlert("Błąd", "Wystąpił błąd podczas odinstalowywania wybranych umiejętności.", "error");
    } finally {
        hideBatchProgress();
        uninstallBtn.textContent = originalText;
        uninstallBtn.disabled = false;
        
        const selectAll = document.getElementById('batch-select-all');
        if (selectAll) selectAll.checked = false;
        
        renderSkills();
    }
}

// Listener for project path input
const projectInputEl = document.getElementById('project-path-input');
if (projectInputEl) {
    projectInputEl.addEventListener('change', async (e) => {
        const val = e.target.value.trim();
        if (!val) {
            projectPath = '';
            localStorage.removeItem('catalog_projectPath');
            init();
            return;
        }
        try {
            const res = await fetch(`/api/validate_project_path?path=${encodeURIComponent(val)}`);
            const data = await res.json();
            if (data.valid) {
                projectPath = data.path;
                localStorage.setItem('catalog_projectPath', projectPath);
                await showCustomAlert("Aktywny projekt", `Pomyślnie wybrano projekt: ${projectPath}`, "success");
            } else {
                projectPath = '';
                localStorage.removeItem('catalog_projectPath');
                await showCustomAlert("Błąd projektu", `Wskazany folder jest niepoprawny: ${data.reason}`, "error");
            }
        } catch (err) {
            projectPath = '';
            localStorage.removeItem('catalog_projectPath');
            await showCustomAlert("Błąd projektu", `Wystąpił błąd: ${err.message}`, "error");
        }
        init();
    });
}

// --- SKILL EDITOR MODAL LOGIC ---
let currentEditingSkillData = null;

async function openSkillEditorModal(skillName, skillPath = '', repoName = '') {
    currentEditingSkillData = { name: skillName, path: skillPath, repoName: repoName };
    const modal = document.getElementById('skill-editor-modal');
    const titleEl = document.getElementById('editor-skill-name');
    const pathEl = document.getElementById('editor-file-path');
    const textarea = document.getElementById('skill-editor-textarea');
    const charCount = document.getElementById('editor-char-count');
    const saveBtn = document.getElementById('save-skill-btn');
    
    const repoNameEl = document.getElementById('editor-repo-name');
    const starsBadgeEl = document.getElementById('editor-stars-badge');
    const sysIndicatorsEl = document.getElementById('editor-sys-indicators');

    const skillObj = skills.find(s => s.name === skillName && (!repoName || s.repo_name === repoName)) || {};
    const skillRepo = skillObj.repo_name || repoName || 'community';
    const skillStars = skillObj.repo_stars || 0;
    
    titleEl.textContent = skillName;
    if (repoNameEl) repoNameEl.textContent = `📁 ${skillRepo}`;
    if (starsBadgeEl) {
        if (skillStars) {
            starsBadgeEl.style.display = 'inline-flex';
            starsBadgeEl.innerHTML = `⭐ ${formatStars(skillStars)}`;
            starsBadgeEl.title = `Liczba gwiazdek na GitHubie: ${skillStars.toLocaleString()}`;
        } else {
            starsBadgeEl.style.display = 'none';
        }
    }

    if (sysIndicatorsEl) {
        const uniqueKey = `${skillRepo}:${skillPath || skillObj.path || ''}`;
        const isGlobalGemini = installedGeminiKeys.has(uniqueKey) || installedGemini.has(skillName);
        const isProjGemini = installedGeminiProjectKeys.has(uniqueKey) || installedGeminiProject.has(skillName);
        const isGlobalClaude = installedClaudeKeys.has(uniqueKey) || installedClaude.has(skillName);
        const isProjClaude = installedClaudeProjectKeys.has(uniqueKey) || installedClaudeProject.has(skillName);

        sysIndicatorsEl.innerHTML = `
            <span class="sys-indicator-badge" title="AGY - Globalnie: ${isGlobalGemini ? 'Tak' : 'Nie'}${projectPath ? ', W projekcie: ' + (isProjGemini ? 'Tak' : 'Nie') : ''}">
                AGY G${isGlobalGemini ? '🟢' : '⚪'}${projectPath ? ' P' + (isProjGemini ? '🟢' : '⚪') : ''}
            </span>
            <span class="sys-indicator-badge" title="Claude - Globalnie: ${isGlobalClaude ? 'Tak' : 'Nie'}${projectPath ? ', W projekcie: ' + (isProjClaude ? 'Tak' : 'Nie') : ''}">
                CLAUDE G${isGlobalClaude ? '🟢' : '⚪'}${projectPath ? ' P' + (isProjClaude ? '🟢' : '⚪') : ''}
            </span>
        `;
    }

    pathEl.textContent = 'Ładowanie ścieżki pliku...';
    textarea.value = 'Ładowanie zawartości SKILL.md...';
    textarea.disabled = true;
    saveBtn.disabled = true;
    charCount.textContent = '0 znaków';
    
    modal.classList.add('active');
    document.body.classList.add('modal-open');
    
    try {
        let url = `/api/skills/content?name=${encodeURIComponent(skillName)}`;
        if (skillPath) url += `&path=${encodeURIComponent(skillPath)}`;
        if (repoName) url += `&repo_name=${encodeURIComponent(repoName)}`;
        if (projectPath) url += `&project_path=${encodeURIComponent(projectPath)}`;
        
        const res = await fetch(url);
        const data = await res.json();
        
        if (res.ok) {
            textarea.value = data.content || '';
            isSkillEditorDirty = false;
            pathEl.textContent = `Ścieżka: ${data.path || 'SKILL.md'}`;
            pathEl.setAttribute('data-raw-path', data.path || 'SKILL.md');
            charCount.textContent = `${textarea.value.length} znaków`;
            textarea.disabled = false;
            saveBtn.disabled = false;
            textarea.oninput = () => {
                isSkillEditorDirty = true;
                charCount.textContent = `${textarea.value.length} znaków`;
            };
            textarea.focus();
            textarea.scrollTop = 0;
            textarea.setSelectionRange(0, 0);
        } else {
            await showCustomAlert("Błąd", "Nie udało się pobrać treści skilla: " + data.detail, "error");
            closeSkillEditorModal(true);
        }
    } catch (e) {
        await showCustomAlert("Błąd", "Błąd połączenia: " + e.message, "error");
        closeSkillEditorModal(true);
    }
}

async function closeSkillEditorModal(force = false) {
    if (force !== true && isSkillEditorDirty) {
        const confirmed = await showCustomConfirm(
            "Niezapisane zmiany",
            "Wprowadzono modyfikacje w treści skilla. Czy na pewno chcesz zamknąć bez zapisywania?",
            "Zamknij bez zapisu",
            "Wróć do edycji"
        );
        if (!confirmed) return;
    }
    const modal = document.getElementById('skill-editor-modal');
    modal.classList.remove('active');
    document.body.classList.remove('modal-open');
    currentEditingSkillData = null;
    isSkillEditorDirty = false;
}

async function saveSkillContent() {
    if (!currentEditingSkillData) return;
    const textarea = document.getElementById('skill-editor-textarea');
    const saveBtn = document.getElementById('save-skill-btn');
    const originalText = saveBtn.innerHTML;
    
    saveBtn.innerHTML = '💾 Zapisywanie...';
    saveBtn.disabled = true;
    textarea.disabled = true;
    
    try {
        const payload = {
            name: currentEditingSkillData.name,
            path: currentEditingSkillData.path || null,
            repo_name: currentEditingSkillData.repoName || null,
            content: textarea.value,
            project_path: projectPath || null
        };
        const res = await fetch('/api/skills/content', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        
        if (res.ok) {
            isSkillEditorDirty = false;
            saveBtn.innerHTML = '✅ Zapisano!';
            saveBtn.style.background = '#10b981';
            setTimeout(() => {
                saveBtn.innerHTML = originalText;
                saveBtn.style.background = '';
                saveBtn.disabled = false;
                textarea.disabled = false;
            }, 1500);
            await showCustomAlert("Zapisano", `Pomyślnie zapisano zmiany w pliku SKILL.md dla '${currentEditingSkillData.name}'.`, "success");
        } else {
            await showCustomAlert("Błąd zapisu", "Nie udało się zapisać pliku: " + data.detail, "error");
            saveBtn.innerHTML = originalText;
            saveBtn.disabled = false;
            textarea.disabled = false;
        }
    } catch (e) {
        await showCustomAlert("Błąd", "Błąd połączenia podczas zapisu: " + e.message, "error");
        saveBtn.innerHTML = originalText;
        saveBtn.disabled = false;
        textarea.disabled = false;
    }
}

// Live character counter & Ctrl+S shortcut inside textarea
const editorTextarea = document.getElementById('skill-editor-textarea');
if (editorTextarea) {
    editorTextarea.addEventListener('input', () => {
        const charCount = document.getElementById('editor-char-count');
        if (charCount) {
            charCount.textContent = `${editorTextarea.value.length} znaków`;
        }
    });
    
    editorTextarea.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
            e.preventDefault();
            saveSkillContent();
        }
    });
}

// Modern In-App Folder Explorer Modal State & Logic
let folderPickerCurrentState = {
    current_path: '',
    parent_path: null,
    breadcrumbs: [],
    quick_links: [],
    directories: []
};
let folderPickerSelectedPath = '';

function closeFolderPickerModal() {
    const modal = document.getElementById('folder-picker-modal');
    if (modal) {
        modal.classList.remove('active');
        updateBodyScrollLock();
    }
}

async function browseProjectFolder() {
    const modal = document.getElementById('folder-picker-modal');
    if (!modal) return;
    
    modal.classList.add('active');
    updateBodyScrollLock();
    
    // Rozpocznij od aktualnej ścieżki projektu lub domyślnej C:\Projekty
    const initialPath = projectPath || 'C:\\Projekty';
    await loadFolderPickerPath(initialPath);
}

async function loadFolderPickerPath(targetPath) {
    const listEl = document.getElementById('folder-picker-list');
    const pathInput = document.getElementById('folder-picker-path-input');
    const filterInput = document.getElementById('folder-picker-filter-input');
    const upBtn = document.getElementById('folder-picker-up-btn');
    const previewEl = document.getElementById('folder-picker-selected-path');
    
    if (filterInput) filterInput.value = '';
    if (listEl) {
        listEl.innerHTML = '<div style="color: var(--text-muted); font-size: 0.85rem; padding: 20px; grid-column: 1 / -1; text-align: center;">Ładowanie katalogu...</div>';
    }
    
    try {
        const query = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
        const res = await fetch(`/api/fs/browse${query}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        
        folderPickerCurrentState = data;
        folderPickerSelectedPath = data.current_path || '';
        
        if (pathInput) pathInput.value = data.current_path || '';
        if (previewEl) previewEl.textContent = data.current_path || 'Brak wyboru';
        
        // Up button state
        if (upBtn) {
            upBtn.disabled = data.is_root || !data.parent_path;
        }
        
        // Render Quick Links
        renderFolderPickerQuickLinks(data.quick_links || []);
        
        // Render Breadcrumbs
        renderFolderPickerBreadcrumbs(data.breadcrumbs || []);
        
        // Render Directories
        renderFolderPickerDirectories(data.directories || []);
        
    } catch (e) {
        if (listEl) {
            listEl.innerHTML = `<div style="color: #ef4444; font-size: 0.85rem; padding: 20px; grid-column: 1 / -1; text-align: center;">Błąd ładowania folderu: ${e.message}</div>`;
        }
    }
}

function renderFolderPickerQuickLinks(links) {
    const container = document.getElementById('folder-picker-quick-links');
    if (!container) return;
    container.innerHTML = '';
    
    links.forEach(l => {
        const chip = document.createElement('button');
        chip.className = 'folder-quick-chip';
        let icon = '📁';
        if (l.icon === 'drive') icon = '💻';
        else if (l.icon === 'desktop') icon = '🖥️';
        else if (l.icon === 'documents') icon = '📄';
        else if (l.icon === 'home') icon = '🏠';
        else if (l.icon === 'projects') icon = '⚡';
        
        chip.innerHTML = `<span>${icon}</span> <span>${l.name}</span>`;
        chip.title = l.path;
        chip.onclick = () => loadFolderPickerPath(l.path);
        container.appendChild(chip);
    });
}

function renderFolderPickerBreadcrumbs(crumbs) {
    const container = document.getElementById('folder-picker-breadcrumbs');
    if (!container) return;
    container.innerHTML = '';
    
    crumbs.forEach((c, idx) => {
        if (idx > 0) {
            const sep = document.createElement('span');
            sep.className = 'folder-crumb-sep';
            sep.textContent = '>';
            container.appendChild(sep);
        }
        const btn = document.createElement('button');
        btn.className = 'folder-crumb-item';
        btn.textContent = c.name;
        btn.title = c.path;
        btn.onclick = () => loadFolderPickerPath(c.path);
        container.appendChild(btn);
    });
}

function renderFolderPickerDirectories(dirs) {
    const listEl = document.getElementById('folder-picker-list');
    if (!listEl) return;
    listEl.innerHTML = '';
    
    if (dirs.length === 0) {
        listEl.innerHTML = '<div style="color: var(--text-muted); font-size: 0.85rem; padding: 20px; grid-column: 1 / -1; text-align: center;">Brak podfolderów w tym katalogu.</div>';
        return;
    }
    
    dirs.forEach(d => {
        const item = document.createElement('div');
        item.className = 'folder-item';
        item.dataset.path = d.path;
        item.dataset.name = d.name.toLowerCase();
        
        const icon = d.is_drive ? '💻' : '📁';
        item.innerHTML = `
            <span class="folder-item-icon">${icon}</span>
            <span class="folder-item-name" title="${d.name}">${d.name}</span>
        `;
        
        // Single click: select folder
        item.onclick = () => {
            document.querySelectorAll('.folder-item').forEach(el => el.classList.remove('selected'));
            item.classList.add('selected');
            folderPickerSelectedPath = d.path;
            const previewEl = document.getElementById('folder-picker-selected-path');
            if (previewEl) previewEl.textContent = d.path;
        };
        
        // Double click: open folder
        item.ondblclick = () => {
            loadFolderPickerPath(d.path);
        };
        
        listEl.appendChild(item);
    });
}

function filterFolderPickerList() {
    const filterInput = document.getElementById('folder-picker-filter-input');
    const query = filterInput ? filterInput.value.toLowerCase().trim() : '';
    const items = document.querySelectorAll('.folder-item');
    
    items.forEach(item => {
        const name = item.dataset.name || '';
        if (!query || name.includes(query)) {
            item.style.display = 'flex';
        } else {
            item.style.display = 'none';
        }
    });
}

function folderPickerGoUp() {
    if (folderPickerCurrentState.parent_path !== null) {
        loadFolderPickerPath(folderPickerCurrentState.parent_path);
    }
}

function folderPickerGoToInputPath() {
    const input = document.getElementById('folder-picker-path-input');
    if (input && input.value.trim()) {
        loadFolderPickerPath(input.value.trim());
    }
}

async function confirmFolderPickerSelection() {
    const chosenPath = folderPickerSelectedPath || folderPickerCurrentState.current_path;
    if (!chosenPath) {
        await showCustomAlert("Wybór folderu", "Wybierz folder z listy lub przejdź do docelowego katalogu.", "warning");
        return;
    }
    
    closeFolderPickerModal();
    await setProjectPathManual(chosenPath);
}

async function setProjectPathManual(path) {
    if (!path) {
        await clearProjectPath();
        return;
    }
    const valRes = await fetch(`/api/validate_project_path?path=${encodeURIComponent(path)}`);
    const valData = await valRes.json();
    if (valData.valid) {
        projectPath = valData.path;
        const input = document.getElementById('project-path-input');
        if (input) input.value = projectPath;
        localStorage.setItem('catalog_projectPath', projectPath);
        await showCustomAlert("Wybrano projekt", `Aktywny projekt lokalny: ${projectPath}`, "success");
        init();
    } else {
        await showCustomAlert("Błąd ścieżki", valData.reason || "Niepoprawna ścieżka", "error");
    }
}

async function clearProjectPath() {
    projectPath = '';
    const input = document.getElementById('project-path-input');
    if (input) input.value = '';
    localStorage.removeItem('catalog_projectPath');
    await showCustomAlert("Kontekst globalny", "Wyczyszczono ścieżkę projektu. Aktywowano kontekst instalacji globalnej.", "info");
    init();
}

// Enter key listener on project path input
const projectPathInput = document.getElementById('project-path-input');
if (projectPathInput) {
    projectPathInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            const val = projectPathInput.value.trim();
            if (val) {
                setProjectPathManual(val);
            } else {
                clearProjectPath();
            }
        }
    });
}

function toggleCardHelp() {
    const content = document.getElementById('help-bar-content');
    const icon = document.getElementById('help-toggle-icon');
    if (!content) return;
    if (content.style.display === 'none' || !content.style.display) {
        content.style.display = 'block';
        if (icon) icon.style.transform = 'rotate(180deg)';
    } else {
        content.style.display = 'none';
        if (icon) icon.style.transform = 'rotate(0deg)';
    }
}

// Global Keyboard Shortcuts (/ for search focus, Esc for exit/clear)
document.addEventListener('keydown', (e) => {
    const tag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
    const isInput = tag === 'input' || tag === 'textarea' || document.activeElement.isContentEditable;

    if (e.key === '/' && !isInput) {
        e.preventDefault();
        if (searchInput && !searchInput.disabled) {
            searchInput.focus();
            searchInput.select();
        }
    } else if (e.key === 'Escape') {
        const folderModal = document.getElementById('folder-picker-modal');
        const editorModal = document.getElementById('skill-editor-modal');
        const repoModal = document.getElementById('repo-modal');
        const vulnModal = document.getElementById('vulnerability-modal');

        if (folderModal && folderModal.classList.contains('active')) {
            closeFolderPickerModal();
        } else if (editorModal && editorModal.classList.contains('active')) {
            closeSkillEditorModal();
        } else if (repoModal && repoModal.classList.contains('active')) {
            toggleRepoModal();
        } else if (vulnModal && vulnModal.classList.contains('active')) {
            closeVulnerabilityModal();
        } else if (searchInput && searchInput.value) {
            searchInput.value = '';
            searchQuery = '';
            localStorage.removeItem('catalog_searchQuery');
            const clearBtn = document.getElementById('search-clear-btn');
            if (clearBtn) clearBtn.style.display = 'none';
            filterSkills();
            searchInput.blur();
        }
    }
});

// Start
init();
