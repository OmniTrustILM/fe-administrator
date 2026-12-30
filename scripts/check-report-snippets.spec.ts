import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error - plain ESM build script, no type declarations
import { run } from './check-report-snippets.js';

const step = (snippet?: string, file = 'App.spec.tsx') => ({ title: 'click', location: { file, line: 1, column: 1 }, steps: [], snippet });
const testFile = (...steps: object[]) => ({ tests: [{ results: [{ steps: [{ title: 'Before Hooks', steps }] }] }] });

const reportHtml = async (...files: object[]) => {
    const zip = new JSZip();
    zip.file('report.json', JSON.stringify({ files: [] }));
    for (const [index, file] of files.entries()) zip.file(`${index}.json`, JSON.stringify(file));
    const data = await zip.generateAsync({ type: 'base64' });
    return `<html></html>\n<template id="playwrightReportBase64">data:application/zip;base64,${data}</template>`;
};

describe('check-report-snippets', () => {
    let dir: string;
    let input: string;

    beforeEach(() => {
        dir = mkdtempSync(path.join(tmpdir(), 'report-snippets-'));
        input = path.join(dir, 'index.html');
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        rmSync(dir, { recursive: true, force: true });
        vi.restoreAllMocks();
    });

    it('passes when a step quotes its source', async () => {
        writeFileSync(input, await reportHtml(testFile(step()), testFile(step(), step('> 1 | test()'))));

        expect(await run(input)).toBe(0);
    });

    it('fails when no step quotes its source', async () => {
        writeFileSync(input, await reportHtml(testFile(step()), testFile(step())));

        expect(await run(input)).toBe(1);
    });

    it('fails when only steps inside node_modules quote their source', async () => {
        const fixture = step('> 1 | extend(fixtures)', '../node_modules/@playwright/experimental-ct-core/index.js');
        writeFileSync(input, await reportHtml(testFile(step(), fixture)));

        expect(await run(input)).toBe(1);
    });

    it('fails when the page holds no report data', async () => {
        writeFileSync(input, '<html></html>');

        expect(await run(input)).toBe(1);
    });
});
