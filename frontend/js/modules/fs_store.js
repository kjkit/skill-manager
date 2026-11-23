/**
 * frontend/js/modules/fs_store.js
 * Web File System Access API and IndexedDB persistence store for client-side project handling.
 */

(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.FSStore = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {

    const FS_DB_NAME = 'AgentsSkillsManagerDB';
    const FS_STORE_NAME = 'dirHandles';

    function openFSDatabase() {
        return new Promise((resolve, reject) => {
            if (typeof indexedDB === 'undefined') {
                return resolve(null);
            }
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

    function _awaitTransaction(tx) {
        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
        });
    }

    async function saveDirHandle(handle) {
        try {
            const db = await openFSDatabase();
            if (!db) return;
            const tx = db.transaction(FS_STORE_NAME, 'readwrite');
            tx.objectStore(FS_STORE_NAME).put(handle, 'savedDirHandle');
            await _awaitTransaction(tx);
        } catch (e) {
            console.warn("Nie udało się zapisać uchwytu katalogu w IndexedDB:", e);
        }
    }

    async function getSavedDirHandle() {
        try {
            const db = await openFSDatabase();
            if (!db) return null;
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
            if (!db) return;
            const tx = db.transaction(FS_STORE_NAME, 'readwrite');
            tx.objectStore(FS_STORE_NAME).delete('savedDirHandle');
            await _awaitTransaction(tx);
        } catch (e) {}
    }

    function _getGlobalKey(system) {
        return (system === 'claude') ? 'globalClaudeHandle' : 'globalAgyHandle';
    }

    async function saveGlobalHandle(system, handle) {
        try {
            const db = await openFSDatabase();
            if (!db) return;
            const key = _getGlobalKey(system);
            const tx = db.transaction(FS_STORE_NAME, 'readwrite');
            tx.objectStore(FS_STORE_NAME).put(handle, key);
            await _awaitTransaction(tx);
        } catch (e) {
            console.warn("Nie udało się zapisać globalnego uchwytu w IndexedDB:", e);
        }
    }

    async function getGlobalHandle(system) {
        try {
            const db = await openFSDatabase();
            if (!db) return null;
            const key = _getGlobalKey(system);
            const tx = db.transaction(FS_STORE_NAME, 'readonly');
            const req = tx.objectStore(FS_STORE_NAME).get(key);
            return new Promise((resolve) => {
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => resolve(null);
            });
        } catch (e) {
            return null;
        }
    }

    async function clearGlobalHandle(system) {
        try {
            const db = await openFSDatabase();
            if (!db) return;
            const key = _getGlobalKey(system);
            const tx = db.transaction(FS_STORE_NAME, 'readwrite');
            tx.objectStore(FS_STORE_NAME).delete(key);
            await _awaitTransaction(tx);
        } catch (e) {}
    }

    function _parseYamlFrontmatter(content) {
        if (!content || !content.startsWith('---')) return {};
        const endIdx = content.indexOf('---', 3);
        if (endIdx === -1) return {};
        const block = content.substring(3, endIdx);
        const result = {};
        for (const line of block.split('\n')) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const colonIdx = trimmed.indexOf(':');
            if (colonIdx !== -1) {
                const key = trimmed.substring(0, colonIdx).trim();
                const val = trimmed.substring(colonIdx + 1).trim().replace(/^['"]|['"]$/g, '');
                if (key) result[key] = val;
            }
        }
        return result;
    }

    async function scanSkillsFromDirectoryHandle(dirHandle) {
        const skills = [];
        if (!dirHandle || !dirHandle.values) return skills;

        try {
            for await (const entry of dirHandle.values()) {
                if (entry.kind !== 'directory') continue;

                let name = entry.name;
                let description = '';
                let repo_name = '';
                let version = '1.0.0';
                let unique_key = '';

                // Sprawdź czy istnieje .skill-identity.json
                try {
                    const identityHandle = await entry.getFileHandle('.skill-identity.json');
                    const file = await identityHandle.getFile();
                    const text = await file.text();
                    const identity = JSON.parse(text);
                    if (identity.name) name = identity.name;
                    if (identity.repo_name) repo_name = identity.repo_name;
                    if (identity.version) version = identity.version;
                    if (identity.unique_key) unique_key = identity.unique_key;
                } catch (e) {
                    // Brak .skill-identity.json - dopuszczalne
                }

                // Sprawdź czy istnieje SKILL.md
                try {
                    const skillMdHandle = await entry.getFileHandle('SKILL.md');
                    const file = await skillMdHandle.getFile();
                    const text = await file.text();
                    const fm = _parseYamlFrontmatter(text);
                    if (fm.name && (!name || name === entry.name)) name = fm.name;
                    if (fm.description) description = fm.description;
                } catch (e) {
                    // Brak SKILL.md - dopuszczalne
                }

                if (!unique_key) {
                    unique_key = repo_name ? `${repo_name}:${entry.name}` : name;
                }

                skills.push({
                    name,
                    description,
                    repo_name,
                    version,
                    unique_key,
                    path: entry.name,
                    is_global: true
                });
            }
        } catch (e) {
            console.warn("Błąd podczas skanowania katalogu skilli:", e);
        }

        return skills;
    }

    return {
        FS_DB_NAME,
        FS_STORE_NAME,
        openDatabase: openFSDatabase,
        saveDirHandle,
        getSavedDirHandle,
        clearSavedDirHandle,
        saveGlobalHandle,
        getGlobalHandle,
        clearGlobalHandle,
        scanSkillsFromDirectoryHandle
    };
}));
