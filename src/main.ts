import "./styles.css";
import { chooseFocusModule, moduleLabels, scoreQuestion, summarizeModules } from "./scoring";
import { assertQuestion, importQuestions, loadData, mergeQuestions, saveData } from "./storage";
import type {
  AnswerRecord,
  AppData,
  Confidence,
  ModuleId,
  OrderingQuestion,
  Question,
  SessionMode,
  SingleChoiceQuestion,
  StructuredTextQuestion,
  UserAnswer
} from "./types";

type View = "home" | "session" | "result" | "review" | "admin";

interface ActiveSession {
  id: string;
  mode: SessionMode;
  questionIds: string[];
  currentIndex: number;
  answerIds: string[];
  latestRecord?: AnswerRecord;
}

const root = document.querySelector<HTMLDivElement>("#app");

if (!root) {
  throw new Error("#app が見つかりません。");
}

const app = root;

let data: AppData = loadData();
let baseQuestions: Question[] = [];
let view: View = "home";
let activeSession: ActiveSession | null = null;
let lastSessionId: string | null = null;
let adminSelectedId: string | null = null;
let banner = "";
const orderState = new Map<string, string[]>();

void boot();

async function boot(): Promise<void> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}questions.json`);
    const raw = (await response.json()) as unknown;
    if (!Array.isArray(raw)) {
      throw new Error("questions.json は配列である必要があります。");
    }
    baseQuestions = raw.map(assertQuestion);
  } catch (error) {
    banner = error instanceof Error ? error.message : "問題データの読み込みに失敗しました。";
  }
  render();
}

function render(): void {
  document.documentElement.dataset.theme = data.theme;
  app.innerHTML = shell(renderView());
  bindShellEvents();
  if (view === "home") bindHomeEvents();
  if (view === "session") bindSessionEvents();
  if (view === "result") bindResultEvents();
  if (view === "review") bindReviewEvents();
  if (view === "admin") bindAdminEvents();
}

function renderView(): string {
  if (view === "session") return renderSessionView();
  if (view === "result") return renderResultView();
  if (view === "review") return renderReviewView();
  if (view === "admin") return renderAdminView();
  return renderHomeView();
}

function shell(content: string): string {
  return `
    <div class="app-shell">
      <header class="topbar">
        <button class="brand" data-nav="home" type="button">
          <span class="brand-mark">D</span>
          <span>
            <strong>設計力ドリル</strong>
            <small>Application Design Trainer</small>
          </span>
        </button>
        <nav class="topnav" aria-label="main">
          ${navButton("home", "ホーム")}
          ${navButton("review", "復習")}
          ${navButton("admin", "管理")}
          <button class="icon-button" id="theme-toggle" type="button" title="テーマ切替">${data.theme === "dark" ? "☀" : "◐"}</button>
        </nav>
      </header>
      ${banner ? `<div class="banner">${escapeHtml(banner)}</div>` : ""}
      <main>${content}</main>
    </div>
  `;
}

function navButton(target: View, label: string): string {
  const active = view === target ? "is-active" : "";
  return `<button class="nav-button ${active}" data-nav="${target}" type="button">${label}</button>`;
}

function renderHomeView(): string {
  const questions = catalogQuestions();
  const summaries = summarizeModules(data.answers);
  const focus = chooseFocusModule(summaries);
  const streak = calculateStreak();
  const weekCount = countThisWeekSessions();
  const totalAnswers = data.answers.length;
  const todayDone = data.sessions.some((session) => sameLocalDate(session.startedAt, new Date().toISOString()) && session.mode === "daily");

  return `
    <section class="home-layout">
      <div class="hero-band">
        <div>
          <p class="eyebrow">短時間反復</p>
          <h1>仕様から設計論点を見つける練習</h1>
          <p class="lead">要求整理、概念モデリング、設計判断を分けて鍛えるブラウザ完結のドリルです。</p>
        </div>
        <div class="hero-actions">
          <button class="primary-button" id="start-daily" type="button">今日のドリル</button>
          <button class="secondary-button" id="start-diagnostic" type="button">${data.onboardingCompleted ? "診断を再実行" : "初回診断"}</button>
        </div>
      </div>

      <section class="metric-grid" aria-label="summary">
        ${metricCard("連続学習", `${streak}日`, "直近の完了セッション")}
        ${metricCard("今週", `${weekCount}回`, "月曜から今日まで")}
        ${metricCard("回答数", `${totalAnswers}問`, `${questions.length}問を収録`)}
        ${metricCard("重点", moduleLabels[focus], todayDone ? "今日は実施済み" : "次の候補")}
      </section>

      <section class="panel">
        <div class="section-heading">
          <h2>三能力の習熟度</h2>
          <span>${autoScoredAnswerCount()}問採点済み</span>
        </div>
        <div class="skill-list">
          ${summaries.map(renderSkillRow).join("")}
        </div>
      </section>

      <section class="split-layout">
        <div class="panel">
          <div class="section-heading">
            <h2>次の出題</h2>
            <span>${moduleLabels[focus]}</span>
          </div>
          <div class="question-preview-list">
            ${selectDailyQuestions(questions).map((question) => `<div class="preview-row"><strong>${escapeHtml(question.title)}</strong><span>${labelQuestionType(question.type)} · Lv.${question.difficulty}</span></div>`).join("")}
          </div>
        </div>
        <div class="panel">
          <div class="section-heading">
            <h2>最近の見落とし</h2>
            <span>直近10問</span>
          </div>
          ${renderRecentMisses()}
        </div>
      </section>
    </section>
  `;
}

function metricCard(label: string, value: string, detail: string): string {
  return `
    <div class="metric-card">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(detail)}</small>
    </div>
  `;
}

function renderSkillRow(summary: ReturnType<typeof summarizeModules>[number]): string {
  const rate = summary.rate ?? 0;
  const label = summary.rate === null ? "未測定" : `${summary.rate}%`;
  return `
    <div class="skill-row">
      <div>
        <strong>${moduleLabels[summary.module]}</strong>
        <span>${summary.answered}問</span>
      </div>
      <div class="progress" aria-label="${moduleLabels[summary.module]} ${label}">
        <span style="width: ${rate}%"></span>
      </div>
      <b>${label}</b>
    </div>
  `;
}

function renderRecentMisses(): string {
  const latest = [...data.answers].reverse().filter((answer) => answer.autoScored).slice(0, 10);
  const missed = latest.filter((answer) => !answer.correct || answer.confidence === "low").slice(0, 4);
  if (missed.length === 0) {
    return `<p class="empty-state">直近の誤答または低自信の回答はありません。</p>`;
  }
  return `
    <div class="miss-list">
      ${missed
        .map((answer) => {
          const question = catalogQuestions(true).find((candidate) => candidate.id === answer.questionId);
          return `<div class="preview-row"><strong>${escapeHtml(question?.title ?? answer.questionId)}</strong><span>${moduleLabels[answer.module]} · ${answer.correct ? "低自信" : "誤答"}</span></div>`;
        })
        .join("")}
    </div>
  `;
}

function renderSessionView(): string {
  if (!activeSession) {
    return `<section class="panel"><p class="empty-state">実行中のセッションはありません。</p></section>`;
  }
  const questions = catalogQuestions();
  const question = questions.find((candidate) => candidate.id === activeSession?.questionIds[activeSession.currentIndex]);
  if (!question) {
    return `<section class="panel"><p class="empty-state">問題が見つかりません。</p></section>`;
  }
  const answered = activeSession.latestRecord?.questionId === question.id ? activeSession.latestRecord : undefined;
  const result = answered ? scoreQuestion(question, answered.answer) : null;
  const index = activeSession.currentIndex + 1;
  const total = activeSession.questionIds.length;

  return `
    <section class="session-layout">
      <aside class="session-rail">
        <span>${labelSessionMode(activeSession.mode)}</span>
        <strong>${index}/${total}</strong>
        <div class="rail-track"><span style="height: ${(index / total) * 100}%"></span></div>
        <small>${moduleLabels[question.module]}</small>
      </aside>
      <article class="question-panel">
        <div class="question-header">
          <div>
            <p class="eyebrow">${moduleLabels[question.module]} · ${labelQuestionType(question.type)} · Lv.${question.difficulty}</p>
            <h1>${escapeHtml(question.title)}</h1>
          </div>
          <span class="domain-chip">${escapeHtml(question.domain)}</span>
        </div>
        ${question.scenario ? `<pre class="scenario">${escapeHtml(question.scenario)}</pre>` : ""}
        <p class="prompt">${escapeHtml(question.prompt)}</p>
        <form id="answer-form" class="answer-area">
          ${renderAnswerInput(question, answered?.answer)}
          <div class="answer-meta">
            <label>
              自信
              <select id="confidence">
                ${confidenceOption("high", "高い", answered?.confidence)}
                ${confidenceOption("medium", "普通", answered?.confidence ?? "medium")}
                ${confidenceOption("low", "低い", answered?.confidence)}
              </select>
            </label>
            <label class="note-field">
              メモ
              <input id="note" value="${escapeHtml(answered?.note ?? "")}" placeholder="任意" />
            </label>
          </div>
          <div class="form-actions">
            ${answered ? `<button class="secondary-button" id="retry-current" type="button">回答し直す</button>` : `<button class="primary-button" type="submit">回答する</button>`}
            ${answered ? `<button class="primary-button" id="next-question" type="button">${index === total ? "結果を見る" : "次の問題"}</button>` : ""}
          </div>
        </form>
        ${result ? renderFeedback(question, result) : ""}
      </article>
    </section>
  `;
}

function renderAnswerInput(question: Question, previous?: UserAnswer): string {
  if (question.type === "classification") {
    const previousMap = previous?.kind === "classification" ? previous.itemCategories : {};
    return `
      <div class="classification-grid">
        ${question.items
          .map(
            (item) => `
              <div class="classification-item">
                <span>${escapeHtml(item.text)}</span>
                <select name="item-${escapeAttr(item.id)}" ${previous ? "disabled" : ""}>
                  <option value="">選択</option>
                  ${question.categories
                    .map((category) => `<option value="${escapeAttr(category.id)}" ${previousMap[item.id] === category.id ? "selected" : ""}>${escapeHtml(category.label)}</option>`)
                    .join("")}
                </select>
              </div>
            `
          )
          .join("")}
      </div>
    `;
  }
  if (question.type === "single_choice" || question.type === "multi_select") {
    const selected = previous?.kind === "choice" ? new Set(previous.selectedOptionIds) : new Set<string>();
    const inputType = question.type === "single_choice" ? "radio" : "checkbox";
    return `
      <div class="choice-list">
        ${question.options
          .map(
            (option) => `
              <label class="choice-option">
                <input type="${inputType}" name="choice" value="${escapeAttr(option.id)}" ${selected.has(option.id) ? "checked" : ""} ${previous ? "disabled" : ""} />
                <span>${escapeHtml(option.text)}</span>
              </label>
            `
          )
          .join("")}
      </div>
    `;
  }
  if (question.type === "ordering") {
    const order = getOrder(question, previous);
    return `
      <div class="ordering-list">
        ${order
          .map((stepId, index) => {
            const step = question.steps.find((candidate) => candidate.id === stepId);
            return `
              <div class="ordering-step">
                <span class="step-number">${index + 1}</span>
                <strong>${escapeHtml(step?.text ?? stepId)}</strong>
                <div>
                  <button class="icon-button move-step" data-direction="up" data-step="${escapeAttr(stepId)}" type="button" ${index === 0 || previous ? "disabled" : ""} title="上へ">↑</button>
                  <button class="icon-button move-step" data-direction="down" data-step="${escapeAttr(stepId)}" type="button" ${index === order.length - 1 || previous ? "disabled" : ""} title="下へ">↓</button>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }
  const previousFields = previous?.kind === "structured_text" ? previous.fields : {};
  return `
    <div class="structured-fields">
      ${question.fields
        .map(
          (field) => `
            <label>
              ${escapeHtml(field.label)}
              <textarea name="field-${escapeAttr(field.id)}" rows="3" ${previous ? "disabled" : ""} placeholder="${escapeAttr(field.placeholder ?? "")}">${escapeHtml(previousFields[field.id] ?? "")}</textarea>
            </label>
          `
        )
        .join("")}
    </div>
  `;
}

function confidenceOption(value: Confidence, label: string, selected?: Confidence): string {
  return `<option value="${value}" ${selected === value ? "selected" : ""}>${label}</option>`;
}

function renderFeedback(question: Question, result: ReturnType<typeof scoreQuestion>): string {
  const structured = question.type === "structured_text" ? question : null;
  return `
    <section class="feedback-panel">
      <div class="feedback-summary ${result.correct ? "is-correct" : result.autoScored ? "is-wrong" : "is-open"}">
        <strong>${result.autoScored ? `${result.score}/${result.maxScore}` : "自己採点"}</strong>
        <span>${escapeHtml(result.summary)}</span>
      </div>
      <p>${escapeHtml(question.explanation)}</p>
      ${renderFeedbackDetails(result)}
      ${structured ? renderStructuredFeedback(structured) : ""}
    </section>
  `;
}

function renderFeedbackDetails(result: ReturnType<typeof scoreQuestion>): string {
  if (result.details.length === 0) return "";
  return `
    <div class="feedback-details">
      ${result.details
        .map(
          (detail) => `
            <div class="feedback-detail">
              <div>
                <strong>${detail.correct === null ? "観点" : detail.correct ? "一致" : "確認"}</strong>
                <span>${escapeHtml(detail.label)}</span>
              </div>
              <small>回答: ${escapeHtml(detail.actual ?? "-")} / 基準: ${escapeHtml(detail.expected ?? "-")}</small>
              <p>${escapeHtml(detail.explanation)}</p>
            </div>
          `
        )
        .join("")}
    </div>
  `;
}

function renderStructuredFeedback(question: StructuredTextQuestion): string {
  return `
    <div class="model-answer">
      <h3>模範回答</h3>
      <pre>${escapeHtml(question.modelAnswer)}</pre>
      <h3>見落としやすい観点</h3>
      <ul>${question.commonMisses.map((miss) => `<li>${escapeHtml(miss)}</li>`).join("")}</ul>
    </div>
  `;
}

function renderResultView(): string {
  const session = lastSessionId ? data.sessions.find((candidate) => candidate.id === lastSessionId) : data.sessions.at(-1);
  if (!session) {
    return `<section class="panel"><p class="empty-state">表示できる結果がありません。</p></section>`;
  }
  const answers = session.answerIds
    .map((answerId) => data.answers.find((answer) => answer.id === answerId))
    .filter((answer): answer is AnswerRecord => Boolean(answer));
  const auto = answers.filter((answer) => answer.autoScored);
  const score = auto.reduce((sum, answer) => sum + answer.score, 0);
  const maxScore = auto.reduce((sum, answer) => sum + answer.maxScore, 0);
  const summaries = summarizeModules(answers);
  const wrongIds = answers.filter((answer) => answer.autoScored && !answer.correct).map((answer) => answer.questionId);

  return `
    <section class="result-layout">
      <div class="result-hero">
        <p class="eyebrow">${labelSessionMode(session.mode)}</p>
        <h1>${maxScore > 0 ? `${score}/${maxScore}` : "完了"}</h1>
        <p>${answers.length}問に回答しました。</p>
        <div class="hero-actions">
          <button class="primary-button" id="start-daily" type="button">次のドリル</button>
          <button class="secondary-button" id="retry-wrong" type="button" ${wrongIds.length === 0 ? "disabled" : ""}>間違えた問題</button>
        </div>
      </div>
      <section class="panel">
        <div class="section-heading">
          <h2>能力別の結果</h2>
          <span>${auto.length}問採点</span>
        </div>
        <div class="skill-list">
          ${summaries.map(renderSkillRow).join("")}
        </div>
      </section>
      <section class="panel">
        <div class="section-heading">
          <h2>今日見落とした観点</h2>
          <span>${wrongIds.length}問</span>
        </div>
        ${renderSessionMisses(answers)}
      </section>
    </section>
  `;
}

function renderSessionMisses(answers: AnswerRecord[]): string {
  const missed = answers.filter((answer) => answer.autoScored && (!answer.correct || answer.confidence === "low"));
  if (missed.length === 0) return `<p class="empty-state">大きな見落としはありません。</p>`;
  return `
    <div class="miss-list">
      ${missed
        .map((answer) => {
          const question = catalogQuestions(true).find((candidate) => candidate.id === answer.questionId);
          return `<div class="preview-row"><strong>${escapeHtml(question?.title ?? answer.questionId)}</strong><span>${moduleLabels[answer.module]} · ${answer.correct ? "低自信" : "誤答"}</span></div>`;
        })
        .join("")}
    </div>
  `;
}

function renderReviewView(): string {
  const questions = catalogQuestions();
  const latestByQuestion = latestAnswersByQuestion();
  const tags = [...new Set(questions.flatMap((question) => question.tags))].sort();
  const wrongCount = questions.filter((question) => latestByQuestion.get(question.id)?.correct === false).length;
  const lowConfidenceCount = questions.filter((question) => latestByQuestion.get(question.id)?.confidence === "low").length;
  const unansweredCount = questions.filter((question) => !latestByQuestion.has(question.id)).length;

  return `
    <section class="review-layout">
      <div class="page-heading">
        <div>
          <p class="eyebrow">Review</p>
          <h1>復習</h1>
        </div>
        <button class="primary-button" id="start-review" type="button">絞り込みで開始</button>
      </div>
      <section class="panel filter-panel">
        <label>
          対象
          <select id="review-kind">
            <option value="wrong">間違えた問題 (${wrongCount})</option>
            <option value="low">自信がなかった問題 (${lowConfidenceCount})</option>
            <option value="unanswered">未回答問題 (${unansweredCount})</option>
            <option value="all">全問題 (${questions.length})</option>
          </select>
        </label>
        <label>
          能力
          <select id="review-module">
            <option value="">すべて</option>
            ${(Object.keys(moduleLabels) as ModuleId[]).map((module) => `<option value="${module}">${moduleLabels[module]}</option>`).join("")}
          </select>
        </label>
        <label>
          難易度
          <select id="review-difficulty">
            <option value="">すべて</option>
            ${[1, 2, 3, 4, 5].map((level) => `<option value="${level}">Lv.${level}</option>`).join("")}
          </select>
        </label>
        <label>
          論点
          <select id="review-tag">
            <option value="">すべて</option>
            ${tags.map((tag) => `<option value="${escapeAttr(tag)}">${escapeHtml(tag)}</option>`).join("")}
          </select>
        </label>
      </section>
      <section class="panel">
        <div class="section-heading">
          <h2>候補</h2>
          <span id="review-count">${questions.length}問</span>
        </div>
        <div id="review-preview" class="question-preview-list">
          ${questions.slice(0, 12).map(renderQuestionPreview).join("")}
        </div>
      </section>
    </section>
  `;
}

function renderAdminView(): string {
  const questions = catalogQuestions(true);
  const selected = questions.find((question) => question.id === adminSelectedId) ?? questions[0];
  adminSelectedId = selected?.id ?? null;
  return `
    <section class="admin-layout">
      <div class="page-heading">
        <div>
          <p class="eyebrow">Question Bank</p>
          <h1>問題管理</h1>
        </div>
        <div class="hero-actions">
          <button class="secondary-button" id="export-questions" type="button">問題JSON</button>
          <button class="secondary-button" id="export-progress" type="button">学習データ</button>
          <button class="primary-button" id="new-question" type="button">新規作成</button>
        </div>
      </div>
      <div class="admin-grid">
        <section class="panel question-list-panel">
          <div class="section-heading">
            <h2>収録問題</h2>
            <span>${questions.length}問</span>
          </div>
          <div class="admin-question-list">
            ${questions
              .map(
                (question) => `
                  <button class="${question.id === selected?.id ? "is-selected" : ""}" data-admin-id="${escapeAttr(question.id)}" type="button">
                    <strong>${escapeHtml(question.title)}</strong>
                    <span>${moduleLabels[question.module]} · ${labelQuestionType(question.type)} · Lv.${question.difficulty}</span>
                  </button>
                `
              )
              .join("")}
          </div>
        </section>
        <section class="panel editor-panel">
          <div class="section-heading">
            <h2>編集</h2>
            <span>${escapeHtml(selected?.id ?? "")}</span>
          </div>
          <textarea id="question-editor" spellcheck="false">${escapeHtml(selected ? JSON.stringify(selected, null, 2) : "")}</textarea>
          <div class="form-actions">
            <button class="primary-button" id="save-question" type="button">保存</button>
            <button class="secondary-button" id="disable-question" type="button">${selected && data.disabledQuestionIds.includes(selected.id) ? "有効化" : "無効化"}</button>
          </div>
          <div class="import-box">
            <h3>JSONインポート</h3>
            <textarea id="import-editor" spellcheck="false" placeholder="問題配列 JSON"></textarea>
            <button class="secondary-button" id="import-questions" type="button">インポート</button>
          </div>
        </section>
      </div>
    </section>
  `;
}

function renderQuestionPreview(question: Question): string {
  return `
    <div class="preview-row">
      <strong>${escapeHtml(question.title)}</strong>
      <span>${moduleLabels[question.module]} · ${labelQuestionType(question.type)} · Lv.${question.difficulty}</span>
    </div>
  `;
}

function bindShellEvents(): void {
  app.querySelectorAll<HTMLElement>("[data-nav]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = button.dataset.nav as View;
      activeSession = null;
      view = target;
      render();
    });
  });
  app.querySelector("#theme-toggle")?.addEventListener("click", () => {
    data = { ...data, theme: data.theme === "dark" ? "light" : "dark" };
    saveData(data);
    render();
  });
}

function bindHomeEvents(): void {
  app.querySelector("#start-daily")?.addEventListener("click", () => startSession("daily", selectDailyQuestions(catalogQuestions()).map((question) => question.id)));
  app.querySelector("#start-diagnostic")?.addEventListener("click", () => startSession("diagnostic", selectDiagnosticQuestions(catalogQuestions()).map((question) => question.id)));
}

function bindSessionEvents(): void {
  const form = app.querySelector<HTMLFormElement>("#answer-form");
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    submitCurrentAnswer();
  });
  app.querySelector("#retry-current")?.addEventListener("click", () => {
    if (activeSession) activeSession.latestRecord = undefined;
    render();
  });
  app.querySelector("#next-question")?.addEventListener("click", nextQuestion);
  app.querySelectorAll<HTMLButtonElement>(".move-step").forEach((button) => {
    button.addEventListener("click", () => {
      const question = currentQuestion();
      if (!question || question.type !== "ordering") return;
      moveStep(question, button.dataset.step ?? "", button.dataset.direction === "up" ? -1 : 1);
      render();
    });
  });
}

function bindResultEvents(): void {
  app.querySelector("#start-daily")?.addEventListener("click", () => startSession("daily", selectDailyQuestions(catalogQuestions()).map((question) => question.id)));
  app.querySelector("#retry-wrong")?.addEventListener("click", () => {
    const session = lastSessionId ? data.sessions.find((candidate) => candidate.id === lastSessionId) : data.sessions.at(-1);
    const wrongIds =
      session?.answerIds
        .map((answerId) => data.answers.find((answer) => answer.id === answerId))
        .filter((answer): answer is AnswerRecord => Boolean(answer))
        .filter((answer) => answer.autoScored && !answer.correct)
        .map((answer) => answer.questionId) ?? [];
    if (wrongIds.length > 0) startSession("review", wrongIds);
  });
}

function bindReviewEvents(): void {
  const updatePreview = () => {
    const selected = filterReviewQuestions();
    const preview = app.querySelector("#review-preview");
    const count = app.querySelector("#review-count");
    if (preview) preview.innerHTML = selected.slice(0, 20).map(renderQuestionPreview).join("") || `<p class="empty-state">該当する問題はありません。</p>`;
    if (count) count.textContent = `${selected.length}問`;
  };
  app.querySelectorAll("#review-kind, #review-module, #review-difficulty, #review-tag").forEach((input) => {
    input.addEventListener("change", updatePreview);
  });
  app.querySelector("#start-review")?.addEventListener("click", () => {
    const selected = filterReviewQuestions();
    if (selected.length === 0) {
      banner = "復習対象がありません。";
      render();
      return;
    }
    startSession("review", selected.slice(0, 8).map((question) => question.id));
  });
}

function bindAdminEvents(): void {
  app.querySelectorAll<HTMLElement>("[data-admin-id]").forEach((button) => {
    button.addEventListener("click", () => {
      adminSelectedId = button.dataset.adminId ?? null;
      render();
    });
  });
  app.querySelector("#save-question")?.addEventListener("click", saveEditedQuestion);
  app.querySelector("#new-question")?.addEventListener("click", createNewQuestion);
  app.querySelector("#disable-question")?.addEventListener("click", toggleQuestionEnabled);
  app.querySelector("#import-questions")?.addEventListener("click", importQuestionJson);
  app.querySelector("#export-questions")?.addEventListener("click", () => downloadJson("questions-export.json", catalogQuestions(true)));
  app.querySelector("#export-progress")?.addEventListener("click", () => downloadJson("learning-progress-export.json", data));
}

function startSession(mode: SessionMode, questionIds: string[]): void {
  const ids = questionIds.filter((id, index, values) => values.indexOf(id) === index);
  if (ids.length === 0) {
    banner = "出題できる問題がありません。";
    render();
    return;
  }
  banner = "";
  const id = createId("session");
  activeSession = {
    id,
    mode,
    questionIds: ids,
    currentIndex: 0,
    answerIds: []
  };
  data = {
    ...data,
    sessions: [
      ...data.sessions,
      {
        id,
        mode,
        startedAt: new Date().toISOString(),
        questionIds: ids,
        answerIds: []
      }
    ]
  };
  saveData(data);
  view = "session";
  render();
}

function submitCurrentAnswer(): void {
  const question = currentQuestion();
  if (!activeSession || !question) return;
  const answer = readAnswer(question);
  const result = scoreQuestion(question, answer);
  const confidence = (app.querySelector<HTMLSelectElement>("#confidence")?.value ?? "medium") as Confidence;
  const note = app.querySelector<HTMLInputElement>("#note")?.value ?? "";
  const record: AnswerRecord = {
    id: createId("answer"),
    questionId: question.id,
    module: question.module,
    questionType: question.type,
    sessionId: activeSession.id,
    mode: activeSession.mode,
    answeredAt: new Date().toISOString(),
    answer,
    score: result.score,
    maxScore: result.maxScore,
    correct: result.correct,
    autoScored: result.autoScored,
    confidence,
    note
  };
  activeSession.latestRecord = record;
  activeSession.answerIds.push(record.id);
  data = {
    ...data,
    answers: [...data.answers, record],
    sessions: data.sessions.map((session) =>
      session.id === activeSession?.id ? { ...session, answerIds: [...session.answerIds, record.id] } : session
    )
  };
  saveData(data);
  render();
}

function nextQuestion(): void {
  if (!activeSession) return;
  if (activeSession.currentIndex >= activeSession.questionIds.length - 1) {
    completeSession();
    return;
  }
  activeSession.currentIndex += 1;
  activeSession.latestRecord = undefined;
  render();
}

function completeSession(): void {
  if (!activeSession) return;
  const completedAt = new Date().toISOString();
  const sessionId = activeSession.id;
  data = {
    ...data,
    onboardingCompleted: data.onboardingCompleted || activeSession.mode === "diagnostic",
    sessions: data.sessions.map((session) => (session.id === sessionId ? { ...session, completedAt } : session))
  };
  saveData(data);
  lastSessionId = sessionId;
  activeSession = null;
  view = "result";
  render();
}

function currentQuestion(): Question | undefined {
  if (!activeSession) return undefined;
  return catalogQuestions().find((question) => question.id === activeSession?.questionIds[activeSession.currentIndex]);
}

function readAnswer(question: Question): UserAnswer {
  if (question.type === "classification") {
    const itemCategories: Record<string, string> = {};
    for (const item of question.items) {
      itemCategories[item.id] = app.querySelector<HTMLSelectElement>(`select[name="item-${cssEscape(item.id)}"]`)?.value ?? "";
    }
    return { kind: "classification", itemCategories };
  }
  if (question.type === "single_choice" || question.type === "multi_select") {
    const selectedOptionIds = [...app.querySelectorAll<HTMLInputElement>('input[name="choice"]:checked')].map((input) => input.value);
    return { kind: "choice", selectedOptionIds };
  }
  if (question.type === "ordering") {
    return { kind: "ordering", orderedStepIds: getOrder(question) };
  }
  const fields: Record<string, string> = {};
  for (const field of question.fields) {
    fields[field.id] = app.querySelector<HTMLTextAreaElement>(`textarea[name="field-${cssEscape(field.id)}"]`)?.value ?? "";
  }
  return { kind: "structured_text", fields };
}

function getOrder(question: OrderingQuestion, previous?: UserAnswer): string[] {
  if (previous?.kind === "ordering") {
    return previous.orderedStepIds;
  }
  const existing = orderState.get(question.id);
  if (existing) return existing;
  const initial = question.steps.map((step) => step.id);
  orderState.set(question.id, initial);
  return initial;
}

function moveStep(question: OrderingQuestion, stepId: string, delta: number): void {
  const order = [...getOrder(question)];
  const index = order.indexOf(stepId);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= order.length) return;
  const [removed] = order.splice(index, 1);
  order.splice(next, 0, removed);
  orderState.set(question.id, order);
}

function selectDiagnosticQuestions(questions: Question[]): Question[] {
  return (Object.keys(moduleLabels) as ModuleId[]).flatMap((module) =>
    questions
      .filter((question) => question.module === module && question.type !== "structured_text")
      .sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id))
      .slice(0, 5)
  );
}

function selectDailyQuestions(questions: Question[]): Question[] {
  const summaries = summarizeModules(data.answers);
  const focus = chooseFocusModule(summaries);
  const totalAuto = autoScoredAnswerCount();
  const answeredCounts = countAnswersByQuestion();
  const pool = questions.filter((question) => question.module === focus && (totalAuto >= 20 || question.type !== "structured_text"));
  const selected = [...pool]
    .sort((a, b) => (answeredCounts.get(a.id) ?? 0) - (answeredCounts.get(b.id) ?? 0) || a.difficulty - b.difficulty || a.id.localeCompare(b.id))
    .slice(0, 5);
  if (selected.length >= 5) return selected;
  const fill = questions.filter((question) => !selected.some((item) => item.id === question.id) && (totalAuto >= 20 || question.type !== "structured_text")).slice(0, 5 - selected.length);
  return [...selected, ...fill];
}

function filterReviewQuestions(): Question[] {
  const questions = catalogQuestions();
  const latest = latestAnswersByQuestion();
  const kind = app.querySelector<HTMLSelectElement>("#review-kind")?.value ?? "wrong";
  const module = app.querySelector<HTMLSelectElement>("#review-module")?.value as ModuleId | "";
  const difficulty = app.querySelector<HTMLSelectElement>("#review-difficulty")?.value;
  const tag = app.querySelector<HTMLSelectElement>("#review-tag")?.value;

  return questions.filter((question) => {
    const answer = latest.get(question.id);
    const kindMatch =
      kind === "all" ||
      (kind === "wrong" && answer?.autoScored && !answer.correct) ||
      (kind === "low" && answer?.confidence === "low") ||
      (kind === "unanswered" && !answer);
    const moduleMatch = !module || question.module === module;
    const difficultyMatch = !difficulty || question.difficulty === Number(difficulty);
    const tagMatch = !tag || question.tags.includes(tag);
    return kindMatch && moduleMatch && difficultyMatch && tagMatch;
  });
}

function latestAnswersByQuestion(): Map<string, AnswerRecord> {
  const latest = new Map<string, AnswerRecord>();
  for (const answer of data.answers) {
    latest.set(answer.questionId, answer);
  }
  return latest;
}

function countAnswersByQuestion(): Map<string, number> {
  const counts = new Map<string, number>();
  for (const answer of data.answers) {
    counts.set(answer.questionId, (counts.get(answer.questionId) ?? 0) + 1);
  }
  return counts;
}

function autoScoredAnswerCount(): number {
  return data.answers.filter((answer) => answer.autoScored).length;
}

function catalogQuestions(includeDisabled = false): Question[] {
  if (includeDisabled) {
    const byId = new Map<string, Question>();
    for (const question of baseQuestions) byId.set(question.id, question);
    for (const question of data.customQuestions) byId.set(question.id, question);
    return [...byId.values()].sort((a, b) => a.module.localeCompare(b.module) || a.id.localeCompare(b.id));
  }
  return mergeQuestions(baseQuestions, data.customQuestions, data.disabledQuestionIds).sort((a, b) => a.module.localeCompare(b.module) || a.id.localeCompare(b.id));
}

function saveEditedQuestion(): void {
  const textarea = app.querySelector<HTMLTextAreaElement>("#question-editor");
  if (!textarea) return;
  try {
    const question = assertQuestion(JSON.parse(textarea.value));
    const without = data.customQuestions.filter((candidate) => candidate.id !== question.id);
    data = { ...data, customQuestions: [...without, question] };
    adminSelectedId = question.id;
    banner = "問題を保存しました。";
    saveData(data);
    render();
  } catch (error) {
    banner = error instanceof Error ? error.message : "問題JSONを保存できません。";
    render();
  }
}

function createNewQuestion(): void {
  const id = `custom-${Date.now()}`;
  const question: SingleChoiceQuestion = {
    id,
    module: "requirement_analysis",
    skill: "custom",
    difficulty: 1,
    type: "single_choice",
    domain: "custom",
    title: "新規問題",
    prompt: "最も適切なものを選んでください。",
    explanation: "解説を入力してください。",
    tags: ["custom"],
    options: [
      { id: "a", text: "選択肢A", correct: true, explanation: "Aが適切な理由。" },
      { id: "b", text: "選択肢B", correct: false, explanation: "Bが不適切な理由。" }
    ]
  };
  data = { ...data, customQuestions: [...data.customQuestions, question] };
  adminSelectedId = id;
  saveData(data);
  render();
}

function toggleQuestionEnabled(): void {
  if (!adminSelectedId) return;
  const disabled = new Set(data.disabledQuestionIds);
  if (disabled.has(adminSelectedId)) {
    disabled.delete(adminSelectedId);
  } else {
    disabled.add(adminSelectedId);
  }
  data = { ...data, disabledQuestionIds: [...disabled] };
  saveData(data);
  render();
}

function importQuestionJson(): void {
  const textarea = app.querySelector<HTMLTextAreaElement>("#import-editor");
  if (!textarea) return;
  try {
    const imported = JSON.parse(textarea.value);
    data = { ...data, customQuestions: importQuestions(data.customQuestions, imported) };
    banner = "問題をインポートしました。";
    saveData(data);
    render();
  } catch (error) {
    banner = error instanceof Error ? error.message : "インポートに失敗しました。";
    render();
  }
}

function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function labelQuestionType(type: Question["type"]): string {
  const labels: Record<Question["type"], string> = {
    classification: "分類",
    single_choice: "選択",
    multi_select: "複数選択",
    ordering: "並べ替え",
    structured_text: "構造化回答"
  };
  return labels[type];
}

function labelSessionMode(mode: SessionMode): string {
  const labels: Record<SessionMode, string> = {
    diagnostic: "初回診断",
    daily: "デイリードリル",
    review: "復習",
    custom: "カスタム"
  };
  return labels[mode];
}

function calculateStreak(): number {
  const completedDates = new Set(
    data.sessions
      .filter((session) => session.completedAt)
      .map((session) => localDateKey(session.completedAt ?? session.startedAt))
  );
  let streak = 0;
  const cursor = new Date();
  while (completedDates.has(localDateKey(cursor.toISOString()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function countThisWeekSessions(): number {
  const now = new Date();
  const monday = new Date(now);
  const day = monday.getDay() || 7;
  monday.setDate(monday.getDate() - day + 1);
  monday.setHours(0, 0, 0, 0);
  return data.sessions.filter((session) => new Date(session.startedAt) >= monday).length;
}

function sameLocalDate(a: string, b: string): boolean {
  return localDateKey(a) === localDateKey(b);
}

function localDateKey(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value);
}

function cssEscape(value: string): string {
  if ("CSS" in window && "escape" in CSS) {
    return CSS.escape(value);
  }
  return value.replaceAll('"', '\\"');
}
