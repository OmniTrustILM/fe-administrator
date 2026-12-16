import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AttributeDescriptorModel } from 'types/attributes';
import type { SearchRequestModel } from 'types/certificate';
import type { ConnectorResponseModel } from 'types/connectors';
import type {
    DiscoveryCertificateListModel,
    DiscoveryItemListModel,
    DiscoveryMessageListModel,
    DiscoveryRequestModel,
    DiscoveryResponseDetailModel,
    DiscoveryResponseModel,
} from 'types/discoveries';
import type { GetDiscoveryCertificatesRequest, GetDiscoveryItemsRequest, GetDiscoveryRunMessagesRequest, Resource } from '../types/openapi';
import { resetSliceState } from 'ducks/reducerUtils';
import type { AppState } from 'ducks';

/** What a schema load records when the relay failed without saying why. */
const DESCRIPTOR_LOAD_FAILED = 'The Discovery Provider did not answer for this schema.';

// A scheduled discovery always carries its cron, which Core requires; a one-off run takes none.
export type CreateDiscoveryPayload =
    | { scheduled: false; request: DiscoveryRequestModel }
    | { scheduled: true; jobName?: string; cronExpression: string; oneTime?: boolean; request: DiscoveryRequestModel };

export type State = {
    discovery?: DiscoveryResponseDetailModel;
    discoveries: DiscoveryResponseModel[];

    discoveryProviders?: ConnectorResponseModel[];
    discoveryProviderAttributeDescriptors?: AttributeDescriptorModel[];
    // Keyed by resource wire code: what a v2 connector advertises for one resource type at a time.
    discoveryProviderResourceAttributeDescriptors: { [resource: string]: AttributeDescriptorModel[] };
    // Resource wire codes a v2 connector can discover; the relay synthesizes ["certificates"] for a v1 connector.
    discoveryResources?: Resource[];
    // The connector whose attribute definitions were last asked for. An answer for any other connector arrived after the
    // user moved on and is dropped, so a slow relay can never render one provider's schema under another.
    descriptorsConnectorUuid?: string;

    discoveryCertificates?: DiscoveryCertificateListModel;
    discoveryItems?: DiscoveryItemListModel;
    discoveryMessages?: DiscoveryMessageListModel;

    isFetchingDiscoveryProviders: boolean;
    isFetchingDiscoveryProviderAttributeDescriptors: boolean;
    // Several resources may be in flight at once, so this holds the codes rather than one flag.
    fetchingResourceAttributeDescriptors: string[];
    // Why a schema load ended, keyed by resource code, and for the run-level relay. An absent entry means the load
    // succeeded or was never asked for: a cleared in-flight flag alone cannot tell those from a failure.
    resourceAttributeDescriptorErrors: Record<string, string | undefined>;
    interfaceAttributeDescriptorError?: string;
    isFetchingDiscoveryResources: boolean;
    isFetchingDiscoveryCertificates: boolean;
    isFetchingDiscoveryItems: boolean;
    isFetchingDiscoveryMessages: boolean;

    isFetchingDetail: boolean;
    // An automatic re-read of a live run. It has its own flag so that it never shows the page busy.
    isPollingDetail: boolean;
    isCreating: boolean;
    createDiscoverySucceeded: boolean;
    isDeleting: boolean;
    isBulkDeleting: boolean;
    isStopping: boolean;
    isResuming: boolean;
    isCancelling: boolean;
};

/**
 * A detail as the list would carry it. The detail has no item total of its own; Core lists the items received for a v2
 * run and the certificates for a v1 run, which reports no items received.
 */
function toListEntry(discovery: DiscoveryResponseDetailModel): DiscoveryResponseModel {
    return { ...discovery, totalItemsDiscovered: discovery.itemsDiscovered ?? discovery.totalCertificatesDiscovered ?? 0 };
}

export const initialState: State = {
    discoveries: [],
    discoveryProviderResourceAttributeDescriptors: {},
    resourceAttributeDescriptorErrors: {},

    isFetchingDiscoveryProviders: false,
    isFetchingDiscoveryProviderAttributeDescriptors: false,
    fetchingResourceAttributeDescriptors: [],
    isFetchingDiscoveryResources: false,
    isFetchingDiscoveryCertificates: false,
    isFetchingDiscoveryItems: false,
    isFetchingDiscoveryMessages: false,

    isFetchingDetail: false,
    isPollingDetail: false,
    isCreating: false,
    createDiscoverySucceeded: false,
    isDeleting: false,
    isBulkDeleting: false,
    isStopping: false,
    isResuming: false,
    isCancelling: false,
};

