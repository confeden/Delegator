// Pure model matching, ranking, and reasoning-level helpers shared by content.js and door.js.
// No DOM access so Node unit tests can evaluate this file directly in a vm context.
(() => {
  const FAMILIES = [
    { id: "carbon", pattern: /carbon|углерод/i, weight: 9 },
    { id: "neon", pattern: /neon|неон/i, weight: 8 },
    { id: "argon", pattern: /argon|аргон/i, weight: 7 },
    { id: "helium", pattern: /helium|гели[йяюе]/i, weight: 6.5 },
    { id: "hydrogen", pattern: /hydrogen|водород/i, weight: 6 },
    { id: "flash-lite", pattern: /flash[\s-]*lite/i, weight: 1 },
    { id: "flash", pattern: /flash/i, weight: 3 },
    { id: "pro", pattern: /\bpro\b/i, weight: 5 },
    { id: "ultra", pattern: /\bultra\b/i, weight: 5 },
  ];

  const GEN4_FAMILIES = new Set(["carbon", "neon", "argon", "helium", "hydrogen"]);

  function stripMenuIcons(text) {
    return String(text || "")
      .replace(/^(?:check_small|check|done|lock|radio_button_checked|radio_button_unchecked)\s+/i, "")
      .replace(/\s*keyboard_arrow_(?:right|down|up|left)\s*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function clean(text) {
    return stripMenuIcons(text).replace(/google\s+ai\s+(pro|ultra|plus)/gi, " ");
  }

  function familyOf(text) {
    const cleaned = clean(text);
    for (const entry of FAMILIES) {
      if (entry.pattern.test(cleaned)) return entry.id;
    }
    return "";
  }

  function versionOf(text) {
    const cleaned = clean(text);
    const match = cleaned.match(/gemini\s*(\d+(?:[.,]\d+)?)/i)
      || cleaned.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s+(?:carbon|neon|argon|helium|hydrogen|углерод|неон|аргон|гели[йяюе]|водород|pro|flash|ultra)/i)
      || cleaned.match(/^\s*(\d+(?:[.,]\d+)?)(?=\s|$)/);
    if (!match) return 0;
    const value = parseFloat(match[1].replace(",", "."));
    return Number.isFinite(value) && value <= 20 ? value : 0;
  }

  function modelRank(text) {
    const family = familyOf(text);
    let version = versionOf(text);
    if (!version && GEN4_FAMILIES.has(family)) version = 4;
    if (!version && !family) return -1;
    const weight = family ? (FAMILIES.find((entry) => entry.id === family)?.weight ?? 5) : 5;
    return version * 10 + weight;
  }

  const GEMINI_MATCHERS = {
    "gemini-web/carbon": (text) => familyOf(text) === "carbon",
    "gemini-web/neon": (text) => familyOf(text) === "neon",
    "gemini-web/argon": (text) => familyOf(text) === "argon",
    "gemini-web/helium": (text) => familyOf(text) === "helium",
    "gemini-web/hydrogen": (text) => familyOf(text) === "hydrogen",
    "gemini-web/3.1-pro": (text) => familyOf(text) === "pro",
    "gemini-web/3.8-flash": (text) => familyOf(text) === "flash",
    "gemini-web/3.5-flash-lite": (text) => familyOf(text) === "flash-lite",
  };

  // AI Studio's rows carry the model's id. Same choices as the Gemini page, by the shared setting.
  const STUDIO_MODELS = {
    carbon: /gemini-[\d.]+-carbon(?!-(?:image|tts|live|audio))/i,
    neon: /gemini-[\d.]+-neon(?!-(?:image|tts|live|audio))/i,
    argon: /gemini-[\d.]+-argon(?!-(?:image|tts|live|audio))/i,
    helium: /gemini-[\d.]+-helium(?!-(?:image|tts|live|audio))/i,
    hydrogen: /gemini-[\d.]+-hydrogen(?!-(?:image|tts|live|audio))/i,
    "3.1-pro": /gemini-3\.1-pro(?!-image)/i,
    "3.8-flash": /gemini-3\.8-flash(?![\w-])/i,
    "3.5-flash-lite": /gemini-3\.5-flash-lite(?![\w-])/i,
  };

  const REASONING_MATCHERS = {
    low: /^(низк|low)/i,
    medium: /^(средн|medium)/i,
    high: /^(высок|high)/i,
    xhigh: /^(очень высок|сверхвысок|максим|extra[\s-]*high|x-?high|very high|extra|ultra)/i,
  };

  const REASONING_ORDER = {
    best: [
      REASONING_MATCHERS.xhigh,
      REASONING_MATCHERS.high,
      REASONING_MATCHERS.medium,
      REASONING_MATCHERS.low,
    ],
    xhigh: [REASONING_MATCHERS.xhigh, REASONING_MATCHERS.high],
    high: [REASONING_MATCHERS.high],
    medium: [REASONING_MATCHERS.medium],
    low: [REASONING_MATCHERS.low],
  };

  const REASONING_ROW = /^(уровень (рассуждений|размышлений|мышления)|reasoning level|thinking level)/i;

  const LIMIT_TEXT = /(rate limit|too many|limit (reached|exceeded)|reached your|usage limit|try again later|upgrade to|лимит|слишком много|次数|频繁|额度|上限)/i;
  const CAPACITY_TEXT = /(at capacity|over capacity|server is busy|服务器繁忙)/i;
  const SLOW_BUSY_TEXT = /(try again later|switch to another model|too many requests|something went wrong|i encountered an error|что-то пошло не так|稍后再试)/i;

  function cleanShortSiteError(text) {
    return String(text || "")
      .replace(/\s*\n+All files in task\b[\s\S]*$/i, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
  }

  function classifyShortSiteError(text, quotaPattern = null) {
    const raw = String(text || "");
    if (!raw || raw.length >= 400) return "";
    const cleaned = cleanShortSiteError(raw);
    if (!cleaned) return "";
    if (raw.length < 300 && CAPACITY_TEXT.test(cleaned)) {
      return `BUSY: сайт занят: ${cleaned}`;
    }
    if (LIMIT_TEXT.test(cleaned) || (quotaPattern && quotaPattern.test(cleaned))) {
      return `QUOTA: ${cleaned}`;
    }
    if (raw.length < 300 && SLOW_BUSY_TEXT.test(cleaned)) {
      return `SLOW: сайт занят: ${cleaned}`;
    }
    return "";
  }

  function dedupeUsedLabel(modelLabel, usedReasoning) {
    const model = String(modelLabel || "").trim();
    const reasoning = String(usedReasoning || "").trim();
    if (!model) return reasoning;
    if (!reasoning) return model;
    if (model.toLowerCase().includes(reasoning.toLowerCase())) return model;
    return `${model} · ${reasoning}`;
  }

  function cleanGeminiAnswer(text) {
    let out = String(text || "").replace(/\s*<FollowUp\b[^>]*\/?>/gi, "").trim();
    const abHeader = /^##\s*(?:Какой из ответов полезнее\?|Which response do you prefer\?)/i;
    if (abHeader.test(out)) {
      const matchA = out.match(/###\s*(?:Ответ\s+[АA]|Response\s+A)\s*\n+([\s\S]*?)(?=\n+###\s*(?:Ответ\s+[БB]|Response\s+B)(?:\s|$)|$)/i);
      if (matchA && matchA[1].trim()) out = matchA[1].trim();
    }
    return out;
  }

  function parseNumericVersion(label, pattern, exclude = null) {
    const text = String(label || "").replace(/\s+/g, " ").trim();
    if (!text || (exclude && exclude.test(text))) return -1;
    const match = text.match(pattern);
    if (!match || !match[1]) return -1;
    const parts = match[1].split(".").map((n) => Number(n));
    if (parts.some((n) => !Number.isFinite(n))) return -1;
    return (parts[0] || 0) * 1e6 + (parts[1] || 0) * 1e3 + (parts[2] || 0);
  }

  function pickHighestVersionIndex(labels, pattern, exclude = null) {
    let bestIndex = -1;
    let bestScore = -1;
    for (let i = 0; i < labels.length; i++) {
      const score = parseNumericVersion(labels[i], pattern, exclude);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    return bestIndex;
  }

  const STUDIO_LEVELS = {
    best: [/^(extra[\s-]*high|x-?high|very high)/i, /^high/i],
    xhigh: [/^(extra[\s-]*high|x-?high|very high)/i, /^high/i],
    high: [/^high/i],
    medium: [/^medium/i],
    low: [/^low/i],
  };

  globalThis.__delegatorModels = {
    FAMILIES,
    clean,
    familyOf,
    versionOf,
    modelRank,
    GEMINI_MATCHERS,
    STUDIO_MODELS,
    REASONING_MATCHERS,
    REASONING_ORDER,
    REASONING_ROW,
    STUDIO_LEVELS,
    stripMenuIcons,
    parseNumericVersion,
    pickHighestVersionIndex,
    cleanShortSiteError,
    classifyShortSiteError,
    dedupeUsedLabel,
    cleanGeminiAnswer,
  };
})();
