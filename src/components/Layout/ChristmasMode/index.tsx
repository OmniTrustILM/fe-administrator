import { type CSSProperties, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import ChristmasSnow from './ChristmasSnow';

import './christmas-cursor.css';
import './christmas-mode.css';

const activationWord = 'snow';
const activationWindowMs = 2_000;
const editableSelector = 'input, textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"]';

const flakePositions = [
    [6, 74],
    [14, 30],
    [23, 58],
    [29, 21],
    [36, 43],
    [45, 28],
    [57, 48],
    [63, 23],
    [72, 39],
    [81, 65],
    [89, 29],
    [95, 55],
];

function ChristmasMode() {
    const [active, setActive] = useState(false);

    useEffect(() => {
        let typed = '';
        let firstKeyAt = 0;
        let tapCount = 0;
        let firstTapAt = 0;

        function onKeyDown(event: KeyboardEvent) {
            if (event.repeat) return;

            const [target] = event.composedPath();
            if (
                event.defaultPrevented ||
                event.isComposing ||
                event.ctrlKey ||
                event.metaKey ||
                event.altKey ||
                (target instanceof HTMLElement && (target.isContentEditable || target.closest(editableSelector)))
            ) {
                typed = '';
                return;
            }

            const key = event.key.toLowerCase();
            if (event.timeStamp - firstKeyAt > activationWindowMs) typed = '';

            const next = typed + key;
            if (next === activationWord) {
                typed = '';
                setActive((current) => !current);
                return;
            }

            if (typed && activationWord.startsWith(next)) {
                typed = next;
                return;
            }

            typed = key === activationWord[0] ? key : '';
            firstKeyAt = event.timeStamp;
        }

        function onPointerUp(event: PointerEvent) {
            if (event.pointerType !== 'touch' || !event.isPrimary) return;

            if (!(event.target instanceof Element) || !event.target.closest('[data-christmas-trigger]')) {
                tapCount = 0;
                return;
            }

            if (event.timeStamp - firstTapAt > activationWindowMs) tapCount = 0;
            if (tapCount === 0) firstTapAt = event.timeStamp;

            tapCount += 1;
            if (tapCount === 3) {
                tapCount = 0;
                setActive((current) => !current);
            }
        }

        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('pointerup', onPointerUp);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('pointerup', onPointerUp);
        };
    }, []);

    if (!active) return null;

    return (
        <>
            <div className="christmas-scene" aria-hidden="true" data-testid="christmas-scene">
                <div className="christmas-scene__sky">
                    {flakePositions.map(([left, top], index) => (
                        <span
                            key={left}
                            className="christmas-scene__flake"
                            style={
                                {
                                    left: `${left}%`,
                                    top: `${top}%`,
                                    '--flake-delay': `${(index % 4) * 0.14}s`,
                                    '--flake-size': `${2 + (index % 3)}px`,
                                } as CSSProperties
                            }
                        />
                    ))}
                    <div className="christmas-scene__village">
                        <span className="christmas-scene__star" />
                        <span className="christmas-scene__tree christmas-scene__tree--left" />
                        <span className="christmas-scene__tree christmas-scene__tree--right" />
                        <span className="christmas-scene__tree christmas-scene__tree--center" />
                        <span className="christmas-scene__gift christmas-scene__gift--red" />
                        <span className="christmas-scene__gift christmas-scene__gift--gold" />
                    </div>
                </div>
            </div>
            {createPortal(<ChristmasSnow />, document.body)}
        </>
    );
}

export default ChristmasMode;
