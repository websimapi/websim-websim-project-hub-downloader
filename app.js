import { createIcons, Layers, RefreshCw, Rss, Share2, Download, Archive, FileCode, X, DollarSign, ExternalLink } from 'lucide';
import { setupCommentsAPI } from './comments-api.js';
import { setupDownloader } from './downloader.js';

// Initialize Lucide Icons
createIcons({
    icons: { Layers, RefreshCw, Rss, Share2, Download, Archive, FileCode, X, DollarSign, ExternalLink }
});

const UI = {
    commentList: document.getElementById('commentList'),
    refreshBtn: document.getElementById('refreshComments'),
    shareBtn: document.getElementById('shareProjectBtn'),
    userProfile: document.getElementById('userProfile'),
    tabs: document.querySelectorAll('.tab-btn'),
    modal: {
        overlay: document.getElementById('modalOverlay'),
        title: document.getElementById('modalTitle'),
        content: document.getElementById('modalContent'),
        close: document.getElementById('closeModal')
    }
};

let currentTab = 'all';

async function init() {
    const commentsAPI = await setupCommentsAPI();
    const downloader = setupDownloader();

    // Fetch User Info
    try {
        const user = await window.websim.getCurrentUser();
        UI.userProfile.innerHTML = `
            <span class="username">${user.username}</span>
            <img src="${user.avatar_url}" alt="${user.username}" class="avatar">
        `;
    } catch (e) {
        console.error("Failed to load user info", e);
    }

    // Refresh Comments Handler
    const refresh = async () => {
        UI.commentList.innerHTML = '<div class="loader">Refreshing...</div>';
        const comments = await commentsAPI.getComments(currentTab);
        renderComments(comments);
    };

    UI.refreshBtn.addEventListener('click', refresh);

    // Tab Handlers
    UI.tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            UI.tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            currentTab = tab.dataset.tab;
            refresh();
        });
    });

    // Share Project Handler
    UI.shareBtn.addEventListener('click', () => {
        window.websim.postComment({
            content: "Check out my latest WebSim project! 🚀\n\n[Project Link](https://websim.ai/p/...)",
            credits: 0
        });
    });

    // Modal Close
    UI.modal.close.addEventListener('click', () => {
        UI.modal.overlay.classList.add('hidden');
    });

    // Real-time updates
    window.websim.addEventListener('comment:created', (event) => {
        // If it's a new top-level comment, prepend it
        if (!event.comment.parent_comment_id) {
            refresh();
        }
    });

    // Initial Load
    refresh();
}

function renderComments(comments) {
    if (!comments || comments.length === 0) {
        UI.commentList.innerHTML = '<div class="loader">No projects shared yet.</div>';
        return;
    }

    UI.commentList.innerHTML = '';
    comments.forEach(c => {
        const comment = c.comment;
        const card = document.createElement('div');
        card.className = `comment-card ${comment.card_data?.type === 'tip_comment' ? 'is-tip' : ''}`;
        
        const isTip = comment.card_data?.type === 'tip_comment';
        const tipAmount = comment.card_data?.credits_spent || 0;

        // Simple URL parsing to find WebSim projects
        const webSimUrlRegex = /https?:\/\/websim\.ai\/p\/[a-zA-Z0-9_-]+/g;
        const urls = comment.raw_content.match(webSimUrlRegex) || [];

        let linkPreviewHtml = '';
        if (urls.length > 0) {
            linkPreviewHtml = `
                <div class="project-link-preview">
                    <div class="link-info">
                        <a href="${urls[0]}" target="_blank" class="link-url">${urls[0]}</a>
                    </div>
                    <button class="icon-btn use-link-btn" data-url="${urls[0]}">
                        <i data-lucide="download"></i> Use
                    </button>
                </div>
            `;
        }

        card.innerHTML = `
            ${isTip ? `<div class="tip-badge"><i data-lucide="dollar-sign"></i> Tipped ${tipAmount}</div>` : ''}
            <div class="comment-header">
                <div class="comment-author">
                    <img src="${comment.author.avatar_url}" class="avatar" style="width:20px;height:20px;">
                    <span>${comment.author.username}</span>
                </div>
                <div class="comment-date">${new Date(comment.created_at).toLocaleDateString()}</div>
            </div>
            <div class="comment-content">
                ${comment.raw_content}
            </div>
            ${linkPreviewHtml}
        `;

        UI.commentList.appendChild(card);
        
        // Add listener for the "Use" button
        const useBtn = card.querySelector('.use-link-btn');
        if (useBtn) {
            useBtn.addEventListener('click', () => {
                document.getElementById('projectUrlInput').value = useBtn.dataset.url;
                document.getElementById('projectUrlInput').scrollIntoView({ behavior: 'smooth' });
            });
        }
    });

    // Re-run Lucide
    createIcons({
        icons: { Download, DollarSign }
    });
}

init();

