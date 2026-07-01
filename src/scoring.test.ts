import { describe, expect, it } from "vitest";
import { scoreQuestion, summarizeModules } from "./scoring";
import type { Question } from "./types";

describe("scoreQuestion", () => {
  it("scores classification per item", () => {
    const question: Question = {
      id: "q1",
      module: "requirement_analysis",
      skill: "scope",
      difficulty: 1,
      type: "classification",
      domain: "access",
      title: "分類",
      prompt: "分類してください",
      explanation: "全体解説",
      tags: ["requirements"],
      categories: [
        { id: "confirmed", label: "確定要件" },
        { id: "unknown", label: "不明点" }
      ],
      items: [
        { id: "a", text: "A", correctCategory: "confirmed", explanation: "Aの理由" },
        { id: "b", text: "B", correctCategory: "unknown", explanation: "Bの理由" }
      ]
    };

    const result = scoreQuestion(question, {
      kind: "classification",
      itemCategories: { a: "confirmed", b: "confirmed" }
    });

    expect(result.score).toBe(1);
    expect(result.maxScore).toBe(2);
    expect(result.correct).toBe(false);
  });

  it("requires exact selected set for multi select correctness", () => {
    const question: Question = {
      id: "q2",
      module: "design_tradeoff",
      skill: "testability",
      difficulty: 2,
      type: "multi_select",
      domain: "reservation",
      title: "選択",
      prompt: "選んでください",
      explanation: "全体解説",
      tags: ["testing"],
      options: [
        { id: "a", text: "A", correct: true, explanation: "Aの理由" },
        { id: "b", text: "B", correct: false, explanation: "Bの理由" },
        { id: "c", text: "C", correct: true, explanation: "Cの理由" }
      ]
    };

    const result = scoreQuestion(question, { kind: "choice", selectedOptionIds: ["a", "c"] });

    expect(result.score).toBe(3);
    expect(result.correct).toBe(true);
  });

  it("scores single choice as one point", () => {
    const question: Question = {
      id: "q3",
      module: "requirement_analysis",
      skill: "misread",
      difficulty: 1,
      type: "single_choice",
      domain: "ec",
      title: "単一選択",
      prompt: "選んでください",
      explanation: "全体解説",
      tags: ["requirements"],
      options: [
        { id: "a", text: "A", correct: false, explanation: "Aの理由" },
        { id: "b", text: "B", correct: true, explanation: "Bの理由" },
        { id: "c", text: "C", correct: false, explanation: "Cの理由" }
      ]
    };

    const result = scoreQuestion(question, { kind: "choice", selectedOptionIds: ["a"] });

    expect(result.score).toBe(0);
    expect(result.maxScore).toBe(1);
    expect(result.correct).toBe(false);
  });
});

describe("summarizeModules", () => {
  it("ignores non auto-scored answers", () => {
    const summaries = summarizeModules([
      { module: "concept_modeling", score: 2, maxScore: 4, autoScored: true },
      { module: "concept_modeling", score: 0, maxScore: 6, autoScored: false }
    ]);

    expect(summaries.find((summary) => summary.module === "concept_modeling")?.rate).toBe(50);
  });
});
