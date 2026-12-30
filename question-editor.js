const CATEGORY_META = {
  horses: { name: "Horses", icon: "🐎" },
  mushrooms: { name: "Mushrooms", icon: "🍄" },
  movies: { name: "Movies", icon: "🎬" },
  sports: { name: "Sports", icon: "🏆" }
};
const BANK_KEY = "knowledge-show-question-bank-v1";
const USED_KEY = "knowledge-show-used-questions-v1";
const editor = document.getElementById("questionEditor");
const editorStatus = document.getElementById("editorStatus");
let editorMessage = "";
let selectedQuestionId = null;
let questionBank = structuredClone(QUESTIONS);
let playedIds = new Set();

function editorNotice(message) {
  editorMessage = message;
  editorStatus.textContent = message;
  const button = document.getElementById("editorOpen");
  button.title = message || "Question editor";
  const isError = /could not|not saved|not deleted|import failed/i.test(message);
  button.classList.toggle("has-notice", isError);
  document.getElementById("editorWarning").textContent = isError ? message : "";
}
function validateBank(bank) {
  if (!bank || typeof bank !== "object" || Array.isArray(bank) ||
      Object.keys(bank).length !== Object.keys(CATEGORY_META).length) throw new Error("Use exactly the four categories: horses, mushrooms, movies and sports.");
  const seen = new Set();
  for (const key of Object.keys(CATEGORY_META)) {
    if (!Array.isArray(bank[key]) || !bank[key].length) throw new Error(`The ${key} category needs at least one question.`);
    for (const item of bank[key]) {
      if (!item || typeof item.id !== "string" || !item.id.trim() || seen.has(item.id) ||
          typeof item.q !== "string" || !item.q.trim() || !Array.isArray(item.options) ||
          item.options.length !== 4 || item.options.some(option => typeof option !== "string" || !option.trim()) ||
          !Number.isInteger(item.correct) || item.correct < 0 || item.correct > 3) {
        throw new Error("Each question needs a unique non-empty id, question text, four non-empty options, and a correct index from 0 to 3.");
      }
      seen.add(item.id);
    }
  }
}
try {
  const saved = localStorage.getItem(BANK_KEY);
  if (saved !== null) {
    const parsed = JSON.parse(saved);
    validateBank(parsed);
    questionBank = parsed;
  }
  const savedUsed = localStorage.getItem(USED_KEY);
  if (savedUsed !== null) {
    const ids = JSON.parse(savedUsed);
    if (!Array.isArray(ids) || ids.some(id => typeof id !== "string")) throw new Error("Saved used-question data is invalid.");
    playedIds = new Set(ids);
  }
} catch (error) {
  editorNotice(`Could not load saved questions or markers: ${error.message}`);
}
const questionPool = [];
function refreshQuestionPool() {
  questionPool.splice(0, questionPool.length, ...Object.keys(CATEGORY_META).flatMap(key =>
    questionBank[key].map(q => ({ ...q, options: [...q.options], category: CATEGORY_META[key].name, icon: CATEGORY_META[key].icon, categoryKey: key }))));
}
refreshQuestionPool();
function saveBank(bank) {
  validateBank(bank);
  localStorage.setItem(BANK_KEY, JSON.stringify(bank));
  questionBank = bank;
  refreshQuestionPool();
  document.dispatchEvent(new Event("question-bank-changed"));
}
function markQuestionUsed(id) {
  if (playedIds.has(id)) return;
  playedIds.add(id);
  try { localStorage.setItem(USED_KEY, JSON.stringify([...playedIds])); }
  catch (error) { editorNotice(`Could not save used-question markers: ${error.message}`); }
}
function editorEscape(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function renderEditor() {
  document.getElementById("editorCounters").innerHTML = Object.entries(questionBank).map(([key, items]) =>
    `<span>${CATEGORY_META[key].name}: ${items.filter(q => playedIds.has(q.id)).length}/${items.length} USED</span>`).join("");
  document.getElementById("editorList").innerHTML = Object.entries(questionBank).flatMap(([key, items]) =>
    items.map(q => `<button type="button" class="editor-item${playedIds.has(q.id) ? " used" : ""}${selectedQuestionId === q.id ? " selected" : ""}" data-question-id="${editorEscape(q.id)}"><small>${CATEGORY_META[key].name}</small>${playedIds.has(q.id) ? '<span class="played-badge">PLAYED ✓</span>' : ""}<br><span class="editor-question">${editorEscape(q.q)}</span></button>`)).join("");
}
function clearQuestionForm() {
  selectedQuestionId = null;
  document.getElementById("questionForm").reset();
  document.getElementById("formTitle").textContent = "Add question";
  document.getElementById("deleteQuestion").disabled = true;
  renderEditor();
}
document.getElementById("editorOpen").addEventListener("click", () => {
  renderEditor();
  editorStatus.textContent = editorMessage;
  editor.showModal();
});
document.getElementById("editorClose").addEventListener("click", () => editor.close());
document.getElementById("editorList").addEventListener("click", event => {
  const button = event.target.closest("[data-question-id]");
  if (!button) return;
  const item = questionPool.find(q => q.id === button.dataset.questionId);
  if (!item) return;
  selectedQuestionId = item.id;
  document.getElementById("editCategory").value = item.categoryKey;
  document.getElementById("editQuestion").value = item.q;
  item.options.forEach((value, i) => { document.getElementById(`editOption${i}`).value = value; });
  document.getElementById("editCorrect").value = String(item.correct);
  document.getElementById("formTitle").textContent = "Edit question";
  document.getElementById("deleteQuestion").disabled = false;
  renderEditor();
});
document.getElementById("newQuestion").addEventListener("click", clearQuestionForm);
document.getElementById("questionForm").addEventListener("submit", event => {
  event.preventDefault();
  try {
    const bank = structuredClone(questionBank);
    const item = {
      id: selectedQuestionId || crypto.randomUUID(),
      q: document.getElementById("editQuestion").value.trim(),
      options: Array.from({ length: 4 }, (_, i) => document.getElementById(`editOption${i}`).value.trim()),
      correct: Number(document.getElementById("editCorrect").value)
    };
    for (const key of Object.keys(bank)) bank[key] = bank[key].filter(q => q.id !== item.id);
    bank[document.getElementById("editCategory").value].push(item);
    saveBank(bank);
    clearQuestionForm();
    editorNotice("Question saved.");
  } catch (error) { editorNotice(`Question not saved: ${error.message}`); }
});
document.getElementById("deleteQuestion").addEventListener("click", () => {
  if (!selectedQuestionId) return;
  try {
    const bank = structuredClone(questionBank);
    for (const key of Object.keys(bank)) bank[key] = bank[key].filter(q => q.id !== selectedQuestionId);
    saveBank(bank);
    clearQuestionForm();
    editorNotice("Question deleted.");
  } catch (error) { editorNotice(`Question not deleted: ${error.message}`); }
});
document.getElementById("exportQuestions").addEventListener("click", () => {
  const json = JSON.stringify(questionBank, null, 2);
  document.getElementById("editorJson").value = json;
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "knowledge-show-questions.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  editorNotice("JSON exported.");
});
document.getElementById("importQuestions").addEventListener("click", () => {
  try {
    const bank = JSON.parse(document.getElementById("editorJson").value);
    saveBank(bank);
    clearQuestionForm();
    editorNotice("JSON imported.");
  } catch (error) { editorNotice(`Import failed: ${error.message}`); }
});
document.getElementById("resetUsed").addEventListener("click", () => {
  try {
    localStorage.removeItem(USED_KEY);
    playedIds.clear();
    renderEditor();
    document.dispatchEvent(new Event("question-bank-changed"));
    editorNotice("Used-question markers reset.");
  } catch (error) { editorNotice(`Could not reset markers: ${error.message}`); }
});
