const DEFAULT_CATEGORY_META = {
  horses: { name: "Horses", icon: "🐎" },
  mushrooms: { name: "Animals", icon: "🦊" },
  movies: { name: "Movies", icon: "🎬" },
  sports: { name: "Sports", icon: "🏆" }
};
const BANK_KEY = "knowledge-show-question-bank-v1";
const CATALOG_KEY = "knowledge-show-catalog-v2";
const USED_KEY = "knowledge-show-used-questions-v1";
const BACKUP_KEY = "knowledge-show-backup-before-2026-12-30";
const QUESTION_SET = "2026-12-30";
const LEGACY_CATEGORY_META = { ...DEFAULT_CATEGORY_META, mushrooms: { name: "Mushrooms", icon: "🍄" } };
const editor = document.getElementById("questionEditor");
const editorStatus = document.getElementById("editorStatus");
let editorMessage = "";
let selectedQuestionId = null;
let CATEGORY_META = structuredClone(DEFAULT_CATEGORY_META);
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
function validateCatalog(bank, meta) {
  if (!bank || typeof bank !== "object" || Array.isArray(bank) ||
      !meta || typeof meta !== "object" || Array.isArray(meta) ||
      Object.keys(bank).length !== Object.keys(meta).length) throw new Error("Invalid category list.");
  const seen = new Set();
  for (const key of Object.keys(bank)) {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(key) || ["__proto__", "constructor", "prototype"].includes(key) ||
        !Object.hasOwn(meta, key) || !meta[key] || typeof meta[key].name !== "string" ||
        !meta[key].name.trim() || meta[key].name.length > 40 ||
        typeof meta[key].icon !== "string" || meta[key].icon.length > 16 || !Array.isArray(bank[key])) {
      throw new Error("Each category needs a valid key, name, icon and question list.");
    }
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
function readCatalog(data) {
  const bank = Object.create(null);
  const meta = Object.create(null);
  if (data && data.version === 2 && data.categories && typeof data.categories === "object" && !Array.isArray(data.categories)) {
    for (const [key, category] of Object.entries(data.categories)) {
      if (!category || typeof category !== "object") throw new Error("Invalid category.");
      bank[key] = category.questions;
      meta[key] = { name: category.name, icon: category.icon };
    }
  } else {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid question bank.");
    for (const [key, items] of Object.entries(data)) {
      if (!Object.hasOwn(LEGACY_CATEGORY_META, key)) throw new Error("Legacy JSON must use the original category keys.");
      bank[key] = items;
      meta[key] = structuredClone(LEGACY_CATEGORY_META[key]);
    }
  }
  validateCatalog(bank, meta);
  return { bank, meta };
}
function exportCatalog(bank, meta) {
  return { version: 2, questionSet: QUESTION_SET, categories: Object.fromEntries(Object.keys(bank).map(key =>
    [key, { ...meta[key], questions: bank[key] }])) };
}
try {
  const saved = localStorage.getItem(CATALOG_KEY);
  const legacy = localStorage.getItem(BANK_KEY);
  const savedUsed = localStorage.getItem(USED_KEY);
  let parsed = null;
  if (saved !== null) {
    try { parsed = JSON.parse(saved); }
    catch (error) { editorNotice(`Could not read the previous question bank: ${error.message}. It will be backed up before replacement.`); }
  }
  if (parsed?.questionSet === QUESTION_SET) {
    const catalog = readCatalog(parsed);
    questionBank = catalog.bank;
    CATEGORY_META = catalog.meta;
  } else {
    if ((saved !== null || legacy !== null || savedUsed !== null) && localStorage.getItem(BACKUP_KEY) === null) {
      localStorage.setItem(BACKUP_KEY, JSON.stringify({ catalog: saved, legacy, used: savedUsed }));
    }
    localStorage.setItem(CATALOG_KEY, JSON.stringify(exportCatalog(questionBank, CATEGORY_META)));
    localStorage.removeItem(USED_KEY);
  }
} catch (error) {
  editorNotice(`Could not update or load saved questions: ${error.message}`);
}
try {
  const savedUsed = localStorage.getItem(USED_KEY);
  if (savedUsed !== null) {
    const ids = JSON.parse(savedUsed);
    if (!Array.isArray(ids) || ids.some(id => typeof id !== "string")) throw new Error("Saved used-question data is invalid.");
    playedIds = new Set(ids);
  }
} catch (error) {
  editorNotice(`Could not load used-question markers: ${error.message}`);
}
const questionPool = [];
function refreshQuestionPool() {
  questionPool.splice(0, questionPool.length, ...Object.keys(questionBank).flatMap(key =>
    questionBank[key].map(q => ({ ...q, options: [...q.options], category: CATEGORY_META[key].name, icon: CATEGORY_META[key].icon, categoryKey: key }))));
}
refreshQuestionPool();
function categoriesEditable() {
  return typeof state === "undefined" || ["lobby", "winner"].includes(state.phase);
}
function saveCatalog(bank, meta, categoriesChanged = false) {
  validateCatalog(bank, meta);
  if (categoriesChanged && !categoriesEditable()) throw new Error("Manage categories between games, not during an active game.");
  if (!categoriesEditable() && state.doors.some(door => !bank[door.key]?.length)) {
    throw new Error("Keep at least one question in each active door category until the game ends.");
  }
  localStorage.setItem(CATALOG_KEY, JSON.stringify(exportCatalog(bank, meta)));
  questionBank = bank;
  CATEGORY_META = meta;
  refreshQuestionPool();
  document.dispatchEvent(new Event("question-bank-changed"));
}
function saveBank(bank) { saveCatalog(bank, CATEGORY_META); }
function markQuestionUsed(id) {
  if (playedIds.has(id)) return;
  playedIds.add(id);
  try { localStorage.setItem(USED_KEY, JSON.stringify([...playedIds])); }
  catch (error) { editorNotice(`Could not save used-question markers: ${error.message}`); }
}
function unmarkQuestionUsed(id) {
  if (!playedIds.delete(id)) return;
  try { localStorage.setItem(USED_KEY, JSON.stringify([...playedIds])); }
  catch (error) { editorNotice(`Could not save used-question markers: ${error.message}`); }
  document.dispatchEvent(new Event("question-bank-changed"));
}
function editorEscape(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function renderEditor() {
  const questionSelect = document.getElementById("editCategory");
  const categorySelect = document.getElementById("categorySelect");
  const previousQuestion = questionSelect.value;
  const previousCategory = categorySelect.value;
  const options = Object.entries(CATEGORY_META).map(([key, item]) =>
    `<option value="${editorEscape(key)}">${editorEscape(item.icon)} ${editorEscape(item.name)}</option>`).join("");
  questionSelect.innerHTML = options;
  categorySelect.innerHTML = `<option value="">+ New category</option>${options}`;
  if (Object.hasOwn(CATEGORY_META, previousQuestion)) questionSelect.value = previousQuestion;
  if (Object.hasOwn(CATEGORY_META, previousCategory)) categorySelect.value = previousCategory;
  document.getElementById("editorCounters").innerHTML = Object.entries(questionBank).map(([key, items]) =>
    `<span>${editorEscape(CATEGORY_META[key].name)}: ${items.filter(q => playedIds.has(q.id)).length}/${items.length} USED</span>`).join("");
  document.getElementById("editorList").innerHTML = Object.entries(questionBank).flatMap(([key, items]) =>
    items.map(q => `<button type="button" class="editor-item${playedIds.has(q.id) ? " used" : ""}${selectedQuestionId === q.id ? " selected" : ""}" data-question-id="${editorEscape(q.id)}"><small>${editorEscape(CATEGORY_META[key].name)}</small>${playedIds.has(q.id) ? '<span class="played-badge">PLAYED ✓</span>' : ""}<br><span class="editor-question">${editorEscape(q.q)}</span></button>`)).join("");
}
function clearQuestionForm() {
  selectedQuestionId = null;
  document.getElementById("questionForm").reset();
  document.getElementById("formTitle").textContent = "Add question";
  document.getElementById("deleteQuestion").disabled = true;
  renderEditor();
}
function updateCategoryForm() {
  const key = document.getElementById("categorySelect").value;
  document.getElementById("categoryName").value = key ? CATEGORY_META[key].name : "";
  document.getElementById("categoryIcon").value = key ? CATEGORY_META[key].icon : "";
  document.getElementById("deleteCategory").disabled = !key;
}
document.getElementById("editorOpen").addEventListener("click", () => {
  renderEditor();
  updateCategoryForm();
  try {
    const backup = JSON.parse(localStorage.getItem(BACKUP_KEY) || "null");
    document.getElementById("restoreQuestions").hidden = !backup || !(backup.catalog || backup.legacy);
  } catch (error) { editorNotice(`Could not read the previous question backup: ${error.message}`); }
  editorStatus.textContent = editorMessage;
  editor.showModal();
});
document.getElementById("editorClose").addEventListener("click", () => editor.close());
document.getElementById("categorySelect").addEventListener("change", updateCategoryForm);
document.getElementById("categoryForm").addEventListener("submit", event => {
  event.preventDefault();
  try {
    const key = document.getElementById("categorySelect").value || `cat-${crypto.randomUUID()}`;
    const bank = structuredClone(questionBank);
    const meta = structuredClone(CATEGORY_META);
    if (!Object.hasOwn(bank, key)) bank[key] = [];
    meta[key] = { name: document.getElementById("categoryName").value.trim(), icon: document.getElementById("categoryIcon").value.trim() || "✨" };
    saveCatalog(bank, meta, true);
    renderEditor();
    document.getElementById("categorySelect").value = key;
    document.getElementById("editCategory").value = key;
    updateCategoryForm();
    editorNotice("Category saved. Add questions before using it as a door.");
  } catch (error) { editorNotice(`Category not saved: ${error.message}`); }
});
document.getElementById("deleteCategory").addEventListener("click", () => {
  const key = document.getElementById("categorySelect").value;
  if (!key) return;
  if (!categoriesEditable()) { editorNotice("Category not deleted: Manage categories between games, not during an active game."); return; }
  if (!confirm(`Delete "${CATEGORY_META[key].name}" and its ${questionBank[key].length} question(s)? This cannot be undone without a backup.`)) return;
  try {
    const bank = structuredClone(questionBank);
    const meta = structuredClone(CATEGORY_META);
    delete bank[key];
    delete meta[key];
    saveCatalog(bank, meta, true);
    clearQuestionForm();
    updateCategoryForm();
    editorNotice("Category deleted. At least four categories need questions to start.");
  } catch (error) { editorNotice(`Category not deleted: ${error.message}`); }
});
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
    const key = document.getElementById("editCategory").value;
    if (!Object.hasOwn(bank, key)) throw new Error("Add a category first.");
    for (const category of Object.keys(bank)) bank[category] = bank[category].filter(q => q.id !== item.id);
    bank[key].push(item);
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
  const json = JSON.stringify(exportCatalog(questionBank, CATEGORY_META), null, 2);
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
    if (!categoriesEditable()) throw new Error("Import categories between games, not during an active game.");
    const catalog = readCatalog(JSON.parse(document.getElementById("editorJson").value));
    if (!confirm("Replace all categories and questions with the imported data? Export a backup first.")) return;
    saveCatalog(catalog.bank, catalog.meta, true);
    clearQuestionForm();
    updateCategoryForm();
    editorNotice("JSON imported.");
  } catch (error) { editorNotice(`Import failed: ${error.message}`); }
});
document.getElementById("restoreQuestions").addEventListener("click", () => {
  try {
    if (!categoriesEditable()) throw new Error("Restore categories between games, not during an active game.");
    const backup = JSON.parse(localStorage.getItem(BACKUP_KEY));
    if (!backup || !(backup.catalog || backup.legacy)) throw new Error("No previous question bank is available.");
    const catalog = readCatalog(JSON.parse(backup.catalog || backup.legacy));
    const ids = backup.used === null ? [] : JSON.parse(backup.used);
    if (!Array.isArray(ids) || ids.some(id => typeof id !== "string")) throw new Error("Previous used-question markers are invalid.");
    if (!confirm("Replace the current questions and used markers with the previous backup? Export the current bank first.")) return;
    saveCatalog(catalog.bank, catalog.meta, true);
    localStorage.setItem(USED_KEY, JSON.stringify(ids));
    playedIds = new Set(ids);
    clearQuestionForm();
    updateCategoryForm();
    editorNotice("Previous questions and used markers restored.");
  } catch (error) { editorNotice(`Could not restore previous questions: ${error.message}`); }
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
