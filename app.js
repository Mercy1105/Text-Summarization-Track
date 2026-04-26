import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.14.0';

// Configure Transformers.js
env.allowLocalModels = false; // Prevent it from trying to load from local file system

// State
let summarizer = null;
let isModelReady = false;
let isSummarizing = false;

// DOM Elements
const elements = {
    // Nav
    navSummarizer: document.getElementById('nav-summarizer'),
    navHistory: document.getElementById('nav-history'),
    viewSummarizer: document.getElementById('view-summarizer'),
    viewHistory: document.getElementById('view-history'),
    
    // Status
    modelStatus: document.getElementById('model-status'),
    statusIndicator: document.querySelector('.status-indicator'),
    statusText: document.querySelector('.status-text'),
    
    // Editor
    inputText: document.getElementById('input-text'),
    wordCount: document.getElementById('input-word-count'),
    clearBtn: document.getElementById('clear-input-btn'),
    summarizeBtn: document.getElementById('summarize-btn'),
    lengthSelect: document.getElementById('summary-length'),
    fileUpload: document.getElementById('file-upload'),
    uploadBtn: document.getElementById('upload-btn'),
    
    // Result
    resultArea: document.getElementById('result-area'),
    outputText: document.getElementById('output-text'),
    copyBtn: document.getElementById('copy-summary-btn'),
    saveBtn: document.getElementById('save-summary-btn'),
    exportBtn: document.getElementById('export-summary-btn'),
    summaryStats: document.getElementById('summary-stats'),
    
    // History
    historyList: document.getElementById('history-list'),
    clearHistoryBtn: document.getElementById('clear-history-btn'),
    historySearch: document.getElementById('history-search')
};

// Initialize Application
async function init() {
    setupEventListeners();
    loadHistory();
    
    try {
        // Load the AI model
        elements.statusText.textContent = 'Loading AI Model (Approx 30MB)...';
        summarizer = await pipeline('summarization', 'Xenova/distilbart-cnn-6-6', {
            progress_callback: (x) => {
                if (x.status === 'progress') {
                    elements.statusText.textContent = `Loading... ${Math.round(x.progress)}%`;
                }
            }
        });
        
        isModelReady = true;
        elements.statusIndicator.classList.remove('loading');
        elements.statusIndicator.classList.add('ready');
        elements.statusText.textContent = 'Model Ready';
        
        checkInputValid(); // Enable button if there's already text
    } catch (error) {
        console.error('Failed to load model:', error);
        elements.statusText.textContent = 'Failed to load model.';
        elements.statusIndicator.style.backgroundColor = 'var(--danger)';
    }
}

// Event Listeners
function setupEventListeners() {
    // Navigation
    elements.navSummarizer.addEventListener('click', (e) => {
        e.preventDefault();
        switchView('summarizer');
    });
    
    elements.navHistory.addEventListener('click', (e) => {
        e.preventDefault();
        switchView('history');
        loadHistory();
    });
    
    // Editor
    elements.inputText.addEventListener('input', () => {
        updateWordCount();
        checkInputValid();
    });
    
    elements.clearBtn.addEventListener('click', () => {
        elements.inputText.value = '';
        updateWordCount();
        checkInputValid();
        elements.resultArea.classList.add('hidden');
    });
    
    elements.summarizeBtn.addEventListener('click', generateSummary);
    
    // File Upload
    elements.uploadBtn.addEventListener('click', () => {
        elements.fileUpload.click();
    });
    
    elements.fileUpload.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        const reader = new FileReader();
        reader.onload = (event) => {
            elements.inputText.value = event.target.result;
            updateWordCount();
            checkInputValid();
        };
        reader.readAsText(file);
    });
    
    // Results
    elements.copyBtn.addEventListener('click', async () => {
        const text = elements.outputText.textContent;
        if (text) {
            await navigator.clipboard.writeText(text);
            const icon = elements.copyBtn.querySelector('i');
            icon.className = 'ph ph-check';
            setTimeout(() => icon.className = 'ph ph-copy', 2000);
        }
    });
    
    elements.exportBtn.addEventListener('click', () => {
        const text = elements.outputText.textContent;
        if (text) {
            const blob = new Blob([text], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `summary-${new Date().toISOString().slice(0,10)}.txt`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }
    });
    
    elements.saveBtn.addEventListener('click', () => {
        saveCurrentToHistory();
        const icon = elements.saveBtn.querySelector('i');
        icon.className = 'ph-fill ph-bookmark-simple';
        setTimeout(() => icon.className = 'ph ph-bookmark-simple', 2000);
    });
    
    // History
    elements.clearHistoryBtn.addEventListener('click', clearHistory);
    elements.historySearch.addEventListener('input', (e) => loadHistory(e.target.value));
}

