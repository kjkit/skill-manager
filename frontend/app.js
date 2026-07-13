const searchInput = document.getElementById('search-bar');
const skillsContainer = document.getElementById('skills-container');
const statsContainer = document.getElementById('stats-container');
const filterContainer = document.getElementById('filter-tabs-container');
const counterBadge = document.getElementById('results-counter');
const noResults = document.getElementById('no-results-element');
const loadingSpinner = document.getElementById('loading-spinner');

let skills = [];
let installedGemini = new Set();
let installedClaude = new Set();
let installedMeta = {};
let activeSystem = 'gemini';
let currentStatusFilter = 'all';
let currentFilter = 'all';
let currentRepoFilter = 'all';
let searchQuery = '';

// Fetch data from FastAPI backend
async function init() {
    try {
        // Parallel fetch
        const [skillsRes, installedRes, metaRes] = await Promise.all([
            fetch('/api/skills'),
            fetch('/api/installed'),
            fetch('/api/installed-meta')
        ]);
        
        skills = await skillsRes.json();
        const installedData = await installedRes.json();
        installedGemini = new Set(installedData.gemini || []);
        installedClaude = new Set(installedData.claude || []);
        
        try {
            installedMeta = await metaRes.json();
        } catch (e) {
            console.error("Failed parsing installed-meta", e);
        }
        
        loadingSpinner.style.display = 'none';
        searchInput.disabled = false;

        // Restore search context
        const savedQuery = localStorage.getItem('catalog_searchQuery');
        const savedFilter = localStorage.getItem('catalog_currentFilter');
        const savedStatusFilter = localStorage.getItem('catalog_currentStatusFilter');
        const savedRepoFilter = localStorage.getItem('catalog_currentRepoFilter');
        const savedSystem = localStorage.getItem('catalog_activeSystem');
        if (savedQuery) {
            searchQuery = savedQuery;
            searchInput.value = savedQuery;
        }
        if (savedFilter) {
            currentFilter = savedFilter;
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
        
        renderStats();
        renderFilters();
        renderRepoFilters();
        
        // Set the active class on header buttons and render
        selectSystem(activeSystem);

        updateClearBtnVisibility();

        if (savedFilter) {
            document.querySelectorAll('.filter-btn').forEach(btn => {
                if (btn.getAttribute('data-filter') === savedFilter) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            });
        }

        if (savedStatusFilter) {
            document.querySelectorAll('.status-btn').forEach(btn => {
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
    const groups = {
        "Wszystkie": skills.length,
        "Programowanie & Web": skills.filter(s => s.group === "Programowanie & Web").length,
        "Chmura & DevOps": skills.filter(s => s.group === "Chmura & DevOps").length,
        "AI & Agentic Systems": skills.filter(s => s.group === "AI & Agentic Systems").length,
        "Bezpieczeństwo & Audyt": skills.filter(s => s.group === "Bezpieczeństwo & Audyt").length,
        "Biznes & Marketing": skills.filter(s => s.group === "Biznes & Marketing").length
    };

    statsContainer.innerHTML = '';
    Object.entries(groups).forEach(([name, val]) => {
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
    const counts = {
        "Programowanie & Web": skills.filter(s => s.group === "Programowanie & Web").length,
        "Chmura & DevOps": skills.filter(s => s.group === "Chmura & DevOps").length,
        "AI & Agentic Systems": skills.filter(s => s.group === "AI & Agentic Systems").length,
        "Bezpieczeństwo & Audyt": skills.filter(s => s.group === "Bezpieczeństwo & Audyt").length,
        "Biznes & Marketing": skills.filter(s => s.group === "Biznes & Marketing").length,
        "Automatyzacja & Workflows": skills.filter(s => s.group === "Automatyzacja & Workflows").length,
        "Inne / Nieskategoryzowane": skills.filter(s => s.group === "Inne / Nieskategoryzowane").length
    };

    filterContainer.innerHTML = '<button class="filter-btn active" data-filter="all">Wszystkie</button>';
    Object.entries(counts).forEach(([name, count]) => {
        filterContainer.innerHTML += `
            <button class="filter-btn" data-filter="${name}">${name} (${count})</button>
        `;
    });

    // Bind click events
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.getAttribute('data-filter');
            localStorage.setItem('catalog_currentFilter', currentFilter);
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
        card.setAttribute('data-category', s.group);
        card.setAttribute('data-name', s.name.toLowerCase());
        card.setAttribute('data-desc', s.description.toLowerCase());
        card.setAttribute('data-name-original', s.name);
        card.setAttribute('data-version', s.version);
        card.setAttribute('data-repo', s.repo_name || 'community');
        
        const isInstalledGemini = installedGemini.has(s.name);
        const isInstalledClaude = installedClaude.has(s.name);
        
        const isInstalled = activeSystem === 'gemini' ? isInstalledGemini : isInstalledClaude;
        const meta = installedMeta[s.name] || {};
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

        let buttonGroupHtml = '';
        if (isInstalled) {
            if (hasUpdate) {
                buttonGroupHtml = `
                    <div class="button-group" style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; width: 100%;">
                        <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">
                            Eksploruj
                        </a>
                        <button class="action-btn uninstall-btn" onclick="handleSkillAction('${s.name.replace(/'/g, "\\'")}', '${s.path.replace(/'/g, "\\'")}', '${s.repo_name || 'agentic-awesome-skills'}', this, 'uninstall')" title="Odinstaluj skill">
                            Odinstaluj
                        </button>
                        <button class="action-btn update-btn" onclick="handleSkillAction('${s.name.replace(/'/g, "\\'")}', '${s.path.replace(/'/g, "\\'")}', '${s.repo_name || 'agentic-awesome-skills'}', this, 'install')" title="Zaktualizuj skill do nowszej wersji">
                            Aktualizuj
                        </button>
                    </div>
                `;
            } else {
                buttonGroupHtml = `
                    <div class="button-group" style="display: grid; grid-template-columns: 1fr 1.2fr; gap: 8px; width: 100%;">
                        <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">
                            Eksploruj
                        </a>
                        <button class="action-btn uninstall-btn" onclick="handleSkillAction('${s.name.replace(/'/g, "\\'")}', '${s.path.replace(/'/g, "\\'")}', '${s.repo_name || 'agentic-awesome-skills'}', this, 'uninstall')" title="Odinstaluj skill">
                            Odinstaluj
                        </button>
                    </div>
                `;
            }
        } else {
            buttonGroupHtml = `
                <div class="button-group" style="display: grid; grid-template-columns: 1fr 1.2fr; gap: 8px; width: 100%;">
                    <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">
                        Eksploruj
                    </a>
                    <button class="action-btn install-btn" onclick="handleSkillAction('${s.name.replace(/'/g, "\\'")}', '${s.path.replace(/'/g, "\\'")}', '${s.repo_name || 'agentic-awesome-skills'}', this, 'install')" title="Zainstaluj skill">
                        Instaluj
                    </button>
                </div>
            `;
        }

        card.innerHTML = `
            <div class="skill-header">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <div class="skill-cat">${s.category || 'uncategorized'}</div>
                    <div style="font-size: 0.75rem; color: var(--text-muted); font-weight: 600;">v${s.version}</div>
                </div>
                <div class="skill-name">${s.name} ${updateBadgeHtml}</div>
                <div class="skill-desc" title="${s.description.replace(/"/g, '&quot;')}">${s.description}</div>
            </div>
            <div class="card-footer" style="display: flex; flex-direction: column; gap: 10px; width: 100%;">
                <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
                    <span class="skill-source" style="font-size: 0.75rem;">${s.repo_name || 'community'}</span>
                    <div style="display: flex; gap: 10px;">
                        <span style="font-size: 0.75rem; color: var(--text-secondary);">AGY ${isInstalledGemini ? '🟢' : '⚪'}</span>
                        <span style="font-size: 0.75rem; color: var(--text-secondary);">Claude ${isInstalledClaude ? '🟢' : '⚪'}</span>
                    </div>
                </div>
                ${buttonGroupHtml}
            </div>
        `;
        skillsContainer.appendChild(card);
    });
    filterSkills();
}

// Search & Filter execution
function filterSkills() {
    let visibleCount = 0;
    const cards = document.querySelectorAll('.skill-card');
    
    const categoryStats = {
        "all": { found: 0, total: 0 }
    };
    
    skills.forEach(s => {
        if (!categoryStats[s.group]) {
            categoryStats[s.group] = { found: 0, total: 0 };
        }
        categoryStats[s.group].total++;
        categoryStats["all"].total++;
        
        const isInstalled = activeSystem === 'gemini' ? installedGemini.has(s.name) : installedClaude.has(s.name);
        const meta = installedMeta[s.name] || {};
        const hasUpdate = meta.version && meta.version !== s.version;
        const needsUpdate = isInstalled && hasUpdate;
        
        let matchesStatus = true;
        if (currentStatusFilter === 'installed') {
            matchesStatus = isInstalled;
        } else if (currentStatusFilter === 'not-installed') {
            matchesStatus = !isInstalled;
        } else if (currentStatusFilter === 'to-update') {
            matchesStatus = needsUpdate;
        }

        const matchesRepo = (currentRepoFilter === 'all' || s.repo_name === currentRepoFilter);
        const matchesSearch = searchQuery === '' || 
            s.name.toLowerCase().includes(searchQuery) || 
            s.description.toLowerCase().includes(searchQuery);
            
        if (matchesSearch && matchesStatus && matchesRepo) {
            categoryStats[s.group].found++;
            categoryStats["all"].found++;
        }
    });

    cards.forEach(card => {
        const cat = card.getAttribute('data-category');
        const name = card.getAttribute('data-name');
        const desc = card.getAttribute('data-desc');
        const originalName = card.getAttribute('data-name-original');
        const repoAttr = card.getAttribute('data-repo');

        const matchesFilter = (currentFilter === 'all' || cat === currentFilter);
        const matchesSearch = (
            name.includes(searchQuery) || 
            desc.includes(searchQuery)
        );

        const isInstalled = activeSystem === 'gemini' ? installedGemini.has(originalName) : installedClaude.has(originalName);
        const meta = installedMeta[originalName] || {};
        const skillVersion = card.getAttribute('data-version');
        const hasUpdate = meta.version && meta.version !== skillVersion;
        const needsUpdate = isInstalled && hasUpdate;
        
        let matchesStatus = true;
        if (currentStatusFilter === 'installed') {
            matchesStatus = isInstalled;
        } else if (currentStatusFilter === 'not-installed') {
            matchesStatus = !isInstalled;
        } else if (currentStatusFilter === 'to-update') {
            matchesStatus = needsUpdate;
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
        btn.textContent = 'Odinstalowywanie...';
        try {
            const res = await fetch(`/api/uninstall?name=${encodeURIComponent(name)}&targets=${activeSystem}`, { method: 'POST' });
            const data = await res.json();
            
            if (data.status === 'success') {
                if (activeSystem === 'gemini') installedGemini.delete(name);
                else installedClaude.delete(name);
                
                btn.className = 'action-btn success';
                btn.textContent = 'Usunięto!';
                
                setTimeout(() => {
                    renderSkills();
                }, 1200);
            } else {
                throw new Error(data.detail || "Nieznany błąd");
            }
        } catch (err) {
            btn.className = 'action-btn error';
            btn.textContent = 'Błąd!';
            alert('Błąd odinstalowywania: ' + err.message);
            setTimeout(() => {
                renderSkills();
            }, 3000);
        }
    } else {
        btn.textContent = btn.classList.contains('update-btn') ? 'Aktualizowanie...' : 'Instalowanie...';
        try {
            const res = await fetch(`/api/install?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path)}&repo_name=${encodeURIComponent(repo_name)}&targets=${activeSystem}`, { method: 'POST' });
            const data = await res.json();
            
            if (data.status === 'success') {
                if (activeSystem === 'gemini') installedGemini.add(name);
                else installedClaude.add(name);
                
                try {
                    const metaRes = await fetch("/api/installed-meta");
                    installedMeta = await metaRes.json();
                } catch(e) {}
                
                btn.className = 'action-btn success';
                btn.textContent = btn.classList.contains('update-btn') ? 'Zaktualizowano!' : 'Zainstalowano!';
                
                setTimeout(() => {
                    renderSkills();
                }, 1200);
            } else {
                throw new Error(data.detail || "Nieznany błąd");
            }
        } catch (err) {
            btn.className = 'action-btn error';
            btn.textContent = 'Błąd!';
            alert('Błąd instalacji: ' + err.message);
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

const statusBtns = document.querySelectorAll('.status-btn');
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
    if (modal.classList.contains('active')) {
        loadRepositories();
    }
}

async function loadRepositories() {
    const list = document.getElementById('repo-list');
    list.innerHTML = '<div style="color: var(--text-muted); font-size: 0.9rem; padding: 10px;">Ładowanie listy repozytoriów...</div>';
    try {
        const res = await fetch('/api/repositories');
        const repos = await res.json();
        list.innerHTML = '';
        repos.forEach(r => {
            const isDefault = r.is_default ? ' (domyślne)' : '';
            const removeBtn = `<button onclick="removeRepository('${r.name}')" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #ef4444; padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; cursor: pointer;">Usuń</button>`;
            const updateBtn = `<button onclick="updateRepository('${r.name}', this)" style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.3); color: #10b981; padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; cursor: pointer; margin-right: 6px;">Aktualizuj</button>`;
            list.innerHTML += `
                <div class="repo-item" style="display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; margin-bottom: 4px; border: 1px solid var(--border-color); border-radius: 8px;" title="Ścieżka lokalna: ${r.path}">
                    <div class="repo-info" style="display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; margin-right: 12px;">
                        <h4 style="margin: 0; font-size: 0.85rem; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${r.name}${isDefault}</h4>
                        <p style="font-family: var(--font-mono); font-size: 0.65rem; color: var(--text-secondary); margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 320px;">${r.url}</p>
                    </div>
                    <div style="display: flex; align-items: center; flex-shrink: 0;">
                        ${updateBtn}
                        ${removeBtn}
                    </div>
                </div>
            `;
        });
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
        } else {
            alert("Błąd aktualizacji repozytorium: " + data.detail);
            btn.innerHTML = 'Błąd!';
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.disabled = false;
            }, 2000);
        }
    } catch (err) {
        alert("Błąd: " + err.message);
        btn.innerHTML = 'Błąd!';
        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }, 2000);
    }
}

async function removeRepository(name) {
    if (!confirm(`Czy na pewno chcesz usunąć repozytorium '${name}'?`)) return;
    try {
        const res = await fetch(`/api/repositories/remove?name=${encodeURIComponent(name)}`, { method: 'POST' });
        const data = await res.json();
        if (data.status === 'success') {
            loadRepositories();
            init();
        } else {
            alert("Błąd: " + data.detail);
        }
    } catch (err) {
        alert("Błąd podczas usuwania: " + err.message);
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
            loadRepositories();
            init();
        } else {
            alert("Błąd dodawania repozytorium: " + data.detail);
        }
    } catch (err) {
        alert("Błąd: " + err.message);
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
});

// Start
init();
