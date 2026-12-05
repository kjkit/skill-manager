/**
 * frontend/js/modules/catalog_utils.js
 * Pure domain utilities for catalog search relevance, installed origin resolution,
 * and multi-repo / intra-repo skill deduplication (REQ-CAT-03, REQ-CAT-DEDUP-01/02, REQ-QA-JS-01).
 *
 * UMD module: works in browser (<script>) via window.CatalogUtils and in Node.js tests via require().
 */

(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        const api = factory();
        root.CatalogUtils = api;
        root.resolveDeduplicatedSkills = api.resolveDeduplicatedSkills;
    }
}(typeof self !== 'undefined' ? self : this, function () {

    function calculateSearchRelevance(s, rawQuery, tokens) {
        if (!tokens || tokens.length === 0) {
            return { matches: true, score: 0 };
        }

        const nameLower = (s.name || '').toLowerCase();
        const descLower = (s.description || '').toLowerCase();
        const repoLower = (s.repo_name || '').toLowerCase();
        const groupsLower = (s.groups || []).map(g => String(g).toLowerCase());
        if (s.category) groupsLower.push(String(s.category).toLowerCase());

        // Koniunkcja AND: każdy wpisany token musi pasować do co najmniej jednego pola
        for (let i = 0; i < tokens.length; i++) {
            const token = tokens[i];
            const inName = nameLower.includes(token);
            const inDesc = descLower.includes(token);
            const inTags = groupsLower.some(g => g.includes(token));
            const inRepo = repoLower.includes(token);

            if (!inName && !inDesc && !inTags && !inRepo) {
                return { matches: false, score: 0 };
            }
        }

        // Obliczanie punktacji wagowej
        let score = 0;
        const cleanQuery = (rawQuery || '').trim().toLowerCase();

        // 1. Dokładne dopasowanie całej frazy do nazwy
        if (nameLower === cleanQuery) {
            score += 1000;
        } else if (nameLower.startsWith(cleanQuery)) {
            score += 500;
        } else if (nameLower.includes(cleanQuery)) {
            score += 250;
        }

        // 2. Punktacja cząstkowa dla każdego tokenu
        tokens.forEach(token => {
            if (nameLower === token) {
                score += 300;
            } else if (nameLower.startsWith(token) || nameLower.includes('-' + token) || nameLower.includes('_' + token)) {
                score += 150;
            } else if (nameLower.includes(token)) {
                score += 80;
            }

            let exactTag = false;
            let partialTag = false;
            for (const g of groupsLower) {
                if (g === token) {
                    exactTag = true;
                    break;
                } else if (g.includes(token)) {
                    partialTag = true;
                }
            }
            if (exactTag) score += 100;
            else if (partialTag) score += 40;

            if (repoLower.includes(token)) {
                score += 25;
            }

            if (descLower.includes(token)) {
                score += 15;
                if (descLower.indexOf(token) < 50) {
                    score += 10;
                }
            }
        });

        // 3. Delikatny bonus za popularność repozytorium na GitHubie (do 25 pkt)
        if (s.repo_stars && s.repo_stars > 0) {
            score += Math.min(Math.log10(s.repo_stars + 1) * 5, 25);
        }

        return { matches: true, score };
    }

    function computeInstalledSkillOrigins({
        installedDetails = {},
        activeSystem = 'gemini',
        isClientSideProject = false,
        clientProjectDirHandle = null,
        installedClientProjectSkills = [],
        clientProjectSkillOrigins = {},
        clientGlobalDirHandle = null,
        installedClientGlobalSkills = [],
        clientGlobalSkillOrigins = {}
    } = {}) {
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
        if (isClientSideProject && clientProjectDirHandle) {
            for (const name of (installedClientProjectSkills || [])) {
                const origin = clientProjectSkillOrigins && clientProjectSkillOrigins[name];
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

        // 3. Z lokalnego folderu globalnego na PC klienta (gdy aktywny Web FS globalny)
        if (clientGlobalDirHandle) {
            for (const name of (installedClientGlobalSkills || [])) {
                const origin = clientGlobalSkillOrigins && clientGlobalSkillOrigins[name];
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

    function sortSearchResults(items, repoStarsMap = {}) {
        if (!Array.isArray(items)) return [];
        const getStars = (s) => {
            if (s && s.repo_stars !== undefined && s.repo_stars !== null) {
                const n = Number(s.repo_stars);
                if (!Number.isNaN(n)) return n;
            }
            return (s && repoStarsMap && Number(repoStarsMap[s.repo_name])) || 0;
        };
        return [...items].sort((a, b) => {
            const starDiff = getStars(b) - getStars(a);
            if (starDiff !== 0) return starDiff;
            const scoreDiff = (b._searchScore || 0) - (a._searchScore || 0);
            if (scoreDiff !== 0) return scoreDiff;
            return String(a.name || '').localeCompare(String(b.name || ''));
        });
    }

    return {
        calculateSearchRelevance,
        computeInstalledSkillOrigins,
        resolveDeduplicatedSkills,
        sortSearchResults
    };
}));