// View Management
function switchView(view) {
    if (view === 'summarizer') {
        elements.navSummarizer.classList.add('active');
        elements.navHistory.classList.remove('active');
        elements.viewSummarizer.classList.add('active');
        elements.viewHistory.classList.remove('active');
    } else {
        elements.navHistory.classList.add('active');
        elements.navSummarizer.classList.remove('active');
        elements.viewHistory.classList.add('active');
        elements.viewSummarizer.classList.remove('active');
    }
}

// Editor Logic
function updateWordCount() {
    const text = elements.inputText.value.trim();
    const count = text ? text.split(/\s+/).length : 0;
    elements.wordCount.textContent = `${count} words`;
}

function checkInputValid() {
    const text = elements.inputText.value.trim();
    // Enable if model is ready, not currently running, and text is > 20 words
    const count = text ? text.split(/\s+/).length : 0;
    elements.summarizeBtn.disabled = !isModelReady || isSummarizing || count < 20;
    
    if (count > 0 && count < 20) {
        elements.wordCount.style.color = 'var(--danger)';
    } else {
        elements.wordCount.style.color = '';
    }
}

// Summary Generation
async function generateSummary() {
    if (!isModelReady) return;
    
    const text = elements.inputText.value.trim();
    if (!text) return;
    
    isSummarizing = true;
    checkInputValid();
    
    // Update UI for loading
    elements.summarizeBtn.classList.add('loading');
    elements.resultArea.classList.add('hidden');
    
    try {
        // Truncate text to max ~800 words to prevent model context size errors (DistilBART max 1024 tokens)
        const wordArr = text.split(/\s+/);
        let processedText = text;
        if (wordArr.length > 800) {
            processedText = wordArr.slice(0, 800).join(' ');
            console.warn("Input text truncated to 800 words to fit model context limits.");
        }

        const words = processedText.split(/\s+/).length;
        const lengthOption = elements.lengthSelect.value;
        
        let ratio = 0.3; // medium
        if (lengthOption === 'short') ratio = 0.15;
        if (lengthOption === 'long') ratio = 0.5;
        
        const targetWords = Math.max(20, Math.floor(words * ratio)); 
        
        // Run Transformers.js pipeline
        const result = await summarizer(processedText, {
            max_new_tokens: targetWords,
            temperature: 0.7,
            repetition_penalty: 1.2
        });
        
        const summaryText = result[0].summary_text.trim();
        displaySummary(processedText, summaryText);
        
    } catch (error) {
        console.error('Summarization Error:', error);
        alert(`An error occurred: ${error.message || 'Please try again.'}\n\nNote: Make sure you are running the app on a local web server (using run.bat), not just double-clicking the file.`);
    } finally {
        isSummarizing = false;
        elements.summarizeBtn.classList.remove('loading');
        checkInputValid();
    }
}

