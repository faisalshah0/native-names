# Native Names

[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

English text-to-speech guesses at names from other languages. Native Names finds those names in your script, writes each one in its own script (Kyoto becomes 京都, Fatima becomes فاطمة), and has a multilingual voice read the result. Your captions keep the English spelling.

**Try it:** https://faisalshah0.github.io/native-names/

## What it does

1. Paste an English script and press **Find the names**.
2. Check each name. Hear it, correct it, untick it, or add one that was missed.
3. Record. Each sentence is its own take, so you can redo one line without paying for the rest.
4. Download the narration (WAV) and captions timed to it (SRT).

## How it uses Pollinations

| Step | Endpoint | Model |
|---|---|---|
| Find names and their native spelling | `/v1/chat/completions` | `openai/gpt-5.4-nano` |
| Speak names and lines | `/v1/audio/speech` | `microsoft/mai-voice-2.1` |

Visitors sign in with the `<polli-connect>` button and pay from their own balance. Neither model needs paid credit. The app shows an estimated cost before recording. It has no server, and it never asks for a key.

The AI can get a native spelling wrong, so check the names before you record.

## Run it locally

```sh
python3 -m http.server 8000   # then open http://localhost:8000
npm test                      # needs Node 22 or later, no packages to install
```

## License

[MIT](LICENSE)
