import cn from 'classnames';
import { Children, isValidElement, type ReactNode } from 'react';
import Tooltip from 'components/Tooltip';
import type { Availability } from 'utils/availability';

export type ButtonVariant = 'solid' | 'outline' | 'transparent';

export type ButtonColor = 'primary' | 'danger' | 'secondary' | 'warning' | 'lightGray';
export type Props = {
    variant?: ButtonVariant;
    color?: ButtonColor;
    onClick?: (event: React.MouseEvent) => void;
    id?: string;
    children?: React.ReactNode;
    disabled?: boolean;
    className?: string;
    title?: string;
    disabledTooltip?: string;
    requires?: Availability;
    type?: 'submit' | 'reset' | 'button';
    'data-testid'?: string;
    'aria-label'?: string;
    'aria-expanded'?: boolean;
    'aria-controls'?: string;
};

const baseButton =
    'inline-flex items-center gap-x-2 text-sm font-medium rounded-lg disabled:pointer-events-none focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 border';

const buttonClasses = {
    solid: 'py-2.5 px-3.5',
    outline: 'py-2.5 px-3.5',
    transparent: 'p-2 border-transparent text-content',
};

const colorClasses = {
    solid: {
        primary: 'bg-brand-solid text-content-on-brand hover:bg-brand-solid-hover focus:bg-brand-solid-hover border-brand',
        danger: 'bg-danger-fill text-content-on-brand hover:bg-danger-fill-hover focus:bg-danger-fill-hover',
        secondary: 'bg-surface-inverse text-content-inverse hover:opacity-90 focus:opacity-90',
        warning: 'bg-warning-fill text-content-on-brand hover:bg-warning-fill-hover focus:bg-warning-fill-hover',
        lightGray: 'bg-surface-sunken text-content hover:bg-surface-hover focus:bg-surface-hover',
    },
    outline: {
        primary: 'border-brand text-brand hover:border-brand-hover hover:text-brand-hover focus:border-brand-hover focus:text-brand-hover',
        danger: 'border-danger text-danger hover:bg-danger-surface focus:bg-danger-surface',
        secondary: 'border-outline text-content hover:bg-surface-hover focus:bg-surface-hover',
        warning: 'border-warning text-warning hover:bg-warning-surface focus:bg-warning-surface',
        lightGray: 'border-transparent bg-surface-sunken text-content hover:bg-surface-hover focus:bg-surface-hover',
    },
    transparent: {
        primary: 'hover:bg-surface-hover',
        danger: 'text-danger hover:bg-danger-surface focus:bg-danger-surface',
        secondary: 'hover:bg-surface-hover focus:bg-surface-hover',
        warning: 'text-warning hover:bg-warning-surface focus:bg-warning-surface',
        lightGray: 'bg-surface-sunken text-content hover:bg-surface-hover focus:bg-surface-hover',
    },
};

// Text nested in elements still names the button; a component rendering text without children reads as an icon.
function hasText(node: ReactNode): boolean {
    return Children.toArray(node).some((child) => {
        if (typeof child === 'string') return child.trim() !== '';
        if (typeof child === 'number') return true;
        return isValidElement<{ children?: ReactNode }>(child) && hasText(child.props.children);
    });
}

function Button({
    children,
    onClick,
    className,
    id,
    variant = 'solid',
    disabled = false,
    color = 'primary',
    title,
    disabledTooltip,
    requires,
    type = 'button',
    'data-testid': dataTestId,
    'aria-label': ariaLabel,
    'aria-expanded': ariaExpanded,
    'aria-controls': ariaControls,
}: Readonly<Props>) {
    if (requires?.hidden) return null;

    const denied = !!requires && !requires.available;
    const isDisabled = disabled || denied;
    const disabledReason = (denied ? requires?.reason : undefined) ?? (disabled ? disabledTooltip : undefined);
    // A requirement still loading must not dim the button, or a permitted action flashes disabled before it settles.
    const settling = !!requires?.loading && !disabled;

    // A stated reason has to be reachable by keyboard, so such a button stays focusable and refuses activation itself.
    const reasoned = isDisabled && !!disabledReason;
    const stateClasses = reasoned
        ? colorClasses[variant][color]
              .split(' ')
              .filter((name) => !name.startsWith('hover:') && !name.startsWith('focus:'))
              .concat('opacity-35 cursor-not-allowed')
        : colorClasses[variant][color];

    // A tooltip describes a control without naming it, and a stated reason replaces the title, so an icon-only button
    // is named after its title.
    const accessibleName = ariaLabel ?? (hasText(children) ? undefined : title);

    const buttonElement = (
        <button
            type={type}
            id={id}
            className={cn(baseButton, !settling && 'disabled:opacity-35', buttonClasses[variant], stateClasses, className)}
            onClick={
                reasoned
                    ? (event: React.MouseEvent) => {
                          event.preventDefault();
                          event.stopPropagation();
                      }
                    : onClick
            }
            disabled={isDisabled && !reasoned}
            aria-disabled={reasoned || undefined}
            aria-busy={settling || undefined}
            data-testid={dataTestId}
            aria-label={accessibleName}
            aria-expanded={ariaExpanded}
            aria-controls={ariaControls}
        >
            {children}
        </button>
    );

    const tooltipContent = reasoned ? disabledReason : title;
    if (!tooltipContent) return buttonElement;

    // A natively disabled button swallows the hover and leaves the focus order, so the Radix trigger merged onto it
    // never fires. A wrapper is the trigger instead -- `disabled:pointer-events-none` lets the hover reach it.
    if (isDisabled && !reasoned) {
        return (
            <Tooltip content={tooltipContent}>
                <span className="inline-flex">{buttonElement}</span>
            </Tooltip>
        );
    }
    return <Tooltip content={tooltipContent}>{buttonElement}</Tooltip>;
}

export default Button;
