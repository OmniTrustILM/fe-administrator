import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// @ts-expect-error - plain ESM build script, no type declarations
import { run } from './clean-lcov.js';
import { useTempInput } from './use-temp-input';

const record = (file: string, lines = 2) => `TN:\nSF:${file}\nDA:1,1\nLF:${lines}\nLH:1\nend_of_record\n`;

describe('clean-lcov', () => {
    const input = useTempInput('lcov.info');

    it.each([
        ['an empty report', ''],
        ['built assets served from localhost', record('localhost-3100/assets/index.js')],
        ['built assets served from another host', record('127.0.0.1-3100/assets/index.js')],
        ['stylesheets', record('src/tailwindcss.css')],
        ['source files without lines', record('src/App.tsx', 0)],
    ])('fails and leaves the file alone for %s', (_name, content) => {
        writeFileSync(input(), content);

        expect(run(input())).toBe(1);
        expect(readFileSync(input(), 'utf8')).toBe(content);
    });

    it('keeps every record of a report with source files only', () => {
        const content = record('src/App.tsx') + record('src/utils/theme.ts');
        writeFileSync(input(), content);

        expect(run(input())).toBe(0);
        expect(readFileSync(input(), 'utf8')).toBe(content);
    });

    it('keeps only the source files of a mixed report', () => {
        writeFileSync(
            input(),
            record('127.0.0.1-3100/assets/index.js') + record('src/App.tsx') + record('src/tailwindcss.css') + record('src/empty.ts', 0),
        );

        expect(run(input())).toBe(0);
        expect(readFileSync(input(), 'utf8')).toBe(record('src/App.tsx'));
    });
});
