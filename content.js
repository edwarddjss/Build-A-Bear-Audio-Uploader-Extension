/**
 * Build-A-Bear Audio Uploader - Content Script
 * Handles UI injection, file processing, and recording automation.
 */

// Configuration
const CONFIG = {
    SELECTORS: {
        RECORD_BTN: ['.record', 'button.start-recording', 'button[class*="record"]'],
        STOP_BTN: ['.stop', 'button[class*="stop"]', 'button[aria-label="Stop"]', 'button[title="Stop"]'],
        CONTAINER: ['.record-your-voice-container', '.card-body']
    },
    COLORS: {
        PRIMARY: '#009cde',
        TEXT: '#333333',
        BG: '#f8f9fa'
    },
    TIMING: {
        MIN_DURATION: 2000 // Minimum recording time before stop (ms)
    }
};

// --- State ---

let isUploadInProgress = false; // Track if we're doing an automated upload

// --- Utilities ---

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function findElement(selectors, root = document) {
    for (const selector of selectors) {
        const el = root.querySelector(selector);
        if (el) return el;
    }
    return null;
}

// --- UI Components ---

function createUI() {
    const container = document.createElement('div');
    container.id = 'bab-injector-ui';
    container.style.cssText = `
        background: ${CONFIG.COLORS.BG};
        border: 1px solid #ced4da;
        padding: 20px;
        border-radius: 8px;
        font-family: 'Gotham', 'Helvetica Neue', Helvetica, Arial, sans-serif;
        color: ${CONFIG.COLORS.TEXT};
        margin: 25px 0;
        width: 100%;
        box-sizing: border-box;
    `;

    container.innerHTML = `
        <h3 style="margin: 0 0 15px 0; color: #1f2a44; font-size: 16px; font-weight: 700;">Upload Audio File</h3>

        <div style="margin-bottom: 20px;">
            <input type="file" id="bab-audio-file" accept=".mp3,.wav,.ogg,.m4a,.aac,.webm,.flac" style="
                width: 100%; 
                padding: 10px; 
                border: 1px solid #ced4da; 
                border-radius: 4px; 
                background: #fff;
                font-size: 13px;
            ">
        </div>
        
        <button id="bab-upload-btn" style="
            background-color: ${CONFIG.COLORS.PRIMARY};
            color: white;
            border: none;
            padding: 12px 20px;
            border-radius: 30px;
            cursor: pointer;
            width: 100%;
            font-weight: 700;
            font-size: 14px;
            text-transform: uppercase;
            letter-spacing: 1px;
            transition: background-color 0.2s;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        ">Use This Audio File</button>
        
        <div id="bab-status" style="margin-top: 15px; font-size: 13px; text-align: center; min-height: 20px; color: #495057;"></div>
    `;

    return container;
}

const statusDiv = {
    el: null,
    set(msg, color = 'black') {
        const el = document.getElementById('bab-status');
        if (el) {
            el.textContent = msg;
            el.style.color = color;
        }
    }
};

// --- Injection Logic ---

function injectShim() {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('inject.js');
    script.onload = function () { this.remove(); };
    (document.head || document.documentElement).appendChild(script);
}

function injectUI() {
    if (document.getElementById('bab-injector-ui')) return;

    // Strategy: Look for the description text inside the recording card
    const description = Array.from(document.querySelectorAll('div, p')).find(el =>
        el.textContent.includes("Say it with a bear and record a special message")
    );

    let targetContainer = null;
    let position = 'append'; // 'append' or 'before' or 'after'

    if (description) {
        const cardBody = description.closest('.card-body') || description.parentElement;
        if (cardBody) {
            // Try to place it after the dropdown selector
            const dropdown = cardBody.querySelector('select');
            if (dropdown && dropdown.parentElement) {
                targetContainer = dropdown.parentElement;
                position = 'after';
            } else {
                targetContainer = description;
                position = 'after';
            }
        }
    }

    // Fallback: Use standard class selectors
    if (!targetContainer) {
        const recordBtnWrapper = findElement(CONFIG.SELECTORS.RECORD_BTN);
        if (recordBtnWrapper) {
            const parent = recordBtnWrapper.closest(CONFIG.SELECTORS.CONTAINER.join(', '));
            if (parent) {
                targetContainer = parent;
                position = 'prepend';
            }
        }
    }

    const ui = createUI();

    if (targetContainer) {
        if (position === 'after') targetContainer.insertAdjacentElement('afterend', ui);
        else if (position === 'prepend') targetContainer.insertBefore(ui, targetContainer.firstChild);
        else targetContainer.appendChild(ui);

    } else {
        // Absolute fallback
        document.body.appendChild(ui);
        ui.style.position = 'fixed';
        ui.style.top = '20px';
        ui.style.left = '20px';
        ui.style.maxWidth = '300px';
        ui.style.zIndex = '99999';
    }
}

