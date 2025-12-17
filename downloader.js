import JSZip from 'jszip';
import confetti from 'canvas-confetti';
import { getProjectById, getProjectBySlug, getAllProjectRevisions, getAssets } from './api.js';
import { createIcons, Archive, Image, Music, File, Play, Download, Code } from 'lucide';

export function setupDownloader() {
    const projectInput = document.getElementById('projectInput');
    const searchBtn = document.getElementById('searchBtn');
    const loading = document.getElementById('loading');
    const error = document.getElementById('error');
    const results = document.getElementById('results');
    const tabBtns = document.querySelectorAll('.inspector-tabs .tab-btn');
    const tabContent = document.getElementById('tab-content');
    const zipBtn = document.getElementById('downloadZipBtn');
    const projectTitleEl = document.getElementById('projectTitle');
    const projectStatsEl = document.getElementById('projectStats');
    const versionSelect = document.getElementById('versionSelect');

    let currentProject = null;
    let currentRevisions = [];
    let currentProjectId = null;
    let currentAssets = null; // Cache for assets to download
    let currentAssetsVersion = null;

    // Event listeners
    searchBtn.addEventListener('click', handleSearch);
    projectInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleSearch();
    });
    
    // Auto-analyze on paste/input of valid URL
    projectInput.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        // Check for full WebSim URLs (id or slug format)
        if (/(https?:\/\/)?(www\.)?websim\.(ai|com)\/(p\/[a-zA-Z0-9_-]{20}|@[^/]+\/[^/]+)/.test(val)) {
            if (loading.classList.contains('hidden')) {
                handleSearch();
            }
        }
    });

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    zipBtn.addEventListener('click', handleDownloadZip);

    async function handleSearch() {
        const input = projectInput.value.trim();
        if (!input) return;

        showLoading();
        hideError();
        hideResults();
        currentAssets = null;
        currentAssetsVersion = null;

        try {
            currentProjectId = parseProjectIdentifier(input);
            
            let projectData;
            if (currentProjectId.type === 'id') {
                projectData = await getProjectById(currentProjectId.value);
            } else {
                projectData = await getProjectBySlug(currentProjectId.username, currentProjectId.slug);
            }

            // The project ID is needed for subsequent calls
            const actualProjectId = projectData.project.id;
            
            // Parallel fetch for revisions to speed up UI
            const allRevisions = await getAllProjectRevisions(actualProjectId);
            
            currentProject = projectData;
            currentRevisions = allRevisions;
            
            confetti({
                particleCount: 100,
                spread: 70,
                origin: { y: 0.6 },
                disableForReducedMotion: true
            });

            // Play notification sound
            const audio = new Audio('/audio_notification.mp3');
            audio.volume = 0.5;
            audio.play().catch(() => {});

            displayResults();
            populateVersionSelect();
        } catch (err) {
            console.error(err);
            showError(`Failed to fetch project. ${err.message}`);
        } finally {
            hideLoading();
        }
    }

    async function handleDownloadZip() {
        if (!currentProject) return;
        
        const btnOriginalText = zipBtn.innerHTML;
        zipBtn.disabled = true;
        zipBtn.innerHTML = `<div class="loader-spinner"></div> Packaging...`;
        
        try {
            const projectId = currentProject.project.id;
            // Use selected version or fallback to current
            const selectedVersion = versionSelect.value ? parseInt(versionSelect.value) : currentProject.project.current_version;
            
            if (!selectedVersion) throw new Error("No version available to download.");

            // Fetch assets if not already cached or if version changed
            if (!currentAssets || currentAssetsVersion !== selectedVersion) {
                const assetsData = await getAssets(projectId, selectedVersion);
                // Handle various API response structures
                currentAssets = assetsData.assets || assetsData.project_assets || assetsData.data || [];
                currentAssetsVersion = selectedVersion;
            }

            if (!currentAssets || !Array.isArray(currentAssets) || currentAssets.length === 0) {
                throw new Error(`No assets found for version ${selectedVersion}.`);
            }

            const zip = new JSZip();
            
            // Download content for all assets
            const fetchPromises = currentAssets.map(async (asset) => {
                if (!asset.path) return;
                
                try {
                    let data = asset.content || asset.blob;
                    
                    // Fetch if missing
                    if ((!data && data !== '') && asset.url) {
                        const res = await fetch(asset.url);
                        if (!res.ok) throw new Error(`Failed to fetch ${asset.path}`);
                        
                        const type = asset.content_type || '';
                        if (type.startsWith('image/') || type.startsWith('audio/')) {
                            data = await res.blob();
                            asset.blob = data; // Cache
                        } else {
                            data = await res.text();
                            asset.content = data; // Cache
                        }
                    }
                    
                    if (data !== undefined && data !== null) {
                        zip.file(asset.path, data);
                    }
                } catch (e) {
                    console.error(`Error downloading asset ${asset.path}:`, e);
                    // Add error log file to zip
                    zip.file(`${asset.path}.error.txt`, `Failed to download: ${e.message}`);
                }
            });

            await Promise.all(fetchPromises);

            const content = await zip.generateAsync({ type: "blob" });
            const downloadUrl = URL.createObjectURL(content);
            
            const a = document.createElement('a');
            a.href = downloadUrl;
            a.download = `${currentProject.project.title || 'websim-project'}-v${selectedVersion}.zip`;
            a.click();
            
            // Clean up
            setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);

        } catch (err) {
            console.error(err);
            alert(`Download failed: ${err.message}`);
        } finally {
            zipBtn.disabled = false;
            zipBtn.innerHTML = btnOriginalText;
            createIcons({ icons: { Archive } });
        }
    }

    function populateVersionSelect() {
        versionSelect.innerHTML = '';
        
        // Sort revisions newest first
        const sorted = [...currentRevisions].sort((a, b) => b.project_revision.version - a.project_revision.version);
        const currentVer = currentProject.project.current_version;

        sorted.forEach(rev => {
            const v = rev.project_revision.version;
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = `v${v}`;
            if (v === currentVer) opt.selected = true;
            versionSelect.appendChild(opt);
        });
    }

    function parseProjectIdentifier(input) {
        // 1. Try to parse as a URL
        try {
            const url = new URL(input.startsWith('http') ? input : `https://${input}`);
            const pathname = url.pathname;

            // https://websim.com/p/PROJECT_ID...
            const projectMatch = pathname.match(/^\/p\/([a-z0-9_-]{20})/);
            if (projectMatch) {
                return { type: 'id', value: projectMatch[1] };
            }

            // https://websim.com/@USERNAME/SLUG...
            const slugMatch = pathname.match(/^\/(@[^/]+)\/([^/]+)/);
            if (slugMatch) {
                return { type: 'slug', username: slugMatch[1].substring(1), slug: slugMatch[2] };
            }
        } catch (e) {
            // Not a valid URL, proceed to other checks
        }

        // 2. Try to parse as @username/slug
        const atSlugMatch = input.match(/^@([^/]+)\/([^/]+)/);
        if (atSlugMatch) {
            return { type: 'slug', username: atSlugMatch[1], slug: atSlugMatch[2] };
        }

        // 3. Try to parse as username/slug
        const slugMatch = input.match(/^([a-zA-Z0-9_]{3,32})\/([a-zA-Z0-9-]{3,50})$/);
         if (slugMatch) {
            return { type: 'slug', username: slugMatch[1], slug: slugMatch[2] };
        }

        // 4. Assume it's a project ID
        if (/^[a-z0-9_-]{20}$/.test(input)) {
            return { type: 'id', value: input };
        }

        throw new Error(`Invalid project identifier: "${input}".`);
    }

    function displayResults() {
        if (!currentProject) return;

        projectTitleEl.textContent = currentProject.project.title || 'Untitled Project';
        displayProjectStats();
        switchTab('overview');
        showResults();
    }

    function displayProjectStats() {
        const { views, likes, comments } = currentProject.project.stats;
        
        projectStatsEl.innerHTML = `
            <div class="stat-item">
                <div class="stat-value">${formatNumber(views)}</div>
                <div class="stat-label">Views</div>
            </div>
            <div class="stat-item">
                <div class="stat-value">${formatNumber(likes)}</div>
                <div class="stat-label">Likes</div>
            </div>
            <div class="stat-item">
                <div class="stat-value">${formatNumber(comments)}</div>
                <div class="stat-label">Comments</div>
            </div>
        `;
    }

    function formatNumber(num) {
        return num ? num.toLocaleString() : '0';
    }

    async function switchTab(tab) {
        tabBtns.forEach(btn => {
            if (btn.dataset.tab === tab) btn.classList.add('active');
            else btn.classList.remove('active');
        });

        switch (tab) {
            case 'overview':
                await displayOverview();
                break;
            case 'versions':
                await displayVersions();
                break;
            case 'prompts':
                await displayPrompts();
                break;
            case 'changelog':
                await displayChangelog();
                break;
            case 'assets':
                await displayAssets();
                break;
        }
    }

    async function displayOverview() {
        const { project, site } = currentProject;
        const { uniqueModels, totalCost, modelUsage, perModel, deprecatedModels } = calculateModelUsageAndCost(currentRevisions);
        
        // Build usage bar HTML
        let usageBarHtml = '';
        if (Object.keys(perModel).length > 0) {
            const palette = ['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#10b981', '#3b82f6', '#f59e0b'];
            
            // Bar 1: Credit Usage Percentage
            let creditSegments = '';
            const modelsWithCost = Object.entries(perModel).filter(([_, info]) => info.cost > 0);
            
            if (modelsWithCost.length > 0) {
                let i = 0;
                creditSegments = modelsWithCost.map(([model, info]) => {
                    const color = palette[i++ % palette.length];
                    return `<div class="usage-segment" title="${model}: ${info.cost}c (${info.costPercent}%)" style="flex:${info.costPercent};background:${color}"></div>`;
                }).join('');
            }

            // Legend
            const legendHtml = Object.entries(perModel).map(([model, info], idx) => {
                 const color = palette[idx % palette.length];
                 const isDeprecated = deprecatedModels.has(model);
                 return `
                    <div class="chart-legend-item">
                        <span class="legend-dot" style="background:${color}"></span>
                        <span class="legend-text">${model}${isDeprecated ? ' (deprecated)' : ''}</span>
                        <span class="legend-val">${info.percent}%</span>
                    </div>
                 `;
            }).join('');
            
            usageBarHtml = `
                <div class="usage-bar-wrapper">
                    <h4>Model Distribution</h4>
                    <div class="usage-bar">${
                        Object.entries(perModel).map(([model, info], idx) => {
                             const color = palette[idx % palette.length];
                             return `<div class="usage-segment" style="flex:${info.percent};background:${color}"></div>`;
                        }).join('')
                    }</div>
                    <div class="chart-legend">${legendHtml}</div>
                </div>
            `;
        }

        tabContent.innerHTML = `
            <div class="version-card">
                <div class="version-meta">
                    <div class="meta-item">
                        <span class="meta-label">ID</span>
                        <span class="meta-value copy-font">${project.id}</span>
                    </div>
                    <div class="meta-item">
                        <span class="meta-label">Created</span>
                        <span class="meta-value">${new Date(project.created_at).toLocaleDateString()}</span>
                    </div>
                    <div class="meta-item">
                        <span class="meta-label">Version</span>
                        <span class="meta-value">${project.current_version || 'N/A'}</span>
                    </div>
                </div>
                ${project.description ? `<p class="project-desc">${project.description}</p>` : ''}
            </div>

            <div class="version-card">
                <h3>Consumption</h3>
                <div class="version-meta">
                    <div class="meta-item">
                        <span class="meta-label">Est. Cost</span>
                        <span class="meta-value">${totalCost} credits</span>
                    </div>
                    <div class="meta-item">
                        <span class="meta-label">Unique Models</span>
                        <span class="meta-value">${uniqueModels.length}</span>
                    </div>
                </div>
                ${usageBarHtml}
            </div>
        `;
    }

    async function displayVersions() {
        tabContent.innerHTML = '';
        
        // Reverse sort (newest first)
        const sorted = [...currentRevisions].sort((a, b) => b.project_revision.version - a.project_revision.version);

        for (const { project_revision: revision } of sorted) {
            const versionCard = document.createElement('div');
            versionCard.className = 'version-card';
            
            versionCard.innerHTML = `
                <div class="version-header">
                    <h4 class="version-number">v${revision.version}</h4>
                    <span class="version-date">${new Date(revision.created_at).toLocaleDateString()}</span>
                </div>
                <div class="version-meta">
                    <div class="meta-item">
                        <span class="meta-label">Author</span>
                        <span class="meta-value">${revision.created_by.username}</span>
                    </div>
                    <div class="meta-item">
                        <span class="meta-label">Multiplayer</span>
                        <span class="meta-value">${revision.stats.multiplayer_count}</span>
                    </div>
                </div>
            `;
            
            tabContent.appendChild(versionCard);
        }
    }

    async function displayPrompts() {
        tabContent.innerHTML = '';
        const sorted = [...currentRevisions].sort((a, b) => b.project_revision.version - a.project_revision.version);

        const promptVersions = sorted.filter(r => r.site && r.site.prompt && r.site.prompt.text);

        if (promptVersions.length === 0) {
            tabContent.innerHTML = '<div class="loader">No prompts found in history.</div>';
            return;
        }

        for (const { site, project_revision: revision } of promptVersions) {
            const versionCard = document.createElement('div');
            versionCard.className = 'version-card';
            
            versionCard.innerHTML = `
                <div class="version-header">
                    <h4 class="version-number">v${revision.version}</h4>
                    <span class="version-date">${new Date(revision.created_at).toLocaleDateString()}</span>
                </div>
                <div class="meta-item" style="margin-bottom:0.5rem">
                    <span class="meta-label">Model:</span>
                    <span class="meta-value">${site.model || 'Unknown'}</span>
                </div>
                <div class="prompt-history">${escapeHtml(site.prompt.text)}</div>
            `;
            
            tabContent.appendChild(versionCard);
        }
    }

    async function displayChangelog() {
        tabContent.innerHTML = '';

        // Oldest to newest for diffing, then reverse for display
        const sorted = [...currentRevisions].sort((a, b) => a.project_revision.version - b.project_revision.version);
        
        if (sorted.length === 0) {
            tabContent.innerHTML = '<div class="loader">No revisions found.</div>';
            return;
        }

        const changelogItems = [];
        let lastPromptText = null;

        for (const { site, project_revision: revision } of sorted) {
            const promptText = site?.prompt?.text || '';
            
            // Only show entries where prompt changed or it's the first one
            if (lastPromptText !== null && promptText === lastPromptText) {
                continue;
            }

            const model = site?.model || 'N/A';
            const date = new Date(revision.created_at).toLocaleDateString();

            const diffHtml = lastPromptText !== null 
                ? getDiff(lastPromptText, promptText) 
                : `<pre>${escapeHtml(promptText)}</pre>`;

            changelogItems.unshift(`
                <div class="changelog-item">
                    <div class="changelog-header">
                        <span class="version-badge">v${revision.version}</span>
                        <span class="meta-value">${model}</span>
                        <span class="changelog-date">${date}</span>
                    </div>
                    <div class="prompt-diff">${diffHtml}</div>
                </div>
            `);
            
            lastPromptText = promptText;
        }

        if (changelogItems.length === 0) {
             tabContent.innerHTML = '<div class="loader">No prompt changes detected.</div>';
        } else {
             tabContent.innerHTML = changelogItems.join('');
        }
    }

    function getDiff(oldStr, newStr) {
        const oldLines = oldStr.split('\n');
        const newLines = newStr.split('\n');
        let html = '';
        
        // Simple diff: just iterate max lines
        const maxLines = Math.max(oldLines.length, newLines.length);
        
        for (let i = 0; i < maxLines; i++) {
            const oldLine = oldLines[i];
            const newLine = newLines[i];

            if (oldLine !== newLine) {
                if (oldLine !== undefined) html += `<span class="diff-del">- ${escapeHtml(oldLine)}</span>\n`;
                if (newLine !== undefined) html += `<span class="diff-add">+ ${escapeHtml(newLine)}</span>\n`;
            } else {
                html += `  ${escapeHtml(newLine)}\n`;
            }
        }
        return `<pre>${html}</pre>`;
    }

    async function displayAssets() {
        tabContent.innerHTML = '<div class="loader">Fetching and caching project assets...</div>';
        
        try {
            const projectId = currentProject.project.id;
            const version = currentProject.project.current_version;

            if (!version) {
                 tabContent.innerHTML = '<p>No version available.</p>';
                return;
            }

            // Load assets list if not cached or version mismatch
            if (!currentAssets || currentAssetsVersion !== version) {
                const assetsData = await getAssets(projectId, version);
                currentAssets = assetsData.assets || assetsData.project_assets || assetsData.data || [];
                currentAssetsVersion = version;
            }
            
            const assets = currentAssets;
            
            if (!assets || !Array.isArray(assets) || assets.length === 0) {
                tabContent.innerHTML = '<p>No assets found.</p>';
                return;
            }

            // Prefetch content for all assets to ensure they are viewable.
            // This ensures we have the file data (blob or text) ready for the viewer.
            const fetchPromises = assets.map(async (asset) => {
                if (asset.content || asset.blob || asset.error) return; // Already loaded
                if (!asset.url) return;

                try {
                    const res = await fetch(asset.url);
                    if (!res.ok) throw new Error(`Status ${res.status}`);
                    
                    const type = asset.content_type || '';
                    if (type.startsWith('image/') || type.startsWith('audio/') || type.startsWith('video/')) {
                        asset.blob = await res.blob();
                        asset.previewUrl = URL.createObjectURL(asset.blob);
                    } else {
                        asset.content = await res.text();
                    }
                    
                    // Update size
                    if (!asset.size) {
                        asset.size = asset.blob ? asset.blob.size : (asset.content ? new Blob([asset.content]).size : 0);
                    }
                } catch (e) {
                    console.warn(`Failed to prefetch ${asset.path}`, e);
                    asset.error = e.message;
                }
            });

            await Promise.all(fetchPromises);
            
            const assetGrid = document.createElement('div');
            assetGrid.className = 'asset-grid';
            
            assets.sort((a, b) => {
                const extA = a.path.split('.').pop();
                const extB = b.path.split('.').pop();
                if (extA !== extB) return extA.localeCompare(extB);
                return a.path.localeCompare(b.path);
            });
            
            assets.forEach(asset => {
                const assetItem = document.createElement('div');
                assetItem.className = 'asset-item';
                
                const contentType = asset.content_type || 'text/plain';
                const content = asset.content || '';
                const sizeStr = asset.size ? formatBytes(asset.size) : (asset.error ? 'Error' : 'Unknown');
                
                const isImage = contentType.startsWith('image/');
                const isAudio = contentType.startsWith('audio/');
                const isCode = contentType.includes('javascript') || 
                               contentType.includes('html') || 
                               contentType.includes('css') || 
                               contentType.includes('json') || 
                               contentType.includes('markdown') ||
                               asset.path.endsWith('.js') ||
                               asset.path.endsWith('.css') ||
                               asset.path.endsWith('.html') ||
                               asset.path.endsWith('.md');

                let previewHtml = '';
                let typeClass = 'file-generic';
                let ext = asset.path.split('.').pop().toLowerCase();

                if (isImage) {
                    typeClass = 'file-image';
                    const src = asset.previewUrl || asset.url;
                    if (src) {
                        previewHtml = `<img src="${src}" loading="lazy" alt="${asset.path}" />`;
                    } else {
                        previewHtml = `<i data-lucide="image"></i>`;
                    }
                } else if (isAudio) {
                    typeClass = 'file-audio';
                    previewHtml = `
                        <div class="audio-preview">
                            <i data-lucide="play" style="fill:white;"></i>
                        </div>`;
                } else if (isCode) {
                    typeClass = 'file-code';
                    if (ext === 'js') typeClass += ' code-js';
                    else if (ext === 'css') typeClass += ' code-css';
                    else if (ext === 'html') typeClass += ' code-html';
                    else if (ext === 'md') typeClass += ' code-md';
                    else if (ext === 'json') typeClass += ' code-json';
                    
                    if (content) {
                        const safeCode = escapeHtml(content.slice(0, 500));
                        previewHtml = `<pre class="mini-code">${safeCode}</pre>`;
                    } else if (asset.error) {
                         previewHtml = `<div class="mini-code" style="color:red;font-size:10px;">FAILED</div>`;
                    } else {
                         previewHtml = `<div class="mini-code" style="color:rgba(0,0,0,0.3);font-size:10px;">EMPTY</div>`;
                    }
                    previewHtml += `<div class="file-badge">${ext.toUpperCase()}</div>`;
                } else {
                     previewHtml = `<i data-lucide="file" size="32"></i>`;
                     previewHtml += `<div class="file-badge">${ext.toUpperCase()}</div>`;
                }

                assetItem.innerHTML = `
                    <div class="asset-preview ${typeClass}">
                        ${previewHtml}
                    </div>
                    <div class="asset-name" title="${asset.path}">${asset.path}</div>
                    <div class="asset-meta">${sizeStr}</div>
                `;
                
                assetItem.addEventListener('click', () => viewAsset(asset));
                assetGrid.appendChild(assetItem);
            });
            
            tabContent.innerHTML = '';
            tabContent.appendChild(assetGrid);
            
            createIcons({ icons: { Archive, Image, Music, File, Play, Code } });

        } catch (err) {
            console.error("Error loading assets:", err);
            tabContent.innerHTML = `<p class="error-text">Error loading assets: ${err.message}</p>`;
        }
    }

    async function viewAsset(asset) {
        const overlay = document.getElementById('modalOverlay');
        const title = document.getElementById('modalTitle');
        const contentEl = document.getElementById('modalContent');
        
        if (!overlay || !title || !contentEl) return;
        
        title.textContent = asset.path;
        overlay.classList.remove('hidden');
        
        if (asset.error) {
             contentEl.innerHTML = `<div class="status-box error">Error loading asset: ${asset.error}</div>`;
             return;
        }

        const type = asset.content_type || 'text/plain';
        const isImage = type.startsWith('image/');
        const isAudio = type.startsWith('audio/');
        const isVideo = type.startsWith('video/');

        contentEl.innerHTML = '';
        const viewerContainer = document.createElement('div');
        viewerContainer.className = 'asset-viewer';
        
        if (isImage) {
            const img = document.createElement('img');
            img.src = asset.previewUrl || asset.url;
            img.alt = asset.path;
            viewerContainer.appendChild(img);
        } else if (isAudio) {
            const audio = document.createElement('audio');
            audio.controls = true;
            audio.src = asset.previewUrl || asset.url;
            viewerContainer.appendChild(audio);
        } else if (isVideo) {
            const video = document.createElement('video');
            video.controls = true;
            video.src = asset.previewUrl || asset.url;
            video.style.maxWidth = '100%';
            viewerContainer.appendChild(video);
        } else {
            // Text/Code
            const pre = document.createElement('pre');
            pre.className = 'code-viewer';
            pre.textContent = asset.content || '(Empty)';
            viewerContainer.appendChild(pre);
        }
        
        contentEl.appendChild(viewerContainer);
        
        // Actions
        const actions = document.createElement('div');
        actions.className = 'modal-actions';
        
        const dlBtn = document.createElement('button');
        dlBtn.className = 'primary-btn';
        dlBtn.innerHTML = `<i data-lucide="download"></i> Download`;
        dlBtn.onclick = () => {
             let blob = asset.blob;
             if (!blob && asset.content) {
                 blob = new Blob([asset.content], { type: asset.content_type });
             }

             if (blob) {
                 const url = URL.createObjectURL(blob);
                 const a = document.createElement('a');
                 a.href = url;
                 a.download = asset.path.split('/').pop();
                 a.click();
                 setTimeout(() => URL.revokeObjectURL(url), 1000);
             } else if (asset.url) {
                 const a = document.createElement('a');
                 a.href = asset.url;
                 a.download = asset.path.split('/').pop();
                 a.target = '_blank';
                 a.click();
             }
        };
        
        actions.appendChild(dlBtn);
        contentEl.appendChild(actions);
        createIcons({ icons: { Download } });
    }

    function formatBytes(bytes, decimals = 1) {
        if (!+bytes) return '0 B';
        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
    }

    function calculateModelUsageAndCost(revisions) {
        const modelCosts = {
            'kimi-k2': 0, 'gemini-2.5-pro': 100, 'gpt-5': 100, 'sonnet-4': 500,
            'sonnet-4-thinking': 800, 'gemini-2.5-flash-thinking': 0, 
            'gpt-5-mini': 0, 'gemini-flash-thinking': 0, 'sonnet-3.7': 100,
            'gpt-4.1': 100, 'sonnet-3.7-thinking': 200
        };

        const deprecatedModels = new Set(['sonnet-3.7', 'gpt-4.1', 'haiku', 'gemini-flash', 'sonnet-3.7-thinking']);
        
        let totalCost = 0;
        const modelUsage = {};

        for (const { site } of revisions) {
            if (site && site.model) {
                const model = site.model;
                modelUsage[model] = (modelUsage[model] || 0) + 1;
                totalCost += modelCosts[model] || 0;
            }
        }
        
        const uniqueModels = Object.keys(modelUsage);
        const perModel = {};
        const totalUses = Object.values(modelUsage).reduce((s, v) => s + v, 0) || 1;
        
        for (const m of uniqueModels) {
            const uses = modelUsage[m];
            const cost = (modelCosts[m] || 0) * uses;
            perModel[m] = {
                uses,
                cost,
                percent: Math.round((uses / totalUses) * 100),
                costPercent: totalCost > 0 ? Math.round((cost / totalCost) * 100) : 0
            };
        }
        
        return { uniqueModels, totalCost, modelUsage, perModel, deprecatedModels };
    }

    function escapeHtml(str) {
        if (!str) return '';
        return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function showLoading() { loading.classList.remove('hidden'); }
    function hideLoading() { loading.classList.add('hidden'); }
    function showError(msg) { error.textContent = msg; error.classList.remove('hidden'); }
    function hideError() { error.classList.add('hidden'); }
    function showResults() { results.classList.remove('hidden'); }
    function hideResults() { results.classList.add('hidden'); }
}

