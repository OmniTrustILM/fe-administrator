import Toggletip from 'components/Toggletip';
import { KeyRound } from 'lucide-react';
import { type ReactNode, useId } from 'react';

type KeyItems = Readonly<{ label: string; explanation: string; icon: ReactNode }>;

const PAIRED_KEY_SIZE = 18;
const PAIRED_KEY_STROKE = (2 * 24) / PAIRED_KEY_SIZE;
const GAP_AROUND_FRONT_KEY = 3;

/** Two keys, the back one cut away around the front one so the pair reads on any background. */
function KeyPairGlyph() {
    const maskId = useId();
    const front = { x: 6, y: 6, size: PAIRED_KEY_SIZE };
    return (
        <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden>
            <mask id={maskId}>
                <rect width="24" height="24" fill="white" />
                <KeyRound {...front} fill="black" stroke="black" strokeWidth={PAIRED_KEY_STROKE + GAP_AROUND_FRONT_KEY} />
            </mask>
            <g mask={`url(#${maskId})`}>
                <KeyRound x={0} y={0} size={PAIRED_KEY_SIZE} strokeWidth={PAIRED_KEY_STROKE} />
            </g>
            <KeyRound {...front} strokeWidth={PAIRED_KEY_STROKE} />
        </svg>
    );
}

const KEY_PAIR: KeyItems = {
    label: 'Key pair',
    explanation: 'The key storage holds both the private and the public key. Onboarding adds the key pair.',
    icon: <KeyPairGlyph />,
};

const PRIVATE_KEY_ONLY: KeyItems = {
    label: 'Private key only',
    explanation: 'The key storage holds only the private key, without its public key. Onboarding adds the private key alone.',
    icon: <KeyRound size={16} aria-hidden />,
};

/** Onboarding gives the inventory key the same items the key storage holds. */
export default function KeyItemsIcon({ privateOnly }: Readonly<{ privateOnly: boolean }>) {
    const { label, explanation, icon } = privateOnly ? PRIVATE_KEY_ONLY : KEY_PAIR;
    return <Toggletip ariaLabel={`${label}. ${explanation}`} triggerContent={icon} triggerClassName="cursor-help" content={explanation} />;
}
