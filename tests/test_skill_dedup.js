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

function resolveDeduplicatedSkills(rawSkills, installedOrigins = {}, currentRepoFilter = 'all', repoStarsMap = {}) {
    if (!Array.isArray(rawSkills)) return [];

    if (currentRepoFilter && currentRepoFilter !== 'all') {
        const repoSkills = rawSkills.filter(s => s.repo_name === currentRepoFilter);
        const seenInRepo = new Set();
        const result = [];
        for (const s of repoSkills) {
            if (!seenInRepo.has(s.name)) {
                seenInRepo.add(s.name);
                result.push(s);
            }
        }
        return result;
    }

    const groups = new Map();
    for (const s of rawSkills) {
        if (!s || !s.name) continue;
        if (!groups.has(s.name)) {
            groups.set(s.name, []);
        }
        groups.get(s.name).push(s);
    }

    const deduplicated = [];

    for (const [name, candidates] of groups.entries()) {
        const origin = installedOrigins ? installedOrigins[name] : null;

        if (origin && origin.repos && origin.repos.size > 0) {
            let installedCandidate = null;
            if (origin.uniqueKeys && origin.uniqueKeys.size > 0) {
                installedCandidate = candidates.find(c => origin.uniqueKeys.has(`${c.repo_name}:${c.path}`));
            }
            if (!installedCandidate) {
                installedCandidate = candidates.find(c => origin.repos.has(c.repo_name));
            }
            if (installedCandidate) {
                deduplicated.push(installedCandidate);
                continue;
            }
        }

        let bestCandidate = candidates[0];
        let bestStars = (bestCandidate.repo_stars !== undefined && bestCandidate.repo_stars !== null)
            ? Number(bestCandidate.repo_stars)
            : (Number(repoStarsMap[bestCandidate.repo_name]) || 0);

        for (let i = 1; i < candidates.length; i++) {
            const cand = candidates[i];
            const candStars = (cand.repo_stars !== undefined && cand.repo_stars !== null)
                ? Number(cand.repo_stars)
                : (Number(repoStarsMap[cand.repo_name]) || 0);

            if (candStars > bestStars) {
                bestCandidate = cand;
                bestStars = candStars;
            }
        }

        deduplicated.push(bestCandidate);
    }

    return deduplicated;
}

