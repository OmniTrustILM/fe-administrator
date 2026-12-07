import type { WidgetButtonProps } from 'components/WidgetButtons';
import type { Availability } from 'utils/availability';

type Params = {
    checkedCount: number;
    createRequires: Availability;
    onCreate: () => void;
    onDelete: () => void;
    onEnable: () => void;
    onDisable: () => void;
};

export const profileListButtons = ({
    checkedCount,
    createRequires,
    onCreate,
    onDelete,
    onEnable,
    onDisable,
}: Params): WidgetButtonProps[] => [
    { icon: 'plus', disabled: false, tooltip: 'Create', requires: createRequires, onClick: onCreate },
    { icon: 'trash', disabled: checkedCount === 0, tooltip: 'Delete', onClick: onDelete },
    { icon: 'check', disabled: checkedCount === 0, tooltip: 'Enable', onClick: onEnable },
    { icon: 'times', disabled: checkedCount === 0, tooltip: 'Disable', onClick: onDisable },
];