function displaySummary(original, summary) {
    elements.outputText.textContent = summary;
    
    // Calculate stats
    const origLength = original.length;
    const sumLength = summary.length;
    const reduction = Math.round((1 - (sumLength / origLength)) * 100);
    
    elements.summaryStats.innerHTML = `
        <div class="stat-item">
            <i class="ph ph-text-align-left"></i>
            <span>Original: <span class="stat-value">${original.split(/\s+/).length} words</span></span>
        </div>
        <div class="stat-item">
            <i class="ph ph-text-align-justify"></i>
            <span>Summary: <span class="stat-value">${summary.split(/\s+/).length} words</span></span>
        </div>
        <div class="stat-item">
            <i class="ph ph-trend-down"></i>
            <span>Reduction: <span class="stat-value">${reduction}%</span></span>
        </div>
    `;
    
    elements.resultArea.classList.remove('hidden');
    
    // Auto-save to history
    saveToHistory(original, summary, reduction);
}

// History Tracking
function getHistory() {
    const data = localStorage.getItem('summatrack_history');
    return data ? JSON.parse(data) : [];
}

function saveToHistory(original, summary, reduction) {
    const history = getHistory();
    const newEntry = {
        id: Date.now().toString(),
        date: new Date().toISOString(),
        original: original,
        summary: summary,
        reduction: reduction
    };
    
    // Add to beginning
    history.unshift(newEntry);
    localStorage.setItem('summatrack_history', JSON.stringify(history));
}

function saveCurrentToHistory() {
    // Manual save button logic, if needed (already auto-saving)
}

function clearHistory() {
    if(confirm('Are you sure you want to delete all history?')) {
        localStorage.removeItem('summatrack_history');
        loadHistory();
    }
}

function loadHistory(searchQuery = '') {
    const history = getHistory();
    const container = elements.historyList;
    container.innerHTML = '';
    
    const filtered = history.filter(item => {
        if (!searchQuery) return true;
        const q = searchQuery.toLowerCase();
        return item.summary.toLowerCase().includes(q) || item.original.toLowerCase().includes(q);
    });
    
    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="ph ph-ghost"></i>
                <h3>No History Found</h3>
                <p>${searchQuery ? 'No summaries match your search.' : 'You haven\'t summarized anything yet.'}</p>
            </div>
        `;
        return;
    }
    
    filtered.forEach(item => {
        const date = new Date(item.date).toLocaleDateString(undefined, {
            year: 'numeric', month: 'short', day: 'numeric',
            hour: '2-digit', minute:'2-digit'
        });
        
        const card = document.createElement('div');
        card.className = 'history-card';
        card.innerHTML = `
            <div class="hc-header">
                <div class="hc-date">
                    <i class="ph ph-calendar-blank"></i>
                    ${date}
                </div>
                <button class="icon-btn delete-btn" data-id="${item.id}" title="Delete">
                    <i class="ph ph-trash"></i>
                </button>
            </div>
            <div class="hc-content">
                <div class="hc-summary">${item.summary}</div>
                <div class="hc-original">"${item.original}"</div>
            </div>
            <div class="hc-footer">
                <div class="hc-stats">-${item.reduction}% Length</div>
                <button class="icon-btn load-btn" data-id="${item.id}" title="Open in Editor">
                    <i class="ph ph-arrow-square-out"></i>
                </button>
            </div>
        `;
        container.appendChild(card);
    });
    
    // Add Event Listeners to generated buttons
    document.querySelectorAll('.delete-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            deleteHistoryItem(id);
        });
    });
    
    document.querySelectorAll('.load-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            loadToEditor(id);
        });
    });
}

function deleteHistoryItem(id) {
    let history = getHistory();
    history = history.filter(item => item.id !== id);
    localStorage.setItem('summatrack_history', JSON.stringify(history));
    loadHistory(elements.historySearch.value);
}

function loadToEditor(id) {
    const history = getHistory();
    const item = history.find(i => i.id === id);
    
    if (item) {
        switchView('summarizer');
        elements.inputText.value = item.original;
        updateWordCount();
        displaySummary(item.original, item.summary);
    }
}

// Start
init();
