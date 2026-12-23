import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createPromptState, registerPrompt } from "./lib/prompt-command.ts";

export default function piPrompts(pi: ExtensionAPI) {
  registerPrompt(pi, ctx => createPromptState(pi, ctx));
  pi.on("before_agent_start", (event, ctx) => {
    const additions = createPromptState(pi, ctx).sections().pi_extended_prompt;
    if (!additions) return;
    if (event.systemPromptOptions.forceSystemPrompt !== undefined) {
      return { systemPrompt: [event.systemPrompt, additions].join("\n\n") };
    }
    event.systemPromptOptions.sections.pi_extended_prompt = additions;
  });
}
