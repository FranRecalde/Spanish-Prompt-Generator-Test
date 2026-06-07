const DATA_FILES = {
  Listening: "data/Listening_Progression_Framework_Subskills_and_Prompts.csv",
  Reading: "data/Reading_Sub_Skills.csv",
  Speaking: "data/Speaking_Sub_Skills.csv",
  Writing: "data/Writing_Sub_Skills.csv",
};

const VOCAB_DATA_FILE = "data/vocab-data.json";

let appData = {};
let vocabData = {};
let selectedRow = null;
let exportMessageTimer = null;

const elements = {};

function cacheElements() {
  elements.statusMessage = document.getElementById("status-message");
  elements.skillSelect = document.getElementById("skill-select");
  elements.subskillSelect = document.getElementById("subskill-select");
  elements.subskillHelp = document.getElementById("subskill-help");
  elements.yearGroup = document.getElementById("year-group");
  elements.difficulty = document.getElementById("difficulty");
  elements.scaffolding = document.getElementById("scaffolding");
  elements.numItems = document.getElementById("num-items");
  elements.vocabCycle = document.getElementById("vocab-cycle");
  elements.vocabCourseTier = document.getElementById("vocab-course-tier");
  elements.vocabTier = document.getElementById("vocab-tier");
  elements.vocabSentenceBuilder = document.getElementById("vocab-sentence-builder");
  elements.vocabQuestion = document.getElementById("vocab-question");
  elements.vocabItems = document.getElementById("vocab-items");
  elements.vocabSelectAll = document.getElementById("vocab-select-all");
  elements.vocabList = document.getElementById("vocab-list");
  elements.vocabMessage = document.getElementById("vocab-message");
  elements.generateBtn = document.getElementById("generate-btn");
  elements.promptOutput = document.getElementById("prompt-output");
  elements.copyBtn = document.getElementById("copy-btn");
  elements.exportClaude = document.getElementById("export-claude");
  elements.exportChatgpt = document.getElementById("export-chatgpt");
  elements.exportCopilot = document.getElementById("export-copilot");
  elements.exportMessage = document.getElementById("export-message");
}

function parseCSV(text) {
  const records = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const nextChar = text[index + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        field += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      row.push(field.trim());
      field = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") {
        index += 1;
      }
      row.push(field.trim());
      records.push(row);
      row = [];
      field = "";
      continue;
    }

    field += char;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    records.push(row);
  }

  const rows = records.slice(1).filter((record) => record.some((value) => value.trim() !== ""));

  return rows.map((record) => ({
    levelName: record[0] || "",
    microStep: record[1] || "",
    subskill: record[2] || "",
    exampleTasks: record[3] || "",
    promptTemplate: record[4] || "",
  }));
}

async function loadAllData() {
  const entries = Object.entries(DATA_FILES);
  const [results, vocabResult] = await Promise.all([
    Promise.all(
    entries.map(async ([skill, path]) => {
      try {
        const response = await fetch(path);
        if (!response.ok) {
          throw new Error(`${response.status} ${response.statusText}`);
        }

        const text = await response.text();
        const rows = parseCSV(text);
        return { skill, rows, error: null };
      } catch (error) {
        return { skill, rows: [], error };
      }
    })
    ),
    loadVocabularyData(),
  ]);

  appData = {};
  const missingSkills = [];
  const availableSkills = [];

  results.forEach(({ skill, rows, error }) => {
    appData[skill] = rows;

    if (error || rows.length === 0) {
      missingSkills.push(skill);
      console.error(`Could not load ${skill} CSV data.`, error);
    } else {
      availableSkills.push(skill);
    }
  });

  console.log("Spanish Prompt Generator data:", appData);
  updateSkillAvailability(availableSkills);
  vocabData = vocabResult.data || {};

  if (vocabResult.error) {
    console.error("Could not load vocabulary JSON data.", vocabResult.error);
    setVocabularyUnavailable("Vocabulary data could not be loaded. Refresh after checking data/vocab-data.json.");
  } else {
    console.log("Vocabulary data:", vocabData);
    initializeVocabularyCascade();
  }

  if (availableSkills.length === 0) {
    setStatus(
      "No CSV prompt data could be loaded. Add the four required CSV files to the data folder, then refresh.",
      "error"
    );
    return;
  }

  if (missingSkills.length > 0) {
    setStatus(
      `Loaded ${availableSkills.join(", ")}. Missing data for: ${missingSkills.join(", ")}.`,
      "warning"
    );
    return;
  }

  if (vocabResult.error) {
    setStatus("Prompt data loaded, but vocabulary data could not be loaded.", "error");
    return;
  }

  setStatus("All prompt and vocabulary data loaded. Choose a skill to begin.", "success");
}