function runTests() {
    console.log("=== Rozpoczęcie testów jednostkowych: REQ-CAT-DEDUP-02 (Highest Stars & Intra-repo Dedup) ===");

    // Case 1: Multi-Repo Deduplication wg gwiazdek GitHub (Niezainstalowany)
    // RepoA ma 1200 gwiazdek, RepoB ma 3500 gwiazdek, RepoC ma 50 gwiazdek.
    // Powinien wygrać egzemplarz z RepoB (3500 gwiazdek).
    {
        const catalog = [
            { name: 'frontend-design', repo_name: 'RepoA', path: 'skills/frontend-design', repo_stars: 1200 },
            { name: 'frontend-design', repo_name: 'RepoB', path: 'skills/frontend-design', repo_stars: 3500 },
            { name: 'frontend-design', repo_name: 'RepoC', path: 'skills/frontend-design', repo_stars: 50 },
            { name: 'docker-expert', repo_name: 'RepoA', path: 'skills/docker-expert', repo_stars: 1200 }
        ];
        const origins = getInstalledSkillOrigins({}, new Set(), {}, 'gemini', false);
        const deduplicated = resolveDeduplicatedSkills(catalog, origins, 'all');

        assert.strictEqual(deduplicated.length, 2, "Powinny zostać dokładnie 2 unikalne skille");
        const fd = deduplicated.find(s => s.name === 'frontend-design');
        assert.ok(fd, "Skill frontend-design powinien znajdować się w wynikach");
        assert.strictEqual(fd.repo_name, 'RepoB', "Wygrywa repozytorium z największą liczbą gwiazdek (RepoB, 3500)");
        console.log("  [PASS] Case 1: Niezainstalowany skill wybiera wariant z repozytorium o najwyższych gwiazdkach");
    }

    // Case 2: Intra-Repo Deduplication (Wielokrotne wystąpienie w tym samym repo)
    // W RepoAlpha występuje zarówno 'skills/python-pro' jak i 'plugins/bundle/python-pro'.
    // Powinno zostać zachowane wyłącznie pierwsze wystąpienie.
    {
        const catalog = [
            { name: 'python-pro', repo_name: 'RepoAlpha', path: 'skills/python-pro', repo_stars: 500 },
            { name: 'python-pro', repo_name: 'RepoAlpha', path: 'plugins/bundle/python-pro', repo_stars: 500 }
        ];
        const deduplicated = resolveDeduplicatedSkills(catalog, {}, 'all');
        assert.strictEqual(deduplicated.length, 1, "Powinien zostać dokładnie jeden wpis");
        assert.strictEqual(deduplicated[0].path, 'skills/python-pro', "Zostaje pierwsze napotkane wystąpienie");
        console.log("  [PASS] Case 2: Wewnętrzne duplikaty w tym samym repozytorium redukowane do pierwszego");
    }

    // Case 3: Priorytet zainstalowanego skilla (nawet jeśli inne repozytorium ma więcej gwiazdek)
    // Użytkownik zainstalował 'security-guard' z RepoLow (100 gwiazdek).
    // W repozytoriach pojawiło się RepoMega (10000 gwiazdek) z tym samym skillem.
    // Karta zainstalowana MUSI pozostać widoczna, aby użytkownik widział status instalacji!
    {
        const catalog = [
            { name: 'security-guard', repo_name: 'RepoLow', path: 'skills/security-guard', repo_stars: 100 },
            { name: 'security-guard', repo_name: 'RepoMega', path: 'skills/security-guard', repo_stars: 10000 }
        ];
        const installedDetails = {
            'gemini_global:security-guard': {
                name: 'security-guard',
                repo_name: 'RepoLow',
                path: 'skills/security-guard',
                unique_key: 'RepoLow:skills/security-guard'
            }
        };
        const origins = getInstalledSkillOrigins(installedDetails, new Set(), {}, 'gemini', false);
        const deduplicated = resolveDeduplicatedSkills(catalog, origins, 'all');

        assert.strictEqual(deduplicated.length, 1);
        assert.strictEqual(deduplicated[0].repo_name, 'RepoLow', "Zainstalowany skill ma priorytet nad gwiazdkami innego repo");
        console.log("  [PASS] Case 3: Zainstalowany skill zachowuje priorytet w widoku katalogu");
    }

    // Case 4: Po odinstalowaniu skilla wygrywa znowu repozytorium o najwyższych gwiazdkach
    {
        const catalog = [
            { name: 'security-guard', repo_name: 'RepoLow', path: 'skills/security-guard', repo_stars: 100 },
            { name: 'security-guard', repo_name: 'RepoMega', path: 'skills/security-guard', repo_stars: 10000 }
        ];
        const deduplicated = resolveDeduplicatedSkills(catalog, {}, 'all');
        assert.strictEqual(deduplicated.length, 1);
        assert.strictEqual(deduplicated[0].repo_name, 'RepoMega', "Po odinstalowaniu wygrywa najwyższa liczba gwiazdek");
        console.log("  [PASS] Case 4: Dynamiczny powrót do wyboru repozytorium z najwyższymi gwiazdkami");
    }

    // Case 5: W filtrze konkretnego repozytorium (currentRepoFilter !== 'all')
    // Użytkownik kliknął zakładkę RepoLow - powinien zobaczyć skille z RepoLow, deduplikowane wewnętrznie.
    {
        const catalog = [
            { name: 'security-guard', repo_name: 'RepoLow', path: 'skills/security-guard', repo_stars: 100 },
            { name: 'security-guard', repo_name: 'RepoLow', path: 'plugins/security-guard', repo_stars: 100 },
            { name: 'security-guard', repo_name: 'RepoMega', path: 'skills/security-guard', repo_stars: 10000 }
        ];
        const deduplicated = resolveDeduplicatedSkills(catalog, {}, 'RepoLow');
        assert.strictEqual(deduplicated.length, 1);
        assert.strictEqual(deduplicated[0].repo_name, 'RepoLow');
        assert.strictEqual(deduplicated[0].path, 'skills/security-guard');
        console.log("  [PASS] Case 5: Filtrowanie pojedynczego repozytorium działa z wewnętrzną deduplikacją");
    }

    // Case 6: Fallback na repoStarsMap, gdy repo_stars nie jest wprost przypisany do skilla
    {
        const catalog = [
            { name: 'k8s-ops', repo_name: 'RepoStarsMap1', path: 'skills/k8s-ops' },
            { name: 'k8s-ops', repo_name: 'RepoStarsMap2', path: 'skills/k8s-ops' }
        ];
        const starsMap = { 'RepoStarsMap1': 250, 'RepoStarsMap2': 1800 };
        const deduplicated = resolveDeduplicatedSkills(catalog, {}, 'all', starsMap);
        assert.strictEqual(deduplicated.length, 1);
        assert.strictEqual(deduplicated[0].repo_name, 'RepoStarsMap2');
        console.log("  [PASS] Case 6: Fallback na słownik gwiazdek repoStarsMap działa poprawnie");
    }

    console.log("\n>>> Wszystkie testy deduplikacji zakończone sukcesem (6/6 PASS)! <<<");
}

runTests();
