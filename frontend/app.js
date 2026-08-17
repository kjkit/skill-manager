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
let skillNameCounts = {};
let skillsByUniqueKey = {};
let isSkillEditorDirty = false;

function getSkillInstallStatus(s) {
    const uniqueKey = `${s.repo_name}:${s.path}`;

    const isGlobalGemini = installedGeminiKeys.has(uniqueKey) || installedGemini.has(s.name);
    const isProjGemini = installedGeminiProjectKeys.has(uniqueKey) || installedGeminiProject.has(s.name);
    const isInstalledGemini = isGlobalGemini || isProjGemini;

    const isGlobalClaude = installedClaudeKeys.has(uniqueKey) || installedClaude.has(s.name);
    const isProjClaude = installedClaudeProjectKeys.has(uniqueKey) || installedClaudeProject.has(s.name);
    const isInstalledClaude = isGlobalClaude || isProjClaude;

    const isInstalled = activeSystem === 'gemini' ? isInstalledGemini : isInstalledClaude;
    const isProj = activeSystem === 'gemini' ? isProjGemini : isProjClaude;
    const isGlobal = activeSystem === 'gemini' ? isGlobalGemini : isGlobalClaude;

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
        isGlobal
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
                if (Array.isArray(reposData) && reposData.some(r => r.snyk_status === 'scanning')) {
                    startScanPolling();
                }
            }
        } catch (e) {}
        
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
            <div class="stat-val">${skills.length}</div>
            <div class="stat-lbl">Wszystkie</div>
        </div>
    `;

    // Sort categories by count descending, then alphabetically
    const sortedGroups = Object.entries(allGroups).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    sortedGroups.forEach(([name, val]) => {
        statsContainer.innerHTML += `
            <div class="stat-card">
                <div class="stat-val">${val}</div>
                <div class="stat-lbl">${name}</div>
            </div>
        `;
    });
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
    
    // Get unique repository names
    const repos = [...new Set(skills.map(s => s.repo_name).filter(Boolean))];
    
    // Clear and add title span
    container.innerHTML = '<span style="color: var(--text-muted); font-size: 0.8rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin-right: 8px;">Repozytorium:</span>';
    
    // Add "Wszystkie" button
    const activeAll = currentRepoFilter === 'all' ? 'active' : '';
    container.innerHTML += `<button class="status-btn ${activeAll}" data-repo="all">Wszystkie</button>`;
    
    repos.forEach(repo => {
        const active = currentRepoFilter === repo ? 'active' : '';
        container.innerHTML += `<button class="status-btn ${active}" data-repo="${repo}">${repo}</button>`;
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

// Render skill cards into DOM
function renderSkills() {
    skillsContainer.innerHTML = '';
    skills.forEach(s => {
        const card = document.createElement('div');
        card.id = `skill-card-${s.name.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        const uniqueKey = `${s.repo_name}:${s.path}`;
        card.setAttribute('data-unique-key', uniqueKey);
        card.setAttribute('data-groups', JSON.stringify(s.groups || []));
        card.setAttribute('data-name', s.name.toLowerCase());
        card.setAttribute('data-desc', s.description.toLowerCase());
        card.setAttribute('data-name-original', s.name);
        card.setAttribute('data-version', s.version);
        card.setAttribute('data-repo', s.repo_name || 'community');
        card.setAttribute('data-security', s.security_status || 'clean');
        
        skillVulnerabilities[s.name] = s.vulnerabilities || [];
        
        const {
            isGlobalGemini,
            isProjGemini,
            isInstalledGemini,
            isGlobalClaude,
            isProjClaude,
            isInstalledClaude,
            isInstalled
        } = getSkillInstallStatus(s);

        const meta = installedMeta[uniqueKey] || {};
        const hasUpdate = meta.version && meta.version !== s.version;
        
        // Highlight cards that require update
        if (isInstalled && hasUpdate) {
            card.className = 'skill-card has-update';
        } else {
            card.className = 'skill-card';
        }

        let updateBadgeHtml = '';
        if (isInstalled && hasUpdate) {
            updateBadgeHtml = `<span class="update-badge" style="font-size: 0.7rem; color: #f59e0b; font-weight: 700; background: rgba(245, 158, 11, 0.1); padding: 2px 6px; border-radius: 4px; margin-left: 6px;" title="Zainstalowana wersja: v${meta.version}, dostępna: v${s.version}">Dostępna aktualizacja</span>`;
        }

        let customBadgeHtml = '';
        if (isInstalled && meta.is_customized) {
            customBadgeHtml = `<span class="custom-badge" style="font-size: 0.7rem; color: #a78bfa; font-weight: 700; background: rgba(167, 139, 250, 0.15); border: 1px solid rgba(167, 139, 250, 0.3); padding: 2px 6px; border-radius: 4px; margin-left: 6px;" title="Ten skill zawiera Twoje autorskie modyfikacje. Podczas aktualizacji zostaną one scalone (3-Way Merge).">✏️ Zmiany własne</span>`;
        }

        let checkboxHtml = '';
        if (isInstalled) {
            checkboxHtml = `
                <div class="skill-checkbox-wrapper" style="display: none; position: absolute; top: 22px; left: 24px; z-index: 10;">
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
                        <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">
                            Eksploruj
                        </a>
                        <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="Edytuj instrukcję SKILL.md">
                            Edytuj
                        </button>
                        <button class="action-btn update-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'install')" title="Zaktualizuj skill do nowszej wersji">
                            Aktualizuj
                        </button>
                        <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall')" title="Odinstaluj skill">
                            Odinstaluj
                        </button>
                    </div>
                `;
            } else {
                buttonGroupHtml = `
                    <div class="button-group three-btn">
                        <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">
                            Eksploruj
                        </a>
                        <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="Edytuj instrukcję SKILL.md">
                            Edytuj
                        </button>
                        <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall')" title="Odinstaluj skill">
                            Odinstaluj
                        </button>
                    </div>
                `;
            }
        } else {
            buttonGroupHtml = `
                <div class="button-group three-btn">
                    <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">
                        Eksploruj
                    </a>
                    <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="Edytuj instrukcję SKILL.md">
                        Edytuj
                    </button>
                    <button class="action-btn install-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'install')" title="Zainstaluj skill">
                        Instaluj
                    </button>
                </div>
            `;
        }

        let securityBadgeHtml = '';
        if (s.security_status === 'vulnerable') {
            const escapedName = s.name.replace(/'/g, "\\'");
            securityBadgeHtml = `
                <div class="security-badge vulnerable" onclick="showVulnerabilityDetails('${escapedName}')" title="Kliknij, aby zobaczyć wykryte podatności">
                    ⚠️ Wykryto podatności (${s.vulnerabilities ? s.vulnerabilities.length : 0})
                </div>
            `;
        } else {
            securityBadgeHtml = `
                <div class="security-badge clean">
                    ✅ Bezpieczny
                </div>
            `;
        }
        card.innerHTML = `
            ${checkboxHtml}
            <div class="skill-header">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; gap: 8px;">
                    <div class="skill-cat-container" style="display: flex; flex-wrap: wrap; gap: 4px;">
                        ${(s.groups && s.groups.length > 0 ? s.groups : [s.category || 'uncategorized']).map(g => `<span class="skill-cat-pill">${g}</span>`).join('')}
                    </div>
                    <div style="font-size: 0.75rem; color: var(--text-muted); font-weight: 600; white-space: nowrap;">v${s.version}</div>
                </div>
                <div class="skill-name">${s.name} ${updateBadgeHtml} ${customBadgeHtml}</div>
                <div class="skill-desc" title="${s.description.replace(/"/g, '&quot;')}">${s.description}</div>
                ${securityBadgeHtml}
            </div>
            <div class="card-footer" style="display: flex; flex-direction: column; gap: 10px; width: 100%;">
                <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 8px; flex-wrap: nowrap;">
                    <span class="skill-source" style="font-size: 0.75rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${s.repo_name || 'community'}</span>
                    <div class="system-indicators-group">
                        <span class="sys-indicator-badge" title="AGY - Globalnie: ${isGlobalGemini ? 'Tak' : 'Nie'}${projectPath ? ', W projekcie: ' + (isProjGemini ? 'Tak' : 'Nie') : ''}">
                            AGY G${isGlobalGemini ? '🟢' : '⚪'}${projectPath ? ' P' + (isProjGemini ? '🟢' : '⚪') : ''}
                        </span>
                        <span class="sys-indicator-badge" title="Claude - Globalnie: ${isGlobalClaude ? 'Tak' : 'Nie'}${projectPath ? ', W projekcie: ' + (isProjClaude ? 'Tak' : 'Nie') : ''}">
                            CLAUDE G${isGlobalClaude ? '🟢' : '⚪'}${projectPath ? ' P' + (isProjClaude ? '🟢' : '⚪') : ''}
                        </span>
                    </div>
                </div>
                ${buttonGroupHtml}
            </div>
        `;
        skillsContainer.appendChild(card);
    });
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

