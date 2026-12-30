import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { actions } from 'ducks/certificates';
import { actions as userActions, selectors as userSelectors } from 'ducks/users';

import Select from 'components/Select';
import Button from 'components/Button';
import Container from 'components/Container';
import { Resource } from 'types/openapi';
import { useListingAvailability } from 'utils/useListingAvailability';

type Props = {
    uuids: string[];
    onCancel: () => void;
    onUpdate: () => void;
};

export default function CertificateOwnerDialog({ uuids, onCancel, onUpdate }: Readonly<Props>) {
    const dispatch = useDispatch();

    const users = useSelector(userSelectors.users);
    const usersListing = useListingAvailability()(Resource.Users);
    const mayListUsers = usersListing.available;

    const [ownerUuid, setOwnerUuid] = useState<string>();
    const [userOptions, setUserOptions] = useState<{ label: string; value: string }[]>([]);

    useEffect(() => {
        if (mayListUsers) dispatch(userActions.list());
    }, [dispatch, mayListUsers]);

    useEffect(() => {
        setUserOptions(
            users.map((user) => ({
                value: user.uuid,
                label: `${user.firstName ? user.firstName + ' ' : ''}${user.lastName ? user.lastName + ' ' : ''}(${user.username})`,
            })),
        );
    }, [users]);

    const updateOwner = useCallback(() => {
        if (!ownerUuid || !users) {
            return;
        }
        const user = users.find((u) => u.uuid === ownerUuid);
        if (!user) {
            return;
        }
        dispatch(actions.bulkUpdateOwner({ request: { certificateUuids: uuids, ownerUuid, filters: [] }, user }));
        onUpdate();
    }, [dispatch, onUpdate, ownerUuid, users, uuids]);

    const removeOwner = useCallback(() => {
        dispatch(actions.bulkDeleteOwner({ certificateUuids: uuids }));
        onUpdate();
    }, [dispatch, onUpdate, uuids]);

    return (
        <>
            <div className="mb-4">
                <Select
                    id="certificateOwner"
                    options={userOptions}
                    placeholder={`Select Owner`}
                    value={ownerUuid || ''}
                    onChange={(value) => setOwnerUuid(value as string)}
                    label="Owner"
                    isDisabled={!mayListUsers}
                />
            </div>

            <Container className="flex-row justify-end modal-footer" gap={4}>
                <Button color="secondary" variant="outline" onClick={onCancel} className="mr-auto">
                    Cancel
                </Button>
                <Button color="danger" onClick={removeOwner}>
                    Remove
                </Button>

                <Button color="primary" onClick={updateOwner} disabled={!ownerUuid} requires={usersListing}>
                    Update
                </Button>
            </Container>
        </>
    );
}
