import { writeFileSync } from 'node:fs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

// @ts-expect-error - plain ESM build script, no type declarations
import { run } from './check-report-snippets.js';
import { useTempInput } from './use-temp-input';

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
    const input = useTempInput('index.html');

    it('passes when a step quotes its source', async () => {
        writeFileSync(input(), await reportHtml(testFile(step()), testFile(step(), step('> 1 | test()'))));

        expect(await run(input())).toBe(0);
    });

    it('fails when no step quotes its source', async () => {
        writeFileSync(input(), await reportHtml(testFile(step()), testFile(step())));

        expect(await run(input())).toBe(1);
    });

    it('fails when only steps inside node_modules quote their source', async () => {
        const fixture = step('> 1 | extend(fixtures)', '../node_modules/@playwright/experimental-ct-core/index.js');
        writeFileSync(input(), await reportHtml(testFile(step(), fixture)));

        expect(await run(input())).toBe(1);
    });

    it('skips a quote without a source file', async () => {
        writeFileSync(input(), await reportHtml({ snippet: '> 1 | test()', location: {} }, testFile(step('> 1 | test()'))));

        expect(await run(input())).toBe(0);
    });

    it.each([
        ['cut off', (html: string) => html.slice(0, html.indexOf('base64,') + 'base64,'.length + 20)],
        ['not a zip', (html: string) => html.replace(/base64,[^<]*</, 'base64,AAAA<')],
    ])('fails when the report data is %s', async (_name, damage) => {
        const intact = await reportHtml(testFile(step('> 1 | test()')));
        const damaged = damage(intact);
        expect(damaged).not.toBe(intact);
        writeFileSync(input(), damaged);

        expect(await run(input())).toBe(1);
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('unreadable Playwright report data'));
    });

    it('fails when the page holds no report data', async () => {
        writeFileSync(input(), '<html></html>');

        expect(await run(input())).toBe(1);
    });
});
