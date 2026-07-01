import type { AppData, Question } from "./types";

const storageKey = "app-design-trainer:v1";

export const defaultData: AppData = {
  onboardingCompleted: false,
  answers: [],
  sessions: [],
  customQuestions: [],
  disabledQuestionIds: [],
  theme: "light"
};

export function loadData(): AppData {
  const raw = localStorage.getItem(storageKey);
  if (!raw) {
    return { ...defaultData };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<AppData>;
    return {
      ...defaultData,
      ...parsed,
      answers: Array.isArray(parsed.answers) ? parsed.answers : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      customQuestions: Array.isArray(parsed.customQuestions) ? parsed.customQuestions : [],
      disabledQuestionIds: Array.isArray(parsed.disabledQuestionIds) ? parsed.disabledQuestionIds : []
    };
  } catch {
    return { ...defaultData };
  }
}

export function saveData(data: AppData): void {
  localStorage.setItem(storageKey, JSON.stringify(data));
}

export function mergeQuestions(baseQuestions: Question[], customQuestions: Question[], disabledQuestionIds: string[]): Question[] {
  const disabled = new Set(disabledQuestionIds);
  const byId = new Map<string, Question>();
  for (const question of baseQuestions) {
    byId.set(question.id, question);
  }
  for (const question of customQuestions) {
    byId.set(question.id, question);
  }
  return [...byId.values()].filter((question) => question.enabled !== false && !disabled.has(question.id));
}

export function importQuestions(existing: Question[], imported: unknown): Question[] {
  if (!Array.isArray(imported)) {
    throw new Error("JSONは問題配列である必要があります。");
  }
  const additions = imported.map(assertQuestion);
  const byId = new Map(existing.map((question) => [question.id, question]));
  for (const question of additions) {
    byId.set(question.id, question);
  }
  return [...byId.values()];
}

export function assertQuestion(value: unknown): Question {
  if (!value || typeof value !== "object") {
    throw new Error("問題データがオブジェクトではありません。");
  }
  const question = value as Question;
  const requiredStrings = ["id", "module", "skill", "type", "domain", "title", "prompt", "explanation"];
  for (const key of requiredStrings) {
    if (typeof (question as unknown as Record<string, unknown>)[key] !== "string") {
      throw new Error(`${key} が不正です。`);
    }
  }
  if (!["requirement_analysis", "concept_modeling", "design_tradeoff"].includes(question.module)) {
    throw new Error(`${question.id}: module が不正です。`);
  }
  if (!["classification", "single_choice", "multi_select", "ordering", "structured_text"].includes(question.type)) {
    throw new Error(`${question.id}: type が不正です。`);
  }
  return question;
}
