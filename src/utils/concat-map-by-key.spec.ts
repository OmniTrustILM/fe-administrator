import { type GroupedObservable, of, Subject } from 'rxjs';
import * as operators from 'rxjs/operators';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { concatMapByKey } from './concat-map-by-key';

vi.mock('rxjs/operators', async (importOriginal) => {
    const original = await importOriginal<typeof import('rxjs/operators')>();
    return { ...original, groupBy: vi.fn(original.groupBy) };
});

type Item = { key: string; id: number };

function setup() {
    const source = new Subject<Item>();
    const running = new Map<number, Subject<number>>();
    const started: number[] = [];
    const emitted: number[] = [];
    const subscription = source
        .pipe(
            concatMapByKey(
                ({ key }) => key,
                ({ id }) => {
                    const response = new Subject<number>();
                    started.push(id);
                    running.set(id, response);
                    return response;
                },
            ),
        )
        .subscribe((id) => emitted.push(id));
    const answer = (id: number) => {
        running.get(id)?.next(id);
        running.get(id)?.complete();
    };
    return { source, started, emitted, answer, subscription };
}

describe('concatMapByKey', () => {
    afterEach(() => {
        vi.mocked(operators.groupBy).mockClear();
    });

    test('runs one value of a key at a time and different keys side by side', () => {
        const { source, started, emitted, answer } = setup();

        source.next({ key: 'a', id: 1 });
        source.next({ key: 'a', id: 2 });
        source.next({ key: 'b', id: 3 });
        expect(started).toEqual([1, 3]);

        answer(3);
        answer(1);
        expect(started).toEqual([1, 3, 2]);

        answer(2);
        expect(emitted).toEqual([3, 1, 2]);
    });

    test('keeps the order when a value arrives while the last one is being answered', () => {
        const source = new Subject<Item>();
        const responses = [new Subject<void>(), new Subject<void>(), new Subject<void>()];
        const started: number[] = [];
        source
            .pipe(
                concatMapByKey(
                    ({ key }) => key,
                    ({ id }) => {
                        started.push(id);
                        return responses[id];
                    },
                ),
            )
            .subscribe(() => source.next({ key: 'a', id: 1 }));

        source.next({ key: 'a', id: 0 });
        responses[0].next();
        expect(started).toEqual([0]);

        responses[0].complete();
        expect(started).toEqual([0, 1]);

        source.next({ key: 'a', id: 2 });
        expect(started).toEqual([0, 1]);
    });

    test('releases the group of a key only once its queue is empty, and accepts the key again', () => {
        const { source, started, answer } = setup();
        const duration = vi.mocked(operators.groupBy).mock.calls[0][1] as unknown as {
            duration: (group: GroupedObservable<string, Item>) => { subscribe: (next: () => void) => unknown };
        };
        let released = 0;
        duration.duration(Object.assign(of(), { key: 'a' }) as unknown as GroupedObservable<string, Item>).subscribe(() => {
            released += 1;
        });

        source.next({ key: 'a', id: 1 });
        source.next({ key: 'a', id: 2 });
        answer(1);
        expect(released).toBe(0);

        answer(2);
        expect(released).toBe(1);

        source.next({ key: 'a', id: 3 });
        expect(started).toEqual([1, 2, 3]);
    });

    test('keeps a busy key in order when another key finishes', () => {
        const { source, started, answer } = setup();

        source.next({ key: 'a', id: 1 });
        source.next({ key: 'b', id: 2 });
        answer(2);
        source.next({ key: 'a', id: 3 });

        expect(started).toEqual([1, 2]);
    });

    test('runs values that are answered synchronously', () => {
        const emitted: number[] = [];

        of({ key: 'a', id: 1 }, { key: 'a', id: 2 }, { key: 'b', id: 3 })
            .pipe(
                concatMapByKey(
                    ({ key }) => key,
                    ({ id }) => of(id),
                ),
            )
            .subscribe((id) => emitted.push(id));

        expect(emitted).toEqual([1, 2, 3]);
    });
});
