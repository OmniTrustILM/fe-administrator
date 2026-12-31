import { defer, type Observable, type OperatorFunction, Subject } from 'rxjs';
import { concatMap, filter, finalize, groupBy, mergeMap, tap } from 'rxjs/operators';

/** `concatMap` within each key, concurrent across keys. A key's group is released once nothing of it is running or queued. */
export function concatMapByKey<T, R>(keyOf: (value: T) => string, project: (value: T) => Observable<R>): OperatorFunction<T, R> {
    return (source) =>
        defer(() => {
            const unfinished = new Map<string, number>();
            const idleKeys = new Subject<string>();

            const finish = (key: string) => {
                const left = (unfinished.get(key) ?? 0) - 1;
                if (left > 0) {
                    unfinished.set(key, left);
                    return;
                }
                unfinished.delete(key);
                idleKeys.next(key);
            };

            return source.pipe(
                tap((value) => unfinished.set(keyOf(value), (unfinished.get(keyOf(value)) ?? 0) + 1)),
                groupBy(keyOf, { duration: (group) => idleKeys.pipe(filter((key) => key === group.key)) }),
                mergeMap((group) => group.pipe(concatMap((value) => project(value).pipe(finalize(() => finish(group.key)))))),
            );
        });
}
