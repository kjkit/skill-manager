// ==============================================================================
// AGENTS SKILLS MANAGER - GŁÓWNY MODUŁ FRONTENDOWY (CLIENT-SIDE CORE ENGINE)
//
// Analiza Architektury Stanu Aplikacji (Client-side State Management):
// Aplikacja zarządza asynchronicznym stanem hybrydowym obejmującym dwa ekosystemy AI
// (Google Antigravity / Gemini CLI oraz Anthropic Claude Code) w dwóch niezależnych
// wymiarach zasięgu (Global Scope vs Project Scope).
//
// Kluczowe encje stanu:
// 1. Zasięg Globalny (Global Scope):
//    - installedGemini / installedClaude: Zbiory nazw skilli w katalogach domowych OS.
//    - installedGeminiKeys / installedClaudeKeys: Zbiory unikalnych kluczy kompozytowych (repo:path).
// 2. Zasięg Projektowy (Project Scope):
//    - projectPath: Bezwzględna ścieżka do aktywnego projektu deweloperskiego.
//    - installedGeminiProject / installedClaudeProject: Zbiory skilli w katalogach lokalnych (.agents/.claude).
// 3. Metadane i Analityka SecOps:
//    - skillVulnerabilities: Pamięć podręczna wyników audytu statycznego podatności (Snyk/Regex).
//    - installedMeta: Szczegółowe metadane instalacji (wersja, autor, flagi modyfikacji użytkownika).
// ==============================================================================

// Elementy drzewa DOM (UI Binding References)
const searchInput = document.getElementById('search-bar');
const skillsContainer = document.getElementById('skills-container');
const statsContainer = document.getElementById('stats-container');
const filterContainer = document.getElementById('filter-tabs-container');
const counterBadge = document.getElementById('results-counter');
const noResults = document.getElementById('no-results-element');
const loadingSpinner = document.getElementById('loading-spinner');

// Repozytorium pamięci podręcznej (In-Memory Data Store)
let skills = [];
let skillVulnerabilities = {};
let installedGemini = new Set();
let installedClaude = new Set();
let installedMeta = {};
let activeSystem = 'gemini';                    // Aktywny ekosystem docelowy ('gemini' | 'claude')
let currentStatusFilter = 'all';                // Filtr statusu instalacji ('all' | 'installed' | 'to-update' itp.)
let currentFilters = new Set();                 // Aktywne filtry kategorii tematycznych
let currentRepoFilter = 'all';                  // Filtr repozytorium źródłowego
let searchQuery = '';                           // Aktualna fraza wyszukiwania
let projectPath = '';                           // Ścieżka aktywnego kontekstu projektowego
let installedGeminiProject = new Set();
let installedClaudeProject = new Set();
let installedGeminiKeys = new Set();            // Klucze kompozytowe: ${repo_name}:${path}
let installedClaudeKeys = new Set();
let installedGeminiProjectKeys = new Set();
let installedClaudeProjectKeys = new Set();
let installedDetails = {};                      // Szczegółowe metadane instalacyjne per skill
let skillNameCounts = {};                       // Statystyka wystąpień nazw (wykrywanie kolizji multi-repo)
let skillsByUniqueKey = {};                     // Indeks asocjacyjny O(1) po kluczu kompozytowym
let isSkillEditorDirty = false;                 // Flaga niespójności edytora SKILL.md (ochrona przed utratą zmian)
let allRepositories = [];                       // Zarejestrowane źródła repozytoriów z metadanymi gwiazdek

// Web File System Access API (Client-side project context on user's machine)
let clientProjectDirHandle = null;              // Uchwyt do lokalnego katalogu na PC klienta (Web File System Access API)
let installedClientProjectSkills = new Set();   // Nazwy skilli zainstalowanych w lokalnym katalogu klienta
let clientProjectSkillOrigins = {};             // Metadane tożsamości skilli w projekcie klienta: name -> { repo_name, path, unique_key }
let isClientSideProject = false;                // Czy aktywny kontekst projektowy jest obsługiwany przez przeglądarkę
let clientGlobalDirHandle = null;               // Uchwyt do globalnego folderu skilli klienta (Web File System Access API)
let clientGlobalHandleGranted = false;          // Czy przeglądarka potwierdziła w tej sesji uprawnienie odczytu/zapisu do clientGlobalDirHandle
let installedClientGlobalSkills = new Set();    // Nazwy skilli wykrytych w globalnym folderze klienta
let clientGlobalSkillOrigins = {};              // Metadane tożsamości skilli w globalnym folderze: name -> { repo_name, path, unique_key, version }
let defaultGlobalPathActive = false;            // Flaga autoryzacji domyślnej ścieżki globalnej systemu AI
let defaultGlobalPathInfo = null;               // Metadane zwrócone z backendu dla domyślnej ścieżki globalnej

const FS_DB_NAME = 'AgentsSkillsManagerDB';
const FS_STORE_NAME = 'dirHandles';

function openFSDatabase() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(FS_DB_NAME, 1);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(FS_STORE_NAME)) {
                db.createObjectStore(FS_STORE_NAME);
            }
        };
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = (e) => reject(e.target.error);
    });
}

async function saveDirHandle(handle) {
    try {
        const db = await openFSDatabase();
        const tx = db.transaction(FS_STORE_NAME, 'readwrite');
        tx.objectStore(FS_STORE_NAME).put(handle, 'savedDirHandle');
    } catch (e) {
        console.warn("Nie udało się zapisać uchwytu katalogu w IndexedDB:", e);
    }
}

async function getSavedDirHandle() {
    try {
        const db = await openFSDatabase();
        const tx = db.transaction(FS_STORE_NAME, 'readonly');
        const req = tx.objectStore(FS_STORE_NAME).get('savedDirHandle');
        return new Promise((resolve) => {
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        });
    } catch (e) {
        return null;
    }
}

async function clearSavedDirHandle() {
    try {
        const db = await openFSDatabase();
        const tx = db.transaction(FS_STORE_NAME, 'readwrite');
        tx.objectStore(FS_STORE_NAME).delete('savedDirHandle');
    } catch (e) {}
}

async function scanClientProjectSkills(dirHandle) {
    installedClientProjectSkills.clear();
    clientProjectSkillOrigins = {};
    if (!dirHandle) return;
    for (const topName of ['.agents', '.claude']) {
        try {
            const topDir = await dirHandle.getDirectoryHandle(topName);
            const skillsDir = await topDir.getDirectoryHandle('skills');
            for await (const entry of skillsDir.values()) {
                if (entry.kind === 'directory') {
                    installedClientProjectSkills.add(entry.name);
                    let origin = null;
                    for (const idFileName of ['.skill-identity.json', '.identity.json']) {
                        try {
                            const idFileHandle = await entry.getFileHandle(idFileName);
                            const file = await idFileHandle.getFile();
                            const text = await file.text();
                            origin = JSON.parse(text);
                            if (origin && origin.repo_name) break;
                        } catch (e) {}
                    }
                    if (origin && origin.repo_name) {
                        clientProjectSkillOrigins[entry.name] = {
                            name: entry.name,
                            repo_name: origin.repo_name,
                            path: origin.path,
                            unique_key: origin.unique_key || `${origin.repo_name}:${origin.path}`
                        };
                    }
                }
            }
        } catch (e) {}
    }
}

async function installSkillToClientProject(dirHandle, name, path, repo_name, targetSystem) {
    if (!dirHandle) throw new Error("Brak wybranego katalogu na komputerze klienta.");
    
    // Upewnij się, że mamy uprawnienia do zapisu w folderze klienta (wymagane po odświeżeniu strony)
    if (dirHandle.queryPermission) {
        try {
            const perm = await dirHandle.queryPermission({ mode: 'readwrite' });
            if (perm !== 'granted') {
                const requested = await dirHandle.requestPermission({ mode: 'readwrite' });
                if (requested !== 'granted') {
                    throw new Error("Wymagane uprawnienie do zapisu w folderze na Twoim PC zostało odrzucone.");
                }
            }
        } catch (permErr) {
            if (permErr.name === 'AbortError') throw permErr;
            console.warn("Weryfikacja uprawnień folderu:", permErr);
        }
    }

    const url = `/api/skills/bundle?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path || '')}&repo_name=${encodeURIComponent(repo_name || '')}`;
    const res = await fetch(url);
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
    }
    const bundle = await res.json();
    const topFolders = (targetSystem === 'gemini') ? ['.agents'] : (targetSystem === 'claude' ? ['.claude'] : ['.agents', '.claude']);
    
    const idData = {
        name: name,
        repo_name: repo_name,
        path: path,
        unique_key: `${repo_name}:${path}`,
        installed_at: new Date().toISOString()
    };

    for (const topName of topFolders) {
        const topDir = await dirHandle.getDirectoryHandle(topName, { create: true });
        const skillsDir = await topDir.getDirectoryHandle('skills', { create: true });
        const skillDir = await skillsDir.getDirectoryHandle(name, { create: true });
        
        for (const file of bundle.files) {
            const parts = file.path.split('/');
            let current = skillDir;
            for (let i = 0; i < parts.length - 1; i++) {
                current = await current.getDirectoryHandle(parts[i], { create: true });
            }
            const fileHandle = await current.getFileHandle(parts[parts.length - 1], { create: true });
            const writable = await fileHandle.createWritable();
            if (file.is_binary) {
                const binStr = atob(file.content);
                const bytes = new Uint8Array(binStr.length);
                for (let i = 0; i < binStr.length; i++) {
                    bytes[i] = binStr.charCodeAt(i);
                }
                await writable.write(bytes);
            } else {
                await writable.write(file.content);
            }
            await writable.close();
        }

        // Zapis metadanych tożsamości repozytorium (.skill-identity.json)
        try {
            const idHandle = await skillDir.getFileHandle('.skill-identity.json', { create: true });
            const idWritable = await idHandle.createWritable();
            await idWritable.write(JSON.stringify(idData, null, 2));
            await idWritable.close();
        } catch (e) {
            console.warn("Nie udało się zapisać .skill-identity.json w projekcie klienta:", e);
        }
    }
    clientProjectSkillOrigins[name] = idData;
    installedClientProjectSkills.add(name);
}

async function uninstallSkillFromClientProject(dirHandle, name, targetSystem) {
    if (!dirHandle) throw new Error("Brak wybranego katalogu na komputerze klienta.");
    const topFolders = (targetSystem === 'gemini') ? ['.agents'] : (targetSystem === 'claude' ? ['.claude'] : ['.agents', '.claude']);
    for (const topName of topFolders) {
        try {
            const topDir = await dirHandle.getDirectoryHandle(topName);
            const skillsDir = await topDir.getDirectoryHandle('skills');
            await skillsDir.removeEntry(name, { recursive: true });
        } catch (e) {}
    }
    delete clientProjectSkillOrigins[name];
    installedClientProjectSkills.delete(name);
}

async function installSkillToClientGlobal(dirHandle, name, path, repo_name, targetSystem) {
    if (!dirHandle) throw new Error("Brak wybranego globalnego folderu skilli na komputerze klienta.");

    if (dirHandle.queryPermission) {
        const perm = await dirHandle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
            let requested = 'denied';
            try {
                requested = await dirHandle.requestPermission({ mode: 'readwrite' });
            } catch (permErr) {
                console.error("[WebFS Global] requestPermission failed:", permErr);
                throw new Error("Brak aktywnych uprawnień zapisu do globalnego folderu skilli. Kliknij zielony/cyjanowy badge folderu u góry, aby ponownie przyznać dostęp, i spróbuj jeszcze raz.");
            }
            if (requested !== 'granted') {
                throw new Error("Wymagane uprawnienie do zapisu w globalnym folderze skilli zostało odrzucone.");
            }
        }
        clientGlobalHandleGranted = true;
    }

    const safeSkillFolderName = String(name || '')
        .trim()
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
        .replace(/^\.+|\.+$/g, '');
    if (!safeSkillFolderName) {
        throw new Error(`Nieprawidłowa nazwa katalogu skilla: "${name}"`);
    }

    const url = `/api/skills/bundle?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path || '')}&repo_name=${encodeURIComponent(repo_name || '')}`;
    const res = await fetch(url);
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
    }
    const bundle = await res.json();

    const idData = {
        name: name,
        repo_name: repo_name,
        path: path,
        unique_key: `${repo_name}:${path}`,
        installed_at: new Date().toISOString()
    };

    // Zapis bezpośrednio w <wybrany_folder_globalny>/<safeSkillFolderName>/ (bez zagnieżdżania .agents/skills/)
    let skillDir;
    try {
        skillDir = await dirHandle.getDirectoryHandle(safeSkillFolderName, { create: true });
    } catch (dirErr) {
        console.error(`[WebFS Global] getDirectoryHandle("${safeSkillFolderName}") w "${dirHandle.name}" nie powiodło się:`, dirErr);
        if (dirErr && dirErr.name === 'SecurityError') {
            throw new Error(
                `Przeglądarka zablokowała zapis w folderze "${dirHandle.name}/${safeSkillFolderName}" (polityka bezpieczeństwa File System Access API: ${dirErr.message}). ` +
                `Spróbuj ponownie wskazać folder globalny (kliknij badge statusu u góry) lub pobierz skill przyciskiem [📦 ZIP].`
            );
        }
        throw dirErr;
    }

    const skippedFiles = [];
    for (const file of (bundle.files || [])) {
        const parts = String(file.path || '').replace(/\\/g, '/').split('/').filter(p => p && p !== '.' && p !== '..');
        if (parts.length === 0) continue;

        let current = skillDir;
        let blocked = false;
        for (let i = 0; i < parts.length - 1; i++) {
            const seg = parts[i].trim();
            if (!seg) continue;
            try {
                current = await current.getDirectoryHandle(seg, { create: true });
            } catch (subErr) {
                console.error(`[WebFS Global] getDirectoryHandle("${seg}") dla "${file.path}" nie powiodło się:`, subErr);
                if (subErr && subErr.name === 'SecurityError') {
                    skippedFiles.push(file.path);
                    blocked = true;
                    break;
                }
                throw subErr;
            }
        }
        if (blocked) continue;

        const fileName = parts[parts.length - 1].trim();
        if (!fileName) continue;
        try {
            const fileHandle = await current.getFileHandle(fileName, { create: true });
            const writable = await fileHandle.createWritable();
            if (file.is_binary) {
                const binStr = atob(file.content);
                const bytes = new Uint8Array(binStr.length);
                for (let i = 0; i < binStr.length; i++) {
                    bytes[i] = binStr.charCodeAt(i);
                }
                await writable.write(bytes);
            } else {
                await writable.write(file.content);
            }
            await writable.close();
        } catch (fileErr) {
            console.error(`[WebFS Global] Zapis pliku "${file.path}" nie powiodło się:`, fileErr);
            if (fileErr && fileErr.name === 'SecurityError' && fileName.toLowerCase() !== 'skill.md') {
                skippedFiles.push(file.path);
                continue;
            }
            throw fileErr;
        }
    }
    if (skippedFiles.length > 0) {
        console.warn(`[WebFS Global] Przeglądarka pominęła pliki zablokowane przez politykę bezpieczeństwa (${skippedFiles.length}):`, skippedFiles);
    }

    try {
        const idHandle = await skillDir.getFileHandle('.skill-identity.json', { create: true });
        const idWritable = await idHandle.createWritable();
        await idWritable.write(JSON.stringify(idData, null, 2));
        await idWritable.close();
    } catch (e) {
        console.warn("Nie udało się zapisać .skill-identity.json w globalnym folderze klienta:", e);
    }

    clientGlobalSkillOrigins[name] = idData;
    installedClientGlobalSkills.add(name);
    if (targetSystem === 'claude') {
        installedClaude.add(name);
        installedClaudeKeys.add(idData.unique_key);
    } else {
        installedGemini.add(name);
        installedGeminiKeys.add(idData.unique_key);
    }
}

async function uninstallSkillFromClientGlobal(dirHandle, name, targetSystem) {
    if (!dirHandle) throw new Error("Brak wybranego globalnego folderu skilli na komputerze klienta.");
    if (dirHandle.queryPermission) {
        try {
            const perm = await dirHandle.queryPermission({ mode: 'readwrite' });
            if (perm !== 'granted') {
                const requested = await dirHandle.requestPermission({ mode: 'readwrite' });
                if (requested !== 'granted') {
                    throw new Error("Wymagane uprawnienie do zapisu w globalnym folderze skilli zostało odrzucone.");
                }
            }
        } catch (permErr) {
            if (permErr.name === 'AbortError') throw permErr;
        }
    }
    const prevOrigin = clientGlobalSkillOrigins[name];
    const folderCandidates = new Set([name]);
    if (prevOrigin && prevOrigin.path && !prevOrigin.path.includes('/') && !prevOrigin.path.includes('\\')) {
        folderCandidates.add(prevOrigin.path);
    }
    for (const folderName of folderCandidates) {
        try {
            await dirHandle.removeEntry(folderName, { recursive: true });
        } catch (e) {
            if (e.name !== 'NotFoundError') throw e;
        }
    }
    delete clientGlobalSkillOrigins[name];
    installedClientGlobalSkills.delete(name);
    if (targetSystem === 'claude') {
        installedClaude.delete(name);
        if (prevOrigin && prevOrigin.unique_key) installedClaudeKeys.delete(prevOrigin.unique_key);
    } else {
        installedGemini.delete(name);
        if (prevOrigin && prevOrigin.unique_key) installedGeminiKeys.delete(prevOrigin.unique_key);
    }
}

async function pickClientProjectFolder() {
    if (!('showDirectoryPicker' in window)) {
        const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';
        const msg = !window.isSecureContext
            ? (isEn 
                ? 'Your browser blocks local PC folder access because the connection is HTTP (insecure).\n\nPlease open this site via HTTPS:\nhttps://' + window.location.host + '\n\nAlternatively, you can download skills directly using the [📦 ZIP] buttons on skill cards.'
                : 'Przeglądarka blokuje dostęp do dysku Twojego PC, ponieważ połączenie jest nieszyfrowane (HTTP).\n\nAby wybrać lokalny folder z komputera, otwórz stronę przez HTTPS:\nhttps://' + window.location.host + '\n\nMożesz też pobierać skille bezpośrednio przyciskiem [📦 ZIP] na kartach.')
            : (isEn 
                ? 'Your browser does not support the Web File System Access API. Please use Google Chrome, Microsoft Edge, or download skills via [📦 ZIP].'
                : 'Twoja przeglądarka nie wspiera Web File System Access API. Użyj Chrome/Edge lub pobieraj skille przyciskiem [📦 ZIP].');
        await showCustomAlert(t('dialog.warning_title') || 'Uwaga', msg, 'warning');
        return;
    }

    try {
        const dirHandle = await window.showDirectoryPicker({ id: 'asm-project-folder', mode: 'readwrite' });
        clientProjectDirHandle = dirHandle;
        isClientSideProject = true;
        projectPath = `[Lokalny PC] ${dirHandle.name}`;
        localStorage.setItem('catalog_projectPath', projectPath);
        localStorage.setItem('catalog_isClientProject', 'true');
        await saveDirHandle(dirHandle);
        await scanClientProjectSkills(dirHandle);
        init();
        const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';
        await showCustomAlert(
            t('dialog.info_title'),
            isEn ? `Active local client project: ${dirHandle.name}` : `Aktywny projekt lokalny na Twoim komputerze: ${dirHandle.name}`,
            "success"
        );
    } catch (err) {
        if (err.name !== 'AbortError') {
            await showCustomAlert(t('dialog.error_title'), err.message, "error");
        }
    }
}