async function loadVocabularyData() {
  try {
    const response = await fetch(VOCAB_DATA_FILE);
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }

    return { data: await response.json(), error: null };
  } catch (error) {
    return { data: null, error };
  }
}

function updateSkillAvailability(availableSkills) {
  const availableSet = new Set(availableSkills);
  elements.skillSelect.disabled = availableSkills.length === 0;

  Array.from(elements.skillSelect.options).forEach((option) => {
    if (!option.value) {
      return;
    }
    option.disabled = !availableSet.has(option.value);
    option.textContent = availableSet.has(option.value)
      ? option.value
      : `${option.value} (CSV not loaded)`;
  });
}

function setStatus(message, type = "") {
  elements.statusMessage.textContent = message;
  elements.statusMessage.className = `status-message${type ? ` ${type}` : ""}`;
}

function resetGeneratedPrompt() {
  elements.promptOutput.value = "";
  elements.copyBtn.classList.add("hidden");
  setExportButtonsDisabled(true);
  hideExportMessage();
}

function setExportButtonsDisabled(disabled) {
  elements.exportClaude.disabled = disabled;
  elements.exportChatgpt.disabled = disabled;
  elements.exportCopilot.disabled = disabled;
}

function resetSubskillSelect(placeholderText, disabled = true) {
  elements.subskillSelect.innerHTML = "";
  elements.subskillSelect.size = 1;
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = placeholderText;
  elements.subskillSelect.appendChild(placeholder);
  elements.subskillSelect.disabled = disabled;
  elements.subskillHelp.textContent = disabled
    ? "Choose a skill to load its subskills."
    : "Choose a subskill from the loaded list.";
}

function handleSkillChange() {
  selectedRow = null;
  resetGeneratedPrompt();
  clearFieldError(elements.skillSelect);
  resetSubskillSelect("-- Select a skill first --");

  const skill = elements.skillSelect.value;
  if (!skill) {
    return;
  }

  const rows = appData[skill] || [];
  if (rows.length === 0) {
    setStatus(`No CSV rows are available for ${skill}. Add the correct file to the data folder.`, "error");
    return;
  }

  resetSubskillSelect("-- Select a subskill --", false);
  elements.subskillHelp.textContent = `${rows.length} ${skill} subskills loaded. Open the dropdown to choose one.`;
  const groups = groupRowsByLevel(rows);

  groups.forEach(({ levelName, items }) => {
    const optgroup = document.createElement("optgroup");
    optgroup.label = levelName;

    items.forEach(({ row, index }) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `${formatMicroStep(row.microStep)} - ${row.subskill}`;
      optgroup.appendChild(option);
    });

    elements.subskillSelect.appendChild(optgroup);
  });
}

function groupRowsByLevel(rows) {
  const grouped = [];
  const groupMap = new Map();

  rows.forEach((row, index) => {
    const levelName = row.levelName || "Ungrouped";
    if (!groupMap.has(levelName)) {
      const group = { levelName, items: [] };
      groupMap.set(levelName, group);
      grouped.push(group);
    }
    groupMap.get(levelName).items.push({ row, index });
  });

  return grouped;
}

function formatMicroStep(value) {
  if (!value) {
    return "Step";
  }
  return /^step\b/i.test(value) ? value : `Step ${value}`;
}

function handleSubskillChange() {
  clearFieldError(elements.subskillSelect);
  resetGeneratedPrompt();

  const skill = elements.skillSelect.value;
  const rowIndex = elements.subskillSelect.value;
  selectedRow = rowIndex === "" ? null : appData[skill][Number(rowIndex)];

  if (selectedRow) {
    console.log("Selected subskill row:", selectedRow);
  }
}