// Search & Filter execution
function filterSkills() {
    let visibleCount = 0;
    const cards = document.querySelectorAll('.skill-card');
    
    const categoryStats = {
        "all": { found: 0, total: 0 }
    };
    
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
            
        if (matchesSearch && matchesStatus && matchesRepo) {
            (s.groups || []).forEach(g => {
                if (!categoryStats[g]) {
                    categoryStats[g] = { found: 0, total: 0 };
                }
                categoryStats[g].found++;
            });
            categoryStats["all"].found++;
        }
    });

    cards.forEach(card => {
        const uniqueKey = card.getAttribute('data-unique-key');
        const s = skillsByUniqueKey[uniqueKey];

        const groups = JSON.parse(card.getAttribute('data-groups') || '[]');
        const name = card.getAttribute('data-name');
        const desc = card.getAttribute('data-desc');
        const repoAttr = card.getAttribute('data-repo');

        const matchesFilter = currentFilters.size === 0 || groups.some(g => currentFilters.has(g));
        const matchesSearch = (
            name.includes(searchQuery) || 
            desc.includes(searchQuery)
        );

        let isInstalled = false;
        let isProj = false;
        let isGlobal = false;
        let meta = {};

        if (s) {
            const status = getSkillInstallStatus(s);
            isInstalled = status.isInstalled;
            isProj = status.isProj;
            isGlobal = status.isGlobal;
            meta = installedMeta[uniqueKey] || {};
        }

        const skillVersion = card.getAttribute('data-version');
        const hasUpdate = meta.version && meta.version !== skillVersion;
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
            matchesStatus = card.getAttribute('data-security') === 'vulnerable';
        } else if (currentStatusFilter === 'clean') {
            matchesStatus = card.getAttribute('data-security') === 'clean';
        }

        const matchesRepo = (currentRepoFilter === 'all' || repoAttr === currentRepoFilter);

        if (matchesFilter && matchesSearch && matchesStatus && matchesRepo) {
            card.style.display = 'flex';
            visibleCount++;
        } else {
            card.style.display = 'none';
        }
    });

    counterBadge.textContent = `${visibleCount} / ${skills.length}`;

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
    const checkboxWrappers = document.querySelectorAll('.skill-checkbox-wrapper');
    const categories = document.querySelectorAll('.skill-cat-container');
    
    if (currentStatusFilter === 'installed') {
        if (batchBar) batchBar.style.display = 'flex';
        checkboxWrappers.forEach(w => w.style.display = 'block');
        categories.forEach(c => {
            const card = c.closest('.skill-card');
            if (card && card.querySelector('.skill-checkbox-wrapper')) {
                c.style.marginLeft = '24px';
            }
        });
    } else {
        if (batchBar) batchBar.style.display = 'none';
        checkboxWrappers.forEach(w => w.style.display = 'none');
        categories.forEach(c => c.style.marginLeft = '0px');
        
        // Reset checkboxes when changing filter
        document.querySelectorAll('.skill-batch-checkbox').forEach(cb => cb.checked = false);
        const selectAll = document.getElementById('batch-select-all');
        if (selectAll) selectAll.checked = false;
        if (typeof updateBatchSelectionCount === 'function') {
            updateBatchSelectionCount();
        }
    }

    if (visibleCount === 0 && skills.length > 0) {
        noResults.style.display = 'block';
    } else {
        noResults.style.display = 'none';
    }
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
    filterSkills();
});

clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    localStorage.setItem('catalog_searchQuery', searchQuery);
    updateClearBtnVisibility();
    filterSkills();
    searchInput.focus();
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
                    </div>
                    <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
                        <p style="font-family: var(--font-mono); font-size: 0.65rem; color: var(--text-secondary); margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 200px;">${r.url}</p>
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
        const repos = await res.json();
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
        for (let i = 0; i < repos.length; i++) {
            const r = repos[i];
            btn.innerHTML = `🔄 Aktualizowanie (${i + 1}/${repos.length})...`;
            try {
                const res = await fetch(`/api/repositories/update?name=${encodeURIComponent(r.name)}`, { method: 'POST' });
                if (res.ok) {
                    updatedCount++;
                }
            } catch (e) {
                console.error(`Failed to update repo ${r.name}:`, e);
            }
        }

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
    
    try {
        for (const name of names) {
            // Find card button to update card text locally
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
        
        await showCustomAlert("Sukces", `Pomyślnie odinstalowano ${successCount} z ${names.length} wybranych umiejętności.`, "success");
    } catch (error) {
        console.error("Batch uninstall error:", error);
        await showCustomAlert("Błąd", "Wystąpił błąd podczas odinstalowywania wybranych umiejętności.", "error");
    } finally {
        uninstallBtn.textContent = originalText;
        uninstallBtn.disabled = false;
        
        // Reset select all checkbox
        const selectAll = document.getElementById('batch-select-all');
        if (selectAll) selectAll.checked = false;
        
        // Rerender skills list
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
    
    titleEl.textContent = skillName;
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

async function browseProjectFolder() {
    const btn = document.getElementById('browse-project-btn');
    const originalText = btn ? btn.innerHTML : '';
    if (btn) {
        btn.innerHTML = '📂 Otwieranie...';
        btn.disabled = true;
    }
    
    try {
        const res = await fetch('/api/select_project_folder', { method: 'POST' });
        const data = await res.json();
        
        if (data.status === 'success' && data.path) {
            projectPath = data.path;
            const input = document.getElementById('project-path-input');
            if (input) input.value = projectPath;
            localStorage.setItem('catalog_projectPath', projectPath);
            await showCustomAlert("Wybrano projekt", `Aktywny projekt lokalny: ${projectPath}`, "success");
            init();
        } else if (data.status === 'cancelled') {
            // User cancelled folder selection cleanly
        } else {
            const manualPath = prompt("Podaj pełną ścieżkę do folderu projektu (np. C:\\projekty\\moj-projekt):", projectPath || '');
            if (manualPath && manualPath.trim()) {
                setProjectPathManual(manualPath.trim());
            }
        }
    } catch (e) {
        console.warn("Backend folder selector failed:", e);
        const manualPath = prompt("Podaj pełną ścieżkę do folderu projektu (np. C:\\projekty\\moj-projekt):", projectPath || '');
        if (manualPath && manualPath.trim()) {
            setProjectPathManual(manualPath.trim());
        }
    } finally {
        if (btn) {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    }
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
        const editorModal = document.getElementById('skill-editor-modal');
        const repoModal = document.getElementById('repo-modal');
        const vulnModal = document.getElementById('vulnerability-modal');

        if (editorModal && editorModal.classList.contains('active')) {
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