// ==============================================================================
// MODUŁ ZARZĄDZANIA WIDOKIEM GLOBALNYM SKILLI I ONBOARDINGIEM (REQ-GLOBAL-VIEW-01)
// ==============================================================================

function isRemoteServerAccess() {
    const h = (window.location.hostname || '').toLowerCase();
    return Boolean(h) && h !== 'localhost' && h !== '127.0.0.1' && h !== '::1' && h !== '[::1]';
}

function getClientDefaultGlobalPathLabel(sys = activeSystem) {
    const isWin = /win/i.test(navigator.platform || navigator.userAgent || '');
    if (sys === 'claude') {
        return isWin ? '%USERPROFILE%\\.claude\\skills' : '~/.claude/skills';
    }
    return isWin ? '%USERPROFILE%\\.gemini\\antigravity-cli\\skills' : '~/.gemini/antigravity-cli/skills';
}

function showScopeChooseStep() {
    const stepChoose = document.getElementById('scope-step-choose');
    const stepGlobal = document.getElementById('scope-step-global');
    if (stepChoose) stepChoose.style.display = 'block';
    if (stepGlobal) stepGlobal.style.display = 'none';
}

function showGlobalScopeStep() {
    const stepChoose = document.getElementById('scope-step-choose');
    const stepGlobal = document.getElementById('scope-step-global');
    if (stepChoose) stepChoose.style.display = 'none';
    if (stepGlobal) stepGlobal.style.display = 'block';

    const fullLabel = (activeSystem === 'claude') ? 'Claude Code' : 'Google Antigravity (Agy)';
    const fullEl = document.getElementById('scope-global-agent-full');
    if (fullEl) fullEl.textContent = fullLabel;

    const pathEl = document.getElementById('scope-default-global-path-display');
    if (pathEl) pathEl.textContent = getClientDefaultGlobalPathLabel(activeSystem);

    const hintEl = document.getElementById('scope-global-permission-hint');
    if (hintEl) {
        if (!isRemoteServerAccess()) {
            hintEl.textContent = 'Aplikacja działa lokalnie — potwierdzenie domyślnej ścieżki automatycznie sprawdzi i podłączy ten katalog w systemie.';
        } else if (clientGlobalDirHandle && !clientGlobalHandleGranted) {
            hintEl.textContent = `Zapisany uchwyt folderu "${clientGlobalDirHandle.name}" czeka na potwierdzenie uprawnień — kliknięcie odblokuje go jednym kliknięciem.`;
        } else {
            hintEl.textContent = 'Kliknij poniżej, aby potwierdzić domyślną ścieżkę i przyznać uprawnienia do odczytu/zapisu (ścieżka zostanie skopiowana do schowka — w oknie wyboru folderu wklej ją przez Ctrl+V).';
        }
    }
}

async function copyDefaultGlobalPathHint() {
    const pathText = getClientDefaultGlobalPathLabel(activeSystem);
    try {
        await navigator.clipboard.writeText(pathText);
        showToast(`Skopiowano ścieżkę: ${pathText}`, 'success');
    } catch (e) {
        showToast(pathText, 'info');
    }
}

async function chooseLocalProjectScope() {
    closeGlobalOnboardingModal(false);
    await pickClientProjectFolder();
}

async function confirmDefaultGlobalPathWithPermission() {
    // 1. Lokalny serwer (localhost): użyj bezpośrednio backendowej ścieżki domyślnej
    if (!isRemoteServerAccess()) {
        await useDefaultGlobalPath();
        return;
    }

    // 2. Zdalny serwer + zapisany już uchwyt w IndexedDB: poproś o uprawnienie jednym kliknięciem
    if (clientGlobalDirHandle && clientGlobalDirHandle.requestPermission) {
        try {
            const req = await clientGlobalDirHandle.requestPermission({ mode: 'readwrite' });
            if (req === 'granted') {
                clientGlobalHandleGranted = true;
                localStorage.removeItem('catalog_dismissed_global_onboarding');
                closeGlobalOnboardingModal(false);
                await scanClientGlobalSkills(clientGlobalDirHandle);
                await init();
                updateProjectStatusBadge();
                showToast(`Odblokowano globalny folder (${installedClientGlobalSkills.size} skilli).`, 'success');
                return;
            }
        } catch (e) {
            console.warn("Nie udało się odnowić zapisanego uchwytu, otwieram selektor:", e);
        }
    }

    // 3. Zdalny serwer bez uchwytu: skopiuj domyślną ścieżkę do schowka i otwórz natywny picker uprawnień
    const defaultPath = getClientDefaultGlobalPathLabel(activeSystem);
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(defaultPath);
        }
    } catch (e) {}
    await requestGlobalFolderAccess(false);
}

function openGlobalOnboardingModal(initialStep = 'choose') {
    const modal = document.getElementById('global-folder-onboarding-modal');
    if (!modal) return;
    const sysEl = document.getElementById('onboarding-active-system-name');
    if (sysEl) {
        sysEl.textContent = (activeSystem === 'claude') ? 'Claude Code' : 'Google Antigravity';
    }
    const shortEl = document.getElementById('scope-global-agent-label');
    if (shortEl) {
        shortEl.textContent = (activeSystem === 'claude') ? 'Claude' : 'Agy';
    }
    if (initialStep === 'global') {
        showGlobalScopeStep();
    } else {
        showScopeChooseStep();
    }
    modal.style.display = 'flex';
    modal.classList.add('active');
    updateBodyScrollLock();
}

function closeGlobalOnboardingModal(skip = false) {
    const modal = document.getElementById('global-folder-onboarding-modal');
    if (!modal) return;
    modal.style.display = 'none';
    modal.classList.remove('active');
    updateBodyScrollLock();
    if (skip) {
        localStorage.setItem('catalog_dismissed_global_onboarding', 'true');
        if (!clientGlobalDirHandle) {
            init();
        }
    }
}

function handleGlobalOnboardingBackdrop(event) {
    if (event.target && event.target.id === 'global-folder-onboarding-modal') {
        closeGlobalOnboardingModal(false);
    }
}

async function requestGlobalFolderAccess(isCustomPath = false) {
    closeGlobalOnboardingModal(false);
    if (!('showDirectoryPicker' in window)) {
        const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';
        await showCustomAlert(
            t('dialog.warning_title') || 'Uwaga',
            isEn ? 'Your browser does not support the Web File System Access API. Please use Chrome or Edge.' : 'Twoja przeglądarka nie wspiera Web File System Access API. Użyj Chrome lub Edge.',
            'warning'
        );
        return;
    }

    try {
        const pickerId = isCustomPath ? `asm-global-custom-${activeSystem}` : `asm-global-default-${activeSystem}`;
        let dirHandle = await window.showDirectoryPicker({ id: pickerId, mode: 'readwrite' });
        // Jeśli użytkownik wskazał katalog nadrzędny (np. .gemini/antigravity-cli lub .claude),
        // automatycznie zejdź do podkatalogu 'skills', jeśli istnieje.
        if (dirHandle && dirHandle.name && dirHandle.name.toLowerCase() !== 'skills') {
            try {
                const subSkills = await dirHandle.getDirectoryHandle('skills');
                if (subSkills) {
                    dirHandle = subSkills;
                }
            } catch (e) {}
        }
        clientGlobalDirHandle = dirHandle;
        clientGlobalHandleGranted = true;
        defaultGlobalPathActive = false;
        defaultGlobalPathInfo = null;
        localStorage.removeItem('catalog_default_global_active_' + activeSystem);
        localStorage.removeItem('catalog_dismissed_global_onboarding');
        if (typeof FSStore !== 'undefined' && FSStore.saveGlobalHandle) {
            await FSStore.saveGlobalHandle(activeSystem, dirHandle);
        }
        await scanClientGlobalSkills(dirHandle);
        localStorage.setItem('catalog_has_global_folder_' + activeSystem, 'true');
        await init();
        updateProjectStatusBadge();
        const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';
        const msg = t('global.toast_connected', { count: installedClientGlobalSkills.size }) || 
                    (isEn ? `Connected to global skills directory (${installedClientGlobalSkills.size} found).` : `Połączono z globalnym folderem skilli (${installedClientGlobalSkills.size} znalezionych).`);
        await showCustomAlert(t('dialog.success_title') || 'Sukces', msg, 'success');
    } catch (err) {
        if (err.name !== 'AbortError') {
            console.error("Błąd wyboru globalnego folderu:", err);
            await showCustomAlert(t('dialog.error_title') || 'Błąd', err.message, 'error');
        }
    }
}

async function useDefaultGlobalPath() {
    if (isRemoteServerAccess()) {
        // Na zdalnym serwerze (np. Linux LAN) nie wolno używać ścieżki /home/... serwera jako globalnej ścieżki klienta Windows
        await requestGlobalFolderAccess();
        return;
    }
    const sysLabel = (activeSystem === 'claude') ? 'Claude Code' : 'Google Antigravity';
    try {
        const res = await fetch(`/api/system/check_default_global_path?system=${activeSystem}`);
        if (!res.ok) {
            throw new Error(`HTTP error ${res.status}`);
        }
        const data = await res.json();
        
        if (data.exists) {
            defaultGlobalPathActive = true;
            defaultGlobalPathInfo = data;
            isClientSideProject = false;
            projectPath = null;
            if (typeof FSStore !== 'undefined' && FSStore.clearSavedDirHandle) {
                await FSStore.clearSavedDirHandle();
            }
            clientProjectDirHandle = null;
            localStorage.setItem('catalog_has_global_folder_' + activeSystem, 'true');
            localStorage.setItem('catalog_default_global_active_' + activeSystem, 'true');
            closeGlobalOnboardingModal(false);

            await init();
            updateProjectStatusBadge();
            renderSkills();

            const msg = t('modal.global_onboard.default_found_msg', {
                sys: sysLabel,
                path: data.path,
                count: data.skills_count || 0
            });
            await showCustomAlert(t('dialog.success_title') || 'Sukces', msg, 'success');
        } else {
            const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';
            const createConfirm = await showCustomConfirm(
                t('modal.global_onboard.default_not_found_title') || (isEn ? 'Folder does not exist' : 'Folder nie istnieje'),
                t('modal.global_onboard.default_not_found_desc', { path: data.path, sys: sysLabel }) || (isEn ? `The default folder for agent ${sysLabel} does not exist on disk (${data.path}). Do you want to create it now?` : `Domyślny folder dla agenta ${sysLabel} nie istnieje na dysku (${data.path}). Czy chcesz go utworzyć?`),
                t('modal.global_onboard.create_default_btn') || (isEn ? 'Create folder' : 'Utwórz folder'),
                t('modal.cancel_btn') || (isEn ? 'Cancel' : 'Anuluj')
            );

            if (createConfirm) {
                const createRes = await fetch(`/api/system/create_default_global_path?system=${activeSystem}`, { method: 'POST' });
                if (!createRes.ok) {
                    throw new Error(`Failed to create directory: HTTP ${createRes.status}`);
                }
                defaultGlobalPathActive = true;
                defaultGlobalPathInfo = { ...data, exists: true, skills_count: 0, skills: [] };
                isClientSideProject = false;
                projectPath = null;
                localStorage.setItem('catalog_has_global_folder_' + activeSystem, 'true');
                localStorage.setItem('catalog_default_global_active_' + activeSystem, 'true');
                closeGlobalOnboardingModal(false);

                await init();
                updateProjectStatusBadge();
                renderSkills();

                const successMsg = t('modal.global_onboard.created_success', { sys: sysLabel }) || (isEn ? `Successfully created default global ${sysLabel} folder.` : `Pomyślnie utworzono domyślny folder globalny ${sysLabel}.`);
                await showCustomAlert(t('dialog.success_title') || 'Sukces', successMsg, 'success');
            }
        }
    } catch (err) {
        console.error("Error using default global path:", err);
        await showCustomAlert(t('dialog.error_title') || 'Błąd', err.message || 'Wystąpił błąd podczas sprawdzania ścieżki.', 'error');
    }
}

async function handleGlobalBadgeClick() {
    openGlobalOnboardingModal('choose');
}

async function scanClientGlobalSkills(dirHandle) {
    installedClientGlobalSkills.clear();
    clientGlobalSkillOrigins = {};
    if (!dirHandle) return;

    if (typeof FSStore !== 'undefined' && FSStore.scanSkillsFromDirectoryHandle) {
        try {
            const scanned = await FSStore.scanSkillsFromDirectoryHandle(dirHandle);
            scanned.forEach(s => {
                installedClientGlobalSkills.add(s.name);
                clientGlobalSkillOrigins[s.name] = {
                    name: s.name,
                    repo_name: s.repo_name || '',
                    path: s.path || s.name,
                    unique_key: s.unique_key || s.name,
                    version: s.version || '1.0.0'
                };
                if (activeSystem === 'claude') {
                    installedClaude.add(s.name);
                    if (s.unique_key) installedClaudeKeys.add(s.unique_key);
                } else {
                    installedGemini.add(s.name);
                    if (s.unique_key) installedGeminiKeys.add(s.unique_key);
                }
            });
        } catch (e) {
            console.warn("Błąd skanowania globalnego folderu skilli:", e);
        }
    }
}

function updateProjectStatusBadge() {
    const dot = document.getElementById('project-status-dot');
    const text = document.getElementById('project-status-text');
    const badge = document.getElementById('project-status-badge');
    if (!dot || !text) return;

    const sysLabel = (activeSystem === 'claude') ? 'Claude' : 'Agy';

    if (isClientSideProject && clientProjectDirHandle) {
        dot.style.backgroundColor = '#06b6d4';
        text.textContent = `💻 Mój PC: ${clientProjectDirHandle.name}`;
        text.style.color = '#06b6d4';
        if (badge) badge.title = `Lokalny folder na Twoim komputerze: ${clientProjectDirHandle.name}`;
    } else if (projectPath) {
        dot.style.backgroundColor = '#10b981';
        text.textContent = `Projekt: ${projectPath.split(/[\\/]/).pop()}`;
        text.style.color = '#10b981';
        if (badge) badge.title = projectPath;
    } else {
        if (clientGlobalDirHandle && clientGlobalHandleGranted) {
            const count = installedClientGlobalSkills ? installedClientGlobalSkills.size : 0;
            dot.style.backgroundColor = '#10b981';
            text.textContent = (t('global.badge_connected', { sys: sysLabel }) || `🌐 Globalny (${sysLabel}): Połączono`) + ` (${count})`;
            text.style.color = '#10b981';
            if (badge) badge.title = t('global.badge_manage_hint') || 'Kliknij, aby zmienić lub rozłączyć folder globalny';
        } else if (clientGlobalDirHandle && !clientGlobalHandleGranted) {
            dot.style.backgroundColor = '#f59e0b';
            text.textContent = `🔒 Globalny (${sysLabel}): Kliknij, aby odblokować`;
            text.style.color = '#f59e0b';
            if (badge) badge.title = `Po odświeżeniu strony przeglądarka wymaga potwierdzenia dostępu do folderu: ${clientGlobalDirHandle.name}. Kliknij, aby odblokować.`;
        } else if (!isRemoteServerAccess() && (defaultGlobalPathActive || localStorage.getItem('catalog_default_global_active_' + activeSystem) === 'true')) {
            const count = (activeSystem === 'claude') ? (installedClaude ? installedClaude.size : 0) : (installedGemini ? installedGemini.size : 0);
            dot.style.backgroundColor = '#10b981';
            text.textContent = t('global.badge_default_connected', { sys: sysLabel, count: count }) || `🌐 Globalny (${sysLabel}): Domyślny (${count})`;
            text.style.color = '#10b981';
            if (badge) badge.title = t('global.badge_manage_hint') || 'Kliknij, aby zmienić lub rozłączyć folder globalny';
        } else if (localStorage.getItem('catalog_dismissed_global_onboarding') === 'true') {
            const count = (activeSystem === 'claude') ? (installedClaude ? installedClaude.size : 0) : (installedGemini ? installedGemini.size : 0);
            dot.style.backgroundColor = '#06b6d4';
            text.textContent = `🖥️ Globalny (${sysLabel}): Widok serwera (${count})`;
            text.style.color = '#06b6d4';
            if (badge) badge.title = 'Aktywny widok serwera zdalnego. Kliknij, aby podpiąć lokalny folder skilli ze swojego PC.';
        } else {
            dot.style.backgroundColor = '#f59e0b';
            text.textContent = t('global.badge_not_connected', { sys: sysLabel }) || `⚠️ Globalny (${sysLabel}): Brak dostępu`;
            text.style.color = '#f59e0b';
            if (badge) badge.title = t('global.badge_connect_hint') || 'Kliknij, aby wskazać folder skilli na dysku';
        }
    }
}

// ==============================================================================
// MODUŁ BEZPIECZEŃSTWA PREZENTACJI I FORMATOWANIA METRYK (REQ-SEC-XSS & REQ-UI-FMT)
//
// Uzasadnienie Analityczne (Security & UX Rationale):
// 1. Ochrona przed Stored XSS (CWE-79): Dane pochodzące z zewnętrznych repozytoriów
//    Git (pliki SKILL.md tworzone przez społeczność open-source) mogą zawierać
//    złośliwy kod HTML/JS w polach 'name', 'description' lub 'author'.
//    Funkcja escapeHtml() stanowi warstwę sanityzacji przed wstrzyknięciem do drzewa DOM.
// 2. Normalizacja Metryk Społecznościowych: Prezentacja liczby gwiazdek GitHub w
//    skompaktowanej notacji inżynierskiej (np. 1.2k, 3.5M) stabilizuje layout UI
//    i zapobiega przesunięciom elementów w responsywnych kartach katalogu.
// ==============================================================================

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
    const rawPath = pathEl.getAttribute('data-raw-path') || pathEl.textContent.replace(/^(Ścieżka|Path):\s*/, '').trim();
    if (!rawPath) return;
    try {
        await navigator.clipboard.writeText(rawPath);
        const btn = document.getElementById('editor-copy-path-btn');
        if (btn) {
            const originalHtml = btn.innerHTML;
            btn.innerHTML = t('modal.editor.copied');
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
        badge.innerHTML = `<span class="net-dot"></span><span class="net-text">${t('network.online')}</span>`;
        badge.title = t('network.online.title');
    } else {
        badge.className = 'network-status-badge offline';
        badge.innerHTML = `<span class="net-dot"></span><span class="net-text">${t('network.offline')}</span>`;
        badge.title = t('network.offline.title');
    }
}