function validateFields() {
  const checks = [
    { element: elements.skillSelect, valid: Boolean(elements.skillSelect.value), message: "Choose a skill." },
    { element: elements.subskillSelect, valid: Boolean(selectedRow), message: "Choose a subskill." },
    { element: elements.yearGroup, valid: Boolean(elements.yearGroup.value), message: "Choose a year group." },
    { element: elements.difficulty, valid: Boolean(elements.difficulty.value), message: "Choose a difficulty." },
    { element: elements.scaffolding, valid: Boolean(elements.scaffolding.value), message: "Choose a scaffolding level." },
    { element: elements.numItems, valid: Boolean(elements.numItems.value), message: "Choose the number of items." },
    {
      element: elements.vocabItems,
      valid: Boolean(elements.vocabList.value.trim()),
      message: "Please select at least one vocabulary item.",
    },
  ];

  let isValid = true;

  checks.forEach(({ element, valid, message }) => {
    if (valid) {
      clearFieldError(element);
    } else {
      isValid = false;
      showFieldError(element, message);
    }
  });

  if (!isValid) {
    setStatus("Complete the highlighted fields before generating a prompt.", "error");
  }

  return isValid;
}

function showFieldError(element, message) {
  element.classList.add("field-error");
  element.setAttribute("aria-invalid", "true");

  const fieldContainer = element.closest(".field") || element.closest(".form-section");
  if (!fieldContainer) {
    return;
  }

  clearErrorNote(fieldContainer);
  const note = document.createElement("p");
  note.className = "field-error-note";
  note.textContent = message;
  fieldContainer.appendChild(note);
}

function clearFieldError(element) {
  element.classList.remove("field-error");
  element.removeAttribute("aria-invalid");

  const fieldContainer = element.closest(".field") || element.closest(".form-section");
  if (fieldContainer) {
    clearErrorNote(fieldContainer);
  }
}

function clearErrorNote(container) {
  const existingNote = container.querySelector(".field-error-note");
  if (existingNote) {
    existingNote.remove();
  }
}

function getTeacherValues() {
  return {
    YEAR_GROUP: elements.yearGroup.value,
    DIFFICULTY: elements.difficulty.value,
    SCAFFOLDING: elements.scaffolding.value,
    NUM_ITEMS: elements.numItems.value,
    TOPIC: "",
    VOCAB_LIST: elements.vocabList.value.trim(),
  };
}

function generatePrompt() {
  if (!validateFields()) {
    return;
  }

  const values = getTeacherValues();
  const completedPrompt = applyTemplateValues(selectedRow.promptTemplate, values);
  elements.promptOutput.value = completedPrompt;
  elements.copyBtn.classList.remove("hidden");
  setExportButtonsDisabled(false);
  setStatus("Prompt generated. Use Copy prompt or choose an export option.", "success");
}

function applyTemplateValues(template, values) {
  let output = template;
  const replacements = {
    YEAR_GROUP: values.YEAR_GROUP,
    DIFFICULTY: values.DIFFICULTY,
    SCAFFOLDING: values.SCAFFOLDING,
    NUM_ITEMS: values.NUM_ITEMS,
    TOPIC: values.TOPIC,
    VOCAB_LIST: values.VOCAB_LIST,
  };

  Object.entries(replacements).forEach(([key, value]) => {
    output = replaceNamedPlaceholder(output, key, value);
  });

  output = replaceTeacherOptionLine(output, "Year group", values.YEAR_GROUP);
  output = replaceTeacherOptionLine(output, "Difficulty", values.DIFFICULTY);
  output = replaceTeacherOptionLine(output, "Scaffolding", values.SCAFFOLDING);
  output = replaceTeacherOptionLine(output, "Number of items per task", values.NUM_ITEMS);
  output = removeTeacherOptionLine(output, "Topic");
  output = replaceTeacherOptionLine(output, "Vocabulary list", values.VOCAB_LIST);

  return output;
}

function replaceNamedPlaceholder(text, placeholderName, value) {
  const escapedName = escapeRegExp(placeholderName);
  return text
    .replace(new RegExp(`{{\\s*${escapedName}\\s*}}`, "g"), value)
    .replace(new RegExp(`\\[\\s*${escapedName}\\s*\\]`, "g"), value);
}