export const slice = createSlice({
    name: 'discoveries',

    initialState,

    reducers: {
        resetState: (state, action: PayloadAction<void>) => {
            resetSliceState(state, initialState);
        },

        clearDiscoveryProviderAttributeDescriptors: (state, action: PayloadAction<void>) => {
            state.discoveryProviderAttributeDescriptors = [];
        },

        listDiscoveryProviders: (state, action: PayloadAction<void>) => {
            state.discoveryProviders = undefined;
            state.isFetchingDiscoveryProviders = true;
        },

        listDiscoveryProvidersSuccess: (state, action: PayloadAction<{ connectors: ConnectorResponseModel[] }>) => {
            state.discoveryProviders = action.payload.connectors;
            state.isFetchingDiscoveryProviders = false;
        },

        listDiscoveryProvidersFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingDiscoveryProviders = false;
        },

        // v1: kind-scoped definitions from the connector's function-group endpoint.
        getDiscoveryProviderAttributesDescriptors: (state, action: PayloadAction<{ uuid: string; kind: string }>) => {
            state.descriptorsConnectorUuid = action.payload.uuid;
            state.discoveryProviderAttributeDescriptors = [];
            state.isFetchingDiscoveryProviderAttributeDescriptors = true;
        },

        // v2: run-level definitions relayed from the connector's DISCOVERY interface; lands in the same success action.
        getDiscoveryInterfaceAttributesDescriptors: (state, action: PayloadAction<{ connectorUuid: string }>) => {
            state.descriptorsConnectorUuid = action.payload.connectorUuid;
            state.discoveryProviderAttributeDescriptors = [];
            state.interfaceAttributeDescriptorError = undefined;
            state.isFetchingDiscoveryProviderAttributeDescriptors = true;
        },

        getDiscoveryProviderAttributesDescriptorsSuccess: (
            state,
            action: PayloadAction<{ connectorUuid: string; attributeDescriptor: AttributeDescriptorModel[] }>,
        ) => {
            if (action.payload.connectorUuid !== state.descriptorsConnectorUuid) return;
            state.discoveryProviderAttributeDescriptors = action.payload.attributeDescriptor;
            state.interfaceAttributeDescriptorError = undefined;
            state.isFetchingDiscoveryProviderAttributeDescriptors = false;
        },

        getDiscoveryProviderAttributeDescriptorsFailure: (
            state,
            action: PayloadAction<{ connectorUuid: string; error: string | undefined }>,
        ) => {
            if (action.payload.connectorUuid !== state.descriptorsConnectorUuid) return;
            state.interfaceAttributeDescriptorError = action.payload.error ?? DESCRIPTOR_LOAD_FAILED;
            state.isFetchingDiscoveryProviderAttributeDescriptors = false;
        },

        getDiscoveryResourceAttributesDescriptors: (state, action: PayloadAction<{ connectorUuid: string; resource: Resource }>) => {
            state.descriptorsConnectorUuid = action.payload.connectorUuid;
            delete state.discoveryProviderResourceAttributeDescriptors[action.payload.resource];
            delete state.resourceAttributeDescriptorErrors[action.payload.resource];
            if (!state.fetchingResourceAttributeDescriptors.includes(action.payload.resource)) {
                state.fetchingResourceAttributeDescriptors.push(action.payload.resource);
            }
        },

        getDiscoveryResourceAttributesDescriptorsSuccess: (
            state,
            action: PayloadAction<{ connectorUuid: string; resource: Resource; attributeDescriptor: AttributeDescriptorModel[] }>,
        ) => {
            if (action.payload.connectorUuid !== state.descriptorsConnectorUuid) return;
            state.discoveryProviderResourceAttributeDescriptors[action.payload.resource] = action.payload.attributeDescriptor;
            delete state.resourceAttributeDescriptorErrors[action.payload.resource];
            state.fetchingResourceAttributeDescriptors = state.fetchingResourceAttributeDescriptors.filter(
                (resource) => resource !== action.payload.resource,
            );
        },

        getDiscoveryResourceAttributesDescriptorsFailure: (
            state,
            action: PayloadAction<{ connectorUuid: string; resource: Resource; error: string | undefined }>,
        ) => {
            if (action.payload.connectorUuid !== state.descriptorsConnectorUuid) return;
            state.resourceAttributeDescriptorErrors[action.payload.resource] = action.payload.error ?? DESCRIPTOR_LOAD_FAILED;
            state.fetchingResourceAttributeDescriptors = state.fetchingResourceAttributeDescriptors.filter(
                (resource) => resource !== action.payload.resource,
            );
        },

        // Without a resource, drops every per-resource set: the provider changed under them.
        clearDiscoveryResourceAttributeDescriptors: (state, action: PayloadAction<{ resource?: Resource }>) => {
            if (action.payload.resource) {
                delete state.discoveryProviderResourceAttributeDescriptors[action.payload.resource];
                delete state.resourceAttributeDescriptorErrors[action.payload.resource];
            } else {
                state.discoveryProviderResourceAttributeDescriptors = {};
                state.resourceAttributeDescriptorErrors = {};
                state.fetchingResourceAttributeDescriptors = [];
            }
        },

        listDiscoveryResources: (state, action: PayloadAction<{ connectorUuid: string }>) => {
            state.discoveryResources = undefined;
            state.isFetchingDiscoveryResources = true;
        },

        listDiscoveryResourcesSuccess: (state, action: PayloadAction<{ resources: Resource[] }>) => {
            state.discoveryResources = action.payload.resources;
            state.isFetchingDiscoveryResources = false;
        },

        listDiscoveryResourcesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingDiscoveryResources = false;
        },

        clearDiscoveryResources: (state, action: PayloadAction<void>) => {
            state.discoveryResources = undefined;
        },

        getDiscoveryCertificates: (state, action: PayloadAction<GetDiscoveryCertificatesRequest>) => {
            state.discoveryCertificates = undefined;
            state.isFetchingDiscoveryCertificates = true;
        },

        getDiscoveryCertificatesSuccess: (state, action: PayloadAction<DiscoveryCertificateListModel>) => {
            state.discoveryCertificates = action.payload;
            state.isFetchingDiscoveryCertificates = false;
        },

        getDiscoveryCertificatesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingDiscoveryCertificates = false;
        },

        getDiscoveryItems: (state, action: PayloadAction<GetDiscoveryItemsRequest>) => {
            state.discoveryItems = undefined;
            state.isFetchingDiscoveryItems = true;
        },

        getDiscoveryItemsSuccess: (state, action: PayloadAction<DiscoveryItemListModel>) => {
            state.discoveryItems = action.payload;
            state.isFetchingDiscoveryItems = false;
        },

        getDiscoveryItemsFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingDiscoveryItems = false;
        },

        getDiscoveryMessages: (state, action: PayloadAction<GetDiscoveryRunMessagesRequest>) => {
            state.discoveryMessages = undefined;
            state.isFetchingDiscoveryMessages = true;
        },

        getDiscoveryMessagesSuccess: (state, action: PayloadAction<DiscoveryMessageListModel>) => {
            state.discoveryMessages = action.payload;
            state.isFetchingDiscoveryMessages = false;
        },

        getDiscoveryMessagesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingDiscoveryMessages = false;
        },

        listDiscoveries: (state, action: PayloadAction<SearchRequestModel>) => {
            state.discoveries = [];
        },

        listDiscoveriesSuccess: (state, action: PayloadAction<DiscoveryResponseModel[]>) => {
            state.discoveries = action.payload;
        },

        // keepCurrent: a refresh of the run already on screen, which stays up while the re-read is in flight.
        // poll: the same, sent by the page itself while the run is live, which leaves the page's busy state alone.
        getDiscoveryDetail: (state, action: PayloadAction<{ uuid: string; keepCurrent?: boolean; poll?: boolean }>) => {
            if (action.payload.poll) {
                state.isPollingDetail = true;
                return;
            }
            if (!action.payload.keepCurrent) state.discovery = undefined;
            state.isFetchingDetail = true;
        },

        // Both flags clear on either answer: a newer read replaces the one in flight, whichever kind each of them is.
        getDiscoveryDetailSuccess: (state, action: PayloadAction<{ discovery: DiscoveryResponseDetailModel }>) => {
            state.isFetchingDetail = false;
            state.isPollingDetail = false;

            state.discovery = action.payload.discovery;

            const listEntry = toListEntry(action.payload.discovery);
            const discoveryIndex = state.discoveries.findIndex((discovery) => discovery.uuid === listEntry.uuid);

            if (discoveryIndex >= 0) {
                state.discoveries[discoveryIndex] = listEntry;
            } else {
                state.discoveries.push(listEntry);
            }
        },

        getDiscoveryDetailFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingDetail = false;
            state.isPollingDetail = false;
        },

        createDiscovery: (state, action: PayloadAction<CreateDiscoveryPayload>) => {
            state.isCreating = true;
            state.createDiscoverySucceeded = false;
        },

        createDiscoverySuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isCreating = false;
            state.createDiscoverySucceeded = true;
        },

        createDiscoveryFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isCreating = false;
            state.createDiscoverySucceeded = false;
        },

        deleteDiscovery: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isDeleting = true;
        },

        deleteDiscoverySuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isDeleting = false;

            const index = state.discoveries.findIndex((a) => a.uuid === action.payload.uuid);

            if (index !== -1) state.discoveries.splice(index, 1);

            if (state.discovery?.uuid === action.payload.uuid) state.discovery = undefined;
        },

        deleteDiscoveryFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isDeleting = false;
        },

        bulkDeleteDiscovery: (state, action: PayloadAction<{ uuids: string[] }>) => {
            state.isBulkDeleting = true;
        },

        bulkDeleteDiscoverySuccess: (state, action: PayloadAction<{ uuids: string[] }>) => {
            state.isBulkDeleting = false;

            action.payload.uuids.forEach((uuid) => {
                const index = state.discoveries.findIndex((discovery) => discovery.uuid === uuid);
                if (index !== -1) state.discoveries.splice(index, 1);
            });

            if (state.discovery && action.payload.uuids.includes(state.discovery.uuid)) state.discovery = undefined;
        },

        bulkDeleteDiscoveryFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isBulkDeleting = false;
        },

        // Flags only: the 204 carries no state, so lifecycleEpic in discoveries-epics.ts re-reads the detail.
        stopDiscovery: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isStopping = true;
        },

        stopDiscoverySuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isStopping = false;
        },

        stopDiscoveryFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isStopping = false;
        },

        resumeDiscovery: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isResuming = true;
        },

        resumeDiscoverySuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isResuming = false;
        },

        resumeDiscoveryFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isResuming = false;
        },

        cancelDiscovery: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isCancelling = true;
        },

        cancelDiscoverySuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isCancelling = false;
        },

        cancelDiscoveryFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isCancelling = false;
        },
    },
});