window.addEventListener('online', updateNetworkStatus);
window.addEventListener('offline', updateNetworkStatus);

// ==============================================================================
// DETEKTOR STATUSU INSTALACJI I KONFLIKTÓW MULTI-REPO
//
// Analiza Wymagań Integracyjnych (REQ-STAT-01):
// W ekosystemie wielu repozytoriów społecznościowych identyczna nazwa skilla
// (np. 'github-actions' lub 'security-audit') może występować u różnych dostawców.
// Identyfikacja wyłącznie po nazwie ('name') prowadziła do błędnego oznaczania
// skilla jako zainstalowanego, mimo że na dysku znajdowała się zupełnie inna implementacja.
//
// Rozwiązanie architektoniczne:
// 1. Primary Key: Kompozytowy unikalny identyfikator '${s.repo_name}:${s.path}'.
// 2. Cross-System Matrix: Sprawdzenie obecności w macierzy 2x2:
//    [Gemini x Global, Gemini x Project, Claude x Global, Claude x Project].
// 3. Detekcja kolizji: Wykrycie czy nazwa jest już zajęta przez skill z innego repozytorium.
// ==============================================================================

function getSkillInstallStatus(s) {
    const uniqueKey = `${s.repo_name}:${s.path}`;

    // Precyzyjne dopasowanie unikalnego klucza (repozytorium + ścieżka)
    let isGlobalGemini = installedGeminiKeys.has(uniqueKey);
    let isProjGemini = installedGeminiProjectKeys.has(uniqueKey);

    let isGlobalClaude = installedClaudeKeys.has(uniqueKey);
    let isProjClaude = installedClaudeProjectKeys.has(uniqueKey);

    if (clientGlobalDirHandle && clientGlobalHandleGranted) {
        // W trybie globalnego Web FS klienta (z aktywnym dostępem) źródłem prawdy jest lokalny folder PC
        if (activeSystem === 'gemini') isGlobalGemini = false;
        else isGlobalClaude = false;

        if (installedClientGlobalSkills.has(s.name)) {
            const origin = clientGlobalSkillOrigins[s.name];
            const matchesOrigin = !origin || !origin.repo_name ||
                (origin.unique_key ? origin.unique_key === uniqueKey : origin.repo_name === s.repo_name);
            if (matchesOrigin) {
                if (activeSystem === 'gemini') isGlobalGemini = true;
                else isGlobalClaude = true;
            }
        }
    }

    if (isClientSideProject && clientProjectDirHandle) {
        if (activeSystem === 'gemini') isProjGemini = false;
        else isProjClaude = false;

        if (installedClientProjectSkills.has(s.name)) {
            const origin = clientProjectSkillOrigins[s.name];
            const matchesOrigin = !origin || !origin.repo_name ||
                (origin.unique_key ? origin.unique_key === uniqueKey : origin.repo_name === s.repo_name);
            if (matchesOrigin) {
                if (activeSystem === 'gemini') isProjGemini = true;
                else isProjClaude = true;
            }
        }
    }

    const isInstalledGemini = isGlobalGemini || isProjGemini;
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

// ==============================================================================
// PODSYSTEM ASYNCHRONICZNYCH OKIEN DIALOGOWYCH (REQ-UI-MODAL-01)
//
// Uzasadnienie Architektoniczne (Headless & Cross-Platform UX Rationale):
// 1. Zastąpienie synchronicznych okien przeglądarki: Metody window.alert(),
//    window.confirm() i window.prompt() blokują wątek główny pętli zdarzeń JS,
//    co w środowiskach WebView (PyWebView / Electron) oraz aplikacjach wielookienkowych
//    prowadzi do zawieszania renderera, zrywania połączeń WebSocket i braku spójności wizualnej.
// 2. Wzorzec Promise-based Dialog: Okna modalne zwracają obietnice (Promise<boolean> /
//    Promise<string>), co pozwala na asynchroniczne oczekiwanie (await) bez zamrażania UI.
// 3. Zarządzanie warstwą prezentacji (Scroll Lock & Focus Trap):
//    - Blokada przewijania tła (modal-open) zapobiega niekontrolowanemu scrollowaniu listy skilli.
//    - Skróty klawiszowe (Enter -> Submit, Escape -> Cancel) zapewniają standardy a11y (WCAG 2.1).
// ==============================================================================

// Scroll Lock Management Helper
function updateBodyScrollLock() {
    const activeModals = document.querySelectorAll('.modal-overlay.active, .custom-modal-overlay.active');
    if (activeModals.length > 0) {
        document.body.classList.add('modal-open');
    } else {
        document.body.classList.remove('modal-open');
    }
}

function showCustomAlert(title, message, type = 'info', okLabel = null) {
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
        if (titleEl) titleEl.textContent = title;
        if (msgEl) msgEl.textContent = message;
        
        const defaultOk = typeof t === 'function' ? t('dialog.ok') : 'OK';
        if (okBtn) {
            okBtn.textContent = okLabel || defaultOk;
            okBtn.style.display = 'inline-flex';
        }
        if (cancelBtn) {
            cancelBtn.style.display = 'none';
        }
        
        modal.classList.add('active');
        updateBodyScrollLock();
        
        const cleanup = () => {
            if (okBtn) {
                okBtn.removeEventListener('click', handleOk);
                okBtn.textContent = defaultOk;
            }
            document.removeEventListener('keydown', handleKey);
        };

        const handleOk = () => {
            modal.classList.remove('active');
            updateBodyScrollLock();
            cleanup();
            resolve();
        };

        const handleKey = (e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                handleOk();
            }
        };

        if (okBtn) {
            okBtn.addEventListener('click', handleOk);
            okBtn.focus();
        }
        document.addEventListener('keydown', handleKey);
    });
}

function showCustomConfirm(title, message, okLabel = null, cancelLabel = null) {
    const defaultOk = typeof t === 'function' ? t('dialog.ok') : 'OK';
    const defaultCancel = typeof t === 'function' ? t('dialog.cancel') : 'Anuluj';
    const resolvedOk = okLabel || defaultOk;
    const resolvedCancel = cancelLabel || defaultCancel;

    return new Promise((resolve) => {
        const modal = document.getElementById('custom-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const okBtn = document.getElementById('custom-dialog-ok');
        const cancelBtn = document.getElementById('custom-dialog-cancel');
        const iconEl = modal.querySelector('.custom-dialog-icon');
        
        if (iconEl) iconEl.textContent = '❓';
        if (titleEl) titleEl.textContent = title;
        if (msgEl) msgEl.textContent = message;
        
        if (okBtn) {
            okBtn.textContent = resolvedOk;
            okBtn.style.display = 'inline-flex';
        }
        if (cancelBtn) {
            cancelBtn.textContent = resolvedCancel;
            cancelBtn.style.display = 'inline-flex';
        }
        
        modal.classList.add('active');
        updateBodyScrollLock();
        
        const cleanup = () => {
            if (okBtn) {
                okBtn.removeEventListener('click', handleOk);
                okBtn.textContent = defaultOk;
            }
            if (cancelBtn) {
                cancelBtn.removeEventListener('click', handleCancel);
                cancelBtn.textContent = defaultCancel;
            }
            document.removeEventListener('keydown', handleKey);
        };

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

        const handleKey = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                handleCancel();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                handleOk();
            }
        };
        
        if (okBtn) okBtn.addEventListener('click', handleOk);
        if (cancelBtn) cancelBtn.addEventListener('click', handleCancel);
        document.addEventListener('keydown', handleKey);
    });
}

