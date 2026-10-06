const assert = require('assert');

// Logika wyekstrahowana bezpośrednio z frontend/js/app.js do testów jednostkowych
function getInstalledSkillOrigins(installedDetails, clientProjectSkills, clientProjectSkillOrigins, activeSystem, isClientSideProject) {
    const origins = {};

    // 1. Z serwerowych installedDetails dla aktywnego systemu
    for (const [key, detail] of Object.entries(installedDetails || {})) {
        if (!detail || !detail.name || !detail.repo_name) continue;
        const isCurrentSystem = (activeSystem === 'gemini' && key.startsWith('gemini_')) ||
                                (activeSystem === 'claude' && key.startsWith('claude_'));
        if (!isCurrentSystem) continue;

        if (!origins[detail.name]) {
            origins[detail.name] = { repos: new Set(), uniqueKeys: new Set() };
        }
        origins[detail.name].repos.add(detail.repo_name);
        if (detail.unique_key) {
            origins[detail.name].uniqueKeys.add(detail.unique_key);
        }
    }

    // 2. Z lokalnego projektu na PC klienta (gdy aktywny kontekst Web FS)
    if (isClientSideProject) {
        for (const name of clientProjectSkills) {
            const origin = clientProjectSkillOrigins[name];
            if (origin && origin.repo_name) {
                if (!origins[name]) {
                    origins[name] = { repos: new Set(), uniqueKeys: new Set() };
                }
                origins[name].repos.add(origin.repo_name);
                if (origin.unique_key) {
                    origins[name].uniqueKeys.add(origin.unique_key);
                }
            }
        }
    }

    return origins;
}

function filterSkillsByOrigin(skills, installedOrigins) {
    return skills.filter(s => {
        const uniqueKey = `${s.repo_name}:${s.path}`;
        const origin = installedOrigins[s.name];
        if (origin && origin.repos.size > 0) {
            if (!origin.repos.has(s.repo_name)) {
                return false; // ukrywamy duplikat z innego repozytorium
            }
            if (origin.uniqueKeys.size > 0 && !origin.uniqueKeys.has(uniqueKey)) {
                return false; // ukrywamy zduplikowany bundle w tym samym repo
            }
        }
        return true;
    });
}

