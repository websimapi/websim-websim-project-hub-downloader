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

    fetchBtn.addEventListener('click', async () => {
        const url = urlInput.value.trim();
        if (!url) {
            updateStatus("Please enter a valid URL.", "error");
            return;
        }

        updateStatus("Attempting to fetch via CORS proxy...", "info");
        
        try {
            // Using allorigins.win to bypass CORS restrictions
            const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
            const response = await fetch(proxyUrl);
            
            if (!response.ok) throw new Error("Proxy service unavailable");
            
            const data = await response.json();
            const html = data.contents;
            
            if (!html) throw new Error("No content found at this URL");
            
            codeInput.value = html;
            updateStatus("Successfully fetched project HTML via proxy!", "success");
            checkInputs();

            // Play notification sound
            const audio = new Audio('/audio_notification.mp3');
            audio.play().catch(e => console.log("Audio play deferred until user interaction", e));
            
        } catch (err) {
            console.error("Fetch failed:", err);
            updateStatus("Proxy fetch failed. Please manually copy the source code (Ctrl+U) and paste it below.", "error");
        }
    });

    zipBtn.addEventListener('click', async () => {
        const html = codeInput.value;
        const zip = new JSZip();
        
        // Create basic structure
        zip.file("index.html", html);
        
        // Generate Zip
        const content = await zip.generateAsync({ type: "blob" });
        const downloadUrl = URL.createObjectURL(content);
        
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = "websim-project.zip";
        a.click();
        
        updateStatus("Project zipped and download started.", "success");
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

