#!/usr/bin/env node
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const REPO = "codebyallan/aniping";
const RELEASE_DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/`;
const RELEASE_PAGE_PREFIX = `https://github.com/${REPO}/releases/tag/`;
const MAX_NOTES_CHARS = 20_000;
const STABLE_SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SAFE_ASSET_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

const ASSET_SPECS = [
  {
    key: "windows-x86_64-nsis",
    directory: "windows",
    matches(name) {
      const lower = name.toLowerCase();
      return lower.endsWith("-setup.exe") && lower.includes("aniping");
    },
  },
  {
    key: "linux-x86_64-appimage",
    directory: "appimage",
    matches: (name) => name.endsWith(".AppImage"),
  },
  {
    key: "linux-x86_64-deb",
    directory: "deb",
    matches: (name) => name.endsWith(".deb"),
  },
  {
    key: "linux-x86_64-rpm",
    directory: "rpm",
    matches: (name) => name.endsWith(".rpm"),
  },
  {
    key: "linux-x86_64-pacman",
    directory: "arch",
    matches: (name) => name.endsWith(".pkg.tar.zst"),
  },
];

function parseArgs(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith("--")) {
      throw new Error(`Unexpected argument: ${argument}`);
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Missing value for ${argument}`);
    }
    values[argument.slice(2)] = value;
    index += 1;
  }
  return {
    tag: values.tag,
    packages: values.packages ?? "packages",
    notes: values.notes ?? "notes.md",
    output: values.output ?? "update-release",
    root: values.root ?? process.cwd(),
  };
}

function readVersionFromCargoToml(text) {
  let inPackageSection = false;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "[package]") {
      inPackageSection = true;
      continue;
    }
    if (inPackageSection && trimmed.startsWith("[")) {
      break;
    }
    if (!inPackageSection) {
      continue;
    }
    const version = trimmed.match(/^version\s*=\s*"([^"]+)"$/);
    if (version !== null) {
      return version[1];
    }
  }
  throw new Error("src-tauri/Cargo.toml has no [package] version");
}

function validateReleaseVersion(root, tag) {
  if (typeof tag !== "string" || !tag.startsWith("v")) {
    throw new Error("Release tag must look like vX.Y.Z");
  }
  const version = tag.slice(1);
  if (!STABLE_SEMVER.test(version)) {
    throw new Error(`Release tag must be a stable version: ${tag}`);
  }

  const packageJson = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const tauriConfig = JSON.parse(
    readFileSync(path.join(root, "src-tauri", "tauri.conf.json"), "utf8"),
  );
  const cargoVersion = readVersionFromCargoToml(
    readFileSync(path.join(root, "src-tauri", "Cargo.toml"), "utf8"),
  );
  const versions = [
    ["package.json", packageJson.version],
    ["src-tauri/tauri.conf.json", tauriConfig.version],
    ["src-tauri/Cargo.toml", cargoVersion],
  ];
  for (const [file, value] of versions) {
    if (value !== version) {
      throw new Error(`${file} version ${String(value)} does not match release tag ${tag}`);
    }
  }
  return version;
}

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    let size = 0;
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => {
      size += chunk.length;
      hash.update(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => {
      resolve({ size, sha256: hash.digest("hex") });
    });
  });
}

async function findAsset(packagesRoot, version, spec) {
  const directory = path.join(packagesRoot, spec.directory);
  if (!existsSync(directory) || !statSync(directory).isDirectory()) {
    throw new Error(`Missing artifact directory for ${spec.key}: ${directory}`);
  }
  const matches = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter(
      (name) =>
        spec.matches(name) &&
        name.includes(version) &&
        SAFE_ASSET_NAME.test(name) &&
        name.length <= 200,
    );
  if (matches.length !== 1) {
    throw new Error(
      `Expected exactly one ${spec.key} artifact containing ${version} in ${directory}, found ${String(matches.length)}`,
    );
  }
  const name = matches[0];
  const filePath = path.join(directory, name);
  const { size, sha256 } = await hashFile(filePath);
  if (size === 0 || size > 512 * 1024 * 1024) {
    throw new Error(`Artifact ${name} has an invalid size: ${String(size)}`);
  }
  return { key: spec.key, name, size, sha256 };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = path.resolve(args.root);
  const version = validateReleaseVersion(root, args.tag);
  const packagesRoot = path.resolve(root, args.packages);
  const notesPath = path.resolve(root, args.notes);
  const outputDirectory = path.resolve(root, args.output);

  const notes = readFileSync(notesPath, "utf8")
    .replaceAll("\u0000", "")
    .trim();
  if (notes.length === 0) {
    throw new Error(`${notesPath} is empty`);
  }
  if (notes.length > MAX_NOTES_CHARS) {
    throw new Error(`${notesPath} exceeds ${String(MAX_NOTES_CHARS)} characters`);
  }

  const assets = {};
  const checksumLines = [];
  for (const spec of ASSET_SPECS) {
    const asset = await findAsset(packagesRoot, version, spec);
    assets[asset.key] = {
      name: asset.name,
      url: `${RELEASE_DOWNLOAD_PREFIX}${args.tag}/${asset.name}`,
      size: asset.size,
      sha256: asset.sha256,
    };
    checksumLines.push(`${asset.sha256}  ${asset.name}`);
  }

  const manifest = {
    schema: 1,
    version,
    tag: args.tag,
    notes,
    releaseUrl: `${RELEASE_PAGE_PREFIX}${args.tag}`,
    assets,
  };

  mkdirSync(outputDirectory, { recursive: true });
  writeFileSync(
    path.join(outputDirectory, "latest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  writeFileSync(
    path.join(outputDirectory, "SHA256SUMS.txt"),
    `${checksumLines.join("\n")}\n`,
  );
  console.log(
    `Generated update manifest for ${args.tag} with ${String(Object.keys(assets).length)} assets`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
