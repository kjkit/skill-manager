const assert = require('assert');

// Logika calculateSearchRelevance wyekstrahowana do testów jednostkowych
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
    const cleanQuery = rawQuery.trim().toLowerCase();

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
        // Dopasowanie w nazwie
        if (nameLower === token) {
            score += 300;
        } else if (nameLower.startsWith(token) || nameLower.includes('-' + token) || nameLower.includes('_' + token)) {
            score += 150;
        } else if (nameLower.includes(token)) {
            score += 80;
        }

        // Dopasowanie w tagach/kategoriach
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

        // Dopasowanie w nazwie repozytorium
        if (repoLower.includes(token)) {
            score += 25;
        }

        // Dopasowanie w opisie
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

// --- TEST SUITE ---
const mockSkills = [
    {
        name: "docker",
        description: "Manages Docker containers and images.",
        groups: ["devops", "containerization"],
        repo_name: "community-skills",
        repo_stars: 1200
    },
    {
        name: "docker-compose",
        description: "Compose multi-container applications.",
        groups: ["devops"],
        repo_name: "community-skills",
        repo_stars: 1200
    },
    {
        name: "python-env",
        description: "Configure python virtual environments with docker.",
        groups: ["development", "python"],
        repo_name: "awesome-skills",
        repo_stars: 5000
    },
    {
        name: "security-auditor",
        description: "Audits security vulnerabilities in code.",
        groups: ["security", "audit"],
        repo_name: "security-skills",
        repo_stars: 500
    }
];

function test() {
    console.log("Rozpoczynanie testów algorytmu wyszukiwania...");

    // Test 1: Puste zapytanie pasuje do wszystkiego
    const emptyRes = calculateSearchRelevance(mockSkills[0], "", []);
    assert.strictEqual(emptyRes.matches, true);
    assert.strictEqual(emptyRes.score, 0);
    console.log("✔ Test 1 passed: Puste zapytanie pasuje.");

    // Test 2: Wielosłowność (AND) w dowolnej kolejności
    const tokensA = ["docker", "python"];
    const tokensB = ["python", "docker"];
    const matchPythonEnvA = calculateSearchRelevance(mockSkills[2], "docker python", tokensA);
    const matchPythonEnvB = calculateSearchRelevance(mockSkills[2], "python docker", tokensB);
    assert.strictEqual(matchPythonEnvA.matches, true, "python-env powinno pasować do 'docker python'");
    assert.strictEqual(matchPythonEnvB.matches, true, "python-env powinno pasować do 'python docker'");
    
    // Ale skill 'docker' nie ma słowa python, więc nie powinien pasować
    const matchDockerOnly = calculateSearchRelevance(mockSkills[0], "docker python", tokensA);
    assert.strictEqual(matchDockerOnly.matches, false, "docker sam w sobie nie zawiera python");
    console.log("✔ Test 2 passed: Wielosłowne wyszukiwanie (koniunkcja AND).");

    // Test 3: Wyszukiwanie po tagach / grupach
    const tokensTag = ["containerization"];
    const matchTag = calculateSearchRelevance(mockSkills[0], "containerization", tokensTag);
    assert.strictEqual(matchTag.matches, true);
    assert.strictEqual(matchTag.score >= 100, true);
    console.log("✔ Test 3 passed: Wyszukiwanie po tagach / grupach.");

    // Test 4: Wyszukiwanie po nazwie repozytorium
    const tokensRepo = ["security-skills"];
    const matchRepo = calculateSearchRelevance(mockSkills[3], "security-skills", tokensRepo);
    assert.strictEqual(matchRepo.matches, true);
    assert.strictEqual(matchRepo.score >= 25, true);
    console.log("✔ Test 4 passed: Wyszukiwanie po nazwie repozytorium.");

    // Test 5: Ranking trafności (Relevance Scoring)
    // Gdy szukamy "docker":
    // 1 miejsce: "docker" (exact name match)
    // 2 miejsce: "docker-compose" (prefix match)
    // 3 miejsce: "python-env" (description match)
    const tokensDocker = ["docker"];
    const scoreExact = calculateSearchRelevance(mockSkills[0], "docker", tokensDocker).score;
    const scorePrefix = calculateSearchRelevance(mockSkills[1], "docker", tokensDocker).score;
    const scoreDesc = calculateSearchRelevance(mockSkills[2], "docker", tokensDocker).score;

    assert.strictEqual(scoreExact > scorePrefix, true, `Dokładne (${scoreExact}) powinno być wyżej niż prefiks (${scorePrefix})`);
    assert.strictEqual(scorePrefix > scoreDesc, true, `Prefiks (${scorePrefix}) powinien być wyżej niż opis (${scoreDesc})`);
    console.log(`✔ Test 5 passed: Poprawny ranking trafności (Dokładny: ${scoreExact.toFixed(1)}, Prefiks: ${scorePrefix.toFixed(1)}, Opis: ${scoreDesc.toFixed(1)}).`);

    console.log("\n=================================");
    console.log("WSZYSTKIE TESTY PRZESZŁY POMYŚLNIE!");
    console.log("=================================");
}

test();
