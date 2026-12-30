import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

import { playwrightCoverage } from './playwright-coverage.js';

export function run(input) {
    const records = fs.readFileSync(input, 'utf8').split('end_of_record\n');

    const keep = [];
    for (const r of records) {
        const sf = /^SF:(.*)$/m.exec(r)?.[1] ?? '';
        const lf = Number(/^LF:(\d+)$/m.exec(r)?.[1] ?? '0');

        if (lf === 0 || !playwrightCoverage.sourceFilter(sf)) continue;

        keep.push(r.trimEnd() + '\nend_of_record\n');
    }

    if (keep.length === 0) {
        console.error(`${input} covers no source file.`);
        return 1;
    }

    fs.writeFileSync(input, keep.join(''), 'utf8');
    console.log(`Wrote ${input}: kept ${keep.length} records`);
    return 0;
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
    process.exitCode = run('coverage-playwright/lcov.info');
}
