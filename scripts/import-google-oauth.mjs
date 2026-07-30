#!/usr/bin/env node

import { randomBytes } from "node:crypto";
import { chmod, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const workspace = process.cwd();
const sourcePath = path.resolve(workspace, process.argv[2] ?? "service.json");
const adminEmailArgument = process.argv[3]?.trim().toLowerCase() ?? "";
const outputPath = path.resolve(workspace, ".env.local");

function quoted(value) {
  return JSON.stringify(value);
}

function upsert(lines, key, value) {
  const prefix = `${key}=`;
  const next = [];
  let replaced = false;

  for (const line of lines) {
    if (line.startsWith(prefix)) {
      if (!replaced) {
        next.push(`${key}=${quoted(value)}`);
        replaced = true;
      }
      continue;
    }
    next.push(line);
  }

  if (!replaced) next.push(`${key}=${quoted(value)}`);
  return next;
}

function existingValue(lines, key) {
  const line = lines.find((candidate) => candidate.startsWith(`${key}=`));
  if (!line) return "";
  const raw = line.slice(key.length + 1).trim();
  if (!raw) return "";
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

let credential;
try {
  credential = JSON.parse(await readFile(sourcePath, "utf8"));
} catch {
  throw new Error(
    "Could not read a valid Google OAuth JSON file. No environment file was changed.",
  );
}

const web = credential?.web;
if (
  !web ||
  typeof web.client_id !== "string" ||
  typeof web.client_secret !== "string"
) {
  throw new Error(
    "Expected a Google OAuth Web application export with web.client_id and web.client_secret.",
  );
}

let existing = "";
try {
  existing = await readFile(outputPath, "utf8");
} catch {
  // A new private environment file will be created.
}

let lines = existing ? existing.trimEnd().split(/\r?\n/) : [];
if (lines.length === 0) {
  lines = [
    "# Local secrets imported from a Google OAuth Web application export.",
    "# Never commit this file.",
  ];
}

const redirectOrigins = Array.isArray(web.redirect_uris)
  ? web.redirect_uris.flatMap((value) => {
      try {
        return [new URL(value).origin];
      } catch {
        return [];
      }
    })
  : [];
const localOrigin =
  redirectOrigins.find((origin) => origin.includes("localhost")) ??
  "http://localhost:3000";
const currentSecret = existingValue(lines, "AUTH_SECRET");
if (
  adminEmailArgument &&
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmailArgument)
) {
  throw new Error("The optional administrator email address is invalid.");
}

lines = upsert(
  lines,
  "AUTH_SECRET",
  currentSecret || randomBytes(32).toString("base64url"),
);
lines = upsert(lines, "GOOGLE_CLIENT_ID", web.client_id);
lines = upsert(lines, "GOOGLE_CLIENT_SECRET", web.client_secret);
lines = upsert(
  lines,
  "ADMIN_GOOGLE_EMAILS",
  adminEmailArgument || existingValue(lines, "ADMIN_GOOGLE_EMAILS"),
);
lines = upsert(lines, "NEXT_PUBLIC_APP_URL", localOrigin);
lines = upsert(lines, "AUTH_URL", localOrigin);
lines = upsert(lines, "MENU_STORAGE_MODE", "drive");

await writeFile(outputPath, `${lines.join("\n")}\n`, {
  encoding: "utf8",
  mode: 0o600,
});
await chmod(outputPath, 0o600);
await chmod(sourcePath, 0o600);

console.log(
  "Google OAuth client imported into .env.local. Secrets were not printed.",
);
if (!existingValue(lines, "ADMIN_GOOGLE_EMAILS")) {
  console.log(
    "Add your Google email to ADMIN_GOOGLE_EMAILS before signing in.",
  );
}
