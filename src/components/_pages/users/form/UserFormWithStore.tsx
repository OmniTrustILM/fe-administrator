import { useEffect, useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { actions as customAttributesActions } from 'ducks/customAttributes';
import { actions as usersActions } from 'ducks/users';
import { testInitialState } from 'ducks/test-reducers';
import type { CustomAttributeModel } from 'types/attributes';
import type { RoleResponseModel, UserDetailModel } from 'types/auth';
import type { CertificateGroupResponseModel } from 'types/certificateGroups';
import { useRecordingStore } from 'utils/test-helpers';
import UserForm from './index';

export type UserFormWithStoreProps = Readonly<{
    roles: RoleResponseModel[];
    user?: UserDetailModel;
    groups?: CertificateGroupResponseModel[];
    customAttributes?: CustomAttributeModel[];
    withCreateFailure?: boolean;
}>;

const NO_GROUPS: CertificateGroupResponseModel[] = [];

export function UserFormWithStore({
    roles,
    user,
    groups = NO_GROUPS,
    customAttributes = [],
    withCreateFailure = false,
}: UserFormWithStoreProps) {
    const state = useMemo(
        () => ({
            roles: { ...testInitialState.roles, roles, isFetchingList: false },
            users: { ...testInitialState.users, user },
            certificates: { ...testInitialState.certificates, certificates: [] },
            certificateGroups: { ...testInitialState.certificateGroups, certificateGroups: groups },
        }),
        [roles, user, groups],
    );
    const { store, dispatched } = useRecordingStore(state, 'users/');

    useEffect(() => {
        store.dispatch(customAttributesActions.listResourceCustomAttributesSuccess(customAttributes));
    }, [store, customAttributes]);

    return (
        <Provider store={store}>
            <MemoryRouter>
                <UserForm userId={user?.uuid} />
            </MemoryRouter>
            <output data-testid="user-actions">{JSON.stringify(dispatched)}</output>
            {withCreateFailure && (
                <button type="button" onClick={() => store.dispatch(usersActions.createFailure({ error: 'boom' }))}>
                    Fail create
                </button>
            )}
        </Provider>
    );
}

export default UserFormWithStore;
