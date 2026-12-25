#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = process.cwd();
const MANIFEST_PATH = resolve(ROOT, "package.json");
const LOCK_PATH = resolve(ROOT, "package-lock.json");
const errors = [];

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`FAIL: não foi possível ler ${label}: ${message}`);
    process.exit(1);
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

// A malformed section must fail closed: coercing it to {} used to let a
// manifest/lock pair with `dependencies: "react"` (or any non-object) pass
// with zero comparisons.
function sectionEntries(owner, section, ownerLabel) {
  const value = owner?.[section];
  if (value === undefined) return {};
  if (!isPlainObject(value)) {
    errors.push(`${ownerLabel}.${section} deve ser um objeto de specs; encontrado ${JSON.stringify(value)}`);
    return {};
  }
  for (const [name, spec] of Object.entries(value)) {
    if (typeof spec !== "string" || spec.trim() === "") {
      errors.push(`${ownerLabel}.${section}.${name} deve ser uma spec string não vazia; encontrado ${JSON.stringify(spec)}`);
    }
  }
  return value;
}

function requireIdentity(owner, ownerLabel) {
  for (const field of ["name", "version"]) {
    if (typeof owner?.[field] !== "string" || owner[field].trim() === "") {
      errors.push(`${ownerLabel}.${field} deve ser string não vazia; encontrado ${JSON.stringify(owner?.[field])}`);
    }
  }
}

// Minimal semver for the spec forms this repo controls (direct deps and
// overrides). The gate runs before `npm ci`, so it cannot import semver
// from node_modules. Unsupported forms fail closed by name instead of
// silently passing.
function parseVersion(raw) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(raw).trim());
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split(".") : null,
  };
}

function compareVersions(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1;
  }
  if (!a.prerelease && !b.prerelease) return 0;
  if (!a.prerelease) return 1;
  if (!b.prerelease) return -1;
  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < length; i += 1) {
    const left = a.prerelease[i];
    const right = b.prerelease[i];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) {
      if (Number(left) !== Number(right)) return Number(left) < Number(right) ? -1 : 1;
    } else if (leftNumeric !== rightNumeric) {
      return leftNumeric ? -1 : 1;
    } else if (left !== right) {
      return left < right ? -1 : 1;
    }
  }
  return 0;
}

function satisfiesComparator(version, comparator) {
  const match = /^(>=|<=|>|<|=|\^|~)?\s*v?(\d+)(?:\.(\d+|x|X|\*))?(?:\.(\d+|x|X|\*))?(?:-([0-9A-Za-z.-]+))?$/.exec(comparator);
  if (!match) return null;
  const [, operator = "=", majorRaw, minorRaw, patchRaw, prerelease] = match;
  const wildcard = (part) => part === undefined || part === "x" || part === "X" || part === "*";
  const floor = {
    core: [Number(majorRaw), wildcard(minorRaw) ? 0 : Number(minorRaw), wildcard(patchRaw) ? 0 : Number(patchRaw)],
    prerelease: prerelease ? prerelease.split(".") : null,
  };
  const cmp = compareVersions(version, floor);
  switch (operator) {
    case "=": {
      if (wildcard(minorRaw)) return version.core[0] === floor.core[0] && !version.prerelease;
      if (wildcard(patchRaw)) return version.core[0] === floor.core[0] && version.core[1] === floor.core[1] && !version.prerelease;
      return cmp === 0;
    }
    case ">=":
      return cmp >= 0;
    case "<=":
      return cmp <= 0;
    case ">":
      return cmp > 0;
    case "<":
      return cmp < 0;
    case "~": {
      const ceiling = wildcard(minorRaw)
        ? { core: [floor.core[0] + 1, 0, 0], prerelease: null }
        : { core: [floor.core[0], floor.core[1] + 1, 0], prerelease: null };
      return cmp >= 0 && compareVersions(version, ceiling) < 0;
    }
    case "^": {
      let ceiling;
      if (floor.core[0] > 0 || wildcard(minorRaw)) ceiling = { core: [floor.core[0] + 1, 0, 0], prerelease: null };
      else if (floor.core[1] > 0 || wildcard(patchRaw)) ceiling = { core: [0, floor.core[1] + 1, 0], prerelease: null };
      else ceiling = { core: [0, 0, floor.core[2] + 1], prerelease: null };
      return cmp >= 0 && compareVersions(version, ceiling) < 0;
    }
    default:
      return null;
  }
}

