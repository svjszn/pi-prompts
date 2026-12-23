import { getAgentDir, getPackageDir } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { WorkspacePage } from "../ui/workspace-screen.ts";
import { edit, notify, screen } from "../ui/workspace-dialog.ts";
import { boundedText, projectFiles } from "./project-state.ts";
import { PromptStore, PROMPT_ENTRY, PROMPT_SCOPES, isPromptScope, sessionPrompt, promptAdditions } from "./prompt.ts";
import type { PromptScope } from "./prompt.ts";

export function createPromptState(pi: ExtensionAPI, ctx: ExtensionContext, files = projectFiles(ctx.cwd, getAgentDir())) {
  const prompts = new PromptStore(files, getAgentDir());
  let sessionAddition = sessionPrompt(ctx.sessionManager.getEntries());
  const readAddition = (scope: PromptScope) => scope === "session" ? sessionAddition : prompts.read(scope);
  const writeAddition = (scope: PromptScope, text: string) => {
    const value = boundedText(text, "Prompt additions", 12_000);
    if (scope === "session") { pi.appendEntry(PROMPT_ENTRY, { text: value }); sessionAddition = value; }
    else prompts.write(scope, value);
  };
  function sections(): Record<string, string> {
    const additions = promptAdditions(prompts.read("global"), prompts.read("project"), sessionAddition);
    return additions ? { pi_extended_prompt: additions } : {};
  }
  return { readAddition, writeAddition, sections };
}

export function registerPrompt(pi: ExtensionAPI, state: (ctx: ExtensionCommandContext) => ReturnType<typeof createPromptState>,
  previewSections?: (ctx: ExtensionCommandContext) => Record<string, string>) {
  pi.registerCommand("prompt", { description: "View Pi's system prompt and edit session, project, or global additions",
    handler: async (args, ctx) => {
      try {
        const { readAddition, writeAddition, sections } = state(ctx);
        const match = args.trim().match(/^(session|project|global)(?:\s+([\s\S]*))?$/);
        if (args.trim() && !match) throw new Error("Use /prompt [session|project|global] [text].");
        if (match && isPromptScope(match[1])) {
          const scope = match[1];
          if (match[2] !== undefined) { writeAddition(scope, match[2]); notify(ctx, `Saved ${scope} prompt additions.`); return; }
          if (!ctx.hasUI) { notify(ctx, readAddition(scope) || "No additions."); return; }
          const edited = await edit(pi, ctx, `Prompt · ${scope} additions`, readAddition(scope));
          if (edited !== undefined) writeAddition(scope, edited); return;
        }
        const { promptPreview } = await import("../bin/prompt-interface.ts");
        const { baseline, effective } = await promptPreview(getPackageDir(), ctx, () => previewSections?.(ctx) ?? sections());
        if (ctx.mode !== "tui") { notify(ctx, effective()); return; }
        let page = 0;
        for (;;) {
          const pages: WorkspacePage[] = [
            { label: "Effective", lines: () => ["Preview for the next run. Other extension hooks apply at run start.", "", ...effective().split("\n")] },
            { label: "Native Pi", lines: () => baseline.split("\n") },
            ...PROMPT_SCOPES.map((scope) => ({ label: scope, lines: () => (readAddition(scope) || "No additions. Press e to edit.").split("\n") })),
          ];
          const selected = await screen(pi, ctx, "System prompt", pages, "tab section · e edit additions · d clear additions · esc close", { e: "edit", d: "clear" }, page);
          if (!selected) break;
          page = selected.page;
          const scope = PROMPT_SCOPES[selected.page - 2];
          if (!scope) { notify(ctx, "Native Pi prompt is preserved. Select session, project, or global to add instructions."); continue; }
          if (selected.action === "clear") { if (await ctx.ui.confirm("Clear prompt additions?", scope)) writeAddition(scope, ""); }
          else { const edited = await edit(pi, ctx, `Prompt · ${scope} additions`, readAddition(scope)); if (edited !== undefined) writeAddition(scope, edited); }
        }
      } catch (error) { notify(ctx, String(error instanceof Error ? error.message : error), true); }
    },
  });
}