// --- Automation Logic ---

function getStopButton() {
    // Precise targeting based on User HTML: <button class="stop">
    const stopBtn = document.querySelector('.stop');

    if (stopBtn) {
        // Check if it's actionable (Visible and Not Disabled)
        const style = window.getComputedStyle(stopBtn);
        const isVisible = style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
        const isEnabled = !stopBtn.hasAttribute('disabled');

        if (isVisible && isEnabled) {
            return stopBtn;
        }
    }
    return null;
}

// --- Main Handler ---

async function handleUpload() {
    const fileInput = document.getElementById('bab-audio-file');
    const file = fileInput.files[0];

    if (!file) {
        statusDiv.set('Error: No file selected.', 'red');
        return;
    }

    // Validate file type (defense in depth - don't rely only on accept attribute)
    if (!file.type.startsWith('audio/')) {
        statusDiv.set('Error: Please select an audio file.', 'red');
        return;
    }

    // Check if a recording already exists - using EXACT class names from site
    // Recording container: div.sound-clips containing article.clip elements
    const soundClips = document.querySelector('div.sound-clips');
    const hasExistingClip = soundClips && soundClips.querySelector('article.clip');

    // Also check for the specific buttons that only appear when recording exists
    const hasDeleteBtn = !!document.querySelector('button.ryvDelete');
    const hasSubmitBtn = !!document.querySelector('button.ryvSubmit');

    if (hasExistingClip || hasDeleteBtn || hasSubmitBtn) {
        statusDiv.set('Recording exists. Delete it or refresh page.', 'orange');
        return;
    }

    // Check if a recording is currently in progress (countdown active)
    const stopBtn = document.querySelector('.stop');
    if (stopBtn) {
        const style = window.getComputedStyle(stopBtn);
        const isStopVisible = style.display !== 'none' && style.visibility !== 'hidden';
        if (isStopVisible) {
            statusDiv.set('Recording in progress. Stop it first.', 'orange');
            return;
        }
    }

    statusDiv.set('Preparing...', '#666');
    isUploadInProgress = true;

    try {
        const arrayBuffer = await file.arrayBuffer();

        // 1. Get Duration
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
        const duration = audioBuffer.duration;

        // Validate duration - Build-A-Bear max is 30 seconds
        if (duration > 30) {
            statusDiv.set(`Audio is ${Math.ceil(duration)}s (max 30s). Trim it first, then re-upload.`, 'red');
            audioCtx.close();
            isUploadInProgress = false;
            return;
        }

        // Close AudioContext - we're done with it
        audioCtx.close();

        // 2. Send to shim
        window.postMessage({
            type: 'BAB_INJECT_AUDIO',
            data: arrayBuffer,
            mimeString: file.type
        }, '*');

        // Safety Buffer
        await sleep(200);

        statusDiv.set('Working...', '#666');

        // Hide the audio quality tester BEFORE clicking record
        hideAudioQualityWarning();

        // Ensure mic buttons are visible for this upload (may have been hidden from previous upload)
        showMicButtons();

        // Small delay to let CSS changes take effect
        await sleep(50);

        // 3. Prepare Automation - find record button AFTER showing it
        const recordBtn = document.querySelector('.record');
        if (!recordBtn) {
            statusDiv.set('Please click the Record button manually.', 'orange');
            return;
        }

        // Click Record
        recordBtn.click();

        // Wait the minimum time required by the site
        await sleep(CONFIG.TIMING.MIN_DURATION);

        // Stop Sequence
        let stopped = false;
        for (let i = 0; i < 20; i++) {
            const stopBtn = getStopButton();

            if (stopBtn) {
                stopBtn.click();

                // Wait a moment for the recording to appear
                await sleep(500);

                // Scroll down to show the recording
                const recording = document.querySelector('[class*="player"]') ||
                    document.querySelector('audio') ||
                    document.querySelector('.recording');
                if (recording) {
                    recording.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }

                statusDiv.set('Done! Click Submit below.', 'green');

                // Hide mic buttons to prevent duplicate recordings
                hideMicButtons();

                stopped = true;
                break;
            }
            await sleep(250);
        }

        if (!stopped) {
            statusDiv.set('Please click Stop manually.', 'orange');
        }

        isUploadInProgress = false;

    } catch (err) {
        isUploadInProgress = false;
        if (err.message.includes('Unable to decode')) {
            statusDiv.set('Unsupported format. Use MP3, WAV, M4A, or OGG.', 'red');
        } else {
            statusDiv.set('Error: ' + err.message, 'red');
        }
    }
}

// --- Audio Quality Warning Control ---

