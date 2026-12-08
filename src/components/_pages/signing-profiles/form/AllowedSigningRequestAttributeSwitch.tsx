import type { ReactElement } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import Switch from 'components/Switch';
import type { ContentSigningFormValues } from './ContentSigningWorkflowFields';
import { withPermission } from './signingRequestAttributePermissions';

interface Props {
    name: string;
    /** Label of the attribute. Screen readers name the switch by it. */
    label: string;
    /** Connector group the attribute belongs to, if any. */
    enclosingGroup?: string;
}

/** Allows one signing request attribute by its name. While its enclosing group is allowed, the switch shows on and is locked. */
export default function AllowedSigningRequestAttributeSwitch({ name, label, enclosingGroup }: Readonly<Props>): ReactElement {
    const { control } = useFormContext<ContentSigningFormValues>();
    const { field } = useController({ control, name: 'allowedSigningRequestAttributes' });
    const isAllowedByGroup = enclosingGroup !== undefined && field.value.includes(enclosingGroup);
    return (
        <Switch
            id={`allowedSigningRequestAttribute-${name}`}
            checked={isAllowedByGroup || field.value.includes(name)}
            disabled={isAllowedByGroup}
            onChange={(allowed) => field.onChange(withPermission(field.value, name, allowed))}
            secondaryLabel="Request may set"
            ariaLabel={`Request may set ${label}`}
        />
    );
}
