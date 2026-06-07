const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const DEFAULT_INPUT_DIR =
  "C:\\Users\\Admin\\Documents\\OneDrive - Dixons Academies Trust\\#1-PERSONAL WORK FILES - 2025-2026\\01 Projects\\08 Project PiL 2026-2027\\Vocabulary";
const DEFAULT_OUTPUT_FILE = path.resolve(__dirname, "..", "data", "vocab-data.json");

const inputDir = path.resolve(process.argv[2] || DEFAULT_INPUT_DIR);
const outputFile = path.resolve(process.argv[3] || DEFAULT_OUTPUT_FILE);

function main() {
  const files = findExcelFiles(inputDir);

  if (files.length === 0) {
    throw new Error(`No .xlsx files found in ${inputDir}`);
  }

  const vocabData = {};
  const summary = {
    files: 0,
    yearGroups: new Set(),
    cycles: new Set(),
    tiers: new Set(),
    sentenceBuilders: 0,
    vocabItems: 0,
  };

  files.forEach((filePath) => {
    const table = readFirstWorksheet(filePath);
    const parsedFile = parseVocabularyWorkbook(filePath, table);

    if (!parsedFile) {
      return;
    }

    const { yearGroup, cycle, tier, sentenceBuilders } = parsedFile;
    vocabData[yearGroup] ||= {};
    vocabData[yearGroup][cycle] ||= {};
    vocabData[yearGroup][cycle][tier] = sentenceBuilders;

    summary.files += 1;
    summary.yearGroups.add(yearGroup);
    summary.cycles.add(`${yearGroup} ${cycle}`);
    summary.tiers.add(`${yearGroup} ${cycle} ${tier}`);
    summary.sentenceBuilders += Object.keys(sentenceBuilders).length;
    summary.vocabItems += countVocabularyItems(sentenceBuilders);
  });

  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.writeFileSync(outputFile, `${JSON.stringify(sortVocabularyData(vocabData), null, 2)}\n`, "utf8");

  console.log(`Processed ${summary.files} files.`);
  console.log(`Year groups: ${[...summary.yearGroups].sort(naturalSort).join(", ")}`);
  console.log(`Year group/cycle combinations: ${summary.cycles.size}`);
  console.log(`Year group/cycle/tier combinations: ${summary.tiers.size}`);
  console.log(`Sentence builders: ${summary.sentenceBuilders}`);
  console.log(`Vocabulary items: ${summary.vocabItems}`);
  console.log(`Wrote ${outputFile}`);
}

function findExcelFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];

  entries.forEach((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...findExcelFiles(fullPath));
      return;
    }

    if (entry.isFile() && entry.name.toLowerCase().endsWith(".xlsx") && !entry.name.startsWith("~$")) {
      files.push(fullPath);
    }
  });

  return files.sort(naturalSort);
}

