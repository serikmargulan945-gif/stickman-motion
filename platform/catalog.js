import { validateGameManifest } from "./core.js";

const INPUTS = Object.freeze(["motion", "touch", "keyboard", "controller"]);

const STARTER_TEMPLATES = Object.freeze([
  Object.freeze({
    id: "motion-catch",
    title: "Лови предметы",
    description: "Тренировочная игра: двигай руками, чтобы ловить появляющиеся предметы.",
    category: "motion",
    difficulty: "beginner",
    supportedInputs: Object.freeze(["motion", "touch"]),
    motionProfile: "seated",
    tags: Object.freeze(["движение", "руки", "для новичков"]),
  }),
  Object.freeze({
    id: "motion-reach",
    title: "Дотянись до цели",
    description: "Попадай рукой в подсвеченные цели и изучай управление движением.",
    category: "motion",
    difficulty: "beginner",
    supportedInputs: Object.freeze(["motion", "touch"]),
    motionProfile: "standing",
    tags: Object.freeze(["движение", "координация"]),
  }),
  Object.freeze({
    id: "touch-platformer",
    title: "Платформер",
    description: "Создай простую игру с платформами и сенсорным управлением.",
    category: "adventure",
    difficulty: "beginner",
    supportedInputs: Object.freeze(["touch", "keyboard", "controller"]),
    motionProfile: null,
    tags: Object.freeze(["платформер", "приключение"]),
  }),
  Object.freeze({
    id: "keyboard-runner",
    title: "Бесконечный бег",
    description: "Шаблон аркады с управлением клавиатурой, касанием или контроллером.",
    category: "arcade",
    difficulty: "beginner",
    supportedInputs: Object.freeze(["keyboard", "touch", "controller"]),
    motionProfile: null,
    tags: Object.freeze(["аркада", "раннер"]),
  }),
]);

function normalizeText(value) {
  return typeof value === "string" ? value.trim().toLocaleLowerCase() : "";
}

/** Read-only starter catalog. Templates are metadata, never executable uploads. */
export class GameCatalog {
  #templates = new Map();

  constructor(templates = STARTER_TEMPLATES) {
    for (const template of templates) {
      if (!template || typeof template.id !== "string" || !/^[a-z0-9-]{3,48}$/.test(template.id)) {
        throw new TypeError("Template requires a valid id.");
      }
      if (this.#templates.has(template.id)) throw new Error("Duplicate template: " + template.id);
      if (!Array.isArray(template.supportedInputs) || !template.supportedInputs.length ||
          template.supportedInputs.some((input) => !INPUTS.includes(input))) {
        throw new TypeError("Template has unsupported input types.");
      }
      this.#templates.set(template.id, Object.freeze({
        ...template,
        supportedInputs: Object.freeze([...template.supportedInputs]),
        tags: Object.freeze([...(template.tags || [])]),
      }));
    }
  }

  get(id) { return this.#templates.get(id) ?? null; }

  list({ query = "", category, input, difficulty } = {}) {
    const q = normalizeText(query);
    return [...this.#templates.values()].filter((item) => {
      if (category && item.category !== category) return false;
      if (input && !item.supportedInputs.includes(input)) return false;
      if (difficulty && item.difficulty !== difficulty) return false;
      if (!q) return true;
      const haystack = [item.id, item.title, item.description, item.category, ...item.tags]
        .map(normalizeText).join(" ");
      return haystack.includes(q);
    });
  }

  /** Create a validated game manifest from a template; no user code is executed. */
  createManifest(templateId, { id, title, creator, version = "0.1.0" } = {}) {
    const template = this.get(templateId);
    if (!template) throw new Error("Unknown starter template: " + templateId);
    return validateGameManifest({
      id,
      title: title || template.title,
      version,
      creator,
      description: template.description,
      supportedInputs: template.supportedInputs,
      rating: "everyone",
    });
  }
}

export const gameCatalog = new GameCatalog();
export { STARTER_TEMPLATES };
