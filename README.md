# Pi Prompts

View Pi's system prompt and add instructions for this session, this project or every project in the active profile. Works on stock Pi without other packages.

Open `/prompt`. Tab and Shift+Tab switch between the preview, the native Pi prompt and the three editable scopes. Press E to edit, Ctrl+S to save or Esc to cancel. Press D on a scope and confirm to clear it.

| Command | Where the instructions apply |
| --- | --- |
| `/prompt session Reply in Russian.` | The current session, including when resumed |
| `/prompt project Run npm test before finishing.` | This repository and its Git worktrees, or the current directory outside Git |
| `/prompt global Keep answers concise.` | Every project using this Pi profile |

Omit the text to open the editor. Providing text replaces the selected scope. Each scope holds up to 12,000 UTF-8 bytes.

Pi sends the additions to the model provider with the system prompt in global, project, session order. Keep secrets out of instructions. The preview includes Pi's baseline and your additions. Other extensions can change the prompt when a run starts.

Pi Prompts uses the Pi Extended storage format. Global and project additions live under `<agent-dir>/pi-extended/prompt.md` and `<agent-dir>/pi-extended/projects/<project-key>/prompt.md`. Session additions use `pi-extended-prompt` entries in Pi session history. Clearing them leaves earlier history intact.

## Installation

With Pi installed, run the following command.

~~~sh
pi install git:github.com/svjszn/pi-prompts
~~~

Restart Pi or run `/reload`. To uninstall, run `pi remove git:github.com/svjszn/pi-prompts`.

## Development

Use Node.js 22.19.0 or later. Pi loads the TypeScript entry point directly. The tests exercise the compiled output.

~~~sh
npm ci
npm run check
npm test
~~~
