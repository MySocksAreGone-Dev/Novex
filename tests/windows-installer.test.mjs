import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const script = fs.readFileSync(new URL('../build/installer.nsh', import.meta.url), 'utf8');
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const macro = name => {
  const match = script.match(new RegExp(`!macro ${name}\\b([\\s\\S]*?)!macroend`));
  assert.ok(match, `${name} macro must be defined`);
  return match[1];
};

test('Windows installer replaces the stock prefix-based running-app check', () => {
  assert.equal(pkg.build.nsis.include ?? 'build/installer.nsh', 'build/installer.nsh');
  const check = macro('customCheckAppRunning');
  // Nothing can be running from the install folder before Novex is installed there.
  assert.match(check, /\$\{If\} \$\{FileExists\} "\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\}"/);
  assert.ok(check.indexOf('FileExists') < check.indexOf('novexFindApp'), 'existence guard must come before process lookup');
});

test('running-app detection matches the exact executable path only', () => {
  const find = macro('novexFindApp');
  const kill = macro('novexKillApp');
  for (const body of [find, kill]) {
    assert.doesNotMatch(body, /StartsWith/i, 'prefix matching flags unrelated processes');
    assert.match(body, /ExecutablePath -ieq \$\$env:NOVEX_APP_EXE/);
    assert.doesNotMatch(body, /'\$INSTDIR/, 'install path must not be interpolated into PowerShell source');
  }
});
