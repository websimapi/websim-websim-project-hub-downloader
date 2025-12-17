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
            updateStatus("Please enter a valid WebSim URL.", "error");
            return;
        }

        updateStatus("Attempting to fetch... Note: Browser CORS may block direct fetching of external sites.", "info");
        
        try {
            // Note: In a browser environment, you can't fetch a different domain (websim.ai) 
            // unless the server allows it via CORS. WebSim typically doesn't allow cross-origin 
            // script-based fetching for source code extraction.
            // However, we provide the instruction to the user.
            
            const response = await fetch(url);
            if (!response.ok) throw new Error("CORS or Network error");
            const html = await response.text();
            codeInput.value = html;
            updateStatus("Successfully fetched project HTML!", "success");
            checkInputs();
        } catch (err) {
            updateStatus("CORS restricted. Please manually copy the source code of the project (Ctrl+U) and paste it below.", "error");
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

