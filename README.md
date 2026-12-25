<p align="center"><img src="desktop/k_studio.png" width="108" alt="kstudio orange logo"></p>
<h1 align="center">kstudio</h1>
<p align="center">Chat locally, work on projects and create images on your Mac.</p>
<p align="center"><strong>In development</strong> · <a href="https://www.karthiksreenivasanp.social/kstudio/">Product tour</a> · <a href="#build-on-macos">Build on macOS</a> · <a href="#privacy-and-setup">Privacy</a> · <a href="#testing">Testing</a></p>

## Getting started

- **Projects → ＋** creates a workspace in Documents or links a folder you choose. Set instructions and attach text files before starting. Use **Sources** to make changes. Drive imports a snapshot of up to ten supported documents. Refresh it to fetch changes.
- **Chat → •••** renames a chat, pins it or adds it to multiple folders. Separate folder names with commas. Click **＋** beside a folder for a new chat with recent context from up to five related chats in that project. Temporary chats skip folder and project recall.
- **＋** in chat keeps the everyday tools together: attach a file or image, search in Safari and select up to eight skills. Type “Create an image of…” to open Apple Image Playground in the chat. The finished picture is added to the conversation. Web search asks before opening Google in Safari. The microphone uses Mac speech recognition.
- **Images** stores drawings and imported images locally. Use **Create** for Apple Image Playground or a local drawing. Export an app icon as a square PNG. Add it to your app’s source assets before rebuilding. Temporary images stay out of the gallery.
- **Settings → Hardware** shows approximate memory use and the Mac’s thermal state. Recommended chooses a preset according to the model, memory and system state when you save. Balanced uses 512 reply tokens and two idle minutes. High uses 1,024 and five. Advanced changes switch to Custom.
- **Settings → Models** lists local LM Studio and Ollama models. Select a runtime, start it if needed, then load a model. Unload before switching. Download sizes are estimates. A model's vision and structured output support determine which features work.

## Apps & tools

Choose an account and review the exact request before it runs. Your token scopes and service plan determine access. Actions can change data and consume credits. Check the service before retrying a timed-out write.

| App | Credentials and actions |
| --- | --- |
| Gmail and Drive | Shared Google OAuth access token with the scopes you use. Replace expired tokens in Keychain through the app. Search, read, draft and send mail. Read folders, create text files and rename Drive files. |
| GitHub | Signed-in GitHub CLI or a token. Read files, commit changes and work with issues. |
| Hugging Face | Hub token for model search, details and discussions. |
| Figma and Canva | Existing local MCP sign-ins. **More actions** lists available tools. Advanced tools take JSON. Figma frame reads and comments can use a personal access token. |
| Canva image editing | A Canva Connect access token with asset and design write access uploads the selected PNG and opens a new design in Safari. |
| Custom MCP | Save a trusted local Streamable HTTP endpoint at `http://127.0.0.1:PORT/mcp`. No credentials in URLs. The server can contact external services. |

## Screenshots

![Chat with a sample conversation](docs/screenshots/home.png)

![Apps and tools](docs/screenshots/apps.png)

![Hardware settings](docs/screenshots/settings.png)

## Build on macOS

Built with Swift, AppKit, WebKit and Python.

Use a recent macOS SDK with Foundation Models and Image Playground support, Swift, Node.js and Python 3.14 from python.org. The native launcher expects Python at `/Library/Frameworks/Python.framework/Versions/3.14/bin/python3`. Choose Ollama with `gemma4:12b`, or install LM Studio with its local CLI and the MLX 4-bit `google/gemma-4-12b` model. In **Settings → Models**, choose LM Studio to start its server on 127.0.0.1:1234. The app requests a single 4,096-token session. **Advanced** sets the idle timeout for the next load.

```sh
cd desktop
zsh build.sh
```

The build creates an ad hoc signed app in `out/staging.noindex/kstudio.app`. To install, quit any running copy of kstudio and run `zsh install.sh` from the same directory. It archives the prior user installation and opens the new build. macOS may request permissions again after a rebuild.

## Privacy and setup

Chat history, settings and revisions are stored under `~/Library/Application Support/kstudio`. These are ordinary local files. Temporary chats skip history. Use **Projects → ＋** to choose trusted folders. Optional project notes use `~/Documents/kstudio/Workspace/Brain`. Check your Mac’s sync settings before storing sensitive content.

Folder history, gallery images and Drive snapshots use the local SQLite database. Linked text sources are read as excerpts. Avoid linking folders with sensitive data. Services and their local clients may log requests.

## Agents