function replaceTeacherOptionLine(text, label, value) {
  const escapedLabel = escapeRegExp(label);
  const pattern = new RegExp(`(^${escapedLabel}:\\s*)\\[[^\\]]*\\]`, "gim");
  return text.replace(pattern, `$1${escapeReplacement(value)}`);
}

function removeTeacherOptionLine(text, label) {
  const escapedLabel = escapeRegExp(label);
  return text.replace(new RegExp(`^${escapedLabel}:.*(?:\\r?\\n)?`, "gim"), "");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeReplacement(value) {
  return String(value).replace(/\$/g, "$$$$");
}

/*
 * Vocabulary selection cascade
 * Reads data/vocab-data.json and keeps the hidden #vocab-list field in sync.
 */
function initializeVocabularyCascade() {
  clearVocabSelections();
  updateVocabCycleOptions();
}

function setVocabularyUnavailable(message) {
  clearVocabSelections();
  elements.vocabCycle.disabled = true;
  setVocabMessage(message);
}

function clearVocabSelections() {
  elements.vocabList.value = "";
  setSelectOptions(elements.vocabCycle, "-- Select year group first --", [], true);
  setSelectOptions(elements.vocabCourseTier, "-- Select cycle first --", [], true);
  setVocabTierOptions([], true, "Select course tier first.");
  setSelectOptions(elements.vocabSentenceBuilder, "-- Select vocabulary tier first --", [], true);
  setSelectOptions(elements.vocabQuestion, "-- Select sentence builder first --", [], true);
  clearVocabItems("Select a sentence builder to load vocabulary items.");
}

function handleYearGroupForVocabularyChange() {
  clearFieldError(elements.yearGroup);
  clearFieldError(elements.vocabItems);
  resetGeneratedPrompt();
  updateVocabCycleOptions();
}

function updateVocabCycleOptions() {
  elements.vocabList.value = "";
  setSelectOptions(elements.vocabCourseTier, "-- Select cycle first --", [], true);
  setVocabTierOptions([], true, "Select course tier first.");
  setSelectOptions(elements.vocabSentenceBuilder, "-- Select vocabulary tier first --", [], true);
  setSelectOptions(elements.vocabQuestion, "-- Select sentence builder first --", [], true);
  clearVocabItems("Select a sentence builder to load vocabulary items.");

  const yearGroup = elements.yearGroup.value;
  if (!yearGroup) {
    setSelectOptions(elements.vocabCycle, "-- Select year group first --", [], true);
    setVocabMessage("Choose a year group to begin vocabulary selection.");
    return;
  }

  const yearData = vocabData[yearGroup];
  if (!yearData) {
    setSelectOptions(elements.vocabCycle, "-- No cycles available --", [], true);
    setVocabMessage("No vocabulary data found for this selection.");
    return;
  }

  setSelectOptions(elements.vocabCycle, "-- Select cycle --", Object.keys(yearData).sort(naturalSort), false);
  setVocabMessage("Choose a cycle.");
}

function handleVocabCycleChange() {
  clearFieldError(elements.vocabCycle);
  clearFieldError(elements.vocabItems);
  elements.vocabList.value = "";
  setVocabTierOptions([], true, "Select course tier first.");
  setSelectOptions(elements.vocabSentenceBuilder, "-- Select vocabulary tier first --", [], true);
  setSelectOptions(elements.vocabQuestion, "-- Select sentence builder first --", [], true);
  clearVocabItems("Select a sentence builder to load vocabulary items.");

  const { yearGroup, cycle } = getVocabContext();
  const cycleData = vocabData[yearGroup]?.[cycle];

  if (!cycle) {
    setSelectOptions(elements.vocabCourseTier, "-- Select cycle first --", [], true);
    setVocabMessage("Choose a cycle.");
    return;
  }

  if (!cycleData) {
    setSelectOptions(elements.vocabCourseTier, "-- No course tiers available --", [], true);
    setVocabMessage("No vocabulary data found for this selection.");
    return;
  }

  const availableCourseTiers = ["Foundation", "Higher"].filter((tier) => cycleData[tier]);
  setSelectOptions(elements.vocabCourseTier, "-- Select Foundation or Higher --", availableCourseTiers, false);
  setVocabMessage("Choose Foundation or Higher.");
}

function handleVocabCourseTierChange() {
  clearFieldError(elements.vocabCourseTier);
  clearFieldError(elements.vocabItems);
  elements.vocabList.value = "";
  setSelectOptions(elements.vocabSentenceBuilder, "-- Select vocabulary tier first --", [], true);
  setSelectOptions(elements.vocabQuestion, "-- Select sentence builder first --", [], true);
  clearVocabItems("Select a sentence builder to load vocabulary items.");

  const sentenceBuilders = getAvailableSentenceBuilders();

  if (!elements.vocabCourseTier.value) {
    setVocabTierOptions([], true, "Select course tier first.");
    setVocabMessage("Choose Foundation or Higher.");
    return;
  }

  if (!sentenceBuilders) {
    setVocabTierOptions([], true, "No vocabulary tiers available.");
    setVocabMessage("No vocabulary data found for this selection.");
    return;
  }

  const availableVocabularyTiers = ["Tier 1", "Tier 2", "Tier 3"].filter((tier) => {
    return Object.values(sentenceBuilders).some((builder) => Array.isArray(builder[tier]) && builder[tier].length > 0);
  });

  if (availableVocabularyTiers.length === 0) {
    setVocabTierOptions([], true, "No vocabulary tiers available.");
    setVocabMessage("No vocabulary data found for this selection.");
    return;
  }

  setVocabTierOptions(availableVocabularyTiers, false, "No vocabulary tiers available.");
  setVocabMessage("Choose one or more vocabulary tiers.");
}

function handleVocabTierChange() {
  clearFieldError(elements.vocabTier);
  clearFieldError(elements.vocabItems);
  elements.vocabList.value = "";
  setSelectOptions(elements.vocabQuestion, "-- Select sentence builder first --", [], true);
  clearVocabItems("Select a sentence builder to load vocabulary items.");

  const sentenceBuilders = getAvailableSentenceBuilders();
  const selectedVocabularyTiers = getSelectedVocabularyTiers();

  if (selectedVocabularyTiers.length === 0) {
    setSelectOptions(elements.vocabSentenceBuilder, "-- Select vocabulary tier first --", [], true);
    setVocabMessage("Choose one or more vocabulary tiers.");
    return;
  }

  if (!sentenceBuilders) {
    setSelectOptions(elements.vocabSentenceBuilder, "-- No sentence builders available --", [], true);
    setVocabMessage("No vocabulary data found for this selection.");
    return;
  }

  const builderNames = Object.keys(sentenceBuilders)
    .filter((name) => {
      return selectedVocabularyTiers.some((tier) => {
        return Array.isArray(sentenceBuilders[name][tier]) && sentenceBuilders[name][tier].length > 0;
      });
    })
    .sort(naturalSort);

  if (builderNames.length === 0) {
    setSelectOptions(elements.vocabSentenceBuilder, "-- No sentence builders available --", [], true);
    setVocabMessage("No vocabulary data found for this selection.");
    return;
  }

  setSelectOptions(elements.vocabSentenceBuilder, "-- Select sentence builder --", builderNames, false);
  setVocabMessage("Choose a sentence builder.");
}

function handleVocabSentenceBuilderChange() {
  clearFieldError(elements.vocabSentenceBuilder);
  clearFieldError(elements.vocabItems);
  elements.vocabList.value = "";
  clearVocabItems("Select a sentence builder to load vocabulary items.");

  const builder = getSelectedSentenceBuilder();

  if (!builder) {
    setSelectOptions(elements.vocabQuestion, "-- Select sentence builder first --", [], true);
    setVocabMessage("Choose a sentence builder.");
    return;
  }

  const questions = splitQuestionText(builder.question);
  setSelectOptions(elements.vocabQuestion, "-- Confirm question --", questions, false);
  populateVocabItems(getSelectedVocabularyItems(builder));
  setVocabMessage("Select one or more vocabulary items.");
}

function handleVocabQuestionChange() {
  clearFieldError(elements.vocabQuestion);
}

function populateVocabItems(items) {
  elements.vocabItems.innerHTML = "";
  elements.vocabItems.classList.remove("disabled");
  elements.vocabSelectAll.classList.add("hidden");

  if (!items.length) {
    clearVocabItems("No vocabulary data found for this selection.");
    return;
  }

  items.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "checkbox-item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = `vocab-item-${index}`;
    checkbox.value = item.spanish;
    checkbox.dataset.spanish = item.spanish;
    checkbox.addEventListener("change", syncVocabList);

    const label = document.createElement("label");
    label.setAttribute("for", checkbox.id);
    label.textContent = `${item.spanish} - ${item.english}`;

    row.appendChild(checkbox);
    row.appendChild(label);
    elements.vocabItems.appendChild(row);
  });

  elements.vocabSelectAll.textContent = "Select all";
  elements.vocabSelectAll.classList.remove("hidden");
}