function readFirstWorksheet(filePath) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "vocab-xlsx-"));

  try {
    const tempWorkbookPath = path.join(tempDir, "source.xlsx");
    fs.copyFileSync(filePath, tempWorkbookPath);
    extractXlsx(tempWorkbookPath, tempDir);

    const workbookXml = fs.readFileSync(path.join(tempDir, "xl", "workbook.xml"), "utf8");
    const relsXml = fs.readFileSync(path.join(tempDir, "xl", "_rels", "workbook.xml.rels"), "utf8");
    const sharedStringsPath = path.join(tempDir, "xl", "sharedStrings.xml");
    const sharedStrings = fs.existsSync(sharedStringsPath)
      ? parseSharedStrings(fs.readFileSync(sharedStringsPath, "utf8"))
      : [];
    const sheetPath = resolveFirstSheetPath(tempDir, workbookXml, relsXml);
    const sheetXml = fs.readFileSync(sheetPath, "utf8");

    return parseWorksheet(sheetXml, sharedStrings);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function extractXlsx(filePath, destinationDir) {
  const archivePath = toPowerShellSingleQuotedString(filePath);
  const outputPath = toPowerShellSingleQuotedString(destinationDir);
  const script = [
    "Add-Type -AssemblyName System.IO.Compression.FileSystem;",
    `[System.IO.Compression.ZipFile]::ExtractToDirectory(${archivePath}, ${outputPath});`,
  ].join(" ");

  execFileSync("powershell.exe", ["-NoProfile", "-Command", script], {
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function toPowerShellSingleQuotedString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function resolveFirstSheetPath(tempDir, workbookXml, relsXml) {
  const firstSheetMatch = workbookXml.match(/<(?:\w+:)?sheet\b[^>]*(?:\w+:)?id="([^"]+)"/);
  if (!firstSheetMatch) {
    throw new Error("Could not find first worksheet relationship in workbook.xml");
  }

  const relationshipId = firstSheetMatch[1];
  const relationshipMatches = relsXml.match(/<Relationship\b[^>]*\/>/g) || [];
  const relationshipMatch = relationshipMatches.find((relationshipXml) => {
    return getAttribute(relationshipXml, "Id") === relationshipId;
  });
  if (!relationshipMatch) {
    throw new Error(`Could not resolve worksheet target for ${relationshipId}`);
  }

  const target = getAttribute(relationshipMatch, "Target").replace(/^\/+/, "");
  const normalizedTarget = target.startsWith("xl/") ? target : path.join("xl", target);
  return path.join(tempDir, normalizedTarget);
}

function parseSharedStrings(xml) {
  const strings = [];
  const siMatches = xml.match(/<(?:\w+:)?si\b[\s\S]*?<\/(?:\w+:)?si>/g) || [];

  siMatches.forEach((siXml) => {
    const textParts = [];
    const textMatches = siXml.match(/<(?:\w+:)?t\b[^>]*>[\s\S]*?<\/(?:\w+:)?t>/g) || [];
    textMatches.forEach((textXml) => {
      const textMatch = textXml.match(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/);
      textParts.push(decodeXml(textMatch ? textMatch[1] : ""));
    });
    strings.push(cleanText(textParts.join("")));
  });

  return strings;
}

function parseWorksheet(xml, sharedStrings) {
  const rows = [];
  const mergeRanges = parseMergeRanges(xml);
  const cellMatches = xml.match(/<(?:\w+:)?c\b[\s\S]*?<\/(?:\w+:)?c>|<(?:\w+:)?c\b[^>]*\/>/g) || [];

  cellMatches.forEach((cellXml) => {
    const ref = getAttribute(cellXml, "r");
    if (!ref) {
      return;
    }

    const { rowIndex, colIndex } = parseCellRef(ref);
    rows[rowIndex] ||= [];
    rows[rowIndex][colIndex] = readCellValue(cellXml, sharedStrings);
  });

  applyMergedCells(rows, mergeRanges);
  return rows;
}

function parseMergeRanges(xml) {
  const mergeMatches = xml.match(/<(?:\w+:)?mergeCell\b[^>]*ref="([^"]+)"/g) || [];
  return mergeMatches
    .map((mergeXml) => getAttribute(mergeXml, "ref"))
    .filter(Boolean)
    .map((ref) => {
      const [start, end] = ref.split(":");
      return { start: parseCellRef(start), end: parseCellRef(end || start) };
    });
}

function applyMergedCells(rows, mergeRanges) {
  mergeRanges.forEach(({ start, end }) => {
    const value = rows[start.rowIndex]?.[start.colIndex];
    if (!value) {
      return;
    }

    for (let rowIndex = start.rowIndex; rowIndex <= end.rowIndex; rowIndex += 1) {
      rows[rowIndex] ||= [];
      for (let colIndex = start.colIndex; colIndex <= end.colIndex; colIndex += 1) {
        rows[rowIndex][colIndex] ||= value;
      }
    }
  });
}

function readCellValue(cellXml, sharedStrings) {
  const type = getAttribute(cellXml, "t");
  const valueMatch = cellXml.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/);
  const inlineMatch = cellXml.match(/<(?:\w+:)?is\b[\s\S]*?<\/(?:\w+:)?is>/);

  if (type === "s" && valueMatch) {
    return cleanText(sharedStrings[Number(valueMatch[1])] || "");
  }

  if (type === "inlineStr" && inlineMatch) {
    const textMatches = inlineMatch[0].match(/<(?:\w+:)?t\b[^>]*>[\s\S]*?<\/(?:\w+:)?t>/g) || [];
    return cleanText(
      textMatches
        .map((textXml) => {
          const textMatch = textXml.match(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/);
          return decodeXml(textMatch ? textMatch[1] : "");
        })
        .join("")
    );
  }

  return cleanText(valueMatch ? decodeXml(valueMatch[1]) : "");
}

function parseVocabularyWorkbook(filePath, table) {
  const metadata = parseMetadata(filePath, table);
  const sentenceBuilders = {};
  const columnCount = Math.max(...table.map((row) => (row ? row.length : 0)));

  for (let colIndex = 1; colIndex < columnCount; colIndex += 1) {
    const sentenceBuilderName = valueAt(table, 3, colIndex);
    if (!sentenceBuilderName) {
      continue;
    }

    sentenceBuilders[sentenceBuilderName] ||= createSentenceBuilder();
    const sentenceBuilder = sentenceBuilders[sentenceBuilderName];
    const question = valueAt(table, 4, colIndex);

    if (question && !sentenceBuilder._questions.includes(question)) {
      sentenceBuilder._questions.push(question);
    }

    for (let rowIndex = 6; rowIndex < table.length; rowIndex += 1) {
      const tierLabel = normalizeVocabularyTier(valueAt(table, rowIndex, 0));
      const rawCellValue = valueAt(table, rowIndex, colIndex);

      if (!tierLabel || !rawCellValue) {
        continue;
      }

      parseVocabularyCell(rawCellValue).forEach((item) => {
        if (!hasVocabularyItem(sentenceBuilder[tierLabel], item)) {
          sentenceBuilder[tierLabel].push(item);
        }
      });
    }
  }

  Object.values(sentenceBuilders).forEach((sentenceBuilder) => {
    sentenceBuilder.question = sentenceBuilder._questions.join(" | ");
    delete sentenceBuilder._questions;
  });

  return {
    ...metadata,
    sentenceBuilders: sortSentenceBuilders(sentenceBuilders),
  };
}

function createSentenceBuilder() {
  return {
    question: "",
    _questions: [],
    "Tier 1": [],
    "Tier 2": [],
    "Tier 3": [],
  };
}

function parseMetadata(filePath, table) {
  const filename = path.basename(filePath);
  const yearFromPath = filePath.match(/Year\s*(\d+)/i);
  const yearFromFile = filename.match(/Year[_\s]*(\d+)/i);
  const cycleFromSheet = valueAt(table, 1, 1).match(/Cycle\s*(\d+)/i);
  const cycleFromFile = filename.match(/Cycle[_\s]*(\d+)/i);
  const tierFromSheet = valueAt(table, 0, 1).match(/(Foundation|Higher)/i);
  const tierFromFile = filename.match(/(Foundation|Higher)/i);

  const yearNumber = yearFromPath?.[1] || yearFromFile?.[1];
  const cycleNumber = cycleFromSheet?.[1] || cycleFromFile?.[1];
  const tierName = tierFromSheet?.[1] || tierFromFile?.[1];

  if (!yearNumber || !cycleNumber || !tierName) {
    throw new Error(`Could not parse year/cycle/tier metadata for ${filePath}`);
  }

  return {
    yearGroup: `Year ${yearNumber}`,
    cycle: `Cycle ${cycleNumber}`,
    tier: capitalize(tierName),
  };
}

function parseVocabularyCell(rawCellValue) {
  return rawCellValue
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separatorIndex = line.indexOf("==");

      if (separatorIndex === -1) {
        return { spanish: cleanText(line), english: "" };
      }

      return {
        spanish: cleanText(line.slice(0, separatorIndex)),
        english: cleanText(line.slice(separatorIndex + 2)),
      };
    })
    .filter((item) => item.spanish);
}

