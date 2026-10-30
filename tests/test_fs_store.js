const assert = require('assert');
const FSStore = require('../frontend/js/modules/fs_store.js');

async function runTests() {
    console.log("Testing FSStore module...");

    // Test 1: Module exports
    assert(typeof FSStore === 'object', "FSStore should be an object");
    assert(typeof FSStore.saveGlobalHandle === 'function', "saveGlobalHandle should be a function");
    assert(typeof FSStore.getGlobalHandle === 'function', "getGlobalHandle should be a function");
    assert(typeof FSStore.clearGlobalHandle === 'function', "clearGlobalHandle should be a function");
    assert(typeof FSStore.scanSkillsFromDirectoryHandle === 'function', "scanSkillsFromDirectoryHandle should be a function");

    // Test 2: Mock scanSkillsFromDirectoryHandle
    // Mock directory structure:
    // root/
    //   skill-one/
    //     .skill-identity.json -> { name: "custom-one", repo_name: "repoA", version: "1.2.0" }
    //     SKILL.md -> "---\nname: custom-one\ndescription: test desc\n---\n"
    //   skill-two/
    //     SKILL.md -> "---\nname: skill-two-yaml\ndescription: yaml only desc\n---\n"
    //   skill-three/
    //     (no metadata files)

    const mockFiles = {
        'skill-one': {
            '.skill-identity.json': JSON.stringify({ name: "custom-one", repo_name: "repoA", version: "1.2.0", unique_key: "custom-one-repoA" }),
            'SKILL.md': "---\nname: custom-one\ndescription: test desc\n---\n"
        },
        'skill-two': {
            'SKILL.md': "---\nname: skill-two-yaml\ndescription: yaml only desc\n---\n# Content"
        },
        'skill-three': {}
    };

    function createMockFileHandle(content) {
        return {
            kind: 'file',
            getFile: async () => ({
                text: async () => content
            })
        };
    }

    function createMockDirHandle(dirName, files) {
        return {
            name: dirName,
            kind: 'directory',
            getFileHandle: async (fileName) => {
                if (files && files[fileName] !== undefined) {
                    return createMockFileHandle(files[fileName]);
                }
                const err = new Error("NotFoundError");
                err.name = "NotFoundError";
                throw err;
            }
        };
    }

    const mockRootDirHandle = {
        name: 'skills',
        kind: 'directory',
        values: async function* () {
            for (const [dirName, files] of Object.entries(mockFiles)) {
                yield createMockDirHandle(dirName, files);
            }
        }
    };

    const scanned = await FSStore.scanSkillsFromDirectoryHandle(mockRootDirHandle);
    console.log("Scanned skills:", scanned);

    assert(Array.isArray(scanned), "Scanned result should be an array");
    assert.strictEqual(scanned.length, 3, "Should detect 3 skills");

    const s1 = scanned.find(s => s.name === 'custom-one');
    assert(s1, "Skill one should be found by identity name");
    assert.strictEqual(s1.repo_name, 'repoA');
    assert.strictEqual(s1.version, '1.2.0');
    assert.strictEqual(s1.is_global, true);

    const s2 = scanned.find(s => s.name === 'skill-two-yaml');
    assert(s2, "Skill two should be found by YAML frontmatter name");
    assert.strictEqual(s2.description, 'yaml only desc');
    assert.strictEqual(s2.is_global, true);

    const s3 = scanned.find(s => s.name === 'skill-three');
    assert(s3, "Skill three should fallback to directory name");
    assert.strictEqual(s3.is_global, true);

    console.log("All FSStore tests passed!");
}

runTests().catch(err => {
    console.error("Test failed:", err);
    process.exit(1);
});
