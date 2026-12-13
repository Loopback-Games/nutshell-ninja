# Nutshell Ninja task runner. This is the only interface; CI runs `just ci`.
# The project's own binaries go first on PATH so tools resolve to the lockfile's versions.
export PATH := justfile_directory() / "node_modules/.bin:" + env_var("PATH")

# GitHub Pages serves a project site under /<repo>/; CI overrides this, local builds serve from /.
export BASE_PATH := env_var_or_default("BASE_PATH", "/")

preview_port := "4174"

default:
    @just --list

# Everything a fresh clone needs before it can run anything else.
setup: install browsers

# Install the pinned toolchain and the exact tree the lockfile describes.
install:
    mise install
    npm ci

# Move dependencies on purpose (rewrites the lockfile).
update:
    npm install

fmt:
    prettier --write .

lint:
    tsc --noEmit
    node tools/no-non-null.mjs src
    prettier --check .

security:
    npm audit --audit-level=high
    osv-scanner scan source --lockfile package-lock.json
    gitleaks git . --no-banner --redact

test: browsers
    vitest run

# Fast loop: node tests only, re-run on change.
watch:
    vitest --project node

coverage: browsers
    vitest run --coverage

build:
    tsc --noEmit
    vite build

run:
    vite

browsers:
    playwright install chromium

# Build, serve the bundle, and drive it in a real browser.
smoke: build browsers
    #!/usr/bin/env bash
    set -euo pipefail
    if node -e 'const s=require("net").connect({port:{{ preview_port }},host:"127.0.0.1"});s.on("connect",()=>{s.end();process.exit(0)});s.on("error",()=>process.exit(1))'; then
        echo "port {{ preview_port }} is already in use; stop whatever is on it first" >&2
        exit 1
    fi
    vite preview --port {{ preview_port }} --strictPort >/dev/null 2>&1 &
    server=$!
    trap 'kill $server 2>/dev/null || true' EXIT
    wait-on -t 60000 http://localhost:{{ preview_port }}/
    node scripts/smoke.mjs http://localhost:{{ preview_port }}/ screenshots

# Drive the real page end to end: replays, results, a gamepad stub, section screenshots.
e2e: browsers
    playwright test --trace off

ci: install lint security coverage build smoke e2e

check: lint security test build smoke e2e

clean:
    rm -rf dist node_modules screenshots coverage test-results playwright-report