// Returns true/false, or null when the spec form is not understood here.
function satisfiesSpec(versionRaw, spec) {
  const version = parseVersion(versionRaw);
  if (!version) return null;
  const trimmed = spec.trim();
  if (trimmed === "*" || trimmed === "x" || trimmed === "latest") return !version.prerelease;
  let understood = true;
  const satisfied = trimmed.split("||").some((alternative) => {
    const comparators = alternative.trim().split(/\s+/).filter(Boolean);
    if (comparators.length === 0) {
      understood = false;
      return false;
    }
    return comparators.every((comparator) => {
      const result = satisfiesComparator(version, comparator);
      if (result === null) understood = false;
      return result === true;
    });
  });
  return understood ? satisfied : null;
}

const LOCAL_SPEC = /^(file|link|workspace|portal):/;

function checkSpecSatisfied(label, spec, entryVersion) {
  // Local specs are proven by the link entry, not by a registry version.
  if (LOCAL_SPEC.test(spec.trim())) return;
  // npm: alias specs carry the real range after the aliased name.
  const alias = /^npm:(?:@[^/]+\/)?[^@]+@(.+)$/.exec(spec.trim());
  const result = satisfiesSpec(entryVersion, alias ? alias[1] : spec);
  if (result === null) {
    errors.push(
      `${label}: spec ${JSON.stringify(spec)} ou versão travada ${JSON.stringify(entryVersion)} fora das formas que este gate sabe provar; estenda o gate em vez de passar sem prova`,
    );
  } else if (!result) {
    errors.push(`${label}: versão travada ${entryVersion} não satisfaz a spec ${JSON.stringify(spec)}`);
  }
}

const manifest = readJson(MANIFEST_PATH, "package.json");
const lock = readJson(LOCK_PATH, "package-lock.json");

if (!isPlainObject(manifest)) errors.push("package.json deve ser um objeto JSON");
if (!isPlainObject(lock)) errors.push("package-lock.json deve ser um objeto JSON");

if (lock.lockfileVersion !== 3) {
  errors.push(
    `package-lock.json deve usar lockfileVersion 3; encontrado ${String(lock.lockfileVersion)}`,
  );
}

const packages = isPlainObject(lock.packages) ? lock.packages : null;
if (!packages) {
  errors.push("package-lock.json não contém o objeto packages");
}
const lockRoot = packages?.[""];
if (!isPlainObject(lockRoot)) {
  errors.push('package-lock.json não contém packages[""] para o pacote raiz');
}

requireIdentity(manifest, "package.json");
requireIdentity(lock, "package-lock.json");
if (isPlainObject(lockRoot)) requireIdentity(lockRoot, 'package-lock.json packages[""]');

for (const [owner, label] of [
  [lock, "package-lock.json"],
  [lockRoot, 'package-lock.json packages[""]'],
]) {
  if (!isPlainObject(owner)) continue;
  if (manifest.name !== owner.name) {
    errors.push(
      `name diverge: package.json=${JSON.stringify(manifest.name)} ${label}=${JSON.stringify(owner.name)}`,
    );
  }
  if (manifest.version !== owner.version) {
    errors.push(
      `version diverge: package.json=${JSON.stringify(manifest.version)} ${label}=${JSON.stringify(owner.version)}`,
    );
  }
}