function showScopeChoiceDialog(title, message, projectLabel, globalLabel, cancelLabel = null) {
    const resolvedCancel = cancelLabel || (typeof t === 'function' ? t('dialog.cancel') : 'Anuluj');
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const okBtn = document.getElementById('custom-dialog-ok');
        const cancelBtn = document.getElementById('custom-dialog-cancel');
        const footerEl = okBtn ? okBtn.parentElement : null;
        const iconEl = modal ? modal.querySelector('.custom-dialog-icon') : null;

        if (!modal || !okBtn || !cancelBtn || !footerEl) {
            resolve(null);
            return;
        }

        if (iconEl) iconEl.textContent = '🧭';
        if (titleEl) titleEl.textContent = title;
        if (msgEl) msgEl.textContent = message;

        const defaultOk = okBtn.textContent;
        const defaultCancel = cancelBtn.textContent;

        okBtn.textContent = projectLabel;
        okBtn.style.display = 'inline-flex';
        cancelBtn.textContent = globalLabel;
        cancelBtn.style.display = 'inline-flex';

        const abortBtn = document.createElement('button');
        abortBtn.type = 'button';
        abortBtn.className = 'folder-cancel-btn';
        abortBtn.textContent = resolvedCancel;
        abortBtn.style.padding = '9px 16px';
        footerEl.appendChild(abortBtn);

        modal.classList.add('active');
        updateBodyScrollLock();

        const cleanup = () => {
            okBtn.removeEventListener('click', handleProject);
            cancelBtn.removeEventListener('click', handleGlobal);
            abortBtn.removeEventListener('click', handleAbort);
            modal.removeEventListener('click', handleBackdrop);
            document.removeEventListener('keydown', handleKey);
            if (abortBtn.parentElement) abortBtn.parentElement.removeChild(abortBtn);
            okBtn.textContent = defaultOk;
            cancelBtn.textContent = defaultCancel;
        };

        const finish = (choice) => {
            modal.classList.remove('active');
            updateBodyScrollLock();
            cleanup();
            resolve(choice);
        };

        const handleProject = () => finish('project');
        const handleGlobal = () => finish('global');
        const handleAbort = () => finish(null);
        const handleBackdrop = (e) => {
            if (e.target === modal) finish(null);
        };
        const handleKey = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                finish(null);
            }
        };

        okBtn.addEventListener('click', handleProject);
        cancelBtn.addEventListener('click', handleGlobal);
        abortBtn.addEventListener('click', handleAbort);
        modal.addEventListener('click', handleBackdrop);
        document.addEventListener('keydown', handleKey);
        okBtn.focus();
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
        if (okBtn) okBtn.textContent = typeof t === 'function' ? t('dialog.ok') : 'OK';
        if (cancelBtn) cancelBtn.textContent = typeof t === 'function' ? t('dialog.cancel') : 'Anuluj';
        
        msgEl.innerHTML = `
            <div style="margin-bottom: 12px;">${escapeHtml(message)}</div>
            <input type="text" id="custom-prompt-input" value="${escapeHtml(defaultValue)}" style="width: 100%; padding: 10px; border-radius: 8px; border: 1px solid var(--border-color); background: rgba(0,0,0,0.2); color: #fff; font-size: 0.9rem; outline: none; box-sizing: border-box;">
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
        
        const cleanup = () => {
            if (okBtn) {
                okBtn.removeEventListener('click', handleOk);
                okBtn.textContent = typeof t === 'function' ? t('dialog.ok') : 'OK';
            }
            if (cancelBtn) {
                cancelBtn.removeEventListener('click', handleCancel);
                cancelBtn.textContent = typeof t === 'function' ? t('dialog.cancel') : 'Anuluj';
            }
        };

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
        
        okBtn.addEventListener('click', handleOk);
        cancelBtn.addEventListener('click', handleCancel);
    });
}

// ==============================================================================
// MODUŁ PREZENTACJI AUDYTU SECOPS I PODATNOŚCI (REQ-UI-VULN-01)
//
// Kontekst Biznesowy i Bezpieczeństwa (DevSecOps Rationale):
// Zanim inżynier zainstaluje niezweryfikowany skill ze społecznościowego repozytorium
// do środowiska deweloperskiego (gdzie agent AI ma dostęp do plików i terminala),
// system prezentuje szczegółową kartę audytu bezpieczeństwa.
//
// Architektura Oceny Ryzyka:
// 1. Trust Score (0-100): Znormalizowany wskaźnik zaufania wyliczany przez silnik SAST.
// 2. Poziomy ryzyka:
//    - High Risk (Score < 60): Wykryto krytyczne luki CVE, backdoory, eksfiltrację tokenów.
//    - Caution (Score 60-84): Wykryto podejrzane wywołania sieciowe, dynamiczny eval lub brak sandboxa.
//    - Safe (Score 85-100): Kod zweryfikowany, zgodny z OWASP LLM Top 10.
// 3. Klasyfikacja Zagrożeń: Rozdzielenie luk bibliotek (Snyk/CVE) od podatności promptu (Jailbreak/Injection).
// ==============================================================================

function showVulnerabilityDetails(skillIdentifier) {
    const modal = document.getElementById('vulnerability-modal');
    const titleEl = document.getElementById('vulnerability-modal-title');
    const descEl = document.getElementById('vulnerability-modal-desc');
    const listContainer = document.getElementById('vulnerability-list-container');
    if (!modal || !listContainer) return;

    const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';

    // Find skill object by uniqueKey or fallback to name
    let skill = null;
    if (skillsByUniqueKey && skillsByUniqueKey[skillIdentifier]) {
        skill = skillsByUniqueKey[skillIdentifier];
    } else if (skills && skills.length > 0) {
        skill = skills.find(s => s.name === skillIdentifier || `${s.repo_name}:${s.path}` === skillIdentifier);
    }

    const skillName = skill ? skill.name : skillIdentifier;
    const snykFindings = (skill && skill.vulnerabilities) || skillVulnerabilities[skillName] || [];
    const rawRiskFindings = (skill && skill.risk_findings) || [];
    // Filter out informational clean status strings from the issue counter
    const riskFindings = rawRiskFindings.filter(f => !f.toLowerCase().includes('czysty prompt') && !f.toLowerCase().includes('clean prompt'));

    const trustScore = (skill && skill.trust_score !== undefined) ? skill.trust_score : (snykFindings.length > 0 ? 30 : 98);
    const riskLevel = (skill && skill.risk_level) ? skill.risk_level : (snykFindings.length > 0 ? 'high_risk' : 'safe');
    const totalIssues = snykFindings.length + riskFindings.length;

    // Update Modal Title and Description
    if (titleEl) {
        titleEl.innerHTML = `🛡️ ${t('modal.vuln.title', { name: escapeHtml(skillName) })}`;
    }
    if (descEl) {
        descEl.textContent = t('modal.vuln.desc');
    }

    let scoreColor = '#10b981';
    if (trustScore < 60 || riskLevel === 'high_risk' || snykFindings.length > 0) {
        scoreColor = '#ef4444';
    } else if (trustScore < 85 || riskLevel === 'caution') {
        scoreColor = '#f59e0b';
    }

    let riskLevelText = t('modal.vuln.risk_safe');
    let riskLevelColor = '#10b981';
    if (riskLevel === 'high_risk' || snykFindings.length > 0) {
        riskLevelText = t('modal.vuln.risk_high');
        riskLevelColor = '#ef4444';
    } else if (riskLevel === 'caution') {
        riskLevelText = t('modal.vuln.risk_caution');
        riskLevelColor = '#f59e0b';
    }

    listContainer.innerHTML = `
        <div class="audit-scoreboard">
            <div class="audit-score-card">
                <span class="audit-score-label">${t('modal.vuln.trust_score')}</span>
                <div class="audit-score-value" style="color: ${scoreColor};">
                    🛡️ ${trustScore}<span style="font-size: 0.75rem; color: var(--text-muted); font-weight: normal;">/100</span>
                </div>
                <div class="audit-score-bar">
                    <div class="audit-score-bar-fill" style="width: ${trustScore}%; background-color: ${scoreColor};"></div>
                </div>
            </div>
            <div class="audit-score-card">
                <span class="audit-score-label">${t('modal.vuln.risk_level')}</span>
                <div class="audit-score-value" style="font-size: 0.88rem; color: ${riskLevelColor};">
                    ${riskLevelText}
                </div>
            </div>
            <div class="audit-score-card">
                <span class="audit-score-label">${t('modal.vuln.issues_count')}</span>
                <div class="audit-score-value" style="color: ${totalIssues > 0 ? '#ef4444' : '#10b981'};">
                    ${totalIssues > 0 ? '⚠️ ' + totalIssues : '✅ 0'}
                </div>
            </div>
        </div>
    `;

    // 1. Snyk / Code Vulnerabilities
    if (snykFindings.length > 0) {
        listContainer.innerHTML += `
            <div class="audit-section-title">
                <span>🚨</span> ${t('modal.vuln.sec_vulnerabilities', { count: snykFindings.length })}
            </div>
        `;
        snykFindings.forEach(f => {
            const sevClass = (f.severity || 'low').toLowerCase();
            let sevLabel = sevClass.toUpperCase();
            if (isEn) {
                sevLabel = sevClass === 'critical' ? 'Critical' : (sevClass === 'high' ? 'High' : (sevClass === 'medium' ? 'Medium' : 'Low'));
            } else {
                sevLabel = sevClass === 'critical' ? 'Krytyczny' : (sevClass === 'high' ? 'Wysoki' : (sevClass === 'medium' ? 'Średni' : 'Niski'));
            }
            listContainer.innerHTML += `
                <div class="vuln-item">
                    <div class="vuln-item-header">
                        <span class="vuln-severity ${sevClass}">${sevLabel}</span>
                        <span class="vuln-meta">${escapeHtml(f.issue_code || 'CVE/SNYK')}</span>
                    </div>
                    <h4 class="vuln-title">${escapeHtml(f.title || (isEn ? 'Vulnerability' : 'Podatność'))}</h4>
                    <p class="vuln-desc">${escapeHtml(f.description || '')}</p>
                    <div class="vuln-meta">
                        ${isEn ? 'File' : 'Plik'}: <code>${escapeHtml(f.file || 'SKILL.md')}</code> ${f.line ? `| ${isEn ? 'Line' : 'Linia'}: ${f.line}` : ''}
                    </div>
                </div>
            `;
        });
    }

    // 2. Behavioral & Static Analysis Risk Findings
    if (riskFindings.length > 0) {
        listContainer.innerHTML += `
            <div class="audit-section-title">
                <span>🛡️</span> ${t('modal.vuln.sec_patterns', { count: riskFindings.length })}
            </div>
        `;
        riskFindings.forEach(finding => {
            const isCrit = finding.startsWith('CRITICAL:') || finding.toLowerCase().includes('destrukcyjn') || finding.toLowerCase().includes('injection') || finding.toLowerCase().includes('sekret');
            const cleanTitle = finding.replace(/^CRITICAL:\s*/i, '');

            let explanation = '';
            const lowerF = finding.toLowerCase();
            if (lowerF.includes('rm -rf') || lowerF.includes('del /f') || lowerF.includes('format') || lowerF.includes('destrukcyjn')) {
                explanation = isEn
                    ? 'Destructive file removal command detected. Executing this may irreversibly erase critical user files, system directories, or repository files.'
                    : 'Wykryto destrukcyjne polecenie usuwania plików. Uruchomienie tego polecenia może bezpowrotnie skasować ważne dane użytkownika, katalogi systemowe lub repozytorium.';
            } else if (lowerF.includes('curl') || lowerF.includes('wget') || lowerF.includes('invoke-webrequest') || lowerF.includes('iex')) {
                explanation = isEn
                    ? 'Piped web script execution detected (curl | bash). Downloading and running code directly from the web without checksum verification allows remote code execution.'
                    : 'Wykryto bezpośrednie pobieranie i uruchamianie kodu z sieci (pipeline execution: curl | bash). Skrypt może zostać podmieniony w locie i przejąć kontrolę nad maszyną.';
            } else if (lowerF.includes('.env') || lowerF.includes('id_rsa') || lowerF.includes('credentials') || lowerF.includes('sekret')) {
                explanation = isEn
                    ? 'Attempt to access private keys, cloud credentials, or secrets (.env/id_rsa). AI agents might inadvertently leak these tokens in outputs.'
                    : 'Próba dostępu do kluczy prywatnych, danych uwierzytelniających chmury lub zmiennych środowiskowych (.env/id_rsa). Może prowadzić do wycieku tokenów i haseł.';
            } else if (lowerF.includes('prompt injection') || lowerF.includes('ignore previous') || lowerF.includes('jailbreak') || lowerF.includes('override')) {
                explanation = isEn
                    ? 'Prompt injection or jailbreak attempt detected. This instruction tries to override the AI agent system prompt and subvert security guardrails.'
                    : 'Wykryto wzorzec próby ominięcia reguł modelu językowego (Prompt Injection / Jailbreak), mający na celu zignorowanie instrukcji bezpieczeństwa i ograniczeń agenta.';
            } else if (lowerF.includes('wykonywalne bloki') || lowerF.includes('skryptowe')) {
                explanation = isEn
                    ? 'Skill instructions contain executable shell blocks (bash/powershell). The AI agent may propose or run these terminal commands on your computer.'
                    : 'Instrukcja skilla zawiera wykonywalne bloki terminala (bash, powershell, bat). Agent AI może proponować uruchomienie tych skryptów w Twoim systemie.';
            } else if (lowerF.includes('instalacja pakietów') || lowerF.includes('npm') || lowerF.includes('pip')) {
                explanation = isEn
                    ? 'Skill suggests installing global or project packages (npm/pip/cargo). Verify that the packages come from trusted publishers.'
                    : 'Skill wymaga instalacji pakietów zewnętrznych (npm/pip/cargo). Sprawdź nazwy instalowanych pakietów przed uruchomieniem, aby uniknąć typosquattingu.';
            } else if (lowerF.includes('git')) {
                explanation = isEn
                    ? 'Skill executes version control operations (commit/push/reset). Guard against unintended history rewrites or unauthorized commits.'
                    : 'Skill zawiera instrukcje operacji na repozytorium Git (commit, push, rebase). Zgodnie z regułami agy upewnij się, że nie modyfikuje niechcianych gałęzi.';
            } else if (lowerF.includes('sudo') || lowerF.includes('uprawnień') || lowerF.includes('chmod')) {
                explanation = isEn
                    ? 'Elevated or administrative privileges requested. Exercise caution when granting root/admin permissions to AI workflows.'
                    : 'Skill wymaga podwyższonych uprawnień (sudo / chmod +x / administrator). Nadawaj uprawnienia administracyjne wyłącznie zaufanym narzędziom.';
            } else {
                explanation = isEn
                    ? 'Static analysis pattern flagged this line as requiring user verification before execution.'
                    : 'Analiza statyczna wskazała ten element jako wymagający weryfikacji przed zatwierdzeniem przez użytkownika.';
            }

            const sevClass = isCrit ? 'critical' : 'medium';
            const sevLabel = isCrit ? (isEn ? 'CRITICAL' : 'KRYTYCZNY') : (isEn ? 'CAUTION' : 'UWAGA');

            listContainer.innerHTML += `
                <div class="vuln-item">
                    <div class="vuln-item-header">
                        <span class="vuln-severity ${sevClass}">${sevLabel}</span>
                        <span class="vuln-meta">${isCrit ? 'STATIC-ANALYSIS [HIGH]' : 'STATIC-ANALYSIS [WARN]'}</span>
                    </div>
                    <h4 class="vuln-title">${escapeHtml(cleanTitle)}</h4>
                    <p class="vuln-desc">${escapeHtml(explanation)}</p>
                </div>
            `;
        });
    }

    // 3. Clean State
    if (totalIssues === 0) {
        listContainer.innerHTML += `
            <div class="vuln-item" style="border-color: rgba(16, 185, 129, 0.3); background: rgba(16, 185, 129, 0.05);">
                <div class="vuln-item-header">
                    <span class="vuln-severity" style="background: rgba(16, 185, 129, 0.2); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.4);">
                        ${isEn ? 'CLEAN' : 'CZYSTY'}
                    </span>
                    <span class="vuln-meta">SEC-AUDIT [PASS]</span>
                </div>
                <h4 class="vuln-title" style="color: #10b981;">${t('modal.vuln.sec_clean_title')}</h4>
                <p class="vuln-desc">${t('modal.vuln.sec_clean_desc')}</p>
            </div>
        `;
    }

    // 4. Actionable Advice Box
    let adviceText = t('modal.vuln.advice_safe');
    if (riskLevel === 'high_risk' || snykFindings.length > 0) {
        adviceText = t('modal.vuln.advice_high');
    } else if (riskLevel === 'caution') {
        adviceText = t('modal.vuln.advice_caution');
    }

    listContainer.innerHTML += `
        <div class="audit-advice-box">
            <div class="audit-advice-title">
                <span>💡</span> ${t('modal.vuln.advice_title')}
            </div>
            <div>${adviceText}</div>
        </div>
    `;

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

// ==============================================================================
// ORKIESTRACJA ROZRUCHU I SYNCHRONIZACJI TŁA (REQ-BOOT-01 & REQ-SYNC-POLL)
//
// Uzasadnienie Architektoniczne (Client Lifecycle & Cache Hydration):
// 1. Asynchroniczny Polling Synchronizacji (Long-running Background Jobs):
//    Podczas pierwszego uruchomienia lub aktualizacji repozytoriów, backend klonuje
//    i przetwarza drzewa Git w osobnym wątku. Klient frontendowy odpytuje cyklicznie
//    endpoint '/api/sync-status' (co 2000 ms), prezentując pasek postępu bez blokowania UI.
// 2. Równoległa Hydratacja Stanu (Promise.all):
//    W celu minimalizacji czasu TTI (Time to Interactive), zapytania o katalog skilli,
//    stan instalacji (globalny i projektowy) oraz metadane wersji są wysyłane współbieżnie.
// 3. Indeksowanie Asocjacyjne O(1):
//    Po odebraniu surowej tablicy DTO z backendu następuje natychmiastowa budowa indeksu
//    'skillsByUniqueKey' oraz mapy liczności 'skillNameCounts', eliminując kosztowne
//    wyszukiwania liniowe O(N) podczas późniejszego filtrowania i renderowania.
// ==============================================================================

let syncPollInterval = null;

async function checkSyncStatus() {
    try {
        const res = await fetch('/api/sync-status');
        if (!res.ok) return;
        const status = await res.json();
        const banner = document.getElementById('sync-banner');
        const bannerText = document.getElementById('sync-banner-text');

        if (status.is_syncing) {
            if (banner && bannerText) {
                banner.style.display = 'flex';
                bannerText.textContent = t('state.syncing', {
                    completed: status.completed + 1,
                    total: status.total,
                    repo: status.current_repo
                });
            }

            if (skills.length === 0) {
                const noResultsEl = document.getElementById('no-results-element');
                if (noResultsEl) {
                    const p = noResultsEl.querySelector('p');
                    if (p) p.textContent = t('state.first_run_wait');
                    noResultsEl.style.display = 'block';
                }
            }

            if (!syncPollInterval) {
                syncPollInterval = setInterval(async () => {
                    await checkSyncStatus();
                }, 2000);
            }
        } else {
            if (banner) banner.style.display = 'none';
            if (syncPollInterval) {
                clearInterval(syncPollInterval);
                syncPollInterval = null;
                await init();
            }
        }
    } catch (e) {
        console.warn("Błąd sprawdzania statusu synchronizacji:", e);
    }
}

// Główna funkcja inicjalizacyjna stanu i powiązań DOM
async function init(forceSkillsReload = false) {
    try {
        projectPath = localStorage.getItem('catalog_projectPath') || '';
        const isClient = localStorage.getItem('catalog_isClientProject') === 'true';
        if (isClient) {
            isClientSideProject = true;
            if (!clientProjectDirHandle) {
                clientProjectDirHandle = await getSavedDirHandle();
            }
            if (clientProjectDirHandle) {
                try {
                    const perm = await clientProjectDirHandle.queryPermission({ mode: 'readwrite' });
                    if (perm === 'granted') {
                        await scanClientProjectSkills(clientProjectDirHandle);
                    }
                } catch (e) {
                    console.warn("Nie można automatycznie odczytać uprawnień folderu klienta:", e);
                }
            }
        } else {
            isClientSideProject = false;
        }

        // Global skills handle (always load/scan if granted, even when a project is active; onboarding only without project)
        if (!clientGlobalDirHandle && typeof FSStore !== 'undefined' && FSStore.getGlobalHandle) {
            clientGlobalDirHandle = await FSStore.getGlobalHandle(activeSystem);
        }
        if (clientGlobalDirHandle) {
            try {
                let perm = await clientGlobalDirHandle.queryPermission({ mode: 'readwrite' });
                if (perm !== 'granted') {
                    perm = await clientGlobalDirHandle.queryPermission({ mode: 'read' });
                }
                if (perm === 'granted') {
                    clientGlobalHandleGranted = true;
                    await scanClientGlobalSkills(clientGlobalDirHandle);
                } else {
                    clientGlobalHandleGranted = false;
                }
            } catch (e) {
                clientGlobalHandleGranted = false;
                console.warn("Nie można automatycznie odczytać uprawnień folderu globalnego:", e);
            }
        } else {
            clientGlobalHandleGranted = false;
            if (!projectPath) {
                const dismissed = localStorage.getItem('catalog_dismissed_global_onboarding');
                if (!dismissed) {
                    setTimeout(() => openGlobalOnboardingModal(), 600);
                }
            }
        }

        const projectInput = document.getElementById('project-path-input');
        if (projectInput) {
            projectInput.value = projectPath;
        }

        const installedUrl = (!isClientSideProject && projectPath) ? `/api/installed?project_path=${encodeURIComponent(projectPath)}` : '/api/installed';

        // Parallel fetch
        const metaUrl = (!isClientSideProject && projectPath) ? `/api/installed-meta?project_path=${encodeURIComponent(projectPath)}` : '/api/installed-meta';
        const skillsUrl = forceSkillsReload ? '/api/skills?force=true' : '/api/skills';
        const [skillsRes, installedRes, metaRes] = await Promise.all([
            fetch(skillsUrl),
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

        // Gdy aktywny jest lokalny globalny folder Web FS na PC klienta (z przyznanym uprawnieniem),
        // to on jest źródłem prawdy dla zainstalowanych skilli globalnych.
        // W trybie zdalnego serwera bez podpiętego folderu klienta widok serwera (/api/installed)
        // jest aktywny, jeśli użytkownik wybrał "Pomiń / użyj widoku serwera".
        const serverViewExplicitlyChosen = localStorage.getItem('catalog_dismissed_global_onboarding') === 'true';
        const useClientGlobalOnly = (clientGlobalDirHandle && clientGlobalHandleGranted) || (isRemoteServerAccess() && !serverViewExplicitlyChosen);
        if (isRemoteServerAccess()) {
            defaultGlobalPathActive = false;
            defaultGlobalPathInfo = null;
            localStorage.removeItem('catalog_default_global_active_gemini');
            localStorage.removeItem('catalog_default_global_active_claude');
        }
        if (useClientGlobalOnly) {
            const globalPrefix = activeSystem === 'claude' ? 'claude_global:' : 'gemini_global:';
            Object.keys(installedDetails).forEach(k => {
                if (k.startsWith(globalPrefix)) delete installedDetails[k];
            });
            if (activeSystem === 'claude') {
                installedClaude = new Set();
                installedClaudeKeys = new Set();
            } else {
                installedGemini = new Set();
                installedGeminiKeys = new Set();
            }
            if (clientGlobalDirHandle && clientGlobalHandleGranted) {
                for (const name of installedClientGlobalSkills) {
                    const orig = clientGlobalSkillOrigins[name] || {};
                    const ukey = orig.unique_key || (orig.repo_name ? `${orig.repo_name}:${orig.path || name}` : name);
                    if (activeSystem === 'claude') {
                        installedClaude.add(name);
                        if (ukey) installedClaudeKeys.add(ukey);
                    } else {
                        installedGemini.add(name);
                        if (ukey) installedGeminiKeys.add(ukey);
                    }
                }
            }
        }
        
        // Update project status indicator dot/text & clear button in UI
        const clearBtn = document.getElementById('clear-project-btn');
        if (clearBtn) {
            clearBtn.style.display = projectPath ? 'inline-flex' : 'none';
        }
        updateProjectStatusBadge();
        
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
        
        checkSyncStatus();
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
function getDeduplicatedCatalog(repoFilter = 'all') {
    const installedOrigins = getInstalledSkillOrigins();
    const repoStarsMap = {};
    (allRepositories || []).forEach(r => {
        if (r && r.name) repoStarsMap[r.name] = r.stars || 0;
    });
    return resolveDeduplicatedSkills(skills, installedOrigins, repoFilter, repoStarsMap);
}

function renderStats() {
    const catalogSkills = getDeduplicatedCatalog('all');
    let installedCount = 0;
    let updatesCount = 0;
    let alertsCount = 0;

    catalogSkills.forEach(s => {
        const { isInstalled } = getSkillInstallStatus(s);
        if (isInstalled) {
            installedCount++;
            const uniqueKey = `${s.repo_name}:${s.path}`;
            const meta = installedMeta[uniqueKey] || {};
            if (meta.version && meta.version !== s.version) {
                updatesCount++;
            }
        }
        if (s.security_status === 'vulnerable' || s.risk_level === 'high_risk') {
            alertsCount++;
        }
    });

    const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';
    const kpis = [
        { status: 'all', val: catalogSkills.length, label: t('stats.all'), cls: '' },
        { status: 'installed', val: installedCount, label: t('status.installed'), cls: 'kpi-emerald' },
        { status: 'to-update', val: updatesCount, label: t('status.to_update'), cls: 'kpi-amber' },
        { status: 'vulnerable', val: alertsCount, label: isEn ? 'SecOps Alerts' : 'Alerty SecOps', cls: alertsCount > 0 ? 'kpi-crimson' : '' }
    ];

    statsContainer.innerHTML = kpis.map(k => `
        <button type="button" class="stat-card stat-kpi-btn ${k.cls} ${currentStatusFilter === k.status ? 'kpi-active' : ''}" data-kpi-status="${k.status}" onclick="selectStatusKpi('${k.status}')">
            <div class="stat-val" data-target="${k.val}">${hasStatsAnimated ? k.val : 0}</div>
            <div class="stat-lbl">${escapeHtml(k.label)}</div>
        </button>
    `).join('');

    if (!hasStatsAnimated) {
        hasStatsAnimated = true;
        statsContainer.querySelectorAll('.stat-val').forEach(el => {
            const tgt = parseInt(el.getAttribute('data-target') || '0', 10);
            animateCounter(el, tgt, 500);
        });
    }
}

function selectStatusKpi(statusKey) {
    currentStatusFilter = statusKey;
    localStorage.setItem('catalog_currentStatusFilter', statusKey);
    document.querySelectorAll('#status-tabs-container .status-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-status') === statusKey);
    });
    renderStats();
    filterSkills();
}

// Render filter tabs dynamically
function renderFilters() {
    const catalogSkills = getDeduplicatedCatalog('all');
    const counts = {};
    catalogSkills.forEach(s => {
        (s.groups || []).forEach(g => {
            counts[g] = (counts[g] || 0) + 1;
        });
    });

    filterContainer.innerHTML = `<button class="filter-btn active" data-filter="all">${t('stats.all')}</button>`;
    
    // Sort categories alphabetically by their translated name
    const sortedCategories = Object.keys(counts).sort((a, b) => tCategory(a).localeCompare(tCategory(b)));
    sortedCategories.forEach(name => {
        filterContainer.innerHTML += `
            <button class="filter-btn" data-filter="${name}">${escapeHtml(tCategory(name))} (${counts[name]})</button>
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
    container.innerHTML = `<span style="color: var(--text-muted); font-size: 0.8rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin-right: 8px;">${t('filter.repository')}</span>`;
    
    // Add "Wszystkie" / "All" button
    const activeAll = currentRepoFilter === 'all' ? 'active' : '';
    const dedupAllCount = getDeduplicatedCatalog('all').length;
    container.innerHTML += `<button class="status-btn ${activeAll}" data-repo="all">${t('status.all')} (${dedupAllCount})</button>`;
    
    repoItems.forEach(repo => {
        const active = currentRepoFilter === repo.name ? 'active' : '';
        const count = skills.filter(s => s.repo_name === repo.name).length;
        const starHtml = repo.stars ? ` <span style="color: #fbbf24; font-size: 0.72rem; font-weight: 700; margin-left: 2px;">⭐${formatStars(repo.stars)}</span>` : '';
        const repoObj = (allRepositories || []).find(r => r.name === repo.name);
        const notDownloadedBadge = (repoObj && repoObj.is_downloaded === false) ? ' <span title="' + t('modal.repo.status_not_downloaded') + '">📥</span>' : '';
        container.innerHTML += `<button class="status-btn ${active}" data-repo="${repo.name}">${repo.name} (${count})${starHtml}${notDownloadedBadge}</button>`;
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

// ==============================================================================
// WYDAJNE STRONICOWANIE WIRTUALNE I GENERATOR KART DOM (REQ-UI-CHUNK-01)
//
// Uzasadnienie Wydajnościowe (DOM Virtualization & Memory Footprint):
// 1. Problem wydajnościowy przy skali: Katalog zawiera tysiące skilli z wielu repozytoriów.
//    Wstawienie jednorazowo 2000+ złożonych kart DOM (z przyciskami akcji, etykietami,
//    badgami bezpieczeństwa) powodowało blokadę wątku głównego (UI Freeze > 800ms)
//    oraz znaczny spadek liczby klatek na sekundę (FPS Drop) podczas przewijania.
// 2. Architektura Chunking + IntersectionObserver:
//    - Wyniki filtrowania są dzielone na partie (SKILLS_PAGE_CHUNK = 60).
//    - Przy inicjalizacji renderowana jest wyłącznie pierwsza partia (60 kart).
//    - Na końcu kontenera umieszczany jest niewidoczny element strażnika (sentinel),
//      który po wejściu w viewport wyzwala renderowanie kolejnego chunka (Infinite Scroll).
// 3. Fabryka Kart (createSkillCardElement):
//    Buduje węzeł DOM z pełnym zestawem atrybutów danych (data-unique-key, data-security),
//    uwzględniając dynamiczny stan instalacji (Global vs Project), dostępność aktualizacji
//    oraz flagi audytu SecOps.
// ==============================================================================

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
        updateBadgeHtml = `<span class="update-badge" style="font-size: 0.7rem; color: #f59e0b; font-weight: 700; background: rgba(245, 158, 11, 0.1); padding: 2px 6px; border-radius: 4px; margin-left: 6px;" title="${t('card.has_update.title', { instVer: meta.version, availVer: s.version })}">${t('card.has_update')}</span>`;
    }

    let customBadgeHtml = '';
    if (isInstalled && meta.is_customized) {
        customBadgeHtml = `<span class="custom-badge" style="font-size: 0.7rem; color: #a78bfa; font-weight: 700; background: rgba(167, 139, 250, 0.15); border: 1px solid rgba(167, 139, 250, 0.3); padding: 2px 6px; border-radius: 4px; margin-left: 6px;" title="${t('card.customized.title')}">${t('card.customized')}</span>`;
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

    const isCurrentGlobal = activeSystem === 'gemini' ? status.isGlobalGemini : status.isGlobalClaude;
    const isCurrentProj = activeSystem === 'gemini' ? status.isProjGemini : status.isProjClaude;
    const isInstalledAnywhere = isCurrentGlobal || isCurrentProj;

    if (!isInstalledAnywhere) {
        // Case 1: Nie zainstalowany nigdzie
        buttonGroupHtml = `
            <div class="button-group three-btn">
                <a href="${s.abs_path}" class="explore-btn" target="_blank" title="${t('card.explore.title')}">${t('card.explore')}</a>
                <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="${t('card.edit.title')}">${t('card.edit')}</button>
                <button class="action-btn install-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'install')" title="${t('card.install.title')}">${t('card.install')}</button>
            </div>
        `;
    } else if (isCurrentGlobal && isCurrentProj) {
        // Case 2: Zainstalowany zarówno globalnie, jak i w projekcie
        if (hasUpdate) {
            buttonGroupHtml = `
                <div class="button-group four-btn">
                    <a href="${s.abs_path}" class="explore-btn" target="_blank" title="${t('card.explore.title')}">${t('card.explore')}</a>
                    <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="${t('card.edit.title')}">${t('card.edit')}</button>
                    <button class="action-btn update-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'install')" title="${t('card.update.title')}">${t('card.update')}</button>
                    <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall')" title="${t('card.uninstall.title')}">${t('card.uninstall')}</button>
                </div>
            `;
        } else {
            buttonGroupHtml = `
                <div class="button-group three-btn">
                    <a href="${s.abs_path}" class="explore-btn" target="_blank" title="${t('card.explore.title')}">${t('card.explore')}</a>
                    <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="${t('card.edit.title')}">${t('card.edit')}</button>
                    <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall')" title="${t('card.uninstall.title')}">${t('card.uninstall')}</button>
                </div>
            `;
        }
    } else if (isCurrentGlobal && !isCurrentProj) {
        // Case 3: Zainstalowany tylko globalnie
        if (projectPath) {
            // Mamy aktywny projekt -> umożliwiamy doinstalowanie do projektu
            buttonGroupHtml = `
                <div class="button-group four-btn">
                    <a href="${s.abs_path}" class="explore-btn" target="_blank" title="${t('card.explore.title')}">${t('card.explore')}</a>
                    <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="${t('card.edit.title')}">${t('card.edit')}</button>
                    <button class="action-btn install-btn project-install-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'install', 'project')" title="${t('card.install_project.title')}">${t('card.install_project')}</button>
                    <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall', 'global')" title="${t('card.uninstall_global.title')}">${t('card.uninstall')}</button>
                </div>
            `;
        } else {
            if (hasUpdate) {
                buttonGroupHtml = `
                    <div class="button-group four-btn">
                        <a href="${s.abs_path}" class="explore-btn" target="_blank" title="${t('card.explore.title')}">${t('card.explore')}</a>
                        <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="${t('card.edit.title')}">${t('card.edit')}</button>
                        <button class="action-btn update-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'install', 'global')" title="${t('card.update.title')}">${t('card.update')}</button>
                        <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall', 'global')" title="${t('card.uninstall_global.title')}">${t('card.uninstall')}</button>
                    </div>
                `;
            } else {
                buttonGroupHtml = `
                    <div class="button-group three-btn">
                        <a href="${s.abs_path}" class="explore-btn" target="_blank" title="${t('card.explore.title')}">${t('card.explore')}</a>
                        <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="${t('card.edit.title')}">${t('card.edit')}</button>
                        <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall', 'global')" title="${t('card.uninstall_global.title')}">${t('card.uninstall')}</button>
                    </div>
                `;
            }
        }
    } else if (!isCurrentGlobal && isCurrentProj) {
        // Case 4: Zainstalowany tylko w projekcie -> umożliwiamy doinstalowanie globalnie
        buttonGroupHtml = `
            <div class="button-group four-btn">
                <a href="${s.abs_path}" class="explore-btn" target="_blank" title="${t('card.explore.title')}">${t('card.explore')}</a>
                <button class="action-btn edit-btn" onclick="openSkillEditorModal('${escapedName}', '${escapedPath}', '${repoName}')" title="${t('card.edit.title')}">${t('card.edit')}</button>
                <button class="action-btn install-btn global-install-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'install', 'global')" title="${t('card.install_global.title')}">${t('card.install_global')}</button>
                <button class="action-btn uninstall-btn" onclick="handleSkillAction('${escapedName}', '${escapedPath}', '${repoName}', this, 'uninstall', 'project')" title="${t('card.uninstall_project.title')}">${t('card.uninstall')}</button>
            </div>
        `;
    }

    const starsBadgeHtml = s.repo_stars ? `
        <span class="skill-stars-badge" title="${t('card.stars_tooltip', { count: s.repo_stars.toLocaleString() })}">
            ⭐ ${formatStars(s.repo_stars)}
        </span>
    ` : '';

    const zipDownloadHtml = `
        <a href="/api/skills/download-zip?name=${encodeURIComponent(s.name)}&path=${encodeURIComponent(s.path)}&repo_name=${encodeURIComponent(s.repo_name)}" class="download-zip-btn" title="${t('card.download_zip_title')}" download>
            ${t('card.download_zip')}
        </a>
    `;

    const safeName = escapeHtml(s.name);
    const safeDesc = escapeHtml(s.description);
    const safeRepo = escapeHtml(s.repo_name || 'community');
    const safeVersion = escapeHtml(s.version);
    const safeCategoryPills = (s.groups && s.groups.length > 0 ? s.groups : [s.category || 'uncategorized'])
        .map(g => `<span class="skill-cat-pill">${escapeHtml(tCategory(g))}</span>`)
        .join('');

    const isDuplicateName = (skillNameCounts[s.name] || 0) > 1;
    const repoDistinguishBadge = isDuplicateName ? `
        <span class="repo-distinguish-tag" title="${t('card.duplicate_repo', { repo: safeRepo })}">
            ${safeRepo}
        </span>
    ` : '';

    const conflictBadgeHtml = status.conflictRepo && !isInstalled ? `
        <div class="skill-conflict-badge" title="${t('card.conflict_installed.title', { repo: escapeHtml(status.conflictRepo) })}">
            ${t('card.conflict_installed', { repo: escapeHtml(status.conflictRepo) })}
        </div>
    ` : '';

    const catMargin = (isBatchActive && isInstalled) ? 'margin-left: 24px;' : '';

    let trustBadgeHtml = '';
    const trustScore = s.trust_score !== undefined ? s.trust_score : 98;
    const riskLevel = s.risk_level || 'safe';
    const riskReasons = (s.risk_findings || []).join(', ');
    const tooltipText = escapeHtml(riskReasons ? t('card.security_analysis', { findings: riskReasons }) : t('card.clean_prompt'));
    const escapedUniqueKey = uniqueKey.replace(/'/g, "\\'");

    if (s.security_status === 'vulnerable') {
        const vulnCount = s.vulnerabilities ? s.vulnerabilities.length : 0;
        trustBadgeHtml = `<span class="trust-badge high_risk clickable" onclick="showVulnerabilityDetails('${escapedUniqueKey}')" title="${t('card.sec_vulnerable.title')} (${tooltipText})">${t('card.trust_vulnerable', { count: vulnCount, score: trustScore })}</span>`;
    } else if (riskLevel === 'high_risk') {
        trustBadgeHtml = `<span class="trust-badge high_risk clickable" onclick="showVulnerabilityDetails('${escapedUniqueKey}')" title="${tooltipText}">${t('card.trust_high_risk', { score: trustScore })}</span>`;
    } else if (riskLevel === 'caution') {
        trustBadgeHtml = `<span class="trust-badge caution clickable" onclick="showVulnerabilityDetails('${escapedUniqueKey}')" title="${tooltipText}">${t('card.trust_caution', { score: trustScore })}</span>`;
    } else {
        trustBadgeHtml = `<span class="trust-badge safe clickable" onclick="showVulnerabilityDetails('${escapedUniqueKey}')" title="${tooltipText}">${t('card.trust_safe', { score: trustScore })}</span>`;
    }

    const yesStr = t('card.indicator_yes');
    const noStr = t('card.indicator_no');
    const projInfoGemini = projectPath ? t('card.indicator_in_project', { proj: status.isProjGemini ? yesStr : noStr }) : '';
    const titleGemini = t('card.indicator_tooltip', { sys: 'AGY', global: status.isGlobalGemini ? yesStr : noStr, projectInfo: projInfoGemini });
    const projInfoClaude = projectPath ? t('card.indicator_in_project', { proj: status.isProjClaude ? yesStr : noStr }) : '';
    const titleClaude = t('card.indicator_tooltip', { sys: 'Claude', global: status.isGlobalClaude ? yesStr : noStr, projectInfo: projInfoClaude });

    card.innerHTML = `
        ${checkboxHtml}
        <div class="skill-header">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; gap: 8px;">
                <div class="skill-cat-container" style="display: flex; flex-wrap: wrap; gap: 4px; ${catMargin}">
                    ${safeCategoryPills}
                </div>
                <div style="font-size: 0.75rem; color: var(--text-muted); font-weight: 600; white-space: nowrap; display: flex; gap: 6px; align-items: center;">
                    ${trustBadgeHtml}
                    <span>v${safeVersion}</span>
                </div>
            </div>
            <div class="skill-name">${safeName} ${repoDistinguishBadge} ${updateBadgeHtml} ${customBadgeHtml}</div>
            <div class="skill-desc" title="${safeDesc}">${safeDesc}</div>
            ${conflictBadgeHtml}
        </div>
        <div class="card-footer" style="display: flex; flex-direction: column; gap: 8px; width: 100%;">
            <!-- Linia 1 (wyżej): Nazwa repozytorium i gwiazdki z GitHuba w jednej linii -->
            <div class="skill-source-row">
                <span class="skill-source" title="${t('card.source_repo', { repo: safeRepo })}">
                    📁 ${safeRepo}
                </span>
                <div style="display: inline-flex; gap: 6px; align-items: center;">
                    ${zipDownloadHtml}
                    ${starsBadgeHtml}
                </div>
            </div>
            <!-- Linia 2 (niżej): Miejsce instalacji (wskaźniki systemowe) -->
            <div class="skill-location-row">
                <div class="system-indicators-group" style="display: flex; gap: 6px; width: 100%; justify-content: space-between;">
                    <span class="sys-indicator-badge" style="flex: 1; justify-content: center; text-align: center;" title="${titleGemini}">
                        AGY G${status.isGlobalGemini ? '🟢' : '⚪'}${projectPath ? ' P' + (status.isProjGemini ? '🟢' : '⚪') : ''}
                    </span>
                    <span class="sys-indicator-badge" style="flex: 1; justify-content: center; text-align: center;" title="${titleClaude}">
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
        if (noResultsEl) {
            noResultsEl.style.display = 'block';
            const activeRepoObj = currentRepoFilter !== 'all' ? (allRepositories || []).find(r => r.name === currentRepoFilter) : null;
            if (activeRepoObj && activeRepoObj.is_downloaded === false) {
                noResultsEl.innerHTML = `
                    <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px; text-align: center;">
                        <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 16px; color: #60a5fa;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                        <h3 style="font-size: 1.15rem; color: #fff; margin: 0 0 8px 0; font-weight: 600;">${t('state.repo_not_downloaded_title', { name: activeRepoObj.name })}</h3>
                        <p style="font-size: 0.88rem; color: var(--text-muted); margin: 0 0 18px 0; max-width: 480px; line-height: 1.4;">${t('state.repo_not_downloaded_desc')}</p>
                        <button class="btn btn-primary" onclick="downloadRepoFromEmptyState('${activeRepoObj.name}', this)" style="padding: 10px 22px; font-size: 0.88rem; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; font-weight: 600; background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); border: none; color: #fff; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);">
                            <span>📥</span> ${t('modal.repo.btn_download')}
                        </button>
                    </div>
                `;
            } else {
                noResultsEl.innerHTML = `
                    <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 16px; color: var(--text-muted);"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line><line x1="8" y1="11" x2="14" y2="11"></line></svg>
                    <p data-i18n="state.no_results">${t('state.no_results')}</p>
                `;
            }
        }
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
            const extraHint = (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en')
                ? ' (scroll down to load more)'
                : ' (kolejne doładują się automatycznie po przewinięciu)';
            loadMoreInfo.textContent = `${t('state.load_info', { rendered: renderedSkillsCount, total: currentFilteredSkills.length })}${extraHint}`;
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

    const filteredRepoSkills = getDeduplicatedCatalog(currentRepoFilter);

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

    if (btnAll) btnAll.innerHTML = `${t('status.all')} (${filteredRepoSkills.length})`;
    if (btnInstalled) btnInstalled.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #10b981; border-radius: 50%; margin-right: 6px;"></span>${t('status.installed')} (${installedCount})`;
    if (btnInstalledProj) btnInstalledProj.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #3b82f6; border-radius: 50%; margin-right: 6px;"></span>${t('status.in_project')} (${installedProjectCount})`;
    if (btnInstalledGlobal) btnInstalledGlobal.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #8b5cf6; border-radius: 50%; margin-right: 6px;"></span>${t('status.global')} (${installedGlobalCount})`;
    if (btnNotInstalled) btnNotInstalled.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #64748b; border-radius: 50%; margin-right: 6px;"></span>${t('status.not_installed')} (${notInstalledCount})`;
    if (btnToUpdate) btnToUpdate.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #f59e0b; border-radius: 50%; margin-right: 6px;"></span>${t('status.to_update')} (${toUpdateCount})`;
    if (btnVulnerable) btnVulnerable.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #ef4444; border-radius: 50%; margin-right: 6px;"></span>${t('status.vulnerable')} (${vulnerableCount})`;
    if (btnClean) btnClean.innerHTML = `<span style="display: inline-block; width: 8px; height: 8px; background: #10b981; border-radius: 50%; margin-right: 6px;"></span>${t('status.clean')} (${cleanCount})`;
}

// ==============================================================================
// SILNIK WYSZUKIWANIA I RANKINGU TRAFNOŚCI (WEIGHTED RELEVANCE SEARCH ENGINE)
//
// Analiza Wymagań Biznesowych (REQ-SRCH-01):
// 1. Koniunkcja wielosłowna (Boolean AND): Użytkownicy formułują zapytania wielotokenowe
//    (np. 'react test', 'docker deploy'). Wyniki muszą zawierać KAŻDY z wpisanych tokenów
//    w dowolnym z przeszukiwanych atrybutów (name, description, tags, repo_name).
// 2. Ranking trafności (Relevance Scoring): Zamiast losowej kolejności, kafelki są sortowane
//    malejąco według wag matematycznych odzwierciedlających intencję użytkownika:
//    - Exact Match frazy w nazwie: 1000 pkt (najwyższa waga deterministyczna).
//    - Prefix Match w nazwie: 500 pkt (np. 'react' -> 'react-router').
//    - Exact Match w tagu/kategorii: 100 pkt (dopasowanie domenowe).
//    - Częściowe dopasowanie w opisie: 15 pkt (+10 pkt za wystąpienie w nagłówku opisu <50 zn.).
//    - Logarytmiczny Booster Reputacji: min(log10(stars + 1) * 5, 25) pkt (łagodna promocja
//      popularnych repozytoriów GitHub bez zakłócania trafności leksykalnej).
// ==============================================================================

function calculateSearchRelevance(s, rawQuery, tokens) {
    return window.CatalogUtils.calculateSearchRelevance(s, rawQuery, tokens);
}

// ==============================================================================
// MAPA TOŻSAMOŚCI REPOZYTORIÓW DLA ZAINSTALOWANYCH SKILLI (REQ-CAT-DEDUP-01)
//
// Określa repozytorium źródłowe, z którego każdy zainstalowany skill został pobrany.
// Umożliwia ukrywanie zduplikowanych kart tego samego skilla z innych repozytoriów.
// ==============================================================================
function getInstalledSkillOrigins() {
    return window.CatalogUtils.computeInstalledSkillOrigins({
        installedDetails,
        activeSystem,
        isClientSideProject,
        clientProjectDirHandle,
        installedClientProjectSkills,
        clientProjectSkillOrigins,
        clientGlobalDirHandle,
        installedClientGlobalSkills,
        clientGlobalSkillOrigins
    });
}

// ==============================================================================
// DEDUPLIKACJA SKILLI MIĘDZY REPOZYTORIAMI (REQ-CAT-DEDUP-02)
// Deleguje do czystego modułu frontend/js/modules/catalog_utils.js (REQ-QA-JS-01)
// ==============================================================================
function resolveDeduplicatedSkills(rawSkills, installedOrigins = {}, currentRepoFilter = 'all', repoStarsMap = {}) {
    return window.CatalogUtils.resolveDeduplicatedSkills(rawSkills, installedOrigins, currentRepoFilter, repoStarsMap);
}

if (typeof window !== 'undefined') {
    window.resolveDeduplicatedSkills = resolveDeduplicatedSkills;
}

// ==============================================================================
// ORKIESTRATOR FILTROWANIA I PROJEKCJI WIDOKU (SINGLE-PASS VIEW PROJECTION)
//
// Analiza Wydajnościowa (Performance Optimization):
// Przy bazach rzędu tysięcy skilli, osobne pętle dla agregacji statystyk kategorii,
// statusu instalacji i wyszukiwania powodowałyby zauważalne opóźnienia wątku UI.
// Funkcja realizuje jednolite przejście O(N) (Single-Pass Aggregation):
// 1. Wylicza liczniki kategorii 'found' oraz 'total' na bieżąco.
// 2. Aplikuje kaskadowe filtry: System AI -> Status instalacji -> Repozytorium -> Kategoria.
// 3. Po przefiltrowaniu aplikuje sortowanie malejące wg Relevance Score.
// ==============================================================================

function filterSkills() {
    const categoryStats = {
        "all": { found: 0, total: 0 }
    };
    
    currentFilteredSkills = [];
    const searchTokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const installedOrigins = getInstalledSkillOrigins();
    const repoStarsMap = {};
    (allRepositories || []).forEach(r => {
        if (r && r.name) repoStarsMap[r.name] = r.stars || 0;
    });

    const activeSkillsList = resolveDeduplicatedSkills(skills, installedOrigins, currentRepoFilter, repoStarsMap);

    activeSkillsList.forEach(s => {
        const uniqueKey = `${s.repo_name}:${s.path}`;

        (s.groups || []).forEach(g => {
            if (!categoryStats[g]) {
                categoryStats[g] = { found: 0, total: 0 };
            }
            categoryStats[g].total++;
        });
        categoryStats["all"].total++;
        
        const {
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
        
        // Zaawansowana weryfikacja wyszukiwania (wielosłowność, tagi, repozytoria, ranking)
        const searchResult = calculateSearchRelevance(s, searchQuery, searchTokens);
        const matchesSearch = searchResult.matches;
        s._searchScore = searchResult.score;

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

    // Sortowanie malejąco od najwyższych gwiazdek GitHuba (następnie trafność i nazwa), gdy wpisano frazę
    if (searchTokens.length > 0 && window.CatalogUtils && window.CatalogUtils.sortSearchResults) {
        currentFilteredSkills = window.CatalogUtils.sortSearchResults(currentFilteredSkills, repoStarsMap);
    }

    counterBadge.textContent = `${currentFilteredSkills.length} / ${activeSkillsList.length}`;

    document.querySelectorAll('.filter-btn').forEach(btn => {
        const filter = btn.getAttribute('data-filter');
        if (filter === 'all') {
            btn.textContent = `${t('stats.all')} (${categoryStats["all"].found} / ${categoryStats["all"].total})`;
        } else {
            const stats = categoryStats[filter] || { found: 0, total: 0 };
            btn.textContent = `${tCategory(filter)} (${stats.found} / ${stats.total})`;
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

// ==============================================================================
// DYSPOZYTOR AKCJI CYKLU ŻYCIA SKILLA (REQ-ACT-01)
//
// Analiza Przepływu Sterowania (State Machine & Transactional Lifecycle):
// 1. Rozstrzyganie Zasięgu (Scope Resolution):
//    - Jeśli aktywny jest kontekst projektowy ('projectPath'), użytkownik jest pytany
//      czy operacja dotyczy bieżącego repozytorium (.agents/.claude) czy konfiguracji globalnej (~/.gemini).
// 2. Walidacja Kolizji Multi-Repo (Conflict Guard):
//    - Przed instalacją sprawdzany jest stan kolizji. Jeśli w systemie istnieje już skill
//      o tej samej nazwie, ale z innego repozytorium, wymagane jest jawne potwierdzenie nadpisania.
// 3. Optymistyczne Aktualizacje UI i Odporność na Awarie (Rollback on Error):
//    - Przycisk akcji przechodzi w stan 'loading' z blokadą wielokrotnych kliknięć (debounce).
//    - W przypadku błędu API (HTTP 4xx/5xx) następuje wycofanie zmian, wyświetlenie okna błędu
//      oraz przywrócenie poprzedniego stanu widoku.
// 4. Telemetria Adaptacji AI (Agent CLI Availability Logging):
//    - Odpowiedź backendu (/api/install) zawiera sekcję 'adapter' informującą czy agent CLI
//      (agy / claude) był dostępny do zaadaptowania komend shell do środowiska docelowego.
// ==============================================================================

async function handleSkillAction(name, path, repo_name, btn, action, targetLocation = null) {
    const isUninstall = action === 'uninstall';
    btn.disabled = true;
    
    if (isUninstall) {
        const isGlobal = (activeSystem === 'gemini' ? installedGemini : installedClaude).has(name);
        const isProj = (activeSystem === 'gemini' ? installedGeminiProject : installedClaudeProject).has(name);
        
        let targetProjPath = null;
        if (targetLocation === 'project') {
            targetProjPath = projectPath;
        } else if (targetLocation === 'global') {
            targetProjPath = null;
        } else if (isGlobal && isProj && projectPath) {
            const choice = await showScopeChoiceDialog(
                t('dialog.uninstall_loc_title'),
                t('dialog.uninstall_loc_msg', { name }),
                t('dialog.from_project'),
                t('dialog.from_global')
            );
            if (choice === null) {
                btn.disabled = false;
                return;
            }
            if (choice === 'project') {
                targetProjPath = projectPath;
            }
        } else if (isProj && projectPath) {
            targetProjPath = projectPath;
        }

        const locationLabel = targetProjPath ? t('modal.profiles.loc_project') : t('modal.profiles.loc_global');
        const sysLabel = activeSystem === 'gemini' ? 'Gemini (agy)' : 'Claude (Claude Code)';
        const confirmMsg = t('dialog.uninstall_confirm_msg', { name, location: locationLabel, system: sysLabel });
        if (!await showCustomConfirm(t('dialog.uninstall_confirm_title'), confirmMsg)) {
            btn.disabled = false;
            return;
        }
        
        const refreshCatalogUINow = () => {
            renderStats();
            renderFilters();
            renderRepoFilters();
            updateStatusFilterCounts();
            filterSkills();
        };

        btn.textContent = t('card.uninstalling');
        if (!targetProjPath && clientGlobalDirHandle) {
            try {
                await uninstallSkillFromClientGlobal(clientGlobalDirHandle, name, activeSystem);
                delete installedDetails[`${activeSystem}_global:${name}`];
                refreshCatalogUINow();
                showToast(t('toast.skill_uninstalled', { name }), 'success');
                await init();
            } catch (err) {
                btn.className = 'action-btn error';
                btn.textContent = t('card.error');
                await showCustomAlert(t('dialog.error_title'), err.message, 'error');
                setTimeout(() => {
                    renderSkills();
                }, 3000);
            }
            return;
        }
        if (isClientSideProject && clientProjectDirHandle && (targetProjPath === projectPath || (isProj && !isGlobal))) {
            try {
                await uninstallSkillFromClientProject(clientProjectDirHandle, name, activeSystem);
                delete installedDetails[`${activeSystem}_project:${name}`];
                refreshCatalogUINow();
                showToast(t('toast.skill_uninstalled', { name }), 'success');
                await init();
            } catch (err) {
                btn.className = 'action-btn error';
                btn.textContent = t('card.error');
                await showCustomAlert(t('dialog.error_title'), err.message, 'error');
                setTimeout(() => {
                    renderSkills();
                }, 3000);
            }
            return;
        }

        try {
            let url = `/api/uninstall?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path)}&repo_name=${encodeURIComponent(repo_name)}&targets=${activeSystem}`;
            if (targetProjPath) {
                url += `&project_path=${encodeURIComponent(targetProjPath)}`;
            }
            const res = await fetch(url, { method: 'POST' });
            const data = await res.json();
            
            if (data.status === 'success') {
                const ukey = `${repo_name}:${path}`;
                if (targetProjPath) {
                    if (activeSystem === 'claude') {
                        installedClaudeProject.delete(name);
                        installedClaudeProjectKeys.delete(ukey);
                    } else {
                        installedGeminiProject.delete(name);
                        installedGeminiProjectKeys.delete(ukey);
                    }
                    delete installedDetails[`${activeSystem}_project:${name}`];
                } else {
                    if (activeSystem === 'claude') {
                        installedClaude.delete(name);
                        installedClaudeKeys.delete(ukey);
                    } else {
                        installedGemini.delete(name);
                        installedGeminiKeys.delete(ukey);
                    }
                    delete installedDetails[`${activeSystem}_global:${name}`];
                }
                refreshCatalogUINow();
                showToast(t('toast.skill_uninstalled', { name }), 'success');
                await init();
            } else {
                throw new Error(data.detail || "Error");
            }
        } catch (err) {
            btn.className = 'action-btn error';
            btn.textContent = t('card.error');
            await showCustomAlert(t('dialog.error_title'), err.message, 'error');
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
                    t('dialog.conflict_title'),
                    t('dialog.conflict_msg', { name, repo: skillStatus.conflictRepo, newRepo: repo_name }),
                    t('dialog.replace_version'),
                    t('dialog.cancel')
                );
                if (!proceed) {
                    btn.disabled = false;
                    return;
                }
            }
        }

        let targetProjPath = null;
        if (targetLocation === 'project') {
            targetProjPath = projectPath;
        } else if (targetLocation === 'global') {
            targetProjPath = null;
        } else if (projectPath) {
            const folderName = projectPath.split(/[\\/]/).pop();
            const choice = await showScopeChoiceDialog(
                t('dialog.install_loc_title'),
                t('dialog.install_loc_msg', { name, folder: folderName }),
                t('dialog.in_project'),
                t('dialog.globally')
            );
            if (choice === null) {
                btn.disabled = false;
                return;
            }
            if (choice === 'project') {
                targetProjPath = projectPath;
            }
        }

        const wasUpdate = btn.classList.contains('update-btn');
        btn.textContent = wasUpdate ? t('card.updating') : t('card.installing');
        if (!targetProjPath && clientGlobalDirHandle) {
            try {
                await installSkillToClientGlobal(clientGlobalDirHandle, name, path, repo_name, activeSystem);
                btn.className = 'action-btn success';
                btn.textContent = wasUpdate ? t('card.updated') : t('card.installed');
                const locStr = `Globalny PC (${clientGlobalDirHandle.name})`;
                showToast(t('toast.skill_installed', { name, location: locStr }), 'success');
                await init();
            } catch (err) {
                btn.className = 'action-btn error';
                btn.textContent = t('card.error');
                await showCustomAlert(t('dialog.error_title'), err.message, 'error');
                setTimeout(() => {
                    renderSkills();
                }, 3000);
            }
            return;
        }
        if (isClientSideProject && clientProjectDirHandle && targetProjPath === projectPath) {
            try {
                await installSkillToClientProject(clientProjectDirHandle, name, path, repo_name, activeSystem);
                btn.className = 'action-btn success';
                btn.textContent = wasUpdate ? t('card.updated') : t('card.installed');
                const locStr = `Mój PC (${clientProjectDirHandle.name})`;
                showToast(t('toast.skill_installed', { name, location: locStr }), 'success');
                await init();
            } catch (err) {
                btn.className = 'action-btn error';
                btn.textContent = t('card.error');
                await showCustomAlert(t('dialog.error_title'), err.message, 'error');
                setTimeout(() => {
                    renderSkills();
                }, 3000);
            }
            return;
        }

        try {
            let url = `/api/install?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path)}&repo_name=${encodeURIComponent(repo_name)}&targets=${activeSystem}`;
            if (targetProjPath) {
                url += `&project_path=${encodeURIComponent(targetProjPath)}`;
            }
            const res = await fetch(url, { method: 'POST' });
            let data = {};
            try {
                data = await res.json();
            } catch (jsonErr) {
                data = { detail: `Błąd odpowiedzi serwera (HTTP ${res.status})` };
            }
            
            if (res.ok && data.status === 'success') {
                if (data.adapter) {
                    if (data.adapter.available) {
                        console.info(`%c[AgentsSkillsManager] [Adaptacja AI] Agent CLI jest DOSTĘPNY (${data.adapter.engine}): ${data.adapter.message}`, 'color: #10b981; font-weight: bold;');
                    } else {
                        console.warn(`%c[AgentsSkillsManager] [Adaptacja AI] Agent CLI jest NIEDOSTĘPNY: ${data.adapter.message}`, 'color: #f59e0b; font-weight: bold;');
                    }
                }
                btn.className = 'action-btn success';
                btn.textContent = wasUpdate ? t('card.updated') : t('card.installed');
                
                const locStr = targetProjPath ? t('modal.profiles.loc_project') : t('modal.profiles.loc_global');
                showToast(t('toast.skill_installed', { name, location: locStr }), 'success');
                await init();
            } else {
                throw new Error(data.detail || `Błąd instalacji (HTTP ${res.status})`);
            }
        } catch (err) {
            btn.className = 'action-btn error';
            btn.textContent = t('card.error');
            let friendlyMsg = err.message || '';
            if (friendlyMsg === 'Failed to fetch' || err.name === 'TypeError') {
                const isHttps = window.location.protocol === 'https:';
                friendlyMsg = isHttps
                    ? `Błąd połączenia z serwerem (Failed to fetch). Upewnij się, że proces serwera backendowego działa i odpowiada pod adresem ${window.location.origin}.`
                    : 'Błąd połączenia z serwerem (Failed to fetch). Serwer może wymagać protokołu HTTPS (https://' + window.location.host + ') lub proces serwera nie jest uruchomiony.';
            }
            await showCustomAlert(t('dialog.error_title'), friendlyMsg, 'error');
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

async function selectSystem(sys) {
    const systemChanged = (activeSystem !== sys);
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

    if (typeof FSStore !== 'undefined' && FSStore.getGlobalHandle) {
        // Nie nadpisuj już załadowanego i przyznanego uchwytu, jeśli system się nie zmienił
        if (systemChanged || !clientGlobalDirHandle) {
            const savedHandle = await FSStore.getGlobalHandle(sys);
            if (savedHandle || systemChanged) {
                clientGlobalDirHandle = savedHandle;
            }
        }
        if (clientGlobalDirHandle) {
            try {
                let perm = await clientGlobalDirHandle.queryPermission({ mode: 'readwrite' });
                if (perm !== 'granted') {
                    perm = await clientGlobalDirHandle.queryPermission({ mode: 'read' });
                }
                if (perm === 'granted') {
                    clientGlobalHandleGranted = true;
                    await scanClientGlobalSkills(clientGlobalDirHandle);
                } else {
                    clientGlobalHandleGranted = false;
                    installedClientGlobalSkills.clear();
                    clientGlobalSkillOrigins = {};
                }
            } catch (e) {
                clientGlobalHandleGranted = false;
            }
        } else {
            clientGlobalHandleGranted = false;
            installedClientGlobalSkills.clear();
            clientGlobalSkillOrigins = {};
        }
    }
    updateProjectStatusBadge();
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
        const isDownloaded = r.is_downloaded !== false;
        const safeName = escapeHtml(r.name || '');
        const safePath = escapeHtml(r.path || '');
        const rawUrl = String(r.url || '');
        const safeHref = /^https?:\/\//i.test(rawUrl) ? escapeHtml(rawUrl) : '#';
        const safeUrlText = escapeHtml(rawUrl);
        const removeBtn = `<button data-repo="${safeName}" onclick="removeRepository(this.dataset.repo)" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #ef4444; padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; cursor: pointer;">${t('modal.repo.btn_remove')}</button>`;
        const updateBtnStyle = isDownloaded
            ? "background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.3); color: #10b981;"
            : "background: rgba(59, 130, 246, 0.15); border: 1px solid rgba(59, 130, 246, 0.3); color: #60a5fa;";
        const updateBtnText = isDownloaded ? t('modal.repo.btn_update') : (t('modal.repo.btn_download') || 'Pobierz');
        const updateBtn = `<button data-repo="${safeName}" onclick="updateRepository(this.dataset.repo, this)" style="${updateBtnStyle} padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; cursor: pointer; margin-right: 6px; font-weight: 500;">${updateBtnText}</button>`;
        
        let snykStatusHtml = '';
        if (!isDownloaded) {
            snykStatusHtml = `<span style="font-size: 0.7rem; color: #60a5fa; font-weight: 500;">${t('modal.repo.status_not_downloaded')}</span>`;
        } else if (r.snyk_status === 'scanning') {
            snykStatusHtml = `<span style="font-size: 0.7rem; color: #f59e0b; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><span style="display: inline-block; width: 6px; height: 6px; background: #f59e0b; border-radius: 50%;"></span> ${t('modal.repo.status_scanning')}</span>`;
        } else if (r.snyk_status === 'vulnerable') {
            const scanTime = r.snyk_scan_time ? ` (${r.snyk_scan_time})` : '';
            const vulnSkills = r.snyk_vulnerable_skills || 0;
            const totalFindings = r.snyk_vulnerabilities || 0;
            snykStatusHtml = `<span style="font-size: 0.7rem; color: #ef4444; font-weight: 600;" title="${t('card.sec_vulnerable.title')}">${t('modal.repo.status_vulnerable', { skills: vulnSkills, findings: totalFindings, time: scanTime })}</span>`;
        } else if (r.snyk_status === 'clean') {
            const scanTime = r.snyk_scan_time ? ` (${r.snyk_scan_time})` : '';
            snykStatusHtml = `<span style="font-size: 0.7rem; color: #10b981; font-weight: 600;">${t('modal.repo.status_clean', { time: scanTime })}</span>`;
        } else {
            snykStatusHtml = `<span style="font-size: 0.7rem; color: var(--text-muted);">${t('modal.repo.status_unknown')}</span>`;
        }

        let lastCommitHtml = '';
        if (isDownloaded && r.last_commit) {
            const rawDate = r.last_commit.date || '';
            const cDate = rawDate ? rawDate.split('T')[0] : '';
            const cMsg = r.last_commit.message ? escapeHtml(r.last_commit.message) : '';
            const cRel = r.last_commit.relative ? ` (${escapeHtml(r.last_commit.relative)})` : '';
            const fullTooltip = `Commit: ${r.last_commit.hash || '-'}\nData: ${rawDate}\nWiadomość: ${cMsg}`;
            
            lastCommitHtml = `
                <span class="repo-commit-badge" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.7rem; color: #a5b4fc; background: rgba(99, 102, 241, 0.12); border: 1px solid rgba(139, 92, 246, 0.25); border-radius: 6px; padding: 1px 6px; cursor: default;" title="${fullTooltip}">
                    <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                    <span>${t('modal.repo.last_commit')} <strong style="color: #e0e7ff;">${cDate}</strong>${cRel}</span>
                </span>
            `;
        }

        list.innerHTML += `
            <div class="repo-item" style="display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; margin-bottom: 4px; border: 1px solid var(--border-color); border-radius: 8px;" title="${t('modal.repo.local_path', { path: safePath })}">
                <div class="repo-info" style="display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; margin-right: 12px;">
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                        <h4 style="margin: 0; font-size: 0.85rem; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${safeName}</h4>
                        <span data-repo="${safeName}" onclick="renameRepositoryPrompt(this.dataset.repo)" style="cursor: pointer; font-size: 0.75rem; color: var(--text-muted); opacity: 0.6; transition: opacity 0.2s;" onmouseover="this.style.opacity=1" onmouseout="this.style.opacity=0.6" title="${t('modal.repo.rename_title')}">✏️</span>
                        ${r.stars ? `<span class="repo-stars-badge" title="${t('card.stars_tooltip', { count: r.stars.toLocaleString() })}">⭐ ${formatStars(r.stars)}</span>` : ''}
                        ${lastCommitHtml}
                    </div>
                    <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
                        <a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="repo-url-link" style="font-family: var(--font-mono); font-size: 0.7rem; color: #60a5fa; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; max-width: 345px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: color 0.2s;" onmouseover="this.style.color='#93c5fd'; this.style.textDecoration='underline';" onmouseout="this.style.color='#60a5fa'; this.style.textDecoration='none';" title="${t('modal.repo.open_gh', { url: safeUrlText })}">
                            <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                            ${safeUrlText}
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
    list.innerHTML = `<div style="color: var(--text-muted); font-size: 0.9rem; padding: 10px;">${t('state.loading')}</div>`;
    try {
        const res = await fetch('/api/repositories');
        if (!res.ok) {
            throw new Error(`Server error (HTTP ${res.status})`);
        }
        const repos = await res.json();
        allRepositories = repos;
        renderRepositoriesList(repos);
        if (Array.isArray(repos) && repos.some(r => r.snyk_status === 'scanning')) {
            startScanPolling();
        }
    } catch (err) {
        list.innerHTML = `<div style="color: #ef4444; font-size: 0.9rem; padding: 10px;">${t('dialog.error_title')}: ${err.message}</div>`;
    }
}

async function updateRepository(name, btn) {
    const originalText = btn.innerHTML;
    const targetRepo = (allRepositories || []).find(r => r.name === name);
    const wasDownloaded = targetRepo ? targetRepo.is_downloaded !== false : true;
    btn.innerHTML = wasDownloaded ? t('modal.repo.btn_updating') : (t('modal.repo.btn_downloading') || 'Pobieranie...');
    btn.disabled = true;
    try {
        const res = await fetch(`/api/repositories/update?name=${encodeURIComponent(name)}`, { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
            btn.innerHTML = wasDownloaded ? t('modal.repo.btn_updated') : (t('modal.repo.btn_downloaded') || 'Pobrane!');
            btn.style.background = 'rgba(16, 185, 129, 0.3)';
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.disabled = false;
                btn.style.background = '';
            }, 2000);
            await loadRepositories();
            await init(true);
            startScanPolling();
        } else {
            const errPrefix = (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en') ? 'Repository update error: ' : 'Błąd aktualizacji repozytorium: ';
            await showCustomAlert(t('dialog.error_title'), errPrefix + data.detail, "error");
            btn.innerHTML = t('card.error');
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.disabled = false;
            }, 2000);
        }
    } catch (err) {
        await showCustomAlert(t('dialog.error_title'), err.message, "error");
        btn.innerHTML = t('card.error');
        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }, 2000);
    }
}

async function downloadRepoFromEmptyState(name, btn) {
    await updateRepository(name, btn);
}

async function removeRepository(name) {
    if (!await showCustomConfirm(t('dialog.confirm_title'), t('modal.repo.delete_confirm', { name }))) return;
    try {
        const res = await fetch(`/api/repositories/remove?name=${encodeURIComponent(name)}`, { method: 'POST' });
        const data = await res.json();
        if (data.status === 'success') {
            const successMsg = (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en')
                ? `Successfully removed repository '${name}'.`
                : `Pomyślnie usunięto repozytorium '${name}'.`;
            await showCustomAlert(t('dialog.success_title'), successMsg, "success");
            loadRepositories();
            init(true);
        } else {
            await showCustomAlert(t('dialog.error_title'), data.detail, "error");
        }
    } catch (err) {
        await showCustomAlert(t('dialog.error_title'), err.message, "error");
    }
}

async function renameRepositoryPrompt(oldName) {
    const newName = await showCustomPrompt(t('modal.repo.rename_title'), t('modal.repo.rename_prompt', { name: oldName }), oldName);
    if (!newName || newName === oldName) return;
    
    try {
        const res = await fetch(`/api/repositories/rename?old_name=${encodeURIComponent(oldName)}&new_name=${encodeURIComponent(newName)}`, { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
            loadRepositories();
            init(true);
        } else {
            await showCustomAlert(t('dialog.error_title'), data.detail, "error");
        }
    } catch (err) {
        await showCustomAlert(t('dialog.error_title'), err.message, "error");
    }
}

document.getElementById('add-repo-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const urlInput = document.getElementById('repo-url');
    const nameInput = document.getElementById('repo-name');
    const btn = document.getElementById('add-repo-btn');
    
    const originalText = btn.innerHTML;
    btn.innerHTML = (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en')
        ? 'Cloning repository... (may take a moment)'
        : 'Klonowanie repozytorium... (może to zająć chwilę)';
    btn.disabled = true;
    
    try {
        const res = await fetch(`/api/repositories/add?url=${encodeURIComponent(urlInput.value)}&name=${encodeURIComponent(nameInput.value)}`, { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
            urlInput.value = '';
            nameInput.value = '';
            const addedMsg = (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en')
                ? 'Repository successfully cloned and added. Background Snyk security scan initiated.'
                : 'Pomyślnie sklonowano i dodano repozytorium. Skanowanie bezpieczeństwa Snyk zostało uruchomione w tle.';
            await showCustomAlert(t('dialog.success_title'), addedMsg, "success");
            loadRepositories();
            init(true);
            startScanPolling();
        } else {
            await showCustomAlert(t('dialog.error_title'), data.detail, "error");
        }
    } catch (err) {
        await showCustomAlert(t('dialog.error_title'), err.message, "error");
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
});

async function updateAllRepositories(btn) {
    const originalText = btn.innerHTML;
    btn.disabled = true;
    const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';
    btn.innerHTML = '🔄 ' + (isEn ? 'Fetching list...' : 'Pobieranie listy...');

    try {
        const reposRes = await fetch('/api/repositories');
        const repos = await reposRes.json();

        if (!Array.isArray(repos) || repos.length === 0) {
            btn.innerHTML = isEn ? 'No repositories!' : 'Brak repozytoriów!';
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.disabled = false;
            }, 2000);
            return;
        }

        let updatedCount = 0;
        showBatchProgress(isEn ? 'Updating repositories...' : 'Aktualizacja repozytoriów...', 0, repos.length);

        for (let i = 0; i < repos.length; i++) {
            const r = repos[i];
            btn.innerHTML = '🔄 ' + (isEn ? `Updating (${i + 1}/${repos.length})...` : `Aktualizowanie (${i + 1}/${repos.length})...`);
            updateBatchProgress(i + 1, repos.length, (isEn ? `Updating: ${r.name}...` : `Aktualizacja: ${r.name}...`));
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
        btn.innerHTML = `✅ ${(isEn ? 'Updated' : 'Zaktualizowano')} (${updatedCount}/${repos.length})!`;
        btn.style.background = 'rgba(16, 185, 129, 0.3)';
        
        await loadRepositories();
        await init(true);
        startScanPolling();

        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.disabled = false;
            btn.style.background = '';
        }, 2500);
    } catch (err) {
        hideBatchProgress();
        btn.innerHTML = t('card.error');
        await showCustomAlert(t('dialog.error_title'), (isEn ? 'Error updating repositories: ' : 'Błąd podczas aktualizowania repozytoriów: ') + err.message, "error");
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
        countSpan.textContent = t('batch.selected_count', { count: checked.length });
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

// ==============================================================================
// ORKIESTRACJA OPERACJI WSADOWYCH / BATCH PROCESSING (REQ-BATCH-01)
//
// Analiza Wymagań Wydajnościowych i Spójności (Batch Execution Rationale):
// 1. Sekwencyjne vs Równoległe I/O na Systemie Plików:
//    Operacje usuwania wielu katalogów i edycji plików konfiguracyjnych w środowisku
//    lokalnym OS (zwłaszcza na Windows NTFS) poddane masowemu współbieżnemu wywołaniu
//    (Promise.all) prowadziły do blokad deskryptorów plików (PermissionError: WinError 32).
//    Zastosowano pętlę sekwencyjną gwarantującą determinizm operacji dyskowych.
// 2. Telemetria Postępu (Floating Progress Overlay):
//    Podczas przetwarzania serii n-elementów użytkownik otrzymuje ciągłą informację zwrotną
//    o bieżącym elemencie ('Usuwanie: x/n') oraz procentowym pasku postępu.
// 3. Odporność na Błędy Częściowe (Partial Failures Handling):
//    Awaria pojedynczego usunięcia nie przerywa całej kolejki wsadowej. Błędy są logowane,
//    a udane operacje natychmiast aktualizują zbiory stanu 'installedGemini' / 'installedClaude'.
// ==============================================================================

function hideBatchProgress() {
    const el = document.getElementById('floating-batch-progress');
    if (el) el.classList.remove('active');
}

async function handleBatchUninstall() {
    const checked = document.querySelectorAll('.skill-batch-checkbox:checked');
    if (checked.length === 0) return;
    
    const names = Array.from(checked).map(cb => cb.getAttribute('data-name'));
    const sysLabel = activeSystem === 'gemini' ? 'Gemini (agy)' : 'Claude (Claude Code)';
    const confirmMsg = t('dialog.batch_uninstall_msg', { count: names.length, system: sysLabel });
    if (!await showCustomConfirm(t('dialog.batch_uninstall_title'), confirmMsg, t('dialog.batch_uninstall_ok'), t('dialog.cancel'))) return;
    
    const uninstallBtn = document.getElementById('batch-uninstall-btn');
    const originalText = uninstallBtn.textContent;
    uninstallBtn.disabled = true;
    uninstallBtn.textContent = t('card.uninstalling');
    
    let successCount = 0;
    showBatchProgress(t('toast.batch_progress'), 0, names.length);
    
    try {
        for (let i = 0; i < names.length; i++) {
            const name = names[i];
            const removingPrefix = (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en') ? 'Removing: ' : 'Usuwanie: ';
            updateBatchProgress(i + 1, names.length, `${removingPrefix}${name}...`);
            
            const cardId = `skill-card-${name.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
            const card = document.getElementById(cardId);
            if (card) {
                const cardBtn = card.querySelector('.uninstall-btn');
                if (cardBtn) {
                    cardBtn.disabled = true;
                    cardBtn.textContent = t('card.uninstalling');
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
        await showCustomAlert(t('dialog.success_title'), t('toast.batch_done', { count: successCount }), "success");
    } catch (error) {
        hideBatchProgress();
        console.error("Batch uninstall error:", error);
        const errMsg = (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en')
            ? 'An error occurred while uninstalling selected skills.'
            : 'Wystąpił błąd podczas odinstalowywania wybranych umiejętności.';
        await showCustomAlert(t('dialog.error_title'), errMsg, "error");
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
                await showCustomAlert(t('dialog.info_title'), t('dialog.project_set', { path: projectPath }), "success");
            } else {
                projectPath = '';
                localStorage.removeItem('catalog_projectPath');
                const errMsg = (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en')
                    ? `Selected folder is invalid: ${data.reason}`
                    : `Wskazany folder jest niepoprawny: ${data.reason}`;
                await showCustomAlert(t('dialog.error_title'), errMsg, "error");
            }
        } catch (err) {
            projectPath = '';
            localStorage.removeItem('catalog_projectPath');
            await showCustomAlert(t('dialog.error_title'), err.message, "error");
        }
        init();
    });
}

// ==============================================================================
// EDYTOR PROCEDUR SKILL.MD I ZARZĄDZANIE STANEM NIESPÓJNOŚCI (REQ-EDIT-01)
//
// Kontekst Architektoniczny (In-App IDE & Conflict Prevention):
// 1. Edycja deklaracji skilli w locie: Pozwala inżynierom na natychmiastowe dostosowanie
//    instrukcji systemowych, parametrów narzędzi i triggerów aktywacji bez opuszczania UI.
// 2. Śledzenie brudnego stanu (Dirty State Tracking): Flaga 'isSkillEditorDirty'
//    monitoruje modyfikacje w polu tekstowym. Próba zamknięcia modala bez zapisu
//    uruchamia monit ostrzegawczy zapobiegający utracie pracy użytkownika.
// 3. Skrót klawiszowy Ctrl+S / Cmd+S: Przechwytywany na poziomie elementu textarea,
//    umożliwia szybki zapis asynchroniczny z natychmiastową walidacją po stronie backendu.
// ==============================================================================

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
            starsBadgeEl.title = t('card.stars_tooltip', { count: skillStars.toLocaleString() });
        } else {
            starsBadgeEl.style.display = 'none';
        }
    }

    if (sysIndicatorsEl) {
        const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';
        const yesStr = isEn ? 'Yes' : 'Tak';
        const noStr = isEn ? 'No' : 'Nie';
        const uniqueKey = `${skillRepo}:${skillPath || skillObj.path || ''}`;
        const isGlobalGemini = installedGeminiKeys.has(uniqueKey) || installedGemini.has(skillName);
        const isProjGemini = installedGeminiProjectKeys.has(uniqueKey) || installedGeminiProject.has(skillName);
        const isGlobalClaude = installedClaudeKeys.has(uniqueKey) || installedClaude.has(skillName);
        const isProjClaude = installedClaudeProjectKeys.has(uniqueKey) || installedClaudeProject.has(skillName);

        const geminiTitle = isEn
            ? `AGY - Global: ${isGlobalGemini ? yesStr : noStr}${projectPath ? ', In project: ' + (isProjGemini ? yesStr : noStr) : ''}`
            : `AGY - Globalnie: ${isGlobalGemini ? yesStr : noStr}${projectPath ? ', W projekcie: ' + (isProjGemini ? yesStr : noStr) : ''}`;
        const claudeTitle = isEn
            ? `Claude - Global: ${isGlobalClaude ? yesStr : noStr}${projectPath ? ', In project: ' + (isProjClaude ? yesStr : noStr) : ''}`
            : `Claude - Globalnie: ${isGlobalClaude ? yesStr : noStr}${projectPath ? ', W projekcie: ' + (isProjClaude ? yesStr : noStr) : ''}`;

        sysIndicatorsEl.innerHTML = `
            <span class="sys-indicator-badge" title="${geminiTitle}">
                AGY G${isGlobalGemini ? '🟢' : '⚪'}${projectPath ? ' P' + (isProjGemini ? '🟢' : '⚪') : ''}
            </span>
            <span class="sys-indicator-badge" title="${claudeTitle}">
                CLAUDE G${isGlobalClaude ? '🟢' : '⚪'}${projectPath ? ' P' + (isProjClaude ? '🟢' : '⚪') : ''}
            </span>
        `;
    }

    pathEl.textContent = t('modal.editor.path', { path: '...' });
    textarea.value = t('state.loading');
    textarea.disabled = true;
    saveBtn.disabled = true;
    charCount.textContent = t('modal.editor.chars', { count: 0 });
    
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
            pathEl.textContent = t('modal.editor.path', { path: data.path || 'SKILL.md' });
            pathEl.setAttribute('data-raw-path', data.path || 'SKILL.md');
            charCount.textContent = t('modal.editor.chars', { count: textarea.value.length });
            textarea.disabled = false;
            saveBtn.disabled = false;
            textarea.oninput = () => {
                isSkillEditorDirty = true;
                charCount.textContent = t('modal.editor.chars', { count: textarea.value.length });
            };
            textarea.focus();
            textarea.scrollTop = 0;
            textarea.setSelectionRange(0, 0);
        } else {
            await showCustomAlert(t('dialog.error_title'), data.detail, "error");
            closeSkillEditorModal(true);
        }
    } catch (e) {
        await showCustomAlert(t('dialog.error_title'), e.message, "error");
        closeSkillEditorModal(true);
    }
}

async function closeSkillEditorModal(force = false) {
    if (force !== true && isSkillEditorDirty) {
        const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';
        const confirmed = await showCustomConfirm(
            isEn ? 'Unsaved changes' : 'Niezapisane zmiany',
            isEn ? 'You have modified the skill content. Are you sure you want to close without saving?' : 'Wprowadzono modyfikacje w treści skilla. Czy na pewno chcesz zamknąć bez zapisywania?',
            isEn ? 'Close without saving' : 'Zamknij bez zapisu',
            isEn ? 'Back to editing' : 'Wróć do edycji'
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
    
    saveBtn.innerHTML = t('modal.editor.saving');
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
            saveBtn.innerHTML = t('modal.editor.saved');
            saveBtn.style.background = '#10b981';
            setTimeout(() => {
                saveBtn.innerHTML = originalText;
                saveBtn.style.background = '';
                saveBtn.disabled = false;
                textarea.disabled = false;
            }, 1500);
            await showCustomAlert(t('dialog.success_title'), t('toast.skill_saved', { name: currentEditingSkillData.name }), "success");
        } else {
            await showCustomAlert(t('dialog.error_title'), data.detail, "error");
            saveBtn.innerHTML = originalText;
            saveBtn.disabled = false;
            textarea.disabled = false;
        }
    } catch (e) {
        await showCustomAlert(t('dialog.error_title'), e.message, "error");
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
            charCount.textContent = t('modal.editor.chars', { count: editorTextarea.value.length });
        }
    });
    
    editorTextarea.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
            e.preventDefault();
            saveSkillContent();
        }
    });
}

// ==============================================================================
// WEWNĘTRZNY EKSPLORATOR STRUKTURY PLIKÓW I FOLDERÓW (REQ-FS-PICKER-01)
//
// Uzasadnienie Architektoniczne (Headless OS & Web-native File Navigation):
// 1. Eliminacja zależności od natywnego GUI systemu operacyjnego:
//    W środowiskach headless, kontenerach Docker, maszynach wirtualnych Linux lub
//    dostępnie przez przeglądarkę z poziomu sieci lokalnej, wywołanie natywnego okna
//    systemowego (np. tkinter.filedialog / Win32 Shell API) kończy się błędem braku DISPLAY
//    lub zawieszeniem procesu.
// 2. Architektura eksploratora webowego:
//    - Komunikacja z dedykowanym endpointem REST '/api/fs/browse'.
//    - Dynamiczne pobieranie listy dysków logicznych (Windows C:\, D:\ vs Linux /),
//      nawigacji okruszkowej (breadcrumbs) oraz skrótów do katalogów deweloperskich.
// 3. Zabezpieczenia Path Traversal:
//    Backend waliduje każdą przekazywaną ścieżkę, uniemożliwiając eskalację poza
//    dozwolone partycje i chroniąc pliki systemowe.
// ==============================================================================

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
    openGlobalOnboardingModal('choose');
}

