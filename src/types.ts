export type ModuleId = "requirement_analysis" | "concept_modeling" | "design_tradeoff";

export type QuestionType =
  | "classification"
  | "single_choice"
  | "multi_select"
  | "ordering"
  | "structured_text";

export type Confidence = "low" | "medium" | "high";

export interface Category {
  id: string;
  label: string;
}

export interface BaseQuestion {
  id: string;
  module: ModuleId;
  skill: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  type: QuestionType;
  domain: string;
  title: string;
  prompt: string;
  scenario?: string;
  explanation: string;
  tags: string[];
  enabled?: boolean;
}

export interface ClassificationItem {
  id: string;
  text: string;
  correctCategory: string;
  explanation: string;
}

export interface ClassificationQuestion extends BaseQuestion {
  type: "classification";
  categories: Category[];
  items: ClassificationItem[];
}

export interface ChoiceOption {
  id: string;
  text: string;
  correct: boolean;
  explanation: string;
}

export interface SingleChoiceQuestion extends BaseQuestion {
  type: "single_choice";
  options: ChoiceOption[];
}

export interface MultiSelectQuestion extends BaseQuestion {
  type: "multi_select";
  minSelections?: number;
  maxSelections?: number;
  options: ChoiceOption[];
}

export interface OrderingStep {
  id: string;
  text: string;
}

export interface OrderingQuestion extends BaseQuestion {
  type: "ordering";
  steps: OrderingStep[];
  correctOrder: string[];
  stepExplanations?: Record<string, string>;
}

export interface RubricCriterion {
  criterion: string;
  maxScore: number;
}

export interface StructuredField {
  id: string;
  label: string;
  placeholder?: string;
}

export interface StructuredTextQuestion extends BaseQuestion {
  type: "structured_text";
  fields: StructuredField[];
  rubric: RubricCriterion[];
  modelAnswer: string;
  commonMisses: string[];
}

export type Question =
  | ClassificationQuestion
  | SingleChoiceQuestion
  | MultiSelectQuestion
  | OrderingQuestion
  | StructuredTextQuestion;

export type ClassificationAnswer = {
  kind: "classification";
  itemCategories: Record<string, string>;
};

export type ChoiceAnswer = {
  kind: "choice";
  selectedOptionIds: string[];
};

export type OrderingAnswer = {
  kind: "ordering";
  orderedStepIds: string[];
};

export type StructuredAnswer = {
  kind: "structured_text";
  fields: Record<string, string>;
};

export type UserAnswer = ClassificationAnswer | ChoiceAnswer | OrderingAnswer | StructuredAnswer;

export interface ScoreResult {
  score: number;
  maxScore: number;
  correct: boolean;
  summary: string;
  details: FeedbackDetail[];
  autoScored: boolean;
}

export interface FeedbackDetail {
  id: string;
  label: string;
  correct: boolean | null;
  expected?: string;
  actual?: string;
  explanation: string;
}

export interface AnswerRecord {
  id: string;
  questionId: string;
  module: ModuleId;
  questionType: QuestionType;
  sessionId: string;
  mode: SessionMode;
  answeredAt: string;
  answer: UserAnswer;
  score: number;
  maxScore: number;
  correct: boolean;
  autoScored: boolean;
  confidence: Confidence;
  note: string;
}

export type SessionMode = "diagnostic" | "daily" | "review" | "custom";

export interface SessionRecord {
  id: string;
  mode: SessionMode;
  startedAt: string;
  completedAt?: string;
  questionIds: string[];
  answerIds: string[];
}

export interface AppData {
  onboardingCompleted: boolean;
  answers: AnswerRecord[];
  sessions: SessionRecord[];
  customQuestions: Question[];
  disabledQuestionIds: string[];
  theme: "light" | "dark";
}

export interface ModuleSummary {
  module: ModuleId;
  answered: number;
  score: number;
  maxScore: number;
  rate: number | null;
}
