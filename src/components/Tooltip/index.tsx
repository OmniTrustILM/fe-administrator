import * as RadixTooltip from '@radix-ui/react-tooltip';
import cn from 'classnames';
import { cloneElement, isValidElement, type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';

export type TooltipPlacement = 'bottom' | 'right';

type Props = {
    content: string | ReactNode;
    placement?: TooltipPlacement;
    children: ReactNode;
    className?: string;
    triggerClassName?: string;
    contentClassName?: string;
    disabled?: boolean;
    suppress?: boolean;
};

function Tooltip({
    content,
    placement = 'bottom',
    children,
    className,
    triggerClassName,
    contentClassName,
    disabled = false,
    suppress = false,
}: Readonly<Props>) {
    const [open, setOpen] = useState(false);
    const wrapperRef = useRef<HTMLSpanElement>(null);
    const scrolling = useRef(false);
    const stopWatchingScroll = useRef<() => void>(undefined);
    // Radix closes on any scroll, including the one that brings a focused trigger into view, so a keyboard user would
    // never see the tooltip of an off-screen control. Watched from focus, which runs before Radix opens and adds its own listener.
    const watchScroll = () => {
        if (stopWatchingScroll.current) return;
        const onScroll = () => {
            scrolling.current = true;
            setTimeout(() => {
                scrolling.current = false;
            });
        };
        window.addEventListener('scroll', onScroll, { capture: true });
        stopWatchingScroll.current = () => {
            window.removeEventListener('scroll', onScroll, { capture: true });
            scrolling.current = false;
            stopWatchingScroll.current = undefined;
        };
    };
    useEffect(() => () => stopWatchingScroll.current?.(), []);
    const onOpenChange = (next: boolean) => {
        if (!next && scrolling.current && wrapperRef.current?.contains(document.activeElement)) {
            scrolling.current = false;
            return;
        }
        setOpen(next && !suppress);
    };
    // Radix reports no close while the controlled value is already false, so a stored open would outlive suppression.
    if (suppress && open) {
        setOpen(false);
    }
    if (disabled) {
        return (
            <span className={cn('relative inline-block pointer-events-none', className)}>
                <span className={cn(triggerClassName)}>{children}</span>
            </span>
        );
    }
    const triggerChild = isValidElement(children) ? (
        cloneElement(children as ReactElement<{ className?: string }>, {
            className: cn((children.props as { className?: string }).className, triggerClassName),
        })
    ) : (
        <span className={cn(triggerClassName)}>{children}</span>
    );

    return (
        <RadixTooltip.Provider delayDuration={400}>
            <RadixTooltip.Root open={open} onOpenChange={onOpenChange}>
                <span ref={wrapperRef} className={cn('relative inline-block', className)}>
                    <RadixTooltip.Trigger asChild onFocus={watchScroll} onBlur={() => stopWatchingScroll.current?.()}>
                        {triggerChild}
                    </RadixTooltip.Trigger>
                    <RadixTooltip.Portal>
                        <RadixTooltip.Content
                            side={placement}
                            sideOffset={8}
                            onEscapeKeyDown={() => setOpen(false)}
                            className={cn(
                                'z-[100] py-1 px-2 bg-surface-inverse text-xs font-medium text-content-inverse rounded-md shadow-2xs max-w-xs break-words',
                                contentClassName,
                            )}
                        >
                            {content}
                            <RadixTooltip.Arrow className="fill-surface-inverse" />
                        </RadixTooltip.Content>
                    </RadixTooltip.Portal>
                </span>
            </RadixTooltip.Root>
        </RadixTooltip.Provider>
    );
}

export default Tooltip;