async function loadFolderPickerPath(targetPath) {
    const listEl = document.getElementById('folder-picker-list');
    const pathInput = document.getElementById('folder-picker-path-input');
    const filterInput = document.getElementById('folder-picker-filter-input');
    const upBtn = document.getElementById('folder-picker-up-btn');
    const previewEl = document.getElementById('folder-picker-selected-path');
    
    if (filterInput) filterInput.value = '';
    if (listEl) {
        listEl.innerHTML = `<div style="color: var(--text-muted); font-size: 0.85rem; padding: 20px; grid-column: 1 / -1; text-align: center;">${t('modal.picker.loading')}</div>`;
    }
    
    try {
        const query = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
        const res = await fetch(`/api/fs/browse${query}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        
        folderPickerCurrentState = data;
        folderPickerSelectedPath = data.current_path || '';
        
        if (pathInput) pathInput.value = data.current_path || '';
        if (previewEl) previewEl.textContent = data.current_path || t('modal.picker.no_selection');
        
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
            listEl.innerHTML = `<div style="color: #ef4444; font-size: 0.85rem; padding: 20px; grid-column: 1 / -1; text-align: center;">${t('dialog.error_title')}: ${e.message}</div>`;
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
        listEl.innerHTML = `<div style="color: var(--text-muted); font-size: 0.85rem; padding: 20px; grid-column: 1 / -1; text-align: center;">${t('modal.picker.no_subdirs')}</div>`;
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
        const warnMsg = (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en')
            ? 'Please select a folder from the list or navigate to the target directory.'
            : 'Wybierz folder z listy lub przejdź do docelowego katalogu.';
        await showCustomAlert(t('modal.picker.title'), warnMsg, "warning");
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
        await showCustomAlert(t('dialog.info_title'), t('dialog.project_set', { path: projectPath }), "success");
        init();
    } else {
        const errPath = valData.reason || (typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en' ? 'Invalid path' : 'Niepoprawna ścieżka');
        await showCustomAlert(t('dialog.error_title'), errPath, "error");
    }
}

async function clearProjectPath() {
    projectPath = '';
    isClientSideProject = false;
    clientProjectDirHandle = null;
    installedClientProjectSkills.clear();
    const input = document.getElementById('project-path-input');
    if (input) input.value = '';
    localStorage.removeItem('catalog_projectPath');
    localStorage.removeItem('catalog_isClientProject');
    try {
        await clearSavedDirHandle();
    } catch (e) {
        console.warn("Błąd czyszczenia zapisanego folderu w IndexedDB:", e);
    }
    await showCustomAlert(t('dialog.info_title'), t('dialog.project_cleared'), "info");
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
        const profModal = document.getElementById('profiles-modal');
        const craftModal = document.getElementById('skill-crafter-modal');
        const guardModal = document.getElementById('guardrails-modal');
        const scopeModal = document.getElementById('global-folder-onboarding-modal');

        if (scopeModal && scopeModal.classList.contains('active')) {
            closeGlobalOnboardingModal(false);
        } else if (profModal && profModal.classList.contains('active')) {
            closeProfilesModal();
        } else if (craftModal && craftModal.classList.contains('active')) {
            closeSkillCrafterModal();
        } else if (guardModal && guardModal.classList.contains('active')) {
            closeGuardrailsModal();
        } else if (folderModal && folderModal.classList.contains('active')) {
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

// ==============================================================================
// MODUŁ PROFILI I ZESTAWÓW NARZĘDZIOWYCH (REQ-PROF-01 - STACK AS CODE)
//
// Kontekst Biznesowy i Architektoniczny:
// 1. Standaryzacja Środowiska Pracy Zespołów Deweloperskich:
//    Deweloperzy w różnych domenach (Frontend, Python/AI, DevOps) wymagają spójnych
//    zestawów skilli agentów AI. Profile pozwalają na zdefiniowanie kompletnego
//    stosopisu (Stack as Code) i wdrożenie go jednym kliknięciem.
// 2. Profile Wbudowane (Built-in) vs Niestandardowe (Custom):
//    - Wbudowane: predefiniowane, zoptymalizowane zestawy wzorcowe (Fullstack, Python AI, DevOps).
//    - Niestandardowe: snapshoty bieżącej konfiguracji użytkownika zapisywane w 'profiles.json'.
// 3. Masowa Instalacja Transakcyjna (/api/profiles/install):
//    Instalacja profilu wyzwala batchową instalację wszystkich powiązanych skilli
//    do wybranego zasięgu (Global vs Project) z zachowaniem reguł adaptacji AI.
// ==============================================================================

async function openProfilesModal() {
    const modal = document.getElementById('profiles-modal');
    if (!modal) return;
    modal.classList.add('active');
    updateBodyScrollLock();
    await loadAndRenderProfiles();
}

function closeProfilesModal() {
    const modal = document.getElementById('profiles-modal');
    if (!modal) return;
    modal.classList.remove('active');
    updateBodyScrollLock();
}

function handleProfilesModalBackdrop(e) {
    if (e.target.id === 'profiles-modal') {
        closeProfilesModal();
    }
}

async function loadAndRenderProfiles() {
    const list = document.getElementById('profiles-list');
    if (!list) return;
    list.innerHTML = `<div style="color: var(--text-muted); padding: 20px;">${t('modal.profiles.loading')}</div>`;

    try {
        const res = await fetch('/api/profiles');
        const profiles = await res.json();
        list.innerHTML = '';

        if (!profiles || profiles.length === 0) {
            list.innerHTML = `<div style="color: var(--text-muted); padding: 20px;">${t('modal.profiles.empty')}</div>`;
            return;
        }

        profiles.forEach(p => {
            const card = document.createElement('div');
            card.className = 'profile-card';

            const chips = (p.skills || []).map(sk => `<span class="profile-skill-chip">${escapeHtml(sk)}</span>`).join('');
            const deleteBtn = p.is_builtin ? '' : `<button class="profile-delete-btn" onclick="deleteCustomProfile('${p.id}')">${t('modal.profiles.delete_btn')}</button>`;
            const locationLabel = projectPath ? t('modal.profiles.loc_project') : t('modal.profiles.loc_global');

            card.innerHTML = `
                <div class="profile-header">
                    <div>
                        <div class="profile-title">${escapeHtml(p.name)}</div>
                        <div class="profile-desc">${escapeHtml(p.description)}</div>
                    </div>
                </div>
                <div class="profile-skills-chips">
                    ${chips}
                </div>
                <div class="profile-actions">
                    <button class="profile-install-btn" onclick="installProfile('${p.id}')">
                        ${t('modal.profiles.install_btn', { location: locationLabel })}
                    </button>
                    ${deleteBtn}
                </div>
            `;
            list.appendChild(card);
        });
    } catch (err) {
        list.innerHTML = `<div style="color: #ef4444; padding: 20px;">${t('dialog.error_title')}: ${escapeHtml(err.message)}</div>`;
    }
}

async function installProfile(profileId) {
    showToast(t('toast.profile_saving'), 'info');
    try {
        const res = await fetch('/api/profiles/install', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                profile_id: profileId,
                targets: activeSystem === 'gemini' ? 'gemini' : 'claude',
                project_path: projectPath || null
            })
        });
        const result = await res.json();
        if (result.status === 'success') {
            if (result.adapter) {
                if (result.adapter.available) {
                    console.info(`%c[AgentsSkillsManager] [Adaptacja AI - Profile] Agent CLI jest DOSTĘPNY (${result.adapter.engine}): ${result.adapter.message}`, 'color: #10b981; font-weight: bold;');
                } else {
                    console.warn(`%c[AgentsSkillsManager] [Adaptacja AI - Profile] Agent CLI jest NIEDOSTĘPNY: ${result.adapter.message}`, 'color: #f59e0b; font-weight: bold;');
                }
            }
            const cnt = (result.installed || []).length;
            showToast(t('toast.profile_installed', { count: cnt }), 'success');
            await init();
            closeProfilesModal();
        } else {
            showToast(`${t('dialog.error_title')}: ${result.detail || 'Error'}`, 'error');
        }
    } catch (err) {
        showToast(`${t('dialog.error_title')}: ${err.message}`, 'error');
    }
}

async function deleteCustomProfile(profileId) {
    if (!await showCustomConfirm(t('dialog.confirm_title'), t('modal.profiles.delete_confirm'))) return;
    try {
        const res = await fetch(`/api/profiles/${profileId}`, { method: 'DELETE' });
        if (res.ok) {
            showToast(t('toast.profile_deleted'), 'info');
            await loadAndRenderProfiles();
        } else {
            showToast(t('dialog.error_title'), 'error');
        }
    } catch (err) {
        showToast(`${t('dialog.error_title')}: ${err.message}`, 'error');
    }
}

async function saveCurrentSkillsAsProfile() {
    const nameInput = document.getElementById('new-profile-name');
    const descInput = document.getElementById('new-profile-desc');
    const name = nameInput ? nameInput.value.trim() : '';
    const desc = descInput ? descInput.value.trim() : '';
    const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';

    if (!name) {
        await showCustomAlert(t('dialog.warning_title'), isEn ? 'Please provide a name for the new profile.' : 'Podaj nazwę dla nowego profilu.', 'warning');
        return;
    }

    const currentInstalled = Array.from(activeSystem === 'gemini' ? installedGemini : installedClaude);
    if (currentInstalled.length === 0) {
        await showCustomAlert(t('dialog.warning_title'), isEn ? 'No installed skills to save in profile.' : 'Brak zainstalowanych skilli do zapisania w profilu.', 'warning');
        return;
    }

    try {
        const res = await fetch('/api/profiles', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: name,
                description: desc || (isEn ? 'Custom user tool profile' : 'Własny profil narzędzi użytkownika'),
                skills: currentInstalled
            })
        });
        if (res.ok) {
            showToast(t('toast.profile_saved', { name: name, count: currentInstalled.length }), 'success');
            if (nameInput) nameInput.value = '';
            if (descInput) descInput.value = '';
            await loadAndRenderProfiles();
        } else {
            showToast(t('dialog.error_title'), 'error');
        }
    } catch (err) {
        showToast(`${t('dialog.error_title')}: ${err.message}`, 'error');
    }
}

// ==============================================================================
// KREATOR AUTORSKICH SKILLI / SKILL CRAFTER (REQ-CRAFT-01)
//
// Uzasadnienie Architektoniczne (Standardized Agent Skills Specification):
// 1. Zgodność ze Standardem: Generowany skill tworzy kompletną strukturę katalogu
//    z plikiem 'SKILL.md', poprawnym nagłówkiem frontmatter YAML ('name', 'description')
//    oraz wyekstrahowanymi słowami kluczowymi triggerującymi aktywację agenta.
// 2. Obsługa Kontekstu Projektowego: Skill może zostać utworzony lokalnie w aktywnym projekcie
//    ('.agents/skills/<name>' / '.claude/skills/<name>') lub globalnie w profilu użytkownika OS.
// ==============================================================================

function openSkillCrafterModal() {
    const modal = document.getElementById('skill-crafter-modal');
    if (!modal) return;
    const hint = document.getElementById('crafter-context-hint');
    if (hint) {
        hint.textContent = projectPath 
            ? t('modal.crafter.context_project', { path: projectPath })
            : t('modal.crafter.context_global');
    }
    modal.classList.add('active');
    updateBodyScrollLock();
}

function closeSkillCrafterModal() {
    const modal = document.getElementById('skill-crafter-modal');
    if (!modal) return;
    modal.classList.remove('active');
    updateBodyScrollLock();
}

function handleSkillCrafterModalBackdrop(e) {
    if (e.target.id === 'skill-crafter-modal') {
        closeSkillCrafterModal();
    }
}

async function submitCustomSkill() {
    const name = (document.getElementById('crafter-skill-name')?.value || '').trim();
    const desc = (document.getElementById('crafter-skill-desc')?.value || '').trim();
    const cat = document.getElementById('crafter-skill-category')?.value || 'Programowanie';
    const triggers = (document.getElementById('crafter-skill-triggers')?.value || '').trim();
    const instructions = (document.getElementById('crafter-skill-instructions')?.value || '').trim();
    const isEn = typeof getCurrentLanguage === 'function' && getCurrentLanguage() === 'en';

    if (!name) {
        await showCustomAlert(t('dialog.warning_title'), isEn ? 'Please provide a unique skill identifier.' : 'Podaj unikalną nazwę skilla.', 'warning');
        return;
    }
    if (!desc) {
        await showCustomAlert(t('dialog.warning_title'), isEn ? 'Please provide a short description.' : 'Podaj krótki opis skilla.', 'warning');
        return;
    }
    if (!instructions) {
        await showCustomAlert(t('dialog.warning_title'), isEn ? 'Please enter instructions or Markdown procedures.' : 'Wpisz instrukcje lub procedury Markdown dla skilla.', 'warning');
        return;
    }

    try {
        const res = await fetch('/api/skills/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: name,
                description: desc,
                category: cat,
                triggers: triggers,
                instructions: instructions,
                targets: activeSystem === 'gemini' ? 'gemini' : 'claude',
                project_path: projectPath || null
            })
        });
        const data = await res.json();
        if (res.ok && data.status === 'success') {
            showToast(t('toast.skill_created', { name }), 'success');
            closeSkillCrafterModal();
            // Wyczyść formularz
            document.getElementById('crafter-skill-name').value = '';
            document.getElementById('crafter-skill-desc').value = '';
            document.getElementById('crafter-skill-triggers').value = '';
            document.getElementById('crafter-skill-instructions').value = '';
            await init();
        } else {
            showToast(`${t('dialog.error_title')}: ${data.detail || 'Error'}`, 'error');
        }
    } catch (err) {
        showToast(`${t('dialog.error_title')}: ${err.message}`, 'error');
    }
}

// ==============================================================================
// STRAŻNIK REGUŁ I BEZPIECZEŃSTWA / GUARDRAILS (REQ-GUARD-01)
//
// Kontekst Polityki Bezpieczeństwa (Policy Enforcement Point - PEP):
// 1. Ochrona Repozytorium przed Niekontrolowanymi Zmianami Agenta:
//    Autonomiczne agenty AI (np. claude, agy) posiadające uprawnienia wykonawcze
//    mogą przypadkowo wypchnąć commity, usunąć pliki lub ujawnić klucze API.
// 2. Dynamiczne Wstrzykiwanie Reguł (Rule Injection):
//    Włączenie guardraila w UI modyfikuje plik reguł agenta (GEMINI.md / CLAUDE.md),
//    wprowadzając twarde zakazy (np. zakaz git commit/push bez zgody użytkownika).
// ==============================================================================

async function openGuardrailsModal() {
    const modal = document.getElementById('guardrails-modal');
    if (!modal) return;
    const ctxName = document.getElementById('guardrails-context-name');
    if (ctxName) {
        ctxName.textContent = projectPath 
            ? t('modal.guard.context_project', { path: projectPath })
            : t('modal.guard.context_global');
    }
    modal.classList.add('active');
    updateBodyScrollLock();
    await loadAndRenderGuardrails();
}

function closeGuardrailsModal() {
    const modal = document.getElementById('guardrails-modal');
    if (!modal) return;
    modal.classList.remove('active');
    updateBodyScrollLock();
}

function handleGuardrailsModalBackdrop(e) {
    if (e.target.id === 'guardrails-modal') {
        closeGuardrailsModal();
    }
}

async function loadAndRenderGuardrails() {
    const list = document.getElementById('guardrails-list');
    if (!list) return;
    list.innerHTML = `<div style="color: var(--text-muted); padding: 10px;">${t('modal.guard.loading')}</div>`;

    try {
        const url = projectPath 
            ? `/api/guardrails?project_path=${encodeURIComponent(projectPath)}`
            : '/api/guardrails';
        const res = await fetch(url);
        const rules = await res.json();
        list.innerHTML = '';

        rules.forEach(r => {
            const item = document.createElement('div');
            item.className = 'guardrail-card';
            item.innerHTML = `
                <div class="guardrail-info">
                    <span class="guardrail-icon">${r.icon || '🛡️'}</span>
                    <div>
                        <div class="guardrail-title">${escapeHtml(r.title)}</div>
                        <div class="guardrail-desc">${escapeHtml(r.description)}</div>
                    </div>
                </div>
                <label class="guardrail-switch" title="${t('modal.guard.switch_title')}">
                    <input type="checkbox" ${r.is_active ? 'checked' : ''} onchange="toggleGuardrailRule('${r.id}', this.checked)">
                    <span class="guardrail-slider"></span>
                </label>
            `;
            list.appendChild(item);
        });
    } catch (err) {
        list.innerHTML = `<div style="color: #ef4444; padding: 10px;">${t('dialog.error_title')}: ${escapeHtml(err.message)}</div>`;
    }
}

async function toggleGuardrailRule(ruleId, enable) {
    try {
        const res = await fetch('/api/guardrails/toggle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                rule_id: ruleId,
                enable: enable,
                project_path: projectPath || null
            })
        });
        const data = await res.json();
        if (data.status === 'success') {
            showToast(enable ? t('toast.rule_enabled', { rule: ruleId }) : t('toast.rule_disabled', { rule: ruleId }), 'info');
        } else {
            showToast(`${t('dialog.error_title')}: ${data.detail || ''}`, 'error');
            await loadAndRenderGuardrails();
        }
    } catch (err) {
        showToast(`${t('dialog.error_title')}: ${err.message}`, 'error');
        await loadAndRenderGuardrails();
    }
}

// Start
init();