const manifestEngines = sectionEntries(manifest, "engines", "package.json");
const lockEngines = sectionEntries(lockRoot, "engines", 'package-lock.json packages[""]');
for (const name of [...new Set([...Object.keys(manifestEngines), ...Object.keys(lockEngines)])].sort()) {
  if (manifestEngines[name] !== lockEngines[name]) {
    errors.push(
      `engines.${name} diverge: package.json=${JSON.stringify(manifestEngines[name])} package-lock.json=${JSON.stringify(lockEngines[name])}`,
    );
  }
}

const sections = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
let compared = 0;
const directSpecs = new Map();

for (const section of sections) {
  const manifestEntries = sectionEntries(manifest, section, "package.json");
  const lockEntries = sectionEntries(lockRoot, section, 'package-lock.json packages[""]');
  const names = [...new Set([...Object.keys(manifestEntries), ...Object.keys(lockEntries)])].sort();

  for (const name of names) {
    const inManifest = Object.hasOwn(manifestEntries, name);
    const inLock = Object.hasOwn(lockEntries, name);

    if (!inManifest) {
      errors.push(`${section}.${name} existe apenas no package-lock.json raiz`);
      continue;
    }
    if (!inLock) {
      errors.push(`${section}.${name} existe apenas no package.json`);
      continue;
    }

    compared += 1;
    if (manifestEntries[name] !== lockEntries[name]) {
      errors.push(
        `${section}.${name} diverge: package.json=${JSON.stringify(manifestEntries[name])} package-lock.json=${JSON.stringify(lockEntries[name])}`,
      );
    }
    // peerDependencies are provided by the consumer, not installed here.
    if (section !== "peerDependencies" && typeof manifestEntries[name] === "string") {
      directSpecs.set(name, manifestEntries[name]);
    }
  }
}

// The root specs matching proves nothing about the tree `npm ci` installs:
// a deleted or downgraded node_modules entry used to pass this gate.
const PACKAGE_PATH = /^(?:node_modules\/(?:@[^/]+\/)?[^/]+)(?:\/node_modules\/(?:@[^/]+\/)?[^/]+)*$/;
const packageEntries = new Map();
if (packages) {
  for (const [path, entry] of Object.entries(packages)) {
    if (path === "") continue;
    if (!PACKAGE_PATH.test(path)) {
      errors.push(`package-lock.json packages[${JSON.stringify(path)}] não é um caminho node_modules válido`);
      continue;
    }
    if (!isPlainObject(entry)) {
      errors.push(`package-lock.json packages[${JSON.stringify(path)}] deve ser um objeto`);
      continue;
    }
    packageEntries.set(path, entry);
    if (typeof entry.version !== "string" || entry.version.trim() === "") {
      errors.push(`${path}: entrada sem version string não vazia no package-lock.json`);
    }
    if (entry.link === true) continue;
    // Git dependencies carry no registry integrity in the lockfile.
    if (typeof entry.resolved === "string" && entry.resolved.startsWith("git+")) continue;
    let resolvedUrl = null;
    try {
      resolvedUrl = new URL(entry.resolved);
    } catch {
      resolvedUrl = null;
    }
    if (!resolvedUrl || resolvedUrl.protocol !== "https:") {
      errors.push(`${path}: resolved deve ser uma URL https; encontrado ${JSON.stringify(entry.resolved)}`);
    }
    if (typeof entry.integrity !== "string" || !/^sha(256|384|512)-[A-Za-z0-9+/]+={0,2}(\s|$)/.test(entry.integrity)) {
      errors.push(`${path}: integrity ausente ou malformada no package-lock.json`);
    }
  }
}

for (const [name, spec] of [...directSpecs.entries()].sort()) {
  const entry = packageEntries.get(`node_modules/${name}`);
  if (!entry) {
    errors.push(`dependência direta ${name} (${spec}) não tem entrada node_modules/${name} no package-lock.json`);
    continue;
  }
  if (entry.link !== true && typeof entry.version === "string") {
    checkSpecSatisfied(`dependência direta ${name}`, spec, entry.version);
  }
}

