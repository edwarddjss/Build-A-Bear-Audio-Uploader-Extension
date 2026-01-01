/**
 * Build-A-Bear Audio Uploader - Injection Shim
 *
 * This script intercepts the MediaRecorder API to allow injecting
 * pre-recorded audio instead of live microphone input.
 *
 * How it works:
 * 1. Content script stages a blob via postMessage (BAB_INJECT_AUDIO)
 * 2. When MediaRecorder.stop() is called, we deliver our blob instead
 * 3. The site receives our audio as if it was recorded from the mic
 */

(function() {
    'use strict';

    // Prevent double-injection
    if (window.__BAB_SHIM_LOADED__) return;
    window.__BAB_SHIM_LOADED__ = true;

    // =========================================================================
    // STATE
    // =========================================================================

    window.BAB_INJECTED_BLOB = null;

    // =========================================================================
    // MESSAGE HANDLING
    // =========================================================================

    window.addEventListener('message', function(event) {
        if (!event.data || event.source !== window) return;

        switch (event.data.type) {
            case 'BAB_INJECT_AUDIO':
                const { data, mimeString } = event.data;
                window.BAB_INJECTED_BLOB = new Blob([data], {
                    type: mimeString || 'audio/webm'
                });
                break;

            case 'BAB_CLEAR_AUDIO':
                window.BAB_INJECTED_BLOB = null;
                break;
        }
    });

    // =========================================================================
    // MEDIARECORDER PATCHES
    // =========================================================================

    const NativeMediaRecorder = window.MediaRecorder;
    const nativeStart = NativeMediaRecorder.prototype.start;
    const nativeStop = NativeMediaRecorder.prototype.stop;

    /**
     * Patched start() method.
     * Handles the case where recorder is inactive (after previous stop)
     * but we need to "fake" a recording for injection.
     */
    NativeMediaRecorder.prototype.start = function(timeslice) {
        // If blob is staged and recorder can't start normally, fake it
        if (window.BAB_INJECTED_BLOB && this.state === 'inactive') {
            this.__babFakeRecording = true;
            return; // Don't call native - it would fail
        }

        // If already recording (e.g., after our injection corrupted state), ignore
        if (this.state === 'recording') {
            return;
        }

        return nativeStart.call(this, timeslice);
    };

    /**
     * Patched stop() method.
     * If a blob is staged, delivers that instead of the recorded audio.
     */
    NativeMediaRecorder.prototype.stop = function() {
        const isFakeRecording = this.__babFakeRecording;
        this.__babFakeRecording = false;

        // If no blob staged, use native behavior
        if (!window.BAB_INJECTED_BLOB) {
            return nativeStop.call(this);
        }

        // Capture and clear the staged blob
        const blob = window.BAB_INJECTED_BLOB;
        window.BAB_INJECTED_BLOB = null;

        // Capture current handlers
        const ondataavailable = this.ondataavailable;
        const onstop = this.onstop;

        // Clear handlers to prevent native events from firing
        this.ondataavailable = null;
        this.onstop = null;

        // Call native stop only if actually recording (not fake)
        if (this.state === 'recording' && !isFakeRecording) {
            try {
                nativeStop.call(this);
            } catch (e) {
                // May already be stopped
            }
        }

        // Deliver our blob asynchronously (matching native MediaRecorder behavior)
        setTimeout(() => {
            const dataEvent = new BlobEvent('dataavailable', { data: blob });

            // Call ondataavailable handler directly (don't use dispatchEvent to avoid duplicates)
            if (ondataavailable) {
                try {
                    ondataavailable.call(this, dataEvent);
                } catch (e) {
                }
            }

            // Restore handlers for future use
            this.ondataavailable = ondataavailable;
            this.onstop = onstop;

            // Fire stop event
            setTimeout(() => {
                const stopEvent = new Event('stop');
                if (onstop) {
                    try {
                        onstop.call(this, stopEvent);
                    } catch (e) {
                    }
                }
            }, 0);
        }, 0);
    };


})();