function clearVocabItems(message) {
  elements.vocabItems.innerHTML = "";
  elements.vocabItems.classList.add("disabled");
  elements.vocabSelectAll.classList.add("hidden");
  const help = document.createElement("p");
  help.className = "field-help";
  help.textContent = message;
  elements.vocabItems.appendChild(help);
  elements.vocabList.value = "";
}

function syncVocabList() {
  const selectedTerms = Array.from(elements.vocabItems.querySelectorAll("input[type='checkbox']:checked")).map((checkbox) => {
    return checkbox.dataset.spanish;
  });

  elements.vocabList.value = selectedTerms.join("\n");
  syncSelectAllButton();

  if (selectedTerms.length > 0) {
    clearFieldError(elements.vocabItems);
  }
}

function handleSelectAllVocabularyItems() {
  const checkboxes = Array.from(elements.vocabItems.querySelectorAll("input[type='checkbox']"));
  const allSelected = checkboxes.length > 0 && checkboxes.every((checkbox) => checkbox.checked);

  checkboxes.forEach((checkbox) => {
    checkbox.checked = !allSelected;
  });

  syncVocabList();
}

function syncSelectAllButton() {
  const checkboxes = Array.from(elements.vocabItems.querySelectorAll("input[type='checkbox']"));
  if (checkboxes.length === 0) {
    elements.vocabSelectAll.classList.add("hidden");
    return;
  }

  const allSelected = checkboxes.every((checkbox) => checkbox.checked);
  elements.vocabSelectAll.textContent = allSelected ? "Clear all" : "Select all";
}

