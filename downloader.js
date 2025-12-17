import JSZip from 'jszip';

export function setupDownloader() {
    const urlInput = document.getElementById('projectUrlInput');
    const codeInput = document.getElementById('manualCodeInput');
    const fetchBtn = document.getElementById('fetchProjectBtn');
    const zipBtn = document.getElementById('downloadZipBtn');
    const htmlBtn = document.getElementById('downloadHtmlBtn');
    const statusBox = document.getElementById('downloadStatus');

    function updateStatus(msg, type = 'info') {
        statusBox.innerText = msg;
        statusBox.className = `status-box ${type}`;
        statusBox.classList.remove('hidden');
    }

    function checkInputs() {
        const hasContent = codeInput.value.trim().length > 0;
        zipBtn.disabled = !hasContent;
        htmlBtn.disabled = !hasContent;
    }

    codeInput.addEventListener('input', checkInputs);

    let fetchedAssets = [];

    function parseWebSimUrl(url) {
        try {
            const urlObj = new URL(url.startsWith('http') ? url : `https://${url}`);
            const pathname = urlObj.pathname;
            
            // Direct ID match (20 chars alphanumeric)
            const idMatch = pathname.match(/^\/p\/([a-z0-9_-]{20})(?:\/(\d+))?$/);
            if (idMatch) {
                return {
                    type: 'project',
                    id: idMatch[1],
                    version: idMatch[2] ? parseInt(idMatch[2]) : null
                };
            }
            
            // Slug match /@username/slug
            const slugMatch = pathname.match(/^\/(@[a-zA-Z0-9_]{3,32})\/([a-zA-Z0-9-]{3,100})(?:\/(\d+))?$/);
            if (slugMatch) {
                return {
                    type: 'slug',
                    username: slugMatch[1].substring(1),
                    slug: slugMatch[2],
                    version: slugMatch[3] ? parseInt(slugMatch[3]) : null
                };
            }

            // Fallback: try to find a 20-char ID in the string if it's not a full URL
            const rawIdMatch = url.match(/([a-z0-9_-]{20})/);
            if (rawIdMatch) {
                return { type: 'project', id: rawIdMatch[1], version: null };
            }

            throw new Error('Could not parse WebSim URL');
        } catch (err) {
            throw new Error('Invalid URL format');
        }
    }

    fetchBtn.addEventListener('click', async () => {
        const urlInputVal = urlInput.value.trim();
        if (!urlInputVal) {
            updateStatus("Please enter a valid URL.", "error");
            return;
        }

        updateStatus(`Resolving project identity...`, "info");
        
        try {
            const parsed = parseWebSimUrl(urlInputVal);
            let projectId = '';
            let revisionId = parsed.version;

            if (parsed.type === 'slug') {
                const slugRes = await fetch(`/api/v1/users/${parsed.username}/slugs/${parsed.slug}`);
                if (!slugRes.ok) throw new Error("Slug not found");
                const slugData = await slugRes.json();
                projectId = slugData.project.id;
                if (!revisionId) revisionId = slugData.project.latest_revision_id;
            } else {
                projectId = parsed.id;
                if (!revisionId) {
                    const projectRes = await fetch(`/api/v1/projects/${projectId}`);
                    if (!projectRes.ok) throw new Error("Project not found");
                    const projectData = await projectRes.json();
                    revisionId = projectData.project.latest_revision_id;
                }
            }

            // 2. Fetch assets for that specific revision
            updateStatus(`Fetching project ${projectId} (Revision ${revisionId}) assets...`, "info");
            const assetsRes = await fetch(`/api/v1/projects/${projectId}/revisions/${revisionId}/assets`);
            if (!assetsRes.ok) throw new Error("Failed to fetch project assets");
            const assetsData = await assetsRes.json();
            
            fetchedAssets = assetsData.assets || [];
            
            // Look for index.html or find the first html file to display in the editor
            const mainFile = fetchedAssets.find(a => a.path === 'index.html') || fetchedAssets.find(a => a.path.endsWith('.html'));
            
            if (mainFile) {
                codeInput.value = mainFile.content;
            } else if (fetchedAssets.length > 0) {
                codeInput.value = fetchedAssets[0].content;
            }
            
            updateStatus(`Successfully fetched ${fetchedAssets.length} assets!`, "success");
            checkInputs();

            // Play notification sound
            const audio = new Audio('/audio_notification.mp3');
            audio.play().catch(e => console.log("Audio play deferred", e));
            
        } catch (err) {
            console.error("Internal fetch failed:", err);
            updateStatus(`Failed: ${err.message}. You can still paste code manually.`, "error");
        }
    });

    zipBtn.addEventListener('click', async () => {
        const zip = new JSZip();
        
        if (fetchedAssets.length > 0) {
            // Use the actual fetched assets structure
            fetchedAssets.forEach(asset => {
                zip.file(asset.path, asset.content);
            });
        } else {
            // Fallback to manual input if no assets were fetched
            zip.file("index.html", codeInput.value);
        }
        
        const content = await zip.generateAsync({ type: "blob" });
        const downloadUrl = URL.createObjectURL(content);
        
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = "websim-project.zip";
        a.click();
        
        updateStatus("Full project package created and download started.", "success");
    });

    htmlBtn.addEventListener('click', () => {
        const html = codeInput.value;
        const blob = new Blob([html], { type: 'text/html' });
        const downloadUrl = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = "websim-project.html";
        a.click();
        
        updateStatus("HTML file download started.", "success");
    });

    return {
        checkInputs
    };
}

