'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const project = fs.readFileSync(path.join(__dirname, '../windows/desktop/PlanetSimulation.Desktop.csproj'), 'utf8');
const part = project.match(/<VersionPart>(.*)<\/VersionPart>/)[1];
const rule = new RegExp(
    project.match(/IsMatch\('\$\(AppVersion\)', '([^']*VersionPart[^']*)'/)[1].replaceAll('$(VersionPart)', part)
);
test('Windows product version accepts three or four numeric components within assembly limits', () => {
    for (const value of ['1.7.10', '1.7.0.5', '1.8.0', '2.0.0', '65534.1.2']) assert.ok(rule.test(value));
    for (const value of [undefined, '', 'a.b.c', '1.2', '1.2.3.4.5', '-1.2.3', '1.65535.0', '1.2.3.999999'])
        assert.ok(!rule.test(value));
    assert.match(project, /<InformationalVersion>\$\(AppVersion\)</);
    assert.match(project, /<FileVersion>\$\(WindowsVersion\)</);
    assert.match(project, /<AssemblyVersion>\$\(WindowsVersion\)</);
});
