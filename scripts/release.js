#!/usr/bin/env node
/**
 * Release: bump the user-facing version, commit + tag, then build for production.
 *
 *   npm run release -- patch            1.0.0 → 1.0.1, then `eas build`
 *   npm run release -- minor|major|1.2.0
 *   npm run release -- patch --submit   also upload to Google Play closed testing (`--auto-submit`)
 *   npm run release:closed              same as `patch --submit`
 *   npm run release -- patch --no-build only bump, commit and tag
 *
 * versionCode is not touched here: EAS raises it on every production build
 * (`appVersionSource: "remote"` + `autoIncrement` in eas.json).
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const bump = args.find((a) => !a.startsWith('--'));
const build = !args.includes('--no-build');
const submit = args.includes('--submit');

const fail = (msg) => {
  console.error(`release: ${msg}`);
  process.exit(1);
};
const run = (cmd, cmdArgs, opts = {}) =>
  execFileSync(cmd, cmdArgs, { cwd: root, encoding: 'utf8', ...opts });

// Google Play rejects a bundle whose versionCode was already uploaded. EAS raises it on every
// production build only with these two settings, so refuse to build without them.
const eas = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8'));
if (eas.cli?.appVersionSource !== 'remote' || eas.build?.production?.autoIncrement !== true) {
  fail('eas.json must have cli.appVersionSource "remote" and build.production.autoIncrement true (versionCode bump).');
}

if (!bump) fail('usage: npm run release -- <patch|minor|major|x.y.z> [--submit] [--no-build]');
if (run('git', ['status', '--porcelain']).trim()) fail('working tree is not clean — commit or stash first.');

const appPath = path.join(root, 'app.json');
const pkgPath = path.join(root, 'package.json');
const app = JSON.parse(fs.readFileSync(appPath, 'utf8'));
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

const current = app.expo.version;
const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(current);
if (!m) fail(`app.json version "${current}" is not x.y.z`);
let [major, minor, patch] = m.slice(1).map(Number);

let next;
if (bump === 'major') next = `${major + 1}.0.0`;
else if (bump === 'minor') next = `${major}.${minor + 1}.0`;
else if (bump === 'patch') next = `${major}.${minor}.${patch + 1}`;
else if (/^\d+\.\d+\.\d+$/.test(bump)) next = bump;
else fail(`unknown bump "${bump}"`);

const tag = `v${next}`;
if (run('git', ['tag', '--list', tag]).trim()) fail(`tag ${tag} already exists.`);

app.expo.version = next;
pkg.version = next;
fs.writeFileSync(appPath, JSON.stringify(app, null, 2) + '\n');
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

run('git', ['add', 'app.json', 'package.json']);
run('git', ['commit', '-m', `Release ${next}`]);
run('git', ['tag', '-a', tag, '-m', `Release ${next}`]);
console.log(`release: ${current} → ${next}, committed and tagged ${tag}.`);

if (build) {
  const easArgs = ['build', '-p', 'android', '--profile', 'production'];
  if (submit) easArgs.push('--auto-submit');
  run('eas', easArgs, { stdio: 'inherit' });
}

console.log(`release: push when ready — git push && git push origin ${tag}`);
