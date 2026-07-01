import type {
  ClassificationQuestion,
  ModuleId,
  ModuleSummary,
  OrderingQuestion,
  Question,
  ScoreResult,
  StructuredTextQuestion,
  UserAnswer
} from "./types";

export const moduleLabels: Record<ModuleId, string> = {
  requirement_analysis: "要求整理",
  concept_modeling: "概念モデリング",
  design_tradeoff: "設計判断"
};

export function scoreQuestion(question: Question, answer: UserAnswer): ScoreResult {
  if (question.type === "classification") {
    return scoreClassification(question, answer);
  }
  if (question.type === "single_choice" || question.type === "multi_select") {
    return scoreChoice(question, answer);
  }
  if (question.type === "ordering") {
    return scoreOrdering(question, answer);
  }
  return scoreStructured(question, answer);
}

function scoreClassification(question: ClassificationQuestion, answer: UserAnswer): ScoreResult {
  if (answer.kind !== "classification") {
    return emptyAutoScore("回答形式が一致しません。");
  }
  const categoryLabels = Object.fromEntries(question.categories.map((category) => [category.id, category.label]));
  const details = question.items.map((item) => {
    const actual = answer.itemCategories[item.id] ?? "";
    const correct = actual === item.correctCategory;
    return {
      id: item.id,
      label: item.text,
      correct,
      expected: categoryLabels[item.correctCategory] ?? item.correctCategory,
      actual: actual ? categoryLabels[actual] ?? actual : "未回答",
      explanation: item.explanation
    };
  });
  const score = details.filter((detail) => detail.correct).length;
  return {
    score,
    maxScore: question.items.length,
    correct: score === question.items.length,
    summary: `${score}/${question.items.length} 項目が一致しました。`,
    details,
    autoScored: true
  };
}

function scoreChoice(question: Extract<Question, { type: "single_choice" | "multi_select" }>, answer: UserAnswer): ScoreResult {
  if (answer.kind !== "choice") {
    return emptyAutoScore("回答形式が一致しません。");
  }
  const selected = new Set(answer.selectedOptionIds);
  const details = question.options.map((option) => {
    const shouldSelect = option.correct;
    const didSelect = selected.has(option.id);
    return {
      id: option.id,
      label: option.text,
      correct: shouldSelect === didSelect,
      expected: shouldSelect ? "選ぶ" : "選ばない",
      actual: didSelect ? "選択済み" : "未選択",
      explanation: option.explanation
    };
  });
  if (question.type === "single_choice") {
    const correctOption = question.options.find((option) => option.correct);
    const exact = answer.selectedOptionIds.length === 1 && answer.selectedOptionIds[0] === correctOption?.id;
    return {
      score: exact ? 1 : 0,
      maxScore: 1,
      correct: exact,
      summary: exact ? "選択が一致しました。" : "選択が一致しませんでした。",
      details,
      autoScored: true
    };
  }
  const score = details.filter((detail) => detail.correct).length;
  const allCorrect = score === question.options.length;
  const positives = question.options.filter((option) => option.correct).length;
  return {
    score,
    maxScore: question.options.length,
    correct: allCorrect,
    summary: `${positives} 個の適切な選択肢に対して ${score}/${question.options.length} 点です。`,
    details,
    autoScored: true
  };
}

function scoreOrdering(question: OrderingQuestion, answer: UserAnswer): ScoreResult {
  if (answer.kind !== "ordering") {
    return emptyAutoScore("回答形式が一致しません。");
  }
  const stepLabels = Object.fromEntries(question.steps.map((step) => [step.id, step.text]));
  const details = question.correctOrder.map((expectedId, index) => {
    const actualId = answer.orderedStepIds[index];
    return {
      id: expectedId,
      label: `${index + 1}. ${stepLabels[expectedId] ?? expectedId}`,
      correct: actualId === expectedId,
      expected: stepLabels[expectedId] ?? expectedId,
      actual: actualId ? stepLabels[actualId] ?? actualId : "未回答",
      explanation: question.stepExplanations?.[expectedId] ?? "この順序で前提を固めてから実装へ進むと、読み違いと手戻りを抑えられます。"
    };
  });
  const score = details.filter((detail) => detail.correct).length;
  return {
    score,
    maxScore: question.correctOrder.length,
    correct: score === question.correctOrder.length,
    summary: `${score}/${question.correctOrder.length} 箇所が正しい位置でした。`,
    details,
    autoScored: true
  };
}

function scoreStructured(question: StructuredTextQuestion, answer: UserAnswer): ScoreResult {
  if (answer.kind !== "structured_text") {
    return {
      score: 0,
      maxScore: totalRubricScore(question),
      correct: false,
      summary: "回答形式が一致しません。",
      details: [],
      autoScored: false
    };
  }
  const filled = question.fields.filter((field) => (answer.fields[field.id] ?? "").trim().length > 0).length;
  return {
    score: 0,
    maxScore: totalRubricScore(question),
    correct: false,
    summary: `${filled}/${question.fields.length} 項目に入力があります。MVPでは自由記述は自己採点です。`,
    details: question.rubric.map((rubric, index) => ({
      id: `rubric-${index}`,
      label: rubric.criterion,
      correct: null,
      expected: `${rubric.maxScore} 点`,
      actual: "自己採点",
      explanation: "模範回答と見落としやすい観点を比較してください。"
    })),
    autoScored: false
  };
}

function emptyAutoScore(summary: string): ScoreResult {
  return {
    score: 0,
    maxScore: 1,
    correct: false,
    summary,
    details: [],
    autoScored: true
  };
}

function totalRubricScore(question: StructuredTextQuestion): number {
  return question.rubric.reduce((sum, item) => sum + item.maxScore, 0);
}

export function summarizeModules(records: Array<{ module: ModuleId; score: number; maxScore: number; autoScored: boolean }>): ModuleSummary[] {
  return (Object.keys(moduleLabels) as ModuleId[]).map((module) => {
    const scoped = records.filter((record) => record.module === module && record.autoScored && record.maxScore > 0);
    const score = scoped.reduce((sum, record) => sum + record.score, 0);
    const maxScore = scoped.reduce((sum, record) => sum + record.maxScore, 0);
    return {
      module,
      answered: scoped.length,
      score,
      maxScore,
      rate: maxScore > 0 ? Math.round((score / maxScore) * 100) : null
    };
  });
}

export function chooseFocusModule(summaries: ModuleSummary[]): ModuleId {
  const measured = summaries.filter((summary) => summary.rate !== null);
  if (measured.length === 0) {
    return "requirement_analysis";
  }
  return [...measured].sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0))[0].module;
}
