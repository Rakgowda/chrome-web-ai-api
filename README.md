# chrome-web-ai-api

A no-build playground for Chrome's **built-in AI APIs**, which run on-device with Gemini Nano.

| Tab | API | What it does |
| --- | --- | --- |
| Prompt | `LanguageModel` | Multi-turn chat with a system prompt, temperature/top-K, streaming and a context-usage meter |
| Summarizer | `Summarizer` | key-points / tldr / teaser / headline, in markdown or plain text, short to long |
| Translator | `Translator` | Translation between 25 languages, with a swap button and streaming |
| Language Detector | `LanguageDetector` | Top 5 guesses with confidence; can send the text on to the Translator |
| Writer | `Writer` | Drafts text from a task, with tone, format and length |
| Rewriter | `Rewriter` | Rewrites text more formal or casual, shorter or longer, with optional instructions |
| Proofreader | `Proofreader` | Shows corrections inline and applies them in one click |

Common features:
- A live availability badge for every API (`available`, `downloadable`, `downloading`, `unavailable`, `not supported`)
- A model-download progress bar
- A **Stop** button that cancels the request through `AbortSignal`
- Instances are cached and only recreated when their options change
- **Ctrl/Cmd+Enter** runs the current tab
- The last-used tab is remembered
- Dark mode
- Clear messages for errors such as a missing user gesture, input over quota or an unsupported browser

## Run

The APIs need a secure context, so serve the folder from `localhost` or over HTTPS:

```sh
python3 -m http.server 8000
# open http://localhost:8000 in desktop Chrome
```

## Requirements

- Desktop Chrome 138+ (Windows, macOS, Linux, or ChromeOS on a Chromebook Plus)
- About 22 GB of free disk space, and a GPU with more than 4 GB VRAM or a CPU with 16 GB RAM
- Summarizer, Translator and Language Detector ship by default. The Prompt API, Writer, Rewriter and Proofreader may need these, depending on your Chrome version:
  - `chrome://flags/#prompt-api-for-gemini-nano`
  - `chrome://flags/#writer-api-for-gemini-nano`
  - `chrome://flags/#rewriter-api-for-gemini-nano`
  - `chrome://flags/#proofreader-api-for-gemini-nano`
  - `chrome://flags/#optimization-guide-on-device-model` (set to *Enabled BypassPerfRequirement* on lower-end hardware)
- Check model status at `chrome://on-device-internals`.

The first time you use an API, Chrome downloads the model. That download has to start from a click, so press the button again if you see a `NotAllowedError`.

## Structure

```
index.html     UI
css/styles.css Styles (light and dark)
js/app.js      All API logic
```
