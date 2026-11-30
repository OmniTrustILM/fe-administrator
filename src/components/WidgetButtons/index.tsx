import cn from 'classnames';
import type React from 'react';
import Button from 'components/Button';
import type { IconName } from 'types/icons';
import type { Availability } from 'utils/availability';
import { iconRegistry } from 'utils/icons';

type WidgetButtonBase = {
    icon: IconName;
    id?: string;
    tooltip?: string;
    disabledTooltip?: string;
    /** The accessible name, defaulting to the tooltip. These buttons carry an icon and no text, and a tooltip only describes a control. */
    'aria-label'?: string;
    disabled: boolean;
    onClick: (event: React.MouseEvent) => void;
    className?: string;
};

/** A `custom` entry renders as given, so it cannot carry a requirement it would silently drop. */
export type WidgetButtonProps = WidgetButtonBase &
    ({ custom?: undefined; requires?: Availability } | { custom: React.ReactNode; requires?: never });

type Props = {
    buttons: WidgetButtonProps[];
    justify?: 'start' | 'end' | 'center';
    className?: string;
};

function WidgetButtons({ buttons, justify = 'center', className }: Readonly<Props>) {
    return (
        <div
            className={cn(
                'flex ml-2 items-center gap-1',
                {
                    'justify-start': justify === 'start',
                    'justify-center': justify === 'center',
                    'justify-end': justify === 'end',
                },
                className,
            )}
        >
            {buttons.map((button, index) => {
                const key = button.id || `${button.icon}-${index}`;
                const Icon = iconRegistry[button.icon];

                return button.custom ? (
                    <span key={key}>{button.custom}</span>
                ) : (
                    <Button
                        key={key}
                        variant="transparent"
                        className={button.className}
                        data-testid={`${button.id ?? button.icon}-button`}
                        title={button.tooltip}
                        disabledTooltip={button.disabledTooltip}
                        aria-label={button['aria-label'] ?? button.tooltip}
                        onClick={button.onClick}
                        disabled={button.disabled}
                        requires={button.requires}
                    >
                        {Icon && <Icon size={16} />}
                    </Button>
                );
            })}
        </div>
    );
}

export default WidgetButtons;
