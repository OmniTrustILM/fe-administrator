import {
    ACMEAccountManagementApi,
    ACMEProfileManagementApi,
    ApprovalInventoryApi,
    ApprovalProfileInventoryApi,
    AuditLogApi,
    AuthenticationManagementApi,
    AuthorityManagementApi,
    BrandingApi,
    CommentsApi,
    CBOMManagementApi,
    CMPProfileManagementApi,
    CallbackApi,
    CertificateInventoryApi,
    GroupManagementApi,
    ClientOperationsV2Api,
    ComplianceManagementV2Api,
    ComplianceProfileManagementV2Api,
    Configuration,
    ConnectorAuthenticationApi,
    ConnectorManagementApi,
    ConnectorManagementV2Api,
    CredentialManagementApi,
    CryptographicAssetInventoryApi,
    CryptographicKeyManagementApi,
    CryptographicOperationsControllerApi,
    CustomAttributesApi,
    CustomOIDManagementApi,
    DiscoveryManagementApi,
    ESTProfileManagementApi,
    EntityManagementApi,
    EnumsApi,
    ExternalNotificationManagementApi,
    GlobalMetadataApi,
    InfoApi,
    InspectionApi,
    InternalNotificationApi,
    ListViewApi,
    LocationManagementApi,
    NotificationProfileInventoryApi,
    ProxyManagementApi,
    OAuth2LoginManagementV2Api,
    RAProfileManagementApi,
    ResourceManagementApi,
    RoleManagementApi,
    SCEPProfileManagementApi,
    ScheduledJobsManagementApi,
    SettingsApi,
    StatisticsDashboardApi,
    TokenInstanceManagementApi,
    TokenProfileManagementApi,
    UserManagementApi,
    WorkflowActionsManagementApi,
    WorkflowEventManagementApi,
    WorkflowRulesManagementApi,
    WorkflowTriggersManagementApi,
    SecretManagementApi,
    VaultInstanceManagementApi,
    VaultProfileManagementApi,
    TrustedCertificateManagementV2Api,
    TimeQualityConfigurationManagementApi,
    TSPProfileManagementApi,
    TSPProfileBasicCredentialManagementApi,
    NativeSigningApi,
    SigningProfileManagementApi,
    SigningRecordManagementApi,
} from 'types/openapi';
import {
    ActuatorApi,
    CertificateUtilsAPIApi,
    CertificationRequestUtilsAPIApi,
    Configuration as ConfigurationUtils,
    OIDUtilsAPIApi,
} from 'types/openapi/utils';
import { shouldBypassBrandingCache } from 'utils/branding';

const apiUrl = (globalThis as typeof globalThis & { __ENV__?: Env }).__ENV__?.API_URL || '/api';
const configuration = new Configuration({ basePath: apiUrl });

/** Varies the URL inside the window `shouldBypassBrandingCache` defines, so a just-changed brand is not read back stale. */
const brandingConfiguration = new Configuration({
    basePath: apiUrl,
    middleware: [
        {
            pre: (request) =>
                shouldBypassBrandingCache()
                    ? { ...request, url: `${request.url}${request.url.includes('?') ? '&' : '?'}_=${Date.now()}` }
                    : request,
        },
    ],
});

