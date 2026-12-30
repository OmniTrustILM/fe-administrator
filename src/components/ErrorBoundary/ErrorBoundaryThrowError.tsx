import { useEffect, useState } from 'react';

type Props = {
    during?: 'render' | 'effect' | 'update';
};

const ErrorBoundaryThrowError = ({ during = 'render' }: Props) => {
    const [updated, setUpdated] = useState(false);

    useEffect(() => {
        if (during === 'effect') throw new Error('Test error');
    }, [during]);

    if (during === 'render' || updated) throw new Error('Test error');

    return (
        <button type="button" onClick={() => setUpdated(true)}>
            Throw
        </button>
    );
};

export default ErrorBoundaryThrowError;