const state = (reduxStore: AppState): State => reduxStore?.[slice.name];

const discoveryProviders = createSelector(state, (state) => state.discoveryProviders);
const discoveryProviderAttributeDescriptors = createSelector(state, (state) => state.discoveryProviderAttributeDescriptors);
const discoveryProviderResourceAttributeDescriptors = createSelector(state, (state) => state.discoveryProviderResourceAttributeDescriptors);
const discoveryResources = createSelector(state, (state) => state.discoveryResources);

const discoveryCertificates = createSelector(state, (state) => state.discoveryCertificates);
const discoveryItems = createSelector(state, (state) => state.discoveryItems);
const discoveryMessages = createSelector(state, (state) => state.discoveryMessages);

const discovery = createSelector(state, (state) => state.discovery);
const discoveries = createSelector(state, (state) => state.discoveries);

const isFetchingDiscoveryProviders = createSelector(state, (state) => state.isFetchingDiscoveryProviders);
const isFetchingDiscoveryProviderAttributeDescriptors = createSelector(
    state,
    (state) => state.isFetchingDiscoveryProviderAttributeDescriptors,
);
const fetchingResourceAttributeDescriptors = createSelector(state, (state) => state.fetchingResourceAttributeDescriptors);
const resourceAttributeDescriptorErrors = createSelector(state, (state) => state.resourceAttributeDescriptorErrors);
const interfaceAttributeDescriptorError = createSelector(state, (state) => state.interfaceAttributeDescriptorError);
const isFetchingDiscoveryResources = createSelector(state, (state) => state.isFetchingDiscoveryResources);
const isFetchingDiscoveryCertificates = createSelector(state, (state) => state.isFetchingDiscoveryCertificates);
const isFetchingDiscoveryItems = createSelector(state, (state) => state.isFetchingDiscoveryItems);
const isFetchingDiscoveryMessages = createSelector(state, (state) => state.isFetchingDiscoveryMessages);

