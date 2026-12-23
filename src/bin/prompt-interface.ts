import type { BuildSystemPromptOptions, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Pi exposes prompt options publicly, but only its internal renderer can preview changes to them.
export async function promptPreview(packageDir: string, ctx: ExtensionCommandContext, sections: () => Record<string, string>) {
  const base = ctx.getSystemPromptOptions();
  const native = await import(pathToFileURL(join(packageDir, "dist/core/system-prompt.js")).href)
    .catch(() => undefined) as { buildSystemPrompt?: (options: BuildSystemPromptOptions) => string } | undefined;
  const render = native?.buildSystemPrompt;
  const baseline = render ? render(base) : ctx.getSystemPrompt();
  return {
    baseline,
    effective() {
      const extra = sections();
      const additions = Object.values(extra).join("\n\n");
      if (!additions) return baseline;
      if (!render || base.forceSystemPrompt !== undefined) return [baseline, additions].join("\n\n");
      return render({ ...base, sections: { ...base.sections, ...extra } });
    },
  };
}
