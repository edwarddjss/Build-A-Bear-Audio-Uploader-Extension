# Build-A-Bear Audio Uploader

A Chrome Extension that allows you to upload pre-recorded audio files to the Build-A-Bear "Record Your Voice" feature instead of using your microphone.

## Features

- **Upload Audio**: Select any audio file (MP3, WAV, M4A, OGG, etc.) from your computer
- **Automatic Processing**: The extension handles the recording simulation automatically
- **Native UI**: Integrated directly into the Build-A-Bear recording card
- **Privacy First**: All processing happens locally in your browser

## Installation

### From Chrome Web Store
*(Coming soon)*

### Manual Installation (Developer Mode)
1. Download or clone this repository
2. Open Chrome and go to `chrome://extensions`
3. Enable **Developer Mode** (toggle in top right)
4. Click **Load unpacked**
5. Select the extension folder

## Usage

1. Go to the Build-A-Bear website and navigate to the "Record Your Voice" step
2. Look for the "Upload Audio File" section (added by the extension)
3. Select your audio file (max 30 seconds)
4. Click **Use This Audio File**
5. The extension will automatically process and inject your audio
6. Click the site's **Submit** button when done

## Limitations

- Audio files must be 30 seconds or less (Build-A-Bear's limit)
- Only works on buildabear.com

## Privacy

This extension operates entirely locally. No data is collected, stored, or transmitted to external servers. See [PRIVACY.md](PRIVACY.md) for details.

## Support

If you encounter issues, please [open an issue](https://github.com/edwarddjss/Build-A-Bear-Audio-Uploader-Extension/issues) on GitHub.