function runTests() {
    console.log("=== Rozpoczęcie testów jednostkowych: REQ-CAT-DEDUP-01 (Multi-Repo Deduplication) ===");

    // Case 1: Skill 'frontend-design' istnieje w RepoA, RepoB i RepoC. Zainstalowany z RepoA.
    {
        const catalog = [
            { name: 'frontend-design', repo_name: 'RepoA', path: 'skills/frontend-design' },
            { name: 'frontend-design', repo_name: 'RepoB', path: 'skills/frontend-design' },
            { name: 'frontend-design', repo_name: 'RepoC', path: 'skills/frontend-design' },
            { name: 'docker-expert', repo_name: 'RepoB', path: 'skills/docker-expert' }
        ];
        const installedDetails = {
            'gemini_project:frontend-design': {
                name: 'frontend-design',
                repo_name: 'RepoA',
                path: 'skills/frontend-design',
                unique_key: 'RepoA:skills/frontend-design'
            }
        };
        const origins = getInstalledSkillOrigins(installedDetails, new Set(), {}, 'gemini', false);
        const filtered = filterSkillsByOrigin(catalog, origins);

        assert.strictEqual(filtered.length, 2, "Powinny zostać dokładnie 2 skille (frontend-design z RepoA oraz docker-expert)");
        const fd = filtered.filter(s => s.name === 'frontend-design');
        assert.strictEqual(fd.length, 1, "Powinien być tylko jeden egzemplarz frontend-design");
        assert.strictEqual(fd[0].repo_name, 'RepoA', "Zostaje tylko karta z repozytorium instalacji (RepoA)");
        console.log("  [PASS] Case 1: frontend-design wyświetla się wyłącznie z zainstalowanego repozytorium RepoA");
    }

    // Case 2: Skill nie jest zainstalowany - wszystkie wystąpienia w różnych repozytoriach są widoczne
    {
        const catalog = [
            { name: 'caveman', repo_name: 'Repo1', path: 'skills/caveman' },
            { name: 'caveman', repo_name: 'Repo2', path: 'skills/caveman' }
        ];
        const origins = getInstalledSkillOrigins({}, new Set(), {}, 'gemini', false);
        const filtered = filterSkillsByOrigin(catalog, origins);

        assert.strictEqual(filtered.length, 2, "Oba niezainstalowane wpisy powinny być widoczne do wyboru");
        console.log("  [PASS] Case 2: Niezainstalowane skille multi-repo są w pełni widoczne w katalogu");
    }

    // Case 3: Odinstalowanie skilla przywraca widoczność wszystkich repozytoriów
    {
        const catalog = [
            { name: 'python-pro', repo_name: 'RepoAlpha', path: 'skills/python-pro' },
            { name: 'python-pro', repo_name: 'RepoBeta', path: 'skills/python-pro' }
        ];
        // Najpierw zainstalowany:
        let details = {
            'gemini_global:python-pro': {
                name: 'python-pro',
                repo_name: 'RepoAlpha',
                path: 'skills/python-pro',
                unique_key: 'RepoAlpha:skills/python-pro'
            }
        };
        let origins = getInstalledSkillOrigins(details, new Set(), {}, 'gemini', false);
        let filtered = filterSkillsByOrigin(catalog, origins);
        assert.strictEqual(filtered.length, 1);
        assert.strictEqual(filtered[0].repo_name, 'RepoAlpha');

        // Następnie odinstalowany (pusty stan):
        details = {};
        origins = getInstalledSkillOrigins(details, new Set(), {}, 'gemini', false);
        filtered = filterSkillsByOrigin(catalog, origins);
        assert.strictEqual(filtered.length, 2, "Po odinstalowaniu oba repozytoria znów są widoczne");
        console.log("  [PASS] Case 3: Dynamiczne odinstalowanie natychmiast przywraca duplikaty do wyboru");
    }

    // Case 4: Instalacja po stronie klienta (Web FS) z tożsamością clientProjectSkillOrigins
    {
        const catalog = [
            { name: 'impeccable', repo_name: 'AwesomeRepo', path: 'skills/impeccable' },
            { name: 'impeccable', repo_name: 'ImpeccableOfficial', path: 'skills/impeccable' }
        ];
        const clientSet = new Set(['impeccable']);
        const clientOrigins = {
            'impeccable': {
                name: 'impeccable',
                repo_name: 'ImpeccableOfficial',
                path: 'skills/impeccable',
                unique_key: 'ImpeccableOfficial:skills/impeccable'
            }
        };
        const origins = getInstalledSkillOrigins({}, clientSet, clientOrigins, 'gemini', true);
        const filtered = filterSkillsByOrigin(catalog, origins);

        assert.strictEqual(filtered.length, 1);
        assert.strictEqual(filtered[0].repo_name, 'ImpeccableOfficial', "Lokalny projekt klienta respektuje .skill-identity.json");
        console.log("  [PASS] Case 4: Kontekst Web FS na PC klienta poprawnie filtruje duplikaty repozytoriów");
    }

    // Case 5: Wewnątrz tego samego repozytorium istnieje bundle i root skill - ukrywa zduplikowany bundle
    {
        const catalog = [
            { name: 'frontend-design', repo_name: 'agentic', path: 'skills/frontend-design' },
            { name: 'frontend-design', repo_name: 'agentic', path: 'plugins/bundle/skills/frontend-design' }
        ];
        const installedDetails = {
            'gemini_project:frontend-design': {
                name: 'frontend-design',
                repo_name: 'agentic',
                path: 'skills/frontend-design',
                unique_key: 'agentic:skills/frontend-design'
            }
        };
        const origins = getInstalledSkillOrigins(installedDetails, new Set(), {}, 'gemini', false);
        const filtered = filterSkillsByOrigin(catalog, origins);

        assert.strictEqual(filtered.length, 1);
        assert.strictEqual(filtered[0].path, 'skills/frontend-design', "Ukryto zduplikowany wariant bundle w tym samym repo");
        console.log("  [PASS] Case 5: Eliminacja duplikatów bundle/plugin wewnątrz tego samego repozytorium");
    }

    console.log("\n>>> Wszystkie testy deduplikacji zakończone sukcesem (5/5 PASS)! <<<");
}

runTests();