// Inject a style tag to hide .ryv-tester with CSS (more robust than inline styles)
let audioQualityStyleTag = null;

function hideAudioQualityWarning() {
    if (audioQualityStyleTag) return; // Already hidden

    audioQualityStyleTag = document.createElement('style');
    audioQualityStyleTag.id = 'bab-hide-ryv-tester';
    audioQualityStyleTag.textContent = '.ryv-tester { display: none !important; }';
    document.head.appendChild(audioQualityStyleTag);
}

function showAudioQualityWarning() {
    if (audioQualityStyleTag) {
        audioQualityStyleTag.remove();
        audioQualityStyleTag = null;
    }
}

// --- Mic Button Control ---

let micButtonStyleTag = null; // Track if WE hid the button via CSS

function hideMicButtons() {
    if (micButtonStyleTag) return; // Already hidden

    micButtonStyleTag = document.createElement('style');
    micButtonStyleTag.id = 'bab-hide-mic-buttons';
    // Only hide record button, NOT stop button (we need stop button during upload)
    micButtonStyleTag.textContent = 'button.record { display: none !important; }';
    document.head.appendChild(micButtonStyleTag);
}

function showMicButtons() {
    if (micButtonStyleTag) {
        micButtonStyleTag.remove();
        micButtonStyleTag = null;
    }
}

function checkAndRestoreMicButtons() {
    // If no recording exists anymore
    const hasRecording = document.querySelector('button.ryvDelete') ||
        document.querySelector('button.ryvSubmit') ||
        document.querySelector('div.sound-clips article.clip');

    if (!hasRecording) {
        // Restore mic buttons if we hid them
        if (micButtonStyleTag) {
            showMicButtons();
        }

        // Clear stale messages if showing
        const currentStatus = document.getElementById('bab-status');
        if (currentStatus) {
            const msg = currentStatus.textContent;
            if (msg === 'Recording exists. Delete it or refresh page.' ||
                msg === 'Done! Click Submit below.') {
                statusDiv.set('');
            }
        }
    }
}

// Track if stop button was visible last check
let wasStopButtonVisible = false;

function checkRecordingEnded() {
    // Don't interfere during our upload process
    if (isUploadInProgress) return;

    const stopBtn = document.querySelector('.stop');
    let isStopVisible = false;

    if (stopBtn) {
        const style = window.getComputedStyle(stopBtn);
        isStopVisible = style.display !== 'none' && style.visibility !== 'hidden';
    }

    // If stop button was visible but now isn't, recording ended
    // Only clear if it's our "recording in progress" warning
    if (wasStopButtonVisible && !isStopVisible) {
        const currentStatus = document.getElementById('bab-status');
        if (currentStatus && currentStatus.textContent === 'Recording in progress. Stop it first.') {
            statusDiv.set('');
        }
    }

    wasStopButtonVisible = isStopVisible;
}

// --- Initialization ---

function init() {
    injectShim();
    // Run injection periodically to handle dynamic site navigation (SPA)
    setInterval(injectUI, 1000);
    injectUI(); // Initial run

    // Watch for recording deletion to restore mic buttons
    setInterval(checkAndRestoreMicButtons, 1000);

    // Watch for recording to end (countdown finishes)
    setInterval(checkRecordingEnded, 500);

    // Delegation for click events
    document.body.addEventListener('click', (e) => {
        // Handle our upload button
        if (e.target && e.target.id === 'bab-upload-btn') {
            handleUpload();
            return;
        }

        // If user MANUALLY clicks the Record button (not during our upload),
        // restore audio quality warning - they're choosing to use their mic
        if (e.target && e.target.closest('button.record') && !isUploadInProgress) {
            showAudioQualityWarning();
        }

        // If user clicks Stop button, clear our "recording in progress" message
        if (e.target && e.target.closest('button.stop') && !isUploadInProgress) {
            const currentStatus = document.getElementById('bab-status');
            if (currentStatus && currentStatus.textContent === 'Recording in progress. Stop it first.') {
                statusDiv.set('');
            }
        }
    });

    // Handle file selection
    document.body.addEventListener('change', (e) => {
        if (e.target && e.target.id === 'bab-audio-file') {
            // Check if a recording is currently in progress
            const stopBtn = document.querySelector('.stop');
            if (stopBtn) {
                const style = window.getComputedStyle(stopBtn);
                const isStopVisible = style.display !== 'none' && style.visibility !== 'hidden';
                if (isStopVisible) {
                    // Clear the file selection and warn user
                    e.target.value = '';
                    statusDiv.set('Recording in progress. Stop it first.', 'orange');
                    return;
                }
            }
            statusDiv.set(''); // Clear any previous status
        }
    });
}

init();
