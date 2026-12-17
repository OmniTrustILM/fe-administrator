import { useState } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { type ObjectEventHistoryDto, Resource } from 'types/openapi';
import { createMockStore } from 'utils/test-helpers';
import ObjectEventHistoryWidget from './index';

type Props = Readonly<{
    entries: ObjectEventHistoryDto[];
}>;

export default function ObjectEventHistoryWidgetWithStore({ entries }: Props) {
    const [store] = useState(() =>
        createMockStore({
            eventHistory: {
                isFetchingEventHistory: false,
                isFetchingObjectEventHistory: false,
                conditionFilterFieldsByResource: {},
                objectEventHistory: { items: entries, itemsPerPage: 10, pageNumber: 1, totalPages: 1, totalItems: entries.length },
            },
        }),
    );

    return (
        <Provider store={store}>
            <MemoryRouter>
                <ObjectEventHistoryWidget resource={Resource.Certificates} uuid="obj-uuid" />
            </MemoryRouter>
        </Provider>
    );
}