// Every declared (non-peer) dependency of every locked package must resolve
// to a locked entry by walking up node_modules, as npm ci will look for it.
function resolvesFrom(fromPath, dependencyName) {
  let current = fromPath;
  for (;;) {
    const candidate = current ? `${current}/node_modules/${dependencyName}` : `node_modules/${dependencyName}`;
    if (packageEntries.has(candidate)) return true;
    const marker = current.lastIndexOf("/node_modules/");
    if (marker >= 0) current = current.slice(0, marker);
    else if (current.startsWith("node_modules/")) current = "";
    else return false;
  }
}

for (const [path, entry] of [...packageEntries.entries()].sort()) {
  for (const section of ["dependencies", "optionalDependencies"]) {
    const declared = sectionEntries(entry, section, path);
    for (const dependencyName of Object.keys(declared).sort()) {
      if (!resolvesFrom(path, dependencyName)) {
        errors.push(`${path} declara ${section}.${dependencyName} sem entrada resolvível no package-lock.json`);
      }
    }
  }
}

// Overrides are part of the manifest contract: a locked tree that violates
// one (or an override for a package no longer in the tree) must not pass.
function pathSegments(path) {
  return path.replace(/^node_modules\//, "").split("/node_modules/");
}

function packageNameOf(path) {
  const segments = pathSegments(path);
  return segments[segments.length - 1];
}

function checkOverride(name, rawSpec, parentName) {
  let spec = rawSpec;
  if (typeof spec === "string" && spec.startsWith("$")) {
    spec = directSpecs.get(spec.slice(1));
    if (typeof spec !== "string") {
      errors.push(`overrides.${name} referencia ${JSON.stringify(rawSpec)} sem dependência direta correspondente`);
      return;
    }
  }
  if (typeof spec !== "string" || spec.trim() === "") {
    errors.push(`overrides.${name} deve ser uma spec string não vazia; encontrado ${JSON.stringify(rawSpec)}`);
    return;
  }
  const hits = [...packageEntries.entries()].filter(([path]) => {
    if (packageNameOf(path) !== name) return false;
    if (!parentName) return true;
    const segments = pathSegments(path);
    return segments.slice(0, -1).includes(parentName);
  });
  if (hits.length === 0) {
    errors.push(
      `overrides.${name} (${spec}) não corresponde a nenhum pacote do package-lock.json; remova o override obsoleto ou regenere o lockfile`,
    );
    return;
  }
  for (const [path, entry] of hits) {
    if (entry.link !== true && typeof entry.version === "string") {
      checkSpecSatisfied(`overrides.${name} em ${path}`, spec, entry.version);
    }
  }
}

if (manifest.overrides !== undefined) {
  if (!isPlainObject(manifest.overrides)) {
    errors.push(`package.json.overrides deve ser um objeto; encontrado ${JSON.stringify(manifest.overrides)}`);
  } else {
    for (const [name, value] of Object.entries(manifest.overrides).sort()) {
      if (isPlainObject(value)) {
        for (const [childName, childSpec] of Object.entries(value).sort()) {
          if (childName === ".") checkOverride(name, childSpec, null);
          else checkOverride(childName, childSpec, name);
        }
      } else {
        checkOverride(name, value, null);
      }
    }
  }
}

if (compared === 0) {
  errors.push("nenhuma dependência foi comparada; um gate sem comparações não prova alinhamento");
}

if (errors.length > 0) {
  console.error("FAIL: package.json e package-lock.json estão divergentes:");
  for (const error of errors) console.error(`  - ${error}`);
  console.error("Regere o lockfile com o npm canônico; não edite specs apenas em um dos arquivos.");
  process.exit(1);
}

console.log(
  `PASS: package.json e package-lock.json estão alinhados (${compared} dependências diretas verificadas).`,
);
