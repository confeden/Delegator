const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function loadModels() {
  const context = vm.createContext({});
  const source = fs.readFileSync(
    path.join(__dirname, "../extensions/gemini-web-bridge/models.js"),
    "utf8",
  );
  vm.runInContext(source, context);
  return context.__delegatorModels;
}

const MODELS = loadModels();

test("Gemini 4 ranks Carbon > Neon > Argon > Helium > Hydrogen for bare and full labels", () => {
  assert.ok(MODELS.modelRank("Carbon") > MODELS.modelRank("Neon"));
  assert.ok(MODELS.modelRank("Neon") > MODELS.modelRank("Argon"));
  assert.ok(MODELS.modelRank("Argon") > MODELS.modelRank("Helium"));
  assert.ok(MODELS.modelRank("Helium") > MODELS.modelRank("Hydrogen"));

  const fullCarbon = "Gemini 4 Carbon · Google AI Ultra";
  const fullNeon = "Gemini 4 Neon · Google AI Pro";
  const fullHelium = "Gemini 4 Helium · Google AI Pro";
  const fullHydrogen = "Gemini 4 Hydrogen · Google AI Pro";
  assert.ok(MODELS.modelRank(fullCarbon) > MODELS.modelRank(fullNeon));
  assert.ok(MODELS.modelRank(fullNeon) > MODELS.modelRank(fullHelium));
  assert.ok(MODELS.modelRank(fullHelium) > MODELS.modelRank(fullHydrogen));
});

test("live Gemini menu rows rank Carbon > Neon > Helium > Hydrogen and ignore Auto/Reasoning", () => {
  // Captured live from gemini.google.com/app on 2026-11-26 and 2026-12-23 (localized Helium).
  const autoRow = "Авто Адаптируется к вашим потребностям";
  const hydrogenRow = "Повседневные дела 4 Hydrogen";
  const heliumRuRow = "Повседневные дела Гелий";
  const neonBareRow = "Глубокий анализ Neon";
  const neonRow = "Глубокий анализ 4 Neon Новинка";
  const carbonRow = "Код и сложные задачи 4 Carbon";
  const reasoningRow = "Уровень рассуждений.";

  assert.equal(MODELS.modelRank(autoRow), -1);
  assert.ok(MODELS.REASONING_ROW.test(reasoningRow));
  assert.ok(MODELS.modelRank(carbonRow) > MODELS.modelRank(neonRow));
  assert.ok(MODELS.modelRank(neonBareRow) > MODELS.modelRank(heliumRuRow));
  assert.ok(MODELS.modelRank(heliumRuRow) > MODELS.modelRank(hydrogenRow));
  assert.ok(MODELS.modelRank(heliumRuRow) > MODELS.modelRank("3.8 Flash"));
  assert.equal(MODELS.familyOf(heliumRuRow), "helium");
  assert.equal(MODELS.familyOf(neonBareRow), "neon");
  assert.ok(MODELS.GEMINI_MATCHERS["gemini-web/carbon"](carbonRow));
  assert.ok(MODELS.GEMINI_MATCHERS["gemini-web/neon"](neonRow));
  assert.ok(MODELS.GEMINI_MATCHERS["gemini-web/helium"](heliumRuRow));
  assert.ok(MODELS.GEMINI_MATCHERS["gemini-web/hydrogen"](hydrogenRow));
  assert.ok(!MODELS.GEMINI_MATCHERS["gemini-web/3.1-pro"](neonRow));
});

test("Hydrogen outranks legacy 3.8 Flash > 3.1 Pro / 3.5 Flash-Lite", () => {
  assert.ok(MODELS.modelRank("4 Hydrogen") > MODELS.modelRank("3.8 Flash"));
  assert.ok(MODELS.modelRank("3.8 Flash") > MODELS.modelRank("3.1 Pro"));
  assert.ok(MODELS.modelRank("3.8 Flash") > MODELS.modelRank("3.5 Flash-Lite"));
});

test("utility rows without version or family score -1", () => {
  assert.equal(MODELS.modelRank("Deep Research"), -1);
  assert.equal(MODELS.modelRank("Canvas"), -1);
});

test("familyOf ignores Google AI Pro/Ultra/Plus tier descriptions", () => {
  assert.equal(MODELS.familyOf("Gemini 4 Hydrogen · Google AI Pro"), "hydrogen");
  assert.equal(MODELS.familyOf("3.1 Pro"), "pro");
  assert.equal(MODELS.familyOf("Hydrogen Высокий"), "hydrogen");
});

