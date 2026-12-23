import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import test from "node:test";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";

const extensionPath = fileURLToPath(new URL("./dist/index.js", import.meta.url));

async function fixture(t: TestContext) {
  const base = fileURLToPath(new URL("./.local/standalone-prompts-tests", import.meta.url));
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, "case-")), agentDir = join(root, "profile");
  const previous = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  const errors: unknown[] = [];
  t.after(() => {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
    assert.ok(resolve(root).startsWith(base + sep));
    rmSync(root, { force: true, recursive: true });
    assert.deepEqual(errors, []);
  });
  const modelRuntime = await ModelRuntime.create({ modelsPath: null, refreshOnCreate: false,
    credentials: { async read() {}, async list() { return []; }, async modify() {}, async delete() {} } });
  async function open(project = "first") {
    const cwd = join(root, project);
    mkdirSync(join(cwd, ".git"), { recursive: true });
    const settingsManager = SettingsManager.inMemory();
    const loader = new DefaultResourceLoader({ cwd, agentDir, settingsManager, additionalExtensionPaths: [extensionPath],
      noSkills: true, noContextFiles: true, noPromptTemplates: true, noThemes: true });
    await loader.reload();
    assert.deepEqual(loader.getExtensions().errors, []);
    const extension = loader.getExtensions().extensions.find(ext => ext.commands.has("prompt"));
    assert.ok(extension);
    assert.deepEqual([...extension.commands.keys()], ["prompt"]);
    assert.equal(extension.tools.size, 0);
    const { session } = await createAgentSession({ cwd, agentDir, settingsManager, modelRuntime,
      resourceLoader: loader, sessionManager: SessionManager.inMemory(cwd) });
    t.after(() => session.dispose());
    const notices: string[] = [], edits: (string | undefined)[] = [], initial: string[] = [];
    await session.bindExtensions({ mode: "rpc", onError: error => { errors.push(error); },
      uiContext: {
        notify(text: string) { notices.push(text); },
        async editor(_title: string, value: string) { initial.push(value); return edits.shift(); },
      } as unknown as ExtensionUIContext });
    session.sendUserMessage = async () => assert.fail("Prompt commands must not call a model");
    const start = async (forceSystemPrompt?: string) => {
      const runner = session.extensionRunner;
      const options = runner.createCommandContext().getSystemPromptOptions();
      const event = await runner.emitBeforeAgentStart({ messageType: "user", prompt: "Continue" },
        { ...options, sections: { ...options.sections, inherited: "Keep me" }, forceSystemPrompt });
      assert.equal(event.systemPromptOptions.sections.inherited, "Keep me");
      return event.systemPromptOptions;
    };
    return { session, start, cwd, notices, edits, initial };
  }
  return { open, agentDir };
}

test("Pi applies each scope once, in order, preserving native and forced prompts across reload", async t => {
  const { open } = await fixture(t);
  const { session, start, notices, cwd } = await open();
  assert.equal((await start()).sections.pi_extended_prompt, undefined);
  assert.equal((await start("Fixed baseline")).forceSystemPrompt, "Fixed baseline");
  await session.prompt("/prompt session Session text");
  await session.prompt("/prompt project Project text");
  await session.prompt("/prompt global Global text");
  const shared = "Global additions:\nGlobal text\n\nProject additions:\nProject text";
  const combined = shared + "\n\nSession additions:\nSession text";
  assert.equal((await start()).sections.pi_extended_prompt, combined);
  await session.reload();
  assert.equal((await start()).sections.pi_extended_prompt, combined);
  assert.equal((await start("Fixed baseline")).forceSystemPrompt, "Fixed baseline\n\n" + combined);
  await session.prompt("/prompt");
  assert.match(notices.at(-1)!, /coding assistant/i);
  assert.equal(notices.at(-1)!.split(combined).length, 2);
  assert.equal(session.agent.state.messages.length, 0);
  assert.deepEqual(readdirSync(cwd), [".git"]);
  assert.equal((await (await open()).start()).sections.pi_extended_prompt, shared);
  assert.equal((await (await open("second")).start()).sections.pi_extended_prompt, "Global additions:\nGlobal text");
});

test("existing instructions survive cancellation and invalid edits, and clear independently", async t => {
  const { open, agentDir } = await fixture(t);
  const dir = join(agentDir, "pi-extended");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "prompt.md");
  writeFileSync(path, "Existing instructions\n");
  const { session, start, notices, edits, initial } = await open();
  await session.prompt("/prompt global");
  assert.deepEqual(initial, ["Existing instructions"]);
  await session.prompt("/prompt global " + "é".repeat(6001));
  assert.match(notices.at(-1)!, /exceeds 12000 bytes/);
  assert.equal(readFileSync(path, "utf8"), "Existing instructions\n");
  edits.push("First line\nSecond line", "", "");
  await session.prompt("/prompt session");
  assert.match((await start()).sections.pi_extended_prompt, /First line\nSecond line/);
  await session.prompt("/prompt global");
  assert.equal((await start()).sections.pi_extended_prompt, "Session additions:\nFirst line\nSecond line");
  await session.prompt("/prompt session");
  await session.reload();
  assert.equal((await start()).sections.pi_extended_prompt, undefined);
});
