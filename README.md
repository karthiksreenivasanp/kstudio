<p align="center"><img src="desktop/mark.svg" width="84" alt=""></p>
<h1 align="center">kstudio</h1>
<p align="center">Chat with local AI, review code and control Mac apps by voice.</p>
<p align="center"><strong>In development</strong> · <a href="https://www.karthiksreenivasanp.social/kstudio/">Product tour</a> · <a href="#build-on-macos">Build on macOS</a> · <a href="#privacy-and-setup">Privacy</a> · <a href="#testing">Testing</a></p>

![Dark theme showing the kstudio chat screen, project sidebar, pixel companion and Talk button](docs/screenshots/home.png)

kstudio runs Gemma locally through Ollama. Start a temporary chat for a quick question, or keep related conversations together with collections and pins.

## Project workspace

Open a folder and read the source alongside the conversation. Select a file to add context, compare Git changes and review edits before saving.

![Light theme showing a sample Python code review beside the original streak.py file](docs/screenshots/workspace.png)

## Apps and preferences

| Apps & tools | Settings |
| :--- | :--- |
| [![App picker with GitHub, Figma, Canva, Safari, Apple Intelligence and Image Playground](docs/screenshots/apps.png)](docs/screenshots/apps.png) | [![General settings for theme, text size, keyboard behavior and history](docs/screenshots/settings.png)](docs/screenshots/settings.png) |
| Choose an integration, search in Safari or review a prompt before sending it to a cloud provider. | Change the theme, control chat history or choose a companion under **Voice & pet**. |

*Screenshots use sample projects and conversations. Select an image to see it at full size.*

## Voice controls

Choose **Talk** or press <kbd>Control</kbd> + <kbd>Option</kbd> + <kbd>Space</kbd> to start a Mac task. Press <kbd>Control</kbd> + <kbd>Option</kbd> + <kbd>Esc</kbd> to stop it.

## Build on macOS

Built with Swift, AppKit, WebKit and Python.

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
