<img src="desktop/mark.svg" width="88" alt="kstudio icon">

# kstudio

A macOS desktop assistant for local chat, project work and voice commands. Built with Swift, AppKit, WebKit and Python.

- Chat using Gemma through Ollama. Organize conversations with names, collections and pins.
- Open a project, preview files and Git changes, and review proposed edits before saving.
- Use **Talk** or Control–Option–Space to start a Mac task. Control–Option–Escape stops the task.
- Choose a pixel companion in **Settings → Voice & pet**.
- Use **+** to attach files, select skills, search in Safari or review a prompt before sharing it with a cloud provider.

## Build on macOS

Use a recent macOS SDK with Foundation Models and Image Playground support, Swift, Node.js and Python 3.14 from python.org. The native launcher expects Python at `/Library/Frameworks/Python.framework/Versions/3.14/bin/python3`. Install Ollama separately and have `gemma4:12b` available for local inference.

```sh
cd desktop
sh build.sh
```

The build creates an ad hoc signed app in `out/staging.noindex/kstudio.app`. To install, quit any running copy of kstudio and run `zsh install.sh` from the same directory. It archives the prior user installation and opens the new build. macOS may request permissions again after a rebuild.

## Privacy and setup

Chat history, settings and revisions are stored under `~/Library/Application Support/kstudio`. These are ordinary local files. Temporary chats skip history. Use **Open project** to choose trusted folders. Optional project notes use `~/Documents/kstudio/Workspace/Brain`. Check your Mac’s sync settings before storing sensitive content.

**Mac Control** uses macOS permissions for Accessibility, microphone, speech recognition and optional screen capture. Review actions before allowing them. Apps you control can transmit data.

Online services, cloud review and automation require separate configuration. No accounts, tokens, models or personal project folders are included. The cloud adapter expects a separately configured CLI, a reviewed chat agent and a matching configuration. See `desktop/studio.py` for paths and checks. Cloud requests may incur charges.

## Testing

After building and before installing, run these from `desktop` with Python Playwright and Google Chrome installed.

```sh
python3 -B private_check.py
python3 -B companion_check.py
```

These checks use disposable chat and project data. Other integration scripts can contact real accounts, invoke paid models, start services or use Mac permissions. Review each script before running it.
