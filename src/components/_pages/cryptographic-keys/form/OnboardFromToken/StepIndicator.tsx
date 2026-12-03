import cn from 'classnames';

type Props = Readonly<{
    titles: readonly string[];
    /** Zero-based. */
    current: number;
    /** A later step is reached only through the footer. */
    canGoBackTo: (position: number) => boolean;
    onGoBack: (position: number) => void;
}>;

/** Numbers the steps and marks the current one, and lets the operator go back to an earlier step. */
export default function StepIndicator({ titles, current, canGoBackTo, onGoBack }: Props) {
    return (
        <nav aria-label="Onboarding steps">
            <ol className="flex flex-wrap items-center gap-2">
                {titles.map((title, index) => {
                    const active = index === current;
                    const passed = index < current;
                    const content = (
                        <>
                            <span
                                className={cn('flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold', {
                                    'bg-brand-solid text-content-on-brand': active,
                                    'bg-brand-subtle text-brand': passed,
                                    'border border-outline text-content-muted': !active && !passed,
                                })}
                            >
                                {index + 1}
                            </span>
                            <span className={cn('text-sm', active ? 'font-semibold text-content' : 'text-content-muted')}>{title}</span>
                        </>
                    );
                    return (
                        <li key={title} className="flex items-center gap-2" aria-current={active ? 'step' : undefined}>
                            {canGoBackTo(index) ? (
                                <button type="button" className="flex items-center gap-2 hover:underline" onClick={() => onGoBack(index)}>
                                    {content}
                                </button>
                            ) : (
                                <span className="flex items-center gap-2">{content}</span>
                            )}
                            {index < titles.length - 1 && <span aria-hidden className="mx-1 h-px w-8 bg-divider" />}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