test("AI Studio matchers cover Gemini 4 ids and exclude media variants", () => {
  assert.match("gemini-4-carbon", MODELS.STUDIO_MODELS.carbon);
  assert.match("gemini-4-carbon-preview", MODELS.STUDIO_MODELS.carbon);
  assert.doesNotMatch("gemini-4-carbon-image", MODELS.STUDIO_MODELS.carbon);

  assert.match("gemini-4-neon", MODELS.STUDIO_MODELS.neon);
  assert.match("gemini-4-neon-preview", MODELS.STUDIO_MODELS.neon);
  assert.doesNotMatch("gemini-4-neon-tts", MODELS.STUDIO_MODELS.neon);

  assert.match("gemini-4-helium", MODELS.STUDIO_MODELS.helium);
  assert.doesNotMatch("gemini-4-helium-live", MODELS.STUDIO_MODELS.helium);

  assert.match("gemini-4-hydrogen", MODELS.STUDIO_MODELS.hydrogen);
  assert.match("gemini-4-hydrogen-preview", MODELS.STUDIO_MODELS.hydrogen);
  assert.doesNotMatch("gemini-4-hydrogen-audio", MODELS.STUDIO_MODELS.hydrogen);

  assert.match("gemini-4-argon", MODELS.STUDIO_MODELS.argon);
});

test("xhigh reasoning matches localized and English extra-high labels without colliding with high", () => {
  assert.match("Очень высокая", MODELS.REASONING_MATCHERS.xhigh);
  assert.match("Extra high", MODELS.REASONING_MATCHERS.xhigh);
  assert.doesNotMatch("Очень высокая", MODELS.REASONING_MATCHERS.high);
  assert.match("Extra High", MODELS.STUDIO_LEVELS.xhigh[0]);
});

test("version-agnostic family picker selects highest non-excluded GLM and Qwen Max", () => {
  const glmPattern = /\bGLM-(\d+(?:\.\d+)*)/i;
  const glmExclude = /flash|air|lite|\d+(?:\.\d+)*v\b/i;
  const glmRows = ["GLM-5.3", "GLM-5.4", "GLM-5.4-Flash"];
  assert.equal(MODELS.pickHighestVersionIndex(glmRows, glmPattern, glmExclude), 1);
  assert.equal(
    MODELS.pickHighestVersionIndex(["GLM-5V", "GLM-5.3-Air", "GLM-5.3"], glmPattern, glmExclude),
    2,
  );

  const qwenPattern = /\bQwen(\d+(?:\.\d+)*)[\s-]*Max/i;
  const qwenRows = ["Qwen3.8-Max", "Qwen4-Max", "Qwen4-Plus"];
  assert.equal(MODELS.pickHighestVersionIndex(qwenRows, qwenPattern), 1);
});

test("short site capacity error is classified as BUSY with trailing task chrome stripped", () => {
  const msg = "Model is currently at capacity. Please try again later, switch to another model, or upgrade your plan for more stable access.\n\nAll files in task";
  const classified = MODELS.classifyShortSiteError(msg);
  assert.match(classified, /^BUSY: сайт занят:/);
  assert.ok(!classified.includes("All files in task"));

  const quota = MODELS.classifyShortSiteError("You have reached your usage limit. Upgrade to Pro.");
  assert.match(quota, /^QUOTA:/);

  const longReal = "at capacity ".repeat(50);
  assert.equal(MODELS.classifyShortSiteError(longReal), "");
});

test("dedupeUsedLabel avoids duplicating reasoning already present in picker label", () => {
  assert.equal(MODELS.dedupeUsedLabel("Neon Высокий", "Высокий"), "Neon Высокий");
  assert.equal(MODELS.dedupeUsedLabel("Neon", "Высокий"), "Neon · Высокий");
  assert.equal(MODELS.dedupeUsedLabel("Argon", ""), "Argon");
});

test("stripMenuIcons clears Material Icon prefixes and matches anchored reasoning rows", () => {
  assert.equal(MODELS.stripMenuIcons("check_small Высокий Глубокий"), "Высокий Глубокий");
  assert.equal(MODELS.stripMenuIcons("Уровень рассуждений Низкий keyboard_arrow_right"), "Уровень рассуждений Низкий");
  assert.ok(MODELS.REASONING_ROW.test(MODELS.stripMenuIcons("Уровень рассуждений Низкий keyboard_arrow_right")));
  assert.ok(!MODELS.REASONING_ROW.test("Пояснение про уровень рассуждений в тексте"));
  assert.ok(MODELS.REASONING_ORDER.best.some((rx) => rx.test(MODELS.stripMenuIcons("check_small Высокий Глубокий"))));
});

test("cleanGeminiAnswer unwraps A/B preference cards and strips FollowUp tags", () => {
  const abRu = "## Какой из ответов полезнее?\n\nВыбор\n\n### Ответ А\n\n```python\nxs[::-1]\n```\n\n<FollowUp label=\"x\" query=\"y\"/>\n\n### Ответ Б\n\nalt";
  assert.equal(MODELS.cleanGeminiAnswer(abRu), "```python\nxs[::-1]\n```");

  const abEn = "## Which response do you prefer?\n\n### Response A\n\nAnswer A body\n\n### Response B\n\nAnswer B body";
  assert.equal(MODELS.cleanGeminiAnswer(abEn), "Answer A body");

  const normal = "Обычный ответ.\n\n<FollowUp label=\"more\" query=\"more?\"/>";
  assert.equal(MODELS.cleanGeminiAnswer(normal), "Обычный ответ.");
});
