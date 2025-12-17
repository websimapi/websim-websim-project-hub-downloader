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

    fetchBtn.addEventListener('click', async () => {
        const url = urlInput.value.trim();
        if (!url) {
            updateStatus("Please enter a valid URL.", "error");
            return;
        }

        // Try to extract project ID from various WebSim URL formats
        // Matches: /p/[id], /@[user]/[slug], or just the [id]
        let projectId = '';
        const pMatch = url.match(/\/p\/([a-zA-Z0-9_-]+)/);
        const slugMatch = url.match(/\/@[a-zA-Z0-9_-]+\/([a-zA-Z0-9_-]+)/);
        
        if (pMatch) projectId = pMatch[1];
        else if (slugMatch) projectId = slugMatch[1];
        else projectId = url.split('/').pop();

        updateStatus(`Fetching project ${projectId} internally...`, "info");
        
        try {
            // 1. Fetch project details to get the latest revision
            const projectRes = await fetch(`/api/v1/projects/${projectId}`);
            if (!projectRes.ok) throw new Error("Project not found or private");
            const projectData = await projectRes.json();
            
            const revisionId = projectData.project.latest_revision_id;
            
            // 2. Fetch assets for that revision
            updateStatus(`Fetching revision ${revisionId} assets...`, "info");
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

