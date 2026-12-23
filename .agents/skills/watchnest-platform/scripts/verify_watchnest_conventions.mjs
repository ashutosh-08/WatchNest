import fs from "node:fs";
import path from "node:path";

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log("Usage: node .agents/skills/watchnest-platform/scripts/verify_watchnest_conventions.mjs [--strict]");
  console.log("Checks:");
  console.log("  1. Core backend and frontend files exist");
  console.log("  2. Backend ESM relative imports end in .js or .json");
  console.log("  3. No direct axios imports outside WatchNest/src/utils/api.js");
  console.log("  4. No lowercase 'type: string' typos in src/models");
  console.log("  5. No unsafe req.files?.field[0] indexing in src/controllers");
  console.log("  6. Warns on raw fetch() calls and leftover files in Public/temp");
  process.exit(0);
}

const root = process.cwd();
const strict = process.argv.includes("--strict");
const errors = [];
const warnings = [];
const passes = [];

const exists = (p) => fs.existsSync(path.join(root, p));
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

function walk(dir, exts) {
  const full = path.join(root, dir);
  if (!fs.existsSync(full)) return [];
  const res = [];
  for (const e of fs.readdirSync(full, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist", "build"].includes(e.name)) continue;
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) {
      res.push(...walk(rel, exts));
    } else if (exts.some((ext) => e.name.endsWith(ext))) {
      res.push(rel);
    }
  }
  return res;
}

const required = [
  "src/index.js",
  "src/app.js",
  "src/db/index.js",
  "src/middlewares/auth.middleware.js",
  "src/middlewares/multer.middleware.js",
  "src/services/storyboard.service.js",
  "src/utils/ApiError.js",
  "src/utils/ApiResponse.js",
  "src/utils/asyncHandler.js",
  "src/utils/cloudinary.js",
  "WatchNest/src/App.jsx",
  "WatchNest/src/utils/api.js",
  "WatchNest/src/services/api.service.js",
  "WatchNest/src/context/AuthContext.jsx",
];

let missing = 0;
for (const f of required) {
  if (!exists(f)) {
    errors.push(`Missing required file: ${f}`);
    missing++;
  }
}
if (missing === 0) {
  passes.push(`All ${required.length} core backend/frontend files present.`);
}

const backendFiles = walk("src", [".js"]);
const badImports = [];
const importRe = /(?:import|export)\s+[^'"]*?from\s+['"](\.[^'"]+)['"]/g;
for (const f of backendFiles) {
  const content = read(f);
  let m;
  while ((m = importRe.exec(content)) !== null) {
    if (!m[1].endsWith(".js") && !m[1].endsWith(".json")) {
      badImports.push(`${f} -> "${m[1]}"`);
    }
  }
}
if (badImports.length > 0) {
  errors.push(`Backend ESM relative imports missing .js extension: ${badImports.join(", ")}`);
} else {
  passes.push(`All ${backendFiles.length} backend files use explicit .js relative imports.`);
}

const frontendFiles = walk("WatchNest/src", [".js", ".jsx", ".ts", ".tsx"]);
const directAxios = [];
const rawFetch = [];
for (const f of frontendFiles) {
  const norm = f.replace(/\\/g, "/");
  const content = read(f);
  if (norm !== "WatchNest/src/utils/api.js" && /from\s+['"]axios['"]/.test(content)) {
    directAxios.push(norm);
  }
  if (/\bfetch\s*\(/.test(content)) {
    rawFetch.push(norm);
  }
}
if (directAxios.length > 0) {
  errors.push(`Direct axios import bypassing WatchNest/src/utils/api.js: ${directAxios.join(", ")}`);
} else {
  passes.push("No direct axios imports outside WatchNest/src/utils/api.js.");
}
if (rawFetch.length > 0) {
  warnings.push(`Raw fetch() call(s) found (verify external CDN URLs only): ${rawFetch.join(", ")}`);
}

const badTypes = [];
for (const f of walk("src/models", [".js"])) {
  const lines = read(f).split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/type\s*:\s*string\b/.test(line)) {
      badTypes.push(`${f}:${i + 1}`);
    }
  });
}
if (badTypes.length > 0) {
  errors.push(`Invalid lowercase Mongoose type 'string': ${badTypes.join(", ")}`);
} else {
  passes.push("No lowercase Mongoose type typos in src/models.");
}

const unsafeFiles = [];
for (const f of walk("src/controllers", [".js"])) {
  const lines = read(f).split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/req\.files\?\.\w+\[\d+\]/.test(line)) {
      unsafeFiles.push(`${f}:${i + 1}`);
    }
  });
}
if (unsafeFiles.length > 0) {
  errors.push(`Unsafe req.files indexing (use ?.[0]): ${unsafeFiles.join(", ")}`);
} else {
  passes.push("All req.files accesses in src/controllers use safe optional chaining.");
}

const tempDir = path.join(root, "Public", "temp");
if (fs.existsSync(tempDir)) {
  const leftovers = fs.readdirSync(tempDir).filter((f) => !f.startsWith("."));
  if (leftovers.length > 0) {
    warnings.push(`Public/temp contains ${leftovers.length} leftover file(s).`);
  }
}

console.log("=== WatchNest Convention Check ===");
for (const p of passes) console.log(`[PASS] ${p}`);
for (const w of warnings) console.log(`[WARN] ${w}`);
for (const e of errors) console.error(`[FAIL] ${e}`);

if (errors.length > 0 || (strict && warnings.length > 0)) {
  process.exit(1);
}