export interface ApiClients {
    auth: AuthenticationManagementApi;
    users: UserManagementApi;
    roles: RoleManagementApi;
    actions: WorkflowActionsManagementApi;
    rules: WorkflowRulesManagementApi;
    triggers: WorkflowTriggersManagementApi;
    events: WorkflowEventManagementApi;
    auditLogs: AuditLogApi;
    raProfiles: RAProfileManagementApi;
    credentials: CredentialManagementApi;
    connectors: ConnectorManagementApi;
    connectorsV2: ConnectorManagementV2Api;
    connectorAuthentication: ConnectorAuthenticationApi;
    proxies: ProxyManagementApi;
    callback: CallbackApi;
    statisticsDashboard: StatisticsDashboardApi;
    authorities: AuthorityManagementApi;
    cbomManagement: CBOMManagementApi;
    entities: EntityManagementApi;
    resources: ResourceManagementApi;
    locations: LocationManagementApi;
    login: OAuth2LoginManagementV2Api;
    notificationProfiles: NotificationProfileInventoryApi;
    certificates: CertificateInventoryApi;
    inspections: InspectionApi;
    acmeAccounts: ACMEAccountManagementApi;
    acmeProfiles: ACMEProfileManagementApi;
    scepProfiles: SCEPProfileManagementApi;
    cmpProfiles: CMPProfileManagementApi;
    estProfiles: ESTProfileManagementApi;
    certificateGroups: GroupManagementApi;
    clientOperations: ClientOperationsV2Api;
    discoveries: DiscoveryManagementApi;
    complianceProfile: ComplianceProfileManagementV2Api;
    complianceManagement: ComplianceManagementV2Api;
    customAttributes: CustomAttributesApi;
    globalMetadata: GlobalMetadataApi;
    settings: SettingsApi;
    branding: BrandingApi;
    comments: CommentsApi;
    listViews: ListViewApi;
    scheduler: ScheduledJobsManagementApi;
    approvalProfiles: ApprovalProfileInventoryApi;
    approvals: ApprovalInventoryApi;
    internalNotificationApi: InternalNotificationApi;
    externalNotificationManagementApi: ExternalNotificationManagementApi;
    enums: EnumsApi;
    info: InfoApi;
    tokenInstances: TokenInstanceManagementApi;
    tokenProfiles: TokenProfileManagementApi;
    cryptographicAssets: CryptographicAssetInventoryApi;
    cryptographicKeys: CryptographicKeyManagementApi;
    cryptographicOperations: CryptographicOperationsControllerApi;
    trustedCertificates: TrustedCertificateManagementV2Api;
    utilsOid?: OIDUtilsAPIApi;
    utilsActuator?: ActuatorApi;
    utilsCertificate?: CertificateUtilsAPIApi;
    utilsCertificateRequest?: CertificationRequestUtilsAPIApi;
    oids: CustomOIDManagementApi;
    vaults: VaultInstanceManagementApi;
    vaultProfiles: VaultProfileManagementApi;
    secrets: SecretManagementApi;
    timeQualityConfigurations: TimeQualityConfigurationManagementApi;
    tspProfiles: TSPProfileManagementApi;
    tspProfileBasicCredentials: TSPProfileBasicCredentialManagementApi;
    signingProfiles: SigningProfileManagementApi;
    signingRecords: SigningRecordManagementApi;
    nativeSigning: NativeSigningApi;
}

type ApiClientKey = keyof ApiClients;

const factories: Partial<{ [K in ApiClientKey]: () => ApiClients[K] }> = {
    auth: () => new AuthenticationManagementApi(configuration),
    users: () => new UserManagementApi(configuration),
    roles: () => new RoleManagementApi(configuration),
    actions: () => new WorkflowActionsManagementApi(configuration),
    rules: () => new WorkflowRulesManagementApi(configuration),
    triggers: () => new WorkflowTriggersManagementApi(configuration),
    events: () => new WorkflowEventManagementApi(configuration),
    certificates: () => new CertificateInventoryApi(configuration),
    inspections: () => new InspectionApi(configuration),
    auditLogs: () => new AuditLogApi(configuration),
    raProfiles: () => new RAProfileManagementApi(configuration),
    credentials: () => new CredentialManagementApi(configuration),
    authorities: () => new AuthorityManagementApi(configuration),
    cbomManagement: () => new CBOMManagementApi(configuration),
    entities: () => new EntityManagementApi(configuration),
    resources: () => new ResourceManagementApi(configuration),
    locations: () => new LocationManagementApi(configuration),
    login: () => new OAuth2LoginManagementV2Api(configuration),
    notificationProfiles: () => new NotificationProfileInventoryApi(configuration),
    connectors: () => new ConnectorManagementApi(configuration),
    connectorsV2: () => new ConnectorManagementV2Api(configuration),
    connectorAuthentication: () => new ConnectorAuthenticationApi(configuration),
    proxies: () => new ProxyManagementApi(configuration),
    callback: () => new CallbackApi(configuration),
    statisticsDashboard: () => new StatisticsDashboardApi(configuration),
    acmeAccounts: () => new ACMEAccountManagementApi(configuration),
    acmeProfiles: () => new ACMEProfileManagementApi(configuration),
    scepProfiles: () => new SCEPProfileManagementApi(configuration),
    cmpProfiles: () => new CMPProfileManagementApi(configuration),
    estProfiles: () => new ESTProfileManagementApi(configuration),
    certificateGroups: () => new GroupManagementApi(configuration),
    clientOperations: () => new ClientOperationsV2Api(configuration),
    discoveries: () => new DiscoveryManagementApi(configuration),
    complianceProfile: () => new ComplianceProfileManagementV2Api(configuration),
    complianceManagement: () => new ComplianceManagementV2Api(configuration),
    customAttributes: () => new CustomAttributesApi(configuration),
    globalMetadata: () => new GlobalMetadataApi(configuration),
    settings: () => new SettingsApi(configuration),
    branding: () => new BrandingApi(brandingConfiguration),
    comments: () => new CommentsApi(configuration),
    listViews: () => new ListViewApi(configuration),
    scheduler: () => new ScheduledJobsManagementApi(configuration),
    approvalProfiles: () => new ApprovalProfileInventoryApi(configuration),
    approvals: () => new ApprovalInventoryApi(configuration),
    internalNotificationApi: () => new InternalNotificationApi(configuration),
    externalNotificationManagementApi: () => new ExternalNotificationManagementApi(configuration),
    enums: () => new EnumsApi(configuration),
    info: () => new InfoApi(configuration),
    tokenInstances: () => new TokenInstanceManagementApi(configuration),
    tokenProfiles: () => new TokenProfileManagementApi(configuration),
    cryptographicAssets: () => new CryptographicAssetInventoryApi(configuration),
    cryptographicKeys: () => new CryptographicKeyManagementApi(configuration),
    cryptographicOperations: () => new CryptographicOperationsControllerApi(configuration),
    oids: () => new CustomOIDManagementApi(configuration),
    trustedCertificates: () => new TrustedCertificateManagementV2Api(configuration),
    vaults: () => new VaultInstanceManagementApi(configuration),
    vaultProfiles: () => new VaultProfileManagementApi(configuration),
    secrets: () => new SecretManagementApi(configuration),
    timeQualityConfigurations: () => new TimeQualityConfigurationManagementApi(configuration),
    tspProfiles: () => new TSPProfileManagementApi(configuration),
    tspProfileBasicCredentials: () => new TSPProfileBasicCredentialManagementApi(configuration),
    signingProfiles: () => new SigningProfileManagementApi(configuration),
    signingRecords: () => new SigningRecordManagementApi(configuration),
    nativeSigning: () => new NativeSigningApi(configuration),
};

