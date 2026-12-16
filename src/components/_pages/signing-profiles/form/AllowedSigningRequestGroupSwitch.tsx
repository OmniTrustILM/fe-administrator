import type { ReactElement } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import Switch from 'components/Switch';
import type { ContentSigningFormValues } from './ContentSigningWorkflowFields';
import { withGroupPermission } from './signingRequestAttributePermissions';

interface Props {
    groupCode: string;
    /** Readable title of the group. Screen readers name the switch by it. */
    title: string;
    /** Names of the signing request attributes in the group. */
    memberNames: string[];
}

/** Allows a whole signing request attribute group, replacing the names of its members allowed one by one. */
export default function AllowedSigningRequestGroupSwitch({ groupCode, title, memberNames }: Readonly<Props>): ReactElement {
    const { control } = useFormContext<ContentSigningFormValues>();
    const { field } = useController({ control, name: 'allowedSigningRequestAttributes' });
    return (
        <Switch
            id={`allowedSigningRequestAttribute-${groupCode}`}
            checked={field.value.includes(groupCode)}
            onChange={(allowed) => field.onChange(withGroupPermission(field.value, groupCode, memberNames, allowed))}
            secondaryLabel="Request may set"
            ariaLabel={`Request may set ${title}`}
        />
    );
}