function getVocabContext() {
  return {
    yearGroup: elements.yearGroup.value,
    cycle: elements.vocabCycle.value,
    courseTier: elements.vocabCourseTier.value,
    vocabularyTiers: getSelectedVocabularyTiers(),
    sentenceBuilder: elements.vocabSentenceBuilder.value,
  };
}

function getAvailableSentenceBuilders() {
  const { yearGroup, cycle, courseTier } = getVocabContext();
  return vocabData[yearGroup]?.[cycle]?.[courseTier] || null;
}

function getSelectedSentenceBuilder() {
  const sentenceBuilders = getAvailableSentenceBuilders();
  return sentenceBuilders?.[elements.vocabSentenceBuilder.value] || null;
}

function getSelectedVocabularyTiers() {
  return Array.from(elements.vocabTier.querySelectorAll("input[type='checkbox']:checked")).map((checkbox) => {
    return checkbox.value;
  });
}

function getSelectedVocabularyItems(builder) {
  const seen = new Set();
  const items = [];

  getSelectedVocabularyTiers().forEach((tier) => {
    (builder[tier] || []).forEach((item) => {
      const key = `${item.spanish}\u0000${item.english}`;
      if (!seen.has(key)) {
        seen.add(key);
        items.push(item);
      }
    });
  });

  return items;
}

function setVocabTierOptions(options, disabled, emptyMessage) {
  elements.vocabTier.innerHTML = "";
  elements.vocabTier.classList.toggle("disabled", disabled);
  elements.vocabTier.setAttribute("aria-disabled", String(disabled));

  if (disabled || options.length === 0) {
    const help = document.createElement("p");
    help.className = "field-help";
    help.textContent = emptyMessage;
    elements.vocabTier.appendChild(help);
    return;
  }

  options.forEach((optionValue) => {
    const row = document.createElement("div");
    row.className = "checkbox-item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = `vocab-tier-${optionValue.replace(/\s+/g, "-").toLowerCase()}`;
    checkbox.value = optionValue;
    checkbox.addEventListener("change", handleVocabTierChange);

    const label = document.createElement("label");
    label.setAttribute("for", checkbox.id);
    label.textContent = optionValue;

    row.appendChild(checkbox);
    row.appendChild(label);
    elements.vocabTier.appendChild(row);
  });
}

