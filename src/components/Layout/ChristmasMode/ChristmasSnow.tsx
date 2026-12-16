import type { CSSProperties } from 'react';

import './christmas-snow.css';

const flakeCount = 32;
const snowflakes = Array.from({ length: flakeCount }, (_, index) => {
    const seconds = 17 + ((index * 7) % 13);
    const phase = ((index * 53 + 11) % 97) / 100;
    const positionInColumn = 0.25 + ((index * 7) % 5) / 10;

    return {
        across: ((index + positionInColumn) / flakeCount) * 100,
        size: index % 4 === 0 ? 3 : 2,
        duration: seconds,
        delay: -phase * seconds,
    };
});

export default function ChristmasSnow() {
    return (
        <div className="christmas-snow" aria-hidden="true" data-testid="christmas-snow">
            {snowflakes.map(({ across, size, duration, delay }) => (
                <span
                    key={across}
                    className="christmas-snow__flake"
                    style={
                        {
                            '--snow-x': `${across}%`,
                            '--snow-size': `${size}px`,
                            '--snow-duration': `${duration}s`,
                            '--snow-delay': `${delay}s`,
                        } as CSSProperties
                    }
                />
            ))}
        </div>
    );
}
