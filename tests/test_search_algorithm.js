const assert = require('assert');
const { calculateSearchRelevance } = require('../frontend/js/modules/catalog_utils.js');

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