function setSelectOptions(selectElement, placeholderText, options, disabled) {
  selectElement.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = placeholderText;
  selectElement.appendChild(placeholder);

  options.forEach((optionValue) => {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = optionValue;
    selectElement.appendChild(option);
  });

  selectElement.disabled = disabled;
}

function splitQuestionText(questionText) {
  const questions = String(questionText || "")
    .split(" | ")
    .map((question) => question.trim())
    .filter(Boolean);

  return questions.length > 0 ? questions : ["Question not specified"];
}

function setVocabMessage(message) {
  elements.vocabMessage.textContent = message;
}

function naturalSort(left, right) {
  return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
}

async function copyCurrentPrompt(successMessage = "Copied!") {
  const prompt = elements.promptOutput.value.trim();
  if (!prompt) {
    showExportMessage("Generate a prompt before copying.", 4000);
    return false;
  }

  try {
    await navigator.clipboard.writeText(elements.promptOutput.value);
    showExportMessage(successMessage, 4000);
    return true;
  } catch (error) {
    console.error("Clipboard copy failed.", error);
    showExportMessage(
      "Could not copy automatically - please select all text in the box above and copy manually.",
      6000
    );
    return false;
  }
}

async function exportPrompt(targetUrl) {
  const prompt = elements.promptOutput.value.trim();
  if (!prompt) {
    showExportMessage("Generate a prompt before exporting.", 4000);
    return;
  }

  await copyCurrentPrompt("Prompt copied - open the tab and paste.");
  window.open(targetUrl, "_blank", "noopener,noreferrer");
}

function showExportMessage(message, duration) {
  window.clearTimeout(exportMessageTimer);
  elements.exportMessage.textContent = message;
  elements.exportMessage.classList.remove("hidden");
  exportMessageTimer = window.setTimeout(hideExportMessage, duration);
}

function hideExportMessage() {
  window.clearTimeout(exportMessageTimer);
  elements.exportMessage.textContent = "";
  elements.exportMessage.classList.add("hidden");
}

function bindEvents() {
  elements.skillSelect.addEventListener("change", handleSkillChange);
  elements.subskillSelect.addEventListener("change", handleSubskillChange);
  elements.yearGroup.addEventListener("change", handleYearGroupForVocabularyChange);
  elements.vocabCycle.addEventListener("change", handleVocabCycleChange);
  elements.vocabCourseTier.addEventListener("change", handleVocabCourseTierChange);
  elements.vocabSentenceBuilder.addEventListener("change", handleVocabSentenceBuilderChange);
  elements.vocabQuestion.addEventListener("change", handleVocabQuestionChange);
  elements.vocabSelectAll.addEventListener("click", handleSelectAllVocabularyItems);
  elements.generateBtn.addEventListener("click", generatePrompt);
  elements.copyBtn.addEventListener("click", () => copyCurrentPrompt("Copied!"));
  elements.exportClaude.addEventListener("click", () => exportPrompt("https://claude.ai"));
  elements.exportChatgpt.addEventListener("click", () => exportPrompt("https://chatgpt.com"));
  elements.exportCopilot.addEventListener("click", () => exportPrompt("https://copilot.microsoft.com"));

  [
    elements.skillSelect,
    elements.subskillSelect,
    elements.yearGroup,
    elements.difficulty,
    elements.scaffolding,
    elements.numItems,
    elements.vocabCycle,
    elements.vocabCourseTier,
    elements.vocabTier,
    elements.vocabSentenceBuilder,
    elements.vocabQuestion,
  ].forEach((field) => {
    field.addEventListener("input", () => clearFieldError(field));
    field.addEventListener("change", () => clearFieldError(field));
  });
}

document.addEventListener("DOMContentLoaded", () => {
  cacheElements();
  bindEvents();
  loadAllData();
});
