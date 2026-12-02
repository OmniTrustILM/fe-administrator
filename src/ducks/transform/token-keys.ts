import { type MetadataAttribute, TokenKeyOnboardingOutcome, type TokenKeyOnboardingResultDto } from 'types/openapi';

/** Each key's caption by its handle, as the wizard showed it. */
export type CaptionsByHandle = Readonly<Record<string, string>>;

/** The FE's own key for a pair across listings and in its onboarding result: each metadata name with its data, in name order. */
export function handleOf(keyPairMeta: readonly MetadataAttribute[]): string {
    const dataByName = keyPairMeta.map((attribute) => [attribute.name, (attribute.content ?? []).map((item) => item.data)] as const);
    return JSON.stringify([...dataByName].sort(([name], [other]) => (name < other ? -1 : 1)));
}

/** The inventory holds an onboarded pair, as a new key or as one joined to an existing key. */
export function isOnboarded(result: TokenKeyOnboardingResultDto): boolean {
    return result.outcome === TokenKeyOnboardingOutcome.Onboarded || result.outcome === TokenKeyOnboardingOutcome.JoinedExistingKey;
}

/** The connector's own words follow Core's reason, so an operator can match them to the token's logs. */
export function explanationOf({ reason, diagnostic }: Readonly<{ reason?: string; diagnostic?: string }>): string[] {
    const connectorNote = diagnostic && `Connector: ${diagnostic}`;
    return [reason, connectorNote].filter((line): line is string => !!line);
}