function hasVocabularyItem(items, candidate) {
  return items.some((item) => item.spanish === candidate.spanish && item.english === candidate.english);
}

function normalizeVocabularyTier(value) {
  const match = value.match(/Tier\s*([123])(?:\.\d+)?/i);
  return match ? `Tier ${match[1]}` : "";
}

function countVocabularyItems(sentenceBuilders) {
  return Object.values(sentenceBuilders).reduce((total, sentenceBuilder) => {
    return total + sentenceBuilder["Tier 1"].length + sentenceBuilder["Tier 2"].length + sentenceBuilder["Tier 3"].length;
  }, 0);
}

function sortVocabularyData(vocabData) {
  const sorted = {};

  Object.keys(vocabData)
    .sort(naturalSort)
    .forEach((yearGroup) => {
      sorted[yearGroup] = {};
      Object.keys(vocabData[yearGroup])
        .sort(naturalSort)
        .forEach((cycle) => {
          sorted[yearGroup][cycle] = {};
          ["Foundation", "Higher"].forEach((tier) => {
            if (vocabData[yearGroup][cycle][tier]) {
              sorted[yearGroup][cycle][tier] = vocabData[yearGroup][cycle][tier];
            }
          });
        });
    });

  return sorted;
}

function sortSentenceBuilders(sentenceBuilders) {
  const sorted = {};
  Object.keys(sentenceBuilders)
    .sort(naturalSort)
    .forEach((key) => {
      sorted[key] = sentenceBuilders[key];
    });
  return sorted;
}

function valueAt(table, rowIndex, colIndex) {
  return cleanText(table[rowIndex]?.[colIndex] || "");
}

function getAttribute(xml, attributeName) {
  const match = xml.match(new RegExp(`${attributeName}="([^"]*)"`));
  return match ? decodeXml(match[1]) : "";
}

function parseCellRef(ref) {
  const match = ref.match(/^([A-Z]+)(\d+)$/i);
  if (!match) {
    throw new Error(`Invalid cell reference: ${ref}`);
  }

  return {
    colIndex: columnLettersToIndex(match[1]),
    rowIndex: Number(match[2]) - 1,
  };
}

function columnLettersToIndex(letters) {
  return letters
    .toUpperCase()
    .split("")
    .reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function decodeXml(value) {
  return String(value)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, codePoint) => String.fromCodePoint(Number(codePoint)))
    .replace(/&#x([0-9a-f]+);/gi, (_, codePoint) => String.fromCodePoint(parseInt(codePoint, 16)))
    .replace(/_x000D_/g, "");
}

function cleanText(value) {
  return String(value || "")
    .replace(/\uFEFF/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function naturalSort(left, right) {
  return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
}

main();