const isFetchingDetail = createSelector(state, (state) => state.isFetchingDetail);
const isPollingDetail = createSelector(state, (state) => state.isPollingDetail);
const isCreating = createSelector(state, (state) => state.isCreating);
const createDiscoverySucceeded = createSelector(state, (state) => state.createDiscoverySucceeded);
const isDeleting = createSelector(state, (state) => state.isDeleting);
const isBulkDeleting = createSelector(state, (state) => state.isBulkDeleting);
const isStopping = createSelector(state, (state) => state.isStopping);
const isResuming = createSelector(state, (state) => state.isResuming);
const isCancelling = createSelector(state, (state) => state.isCancelling);

export const selectors = {
    state,

    discoveryProviders,
    discoveryProviderAttributeDescriptors,
    discoveryProviderResourceAttributeDescriptors,
    discoveryResources,

    discoveryCertificates,
    discoveryItems,
    discoveryMessages,

    discovery,
    discoveries,

    isFetchingDiscoveryProviders,
    isFetchingDiscoveryProviderAttributeDescriptors,
    fetchingResourceAttributeDescriptors,
    resourceAttributeDescriptorErrors,
    interfaceAttributeDescriptorError,
    isFetchingDiscoveryResources,
    isFetchingDiscoveryCertificates,
    isFetchingDiscoveryItems,
    isFetchingDiscoveryMessages,

    isFetchingDetail,
    isPollingDetail,
    isCreating,
    createDiscoverySucceeded,
    isDeleting,
    isBulkDeleting,
    isStopping,
    isResuming,
    isCancelling,
};

export const actions = slice.actions;

export default slice.reducer;