const overrides: Partial<Record<ApiClientKey, unknown>> = Object.create(null);
const cache = new Map<ApiClientKey, unknown>();

const resolve = (key: ApiClientKey): unknown => {
    if (Object.hasOwn(overrides, key)) return overrides[key];
    if (cache.has(key)) return cache.get(key);
    if (Object.hasOwn(factories, key)) {
        const instance = factories[key]!();
        cache.set(key, instance);
        return instance;
    }
    return undefined;
};

export const backendClient: ApiClients = new Proxy({} as ApiClients, {
    get(_target, prop: string | symbol) {
        return resolve(prop as ApiClientKey);
    },
    set(_target, prop: string | symbol, value) {
        const key = prop as ApiClientKey;
        overrides[key] = value;
        return true;
    },
    has(_target, prop: string | symbol) {
        const key = prop as ApiClientKey;
        return Object.hasOwn(overrides, key) || cache.has(key) || Object.hasOwn(factories, key);
    },
    ownKeys() {
        return Array.from(new Set<string>([...Object.keys(factories), ...Object.keys(overrides)]));
    },
    getOwnPropertyDescriptor(_target, prop: string | symbol) {
        const key = prop as ApiClientKey;
        if (!Object.hasOwn(overrides, key) && !Object.hasOwn(factories, key)) return undefined;
        // Whole-object iteration (Object.keys/entries, spread, devtools logging) triggers
        // this trap for every key; only surface already-resolved values so unresolved
        // factory keys stay lazy. Real reads go through the `get` trap.
        const isResolved = Object.hasOwn(overrides, key) || cache.has(key);
        return {
            enumerable: true,
            configurable: true,
            writable: true,
            value: isResolved ? resolve(key) : undefined,
        };
    },
});

export const updateBackendUtilsClients = (url: string | undefined) => {
    if (url && url !== '') {
        const configuration = new ConfigurationUtils({ basePath: url });
        backendClient.utilsCertificate = new CertificateUtilsAPIApi(configuration);
        backendClient.utilsOid = new OIDUtilsAPIApi(configuration);
        backendClient.utilsCertificateRequest = new CertificationRequestUtilsAPIApi(configuration);
        backendClient.utilsActuator = new ActuatorApi(configuration);
    } else {
        backendClient.utilsCertificate = undefined;
        backendClient.utilsOid = undefined;
        backendClient.utilsCertificateRequest = undefined;
        backendClient.utilsActuator = undefined;
    }
};
