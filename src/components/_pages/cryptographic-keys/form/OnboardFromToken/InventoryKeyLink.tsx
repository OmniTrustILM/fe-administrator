import { Link } from 'react-router';

/** Opens the inventory key in a new tab, so the wizard keeps its place. A key the caller may not see in detail shows only its name. */
export default function InventoryKeyLink({ uuid, name }: Readonly<{ uuid?: string; name: string }>) {
    if (!uuid) return <span className="break-all">{name}</span>;
    return (
        <Link
            to={`/keys/detail/${uuid}`}
            target="_blank"
            rel="noreferrer"
            className="break-all font-medium text-brand hover:text-brand-hover"
        >
            {name}
        </Link>
    );
}