**Agents → New agent** lets you name a specialist, select a model and write instructions. **Main** is the default for new chats. You can rename it, edit its instructions and assign helpers. Save as many profiles as you need. A team can use ten distinct agents across five levels. Shared helpers run once per question, in sequence. Circular assignments are blocked.

Choose **Use in chat** or change the agent beside the message field. **This Mac** follows the model selected in Settings. A cloud agent receives only its own instructions and the current question after review. Files, earlier messages and helper output are excluded from that request. A single cloud agent works without a local server. Teams combine their results on the Mac and need a working local model. To use local attachments or skills, choose a local lead or a team. On supported Macs, Apple Intelligence can suggest private planning steps for local agent tasks.

LangChain Core drives the text pipelines, model adapters, streaming, and delegation. The build bundles the dependencies in `desktop/requirements.txt`. The first build downloads Python wheels. Tracing is disabled. Native Mac controls, permissions, storage and connector approvals remain separate.

## Scheduled sessions

Choose **Schedule → New session**. Pick an agent, enter a task and choose a time. Run once, daily or weekly in the time zone where the session was created. Each run starts a new chat with the team instructions saved at scheduling time. The current local model and reply preferences apply. Chat history must be on. The scheduler cannot authorize tools, read a project or send attachments.

Use **This Mac** without a cloud account. For [Cloudflare Free](https://developers.cloudflare.com/durable-objects/platform/pricing/), open **Settings → Cloud → Set up**. This uses Node.js, npm and Wrangler, requires a browser sign-in and creates or replaces the Worker named `kstudio-clock` on your account. Use an account with workers.dev enabled and no unrelated Worker of that name. The setup saves the connection in Mac Keychain. Manual setup from the desktop folder is available via `sh clock/setup.sh`. Paste its setup code into **Enter code** and clear your clipboard.

The [alarm service](https://developers.cloudflare.com/durable-objects/api/alarms/) receives a random identifier and UTC deadline for each occurrence, without task text or model credentials. As with any network request, the service can see network metadata. The alarm can fire while kstudio is closed. The Mac collects it, runs the session and schedules the next occurrence when kstudio is running. Cloud alarms expire after 31 days. Missed runs coalesce into a single session. An interrupted run requires manual review before retrying.

Cloud timing and cloud inference are separate choices. For scheduled inference you can use local models or [OpenRouter Free](https://openrouter.ai/docs/guides/routing/routers/free-router). The latter requires a key and explicit approval of the exact outbound text for each scheduled occurrence when saving the schedule. Quotas, privacy filters and model availability can prevent a response. Inspect the status in **Schedule**. Removing a schedule leaves saved chats in place.

## Agent teams

Open **Agents** to name specialists, add instructions and select child agents for the main agent. Helpers run in sequence on this Mac through LangChain, with the final lead checking their suggestions. Cloud requests still need their own reviewed approval. Use **Build** to review patches and run supported checks. Local project folders and recent conversations provide context automatically when a local agent is selected.

Cloud use starts disabled. Add credentials in **Settings → Cloud** using the Mac secure prompt. It accepts a raw value or a single assignment using `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID`. Keys are stored in a device-only Keychain item. Never paste credentials into chat, code or the project directory. Use **Manage** to replace or remove a key.

In **Settings → Cloud**, configure providers and verify their account settings before use. Verify zero retention on Groq and the Free plan on Cloudflare before enabling them. OpenRouter requests use free model IDs with zero retention and data collection denied. Account billing, remaining free allocations and provider settings cannot be verified by the app. Daily counters are local estimates, reset by UTC date and exclude other clients. Cloudflare has an additional conservative ten-call app cap, not a neuron meter.

Review the complete outgoing text every time. Later requests can include earlier cloud suggestions. Local answers, attachments and automatic project context stay out of the cloud route. Pattern matching cannot identify every secret. Keep sensitive tasks local. Provider errors in team mode fall back to local inference. Other app connectors are independent and may contact external services.

## Design

**Workspace → Design** provides a simple component canvas. Drag text and buttons, check for overlaps, save a layout per project or export PNG and SVG. Attach a design specification to chat or review the canvas or a screenshot locally with LM Studio. **Workspace → Preview** renders a chosen HTML file with scripts off and offers a mobile width and PNG capture. **Terminal** opens the project folder in the Mac Terminal app.

## Testing

After building and before installing, run these from `desktop` with Python Playwright and Google Chrome installed.

```sh
python3 -B private_check.py
python3 -B experience_check.py
python3 -B hybrid_check.py
python3 -B agents_check.py
```

These checks use disposable chat and project data. With LM Studio running and the selected model available, `python3 -B session_restart_check.py` also tests a real delayed reply in an isolated home. Other integration scripts can contact real accounts, invoke paid models, start services or use Mac permissions. Review each script before running it.
