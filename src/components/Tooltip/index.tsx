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
    // Radix closes on any scroll, including the one that brings a focused trigger into view, so a keyboard user would
    // never see the tooltip of an off-screen control. Registered on mount so it runs before Radix's own listener.
    useEffect(() => {
        const onScroll = () => {
            scrolling.current = true;
            setTimeout(() => {
                scrolling.current = false;
            });
        };
        window.addEventListener('scroll', onScroll, { capture: true });
        return () => window.removeEventListener('scroll', onScroll, { capture: true });
    }, []);
    const onOpenChange = (next: boolean) => {
        if (!next && scrolling.current && wrapperRef.current?.contains(document.activeElement)) return;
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
                    <RadixTooltip.Trigger asChild>{triggerChild}</RadixTooltip.Trigger>
                    <RadixTooltip.Portal>
                        <RadixTooltip.Content
                            side={placement}
                            sideOffset={8}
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
