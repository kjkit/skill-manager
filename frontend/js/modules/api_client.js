/**
 * frontend/js/modules/api_client.js
 * Unified API Client for backend endpoints in Agents Skills Manager.
 */

(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.SkillsApiClient = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {

    const ApiClient = {
        async getSkills(search = '', category = '', repo = '', projectPath = '') {
            let url = `/api/skills?t=${Date.now()}`;
            if (search) url += `&search=${encodeURIComponent(search)}`;
            if (category && category !== 'all') url += `&category=${encodeURIComponent(category)}`;
            if (repo && repo !== 'all') url += `&repo=${encodeURIComponent(repo)}`;
            if (projectPath && !projectPath.startsWith('[Lokalny PC]')) url += `&project_path=${encodeURIComponent(projectPath)}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        },

        async getInstalled(projectPath = '') {
            let url = `/api/installed?t=${Date.now()}`;
            if (projectPath && !projectPath.startsWith('[Lokalny PC]')) {
                url += `&project_path=${encodeURIComponent(projectPath)}`;
            }
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        },

        async getInstalledMetadata(projectPath = '') {
            let url = `/api/installed_metadata?t=${Date.now()}`;
            if (projectPath && !projectPath.startsWith('[Lokalny PC]')) {
                url += `&project_path=${encodeURIComponent(projectPath)}`;
            }
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        },

        async getRepositories() {
            const res = await fetch(`/api/repositories?t=${Date.now()}`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        },

        async updateRepository(name) {
            const res = await fetch(`/api/repositories/update?name=${encodeURIComponent(name)}`, { method: 'POST' });
            return await res.json();
        },

        async removeRepository(name) {
            const res = await fetch(`/api/repositories/remove?name=${encodeURIComponent(name)}`, { method: 'POST' });
            return await res.json();
        },

        async renameRepository(oldName, newName) {
            const res = await fetch(`/api/repositories/rename?old_name=${encodeURIComponent(oldName)}&new_name=${encodeURIComponent(newName)}`, { method: 'POST' });
            return await res.json();
        },

        async addRepository(url) {
            const res = await fetch(`/api/repositories/add?url=${encodeURIComponent(url)}`, { method: 'POST' });
            return await res.json();
        },

        async installSkill(name, path, repoName, targets, projectPath = '') {
            let url = `/api/install?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path || '')}&repo_name=${encodeURIComponent(repoName || '')}&targets=${encodeURIComponent(targets)}`;
            if (projectPath && !projectPath.startsWith('[Lokalny PC]')) {
                url += `&project_path=${encodeURIComponent(projectPath)}`;
            }
            const res = await fetch(url, { method: 'POST' });
            return await res.json();
        },

        async uninstallSkill(name, targets, projectPath = '', path = '', repoName = '') {
            let url = `/api/uninstall?name=${encodeURIComponent(name)}&targets=${encodeURIComponent(targets)}`;
            if (path) url += `&path=${encodeURIComponent(path)}`;
            if (repoName) url += `&repo_name=${encodeURIComponent(repoName)}`;
            if (projectPath && !projectPath.startsWith('[Lokalny PC]')) {
                url += `&project_path=${encodeURIComponent(projectPath)}`;
            }
            const res = await fetch(url, { method: 'POST' });
            return await res.json();
        },

        async getSkillContent(name, path = '', repoName = '', isProject = false, projectPath = '') {
            let url = `/api/skills/content?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path)}&repo_name=${encodeURIComponent(repoName)}&is_project=${isProject}&t=${Date.now()}`;
            if (projectPath && !projectPath.startsWith('[Lokalny PC]')) {
                url += `&project_path=${encodeURIComponent(projectPath)}`;
            }
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        },

        async saveSkillContent(payload) {
            const res = await fetch('/api/skills/content', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            return await res.json();
        },

        async getSkillBundle(name, path = '', repoName = '') {
            const url = `/api/skills/bundle?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path || '')}&repo_name=${encodeURIComponent(repoName || '')}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        },

        async validateProjectPath(path) {
            const res = await fetch(`/api/validate_project_path?path=${encodeURIComponent(path)}`);
            return await res.json();
        },

        async browseFs(path = '') {
            const query = path ? `?path=${encodeURIComponent(path)}` : '';
            const res = await fetch(`/api/fs/browse${query}`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        },

        async getProfiles() {
            const res = await fetch('/api/profiles');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        },

        async createProfile(profileData) {
            const res = await fetch('/api/profiles', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(profileData)
            });
            return await res.json();
        },

        async deleteProfile(profileId) {
            const res = await fetch(`/api/profiles/${encodeURIComponent(profileId)}`, { method: 'DELETE' });
            return await res.json();
        },

        async installProfile(payload) {
            const res = await fetch('/api/profiles/install', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            return await res.json();
        },

        async getGuardrails(projectPath = '') {
            let url = '/api/guardrails';
            if (projectPath && !projectPath.startsWith('[Lokalny PC]')) {
                url += `?project_path=${encodeURIComponent(projectPath)}`;
            }
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        },

        async toggleGuardrail(payload) {
            const res = await fetch('/api/guardrails/toggle', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            return await res.json();
        },

        async getSyncStatus() {
            const res = await fetch('/api/sync-status');
            if (!res.ok) return { is_syncing: false, active_repos: [] };
            return await res.json();
        }
    };

    return ApiClient;
}));
