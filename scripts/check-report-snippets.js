// Fails when no step of a Playwright HTML report quotes the test sources, which is how a report looks when merge-reports
// cannot find them at the paths the shards recorded. Steps inside node_modules do not count: they can keep their quotes.

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

import JSZip from 'jszip';

const DATA_PREFIX = '<template id="playwrightReportBase64">data:application/zip;base64,';

const quotesTestSource = (value) => {
    if (value === null || typeof value !== 'object') return false;
    const file = value.location?.file;
    if (value.snippet && typeof file === 'string' && !file.includes('node_modules')) return true;
    return Object.values(value).some(quotesTestSource);
};

export async function run(input) {
    const html = fs.readFileSync(input, 'utf8');
    const prefixAt = html.lastIndexOf(DATA_PREFIX);
    if (prefixAt === -1) {
        console.error(`${input} holds no Playwright report data.`);
        return 1;
    }

    const [data] = html.slice(prefixAt + DATA_PREFIX.length).split('<', 1);
    try {
        const zip = await JSZip.loadAsync(data, { base64: true });
        for (const entry of zip.file(/\.json$/)) {
            if (quotesTestSource(JSON.parse(await entry.async('string')))) {
                console.log(`${input} quotes the test sources.`);
                return 0;
            }
        }
    } catch (error) {
        console.error(`${input} holds unreadable Playwright report data: ${error.message}`);
        return 1;
    }

    console.error(`No step in ${input} quotes the test sources.`);
    return 1;
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
    process.exitCode = await run('playwright-report/index.html');
}
