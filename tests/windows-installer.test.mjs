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

test('ZIP app package is really a ZIP archive', () => {
  // electron-builder builds a 7z app package for differential-aware NSIS targets even when useZip
  // is set, but the installer still unzips it with nsisunz ("Error opening ZIP file").
  if (pkg.build.nsis.useZip) assert.equal(pkg.build.nsis.differentialPackage, false);
});

test('a PowerShell that always reports success is not mistaken for a running Novex', () => {
  // Wine's powershell.exe exits 0 for every command, so 0 must never count as an answer.
  const find = macro('novexFindApp');
  const command = find.match(/powershell\.exe"[^\n]*/)[0];
  assert.deepEqual([...command.matchAll(/exit (\d+)/g)].map(match => match[1]), ['10', '11', '12']);
  assert.match(find, /\$\{If\} \$\{_RETURN\} == 10\s+StrCpy \$\{_RETURN\} 0\s+\$\{ElseIf\} \$\{_RETURN\} == 11\s+StrCpy \$\{_RETURN\} 1\s+\$\{Else\}[\s\S]*tasklist/);
  assert.match(macro('novexKillApp'), /-ErrorAction Stop [^\n]*exit 10 \} catch \{ exit 12 \}"`\s+Pop \$R2\s+\$\{If\} \$R2 != 10[\s\S]*taskkill/);
});

test('upgrades skip only the old uninstallers that cannot finish under Wine', () => {
  const skip = macro('novexSkipBrokenUninstaller');
  const version = skip.indexOf('${VersionCompare} "$R2" "1.0.4" $R3');
  const probe = skip.indexOf('-Command "exit 7"');
  const removal = skip.indexOf('DeleteRegValue');
  assert.ok(version > 0 && version < probe && probe < removal, 'version and stub checks must guard the removal');
  assert.equal(skip.match(/Delete|RMDir/g).length, 1, 'only the uninstaller registration is removed');
  const check = macro('customCheckAppRunning');
  assert.ok(check.indexOf('novexSkipBrokenUninstaller') > check.lastIndexOf('novexFindApp'), 'runs after Novex is known to be closed');
});
