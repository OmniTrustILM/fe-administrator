import Widget from 'components/Widget';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ApiClients } from 'src/api';
import { selectors as enumSelectors, getEnumLabel, getEnumDescription } from 'ducks/enums';
import { actions as alertActions } from 'ducks/alerts';
import { type EntityType, actions, selectors } from 'ducks/filters';
import { useDispatch, useSelector } from 'react-redux';
import Select, { type SingleValue, type MultiValue, type OptionValue } from 'components/Select';
import TextInput from 'components/TextInput';
import DatePicker from 'components/DatePicker';
import type { Observable } from 'rxjs';
import type { SearchFieldListModel, SearchFilterModel } from 'types/certificate';
import {
    AttributeContentType,
    FilterConditionOperator,
    type FilterFieldSource,
    FilterFieldType,
    PlatformEnum,
    type SearchFilterRequestDto,
} from 'types/openapi';
import { getFormTypeFromAttributeContentType, getFormTypeFromFilterFieldType } from 'utils/common-utils';
import {
    checkIfFieldAttributeTypeIsDate,
    checkIfFieldOperatorIsInterval,
    checkIfFieldTypeIsDate,
    getFormattedDate,
    getFormattedDateTime,
    getFormattedUtc,
} from 'utils/dateUtil';

import {
    getInputStringFromIso8601String as getDurationStringFromIso8601String,
    getIso8601StringFromInputString as getIso8601StringFromDurationString,
} from 'utils/duration';
import Button from 'components/Button';
import Badge from 'components/Badge';
import FilterValueChips from 'components/FilterValueChips';
import { validateDuration, validatePostgresPosixRegex } from 'utils/validators';
import Label from 'components/Label';
import type { Availability } from 'utils/availability';

type ScalarFilterValue = string | number | null | undefined;

const deepCopy = <T,>(value: T): T => (value == null ? value : structuredClone(value));

function mapFilterToRequestDto(f: SearchFilterModel): SearchFilterRequestDto {
    return {
        fieldSource: f.fieldSource,
        fieldIdentifier: f.fieldIdentifier,
        condition: f.condition,
        value: Array.isArray(f.value)
            ? f.value.map((v: unknown) => (typeof v === 'object' && v !== null && 'name' in v ? (v as { name: unknown }).name : v))
            : f.value,
    };
}

const noValue: { [condition in FilterConditionOperator]: boolean } = {
    [FilterConditionOperator.Equals]: false,
    [FilterConditionOperator.NotEquals]: false,
    [FilterConditionOperator.Greater]: false,
    [FilterConditionOperator.GreaterOrEqual]: false,
    [FilterConditionOperator.Lesser]: false,
    [FilterConditionOperator.LesserOrEqual]: false,
    [FilterConditionOperator.Contains]: false,
    [FilterConditionOperator.NotContains]: false,
    [FilterConditionOperator.StartsWith]: false,
    [FilterConditionOperator.EndsWith]: false,
    [FilterConditionOperator.InNext]: false,
    [FilterConditionOperator.InPast]: false,
    [FilterConditionOperator.Matches]: false,
    [FilterConditionOperator.NotMatches]: false,
    [FilterConditionOperator.Empty]: true,
    [FilterConditionOperator.NotEmpty]: true,
    [FilterConditionOperator.CountEqual]: false,
    [FilterConditionOperator.CountNotEqual]: false,
    [FilterConditionOperator.CountGreaterThan]: false,
    [FilterConditionOperator.CountLessThan]: false,
};

type FieldData = NonNullable<SearchFieldListModel['searchFieldData']>[number];

const listConditions: ReadonlySet<FilterConditionOperator> = new Set([
    FilterConditionOperator.Equals,
    FilterConditionOperator.NotEquals,
    FilterConditionOperator.Empty,
    FilterConditionOperator.NotEmpty,
    FilterConditionOperator.CountEqual,
    FilterConditionOperator.CountNotEqual,
    FilterConditionOperator.CountGreaterThan,
    FilterConditionOperator.CountLessThan,
]);

// Core matches only the first of several values on these fields, whose JSON path runs through an array, so they keep a
// single value even though they are offered with list conditions.
const singleValueFields: ReadonlySet<string> = new Set([
    'AUDIT_LOG_RESOURCE_UUID',
    'AUDIT_LOG_RESOURCE_NAME',
    'AUDIT_LOG_AFFILIATED_RESOURCE_UUID',
    'AUDIT_LOG_AFFILIATED_RESOURCE_NAME',
]);

const minTypedNumber = -2147483648;
const maxTypedNumber = 2147483647;
const typedNumberError = `Enter a whole number from ${minTypedNumber} to ${maxTypedNumber}`;

// Follows Java's Integer.parseInt, which core uses for a number operand: an optional sign, digits, a 32-bit value.
function parseTypedNumber(text: string): number | undefined {
    if (!/^[+-]?\d+$/.test(text)) return undefined;
    const value = Number(text);
    return value >= minTypedNumber && value <= maxTypedNumber ? value : undefined;
}

// Core offers a list field as a plain string or number, without its stored values, to a caller who may not see them
// all. It keeps the list's conditions, which is what tells it apart from an ordinary text or number field.
function isTypedListField(field: FieldData | undefined): boolean {
    return (
        !!field &&
        (field.type === FilterFieldType.String || field.type === FilterFieldType.Number) &&
        !checkIfFieldAttributeTypeIsDate(field) &&
        !singleValueFields.has(field.fieldIdentifier) &&
        !field.multiValue &&
        !Array.isArray(field.value) &&
        field.conditions.length > 0 &&
        field.conditions.every((c) => listConditions.has(c))
    );
}

function acceptsTypedEntries(field: FieldData | undefined, condition: FilterConditionOperator | undefined): boolean {
    return isTypedListField(field) && (condition === FilterConditionOperator.Equals || condition === FilterConditionOperator.NotEquals);
}

// Entries stay discrete values, never one joined string, because a stored name may itself contain any separator.
// `saved` keeps the stored value, so an untouched condition is written back exactly as it was read.
type TypedEntries = { entries: string[]; draft: string; saved?: { entries: string[]; items: unknown[]; value: unknown } };

function isTypedEntries(value: unknown): value is TypedEntries {
    return typeof value === 'object' && value !== null && 'entries' in value && 'draft' in value;
}

function toTypedEntries(value: unknown): TypedEntries {
    const items = (Array.isArray(value) ? value : [value]).filter((v) => v != null && v !== '');
    const entries = items.map(String);
    return { entries, draft: '', saved: { entries, items, value } };
}

// A stored name is matched exactly, so only a number entry loses its surrounding whitespace.
function toTypedEntry(draft: string, type: FilterFieldType | undefined): string | undefined {
    if (draft.trim() === '') return undefined;
    return type === FilterFieldType.Number ? draft.trim() : draft;
}

function allTypedEntries({ entries, draft }: TypedEntries, type: FilterFieldType | undefined): string[] {
    const pending = toTypedEntry(draft, type);
    return pending === undefined ? entries : [...entries, pending];
}

function isValidTypedEntry(entry: string, type: FilterFieldType | undefined): boolean {
    return type !== FilterFieldType.Number || parseTypedNumber(entry) !== undefined;
}

// A saved operand is kept as stored, even one a new entry could not take, because core may still accept it.
function isAcceptedTypedEntry(entry: string, typed: TypedEntries, type: FilterFieldType | undefined): boolean {
    return !!typed.saved?.entries.includes(entry) || isValidTypedEntry(entry, type);
}

function areValidTypedEntries(typed: TypedEntries, type: FilterFieldType | undefined): boolean {
    const entries = allTypedEntries(typed, type);
    return entries.length > 0 && entries.every((v) => isAcceptedTypedEntry(v, typed, type));
}

function toTypedEntriesValue(typed: TypedEntries, type: FilterFieldType): unknown {
    const entries = allTypedEntries(typed, type);
    const { saved } = typed;
    if (saved && entries.length === saved.entries.length && entries.every((v, i) => v === saved.entries[i])) return saved.value;
    const values = entries.map((v) => {
        const savedIndex = saved?.entries.indexOf(v) ?? -1;
        if (savedIndex >= 0) return saved?.items[savedIndex];
        return type === FilterFieldType.Number ? parseTypedNumber(v) : v;
    });
    if (values.length === 0) return undefined;
    return values.length === 1 ? values[0] : values;
}

// Saved text that core reads as a number, such as "2048" or "02048", is read as a number when the field's options are numbers,
// so it selects the matching option and keeps matching the same values on Update even when the caller is not offered it.
function toListOptionValue(field: FieldData, value: unknown): unknown {
    const options = field.value;
    if (typeof value !== 'string' || !Array.isArray(options) || options.length === 0) return value;
    const number = parseTypedNumber(value);
    if (number === undefined) return value;
    return options.every((option) => typeof option === 'number') ? number : value;
}

function buildFieldLabelMap(fields: FieldData[], attributeContentTypeEnum: Parameters<typeof getEnumLabel>[0]): Map<string, string> {
    const normalize = (label: string) => label.trim().toLowerCase();

    const labelCounts = new Map<string, number>();
    for (const f of fields) {
        const key = normalize(f.fieldLabel);
        labelCounts.set(key, (labelCounts.get(key) ?? 0) + 1);
    }

    const withType = fields.map((f) => {
        const isDuplicate = (labelCounts.get(normalize(f.fieldLabel)) ?? 0) > 1;
        const contentType = f.attributeContentType ? getEnumLabel(attributeContentTypeEnum, f.attributeContentType) : undefined;
        return { id: f.fieldIdentifier, label: isDuplicate && contentType ? `${f.fieldLabel} (${contentType})` : f.fieldLabel };
    });

    const displayCounts = new Map<string, number>();
    for (const o of withType) {
        const key = normalize(o.label);
        displayCounts.set(key, (displayCounts.get(key) ?? 0) + 1);
    }

    const result = new Map<string, string>();
    for (const o of withType) {
        result.set(o.id, (displayCounts.get(normalize(o.label)) ?? 0) > 1 ? `${o.label} — ${o.id}` : o.label);
    }
    return result;
}

interface ObjectValueOptions {
    label: string;
    value: OptionValue;
}

type Props = {
    title: string;
    entity: EntityType;
    getAvailableFiltersApi: (apiClients: ApiClients) => Observable<Array<SearchFieldListModel>>;
    onFilterUpdate?: (currentFilters: SearchFilterModel[]) => void;
    disableBadgeRemove?: boolean;
    requires?: Availability;
    busyBadges?: boolean;
    extraFilterComponent?: React.ReactNode;
    filterGridCols?: 2 | 4;
};

export function FilterWidgetSkeleton({
    title = '',
    filterGridCols = 4,
    dataTestId,
    hasExtraFilter = false,
}: Readonly<{
    title?: string;
    filterGridCols?: 2 | 4;
    dataTestId?: string;
    hasExtraFilter?: boolean;
}>) {
    const colCount = filterGridCols === 2 ? 2 : 4;
    return (
        <Widget title={title} titleSize="large" dataTestId={dataTestId}>
            <div className="animate-pulse">
                <div className="flex flex-row gap-2 mb-4 items-end">
                    <div className={`grid w-full ${filterGridCols === 2 ? 'grid-cols-2 gap-4' : 'grid-cols-4 gap-2'}`}>
                        {Array.from({ length: colCount }, (_, i) => (
                            <div key={i} className="flex flex-col gap-2">
                                <div className="h-4 w-24 rounded bg-surface-sunken mb-1" />
                                <div className="h-[46px] w-full rounded bg-surface-sunken" />
                            </div>
                        ))}
                    </div>
                    <div className="h-[46px] min-w-[62px] rounded bg-surface-sunken" />
                </div>
                {hasExtraFilter && (
                    <>
                        <div className="border-t border-divider mt-8 mb-4" />
                        <div className="flex items-center gap-3">
                            <div className="h-4 w-28 rounded bg-surface-sunken" />
                            <div className="h-7 w-13 rounded-full bg-surface-sunken" />
                        </div>
                    </>
                )}
            </div>
        </Widget>
    );
}

export default function FilterWidget({
    onFilterUpdate,
    title,
    entity,
    getAvailableFiltersApi,
    disableBadgeRemove,
    requires,
    busyBadges,
    extraFilterComponent,
    filterGridCols = 4,
}: Readonly<Props>) {
    const dispatch = useDispatch();

    const searchGroupEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.FilterFieldSource));
    const FilterConditionOperatorEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.FilterConditionOperator));
    const attributeContentTypeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.AttributeContentType));
    const platformEnums = useSelector(enumSelectors.platformEnums);

    const availableFilters = useSelector(selectors.availableFilters(entity));
    const currentFilters = useSelector(selectors.currentFilters(entity));
    const isFetchingAvailableFilters = useSelector(selectors.isFetchingFilters(entity));

    const [selectedFilter, setSelectedFilter] = useState<number>(-1);
    const badgeListRef = useRef<HTMLFieldSetElement>(null);
    const typedEntriesInputRef = useRef<HTMLDivElement>(null);
    // The removed chip takes its focused button with it, so focus moves to the chip now in its place.
    const [chipFocus, setChipFocus] = useState<{ item: number; value: number } | undefined>(undefined);
    const clearChipFocus = useCallback(() => setChipFocus(undefined), []);

    const [filterGroup, setFilterGroup] = useState<SingleValue<{ label: string; value: FilterFieldSource }> | undefined>(undefined);
    const [filterField, setFilterField] = useState<SingleValue<{ label: string; value: string }> | undefined>(undefined);
    const [filterCondition, setFilterCondition] = useState<SingleValue<{ label: string; value: FilterConditionOperator }> | undefined>(
        undefined,
    );
    const [filterValue, setFilterValue] = useState<
        | string
        | number
        | object
        | SingleValue<object | object[] | { label: string; value: object }>
        | MultiValue<object | object[] | { label: string; value: object }>
        | undefined
    >(undefined);
    const [regexError, setRegexError] = useState<string>('');

    const booleanOptions = useMemo(
        () => [
            { label: 'True', value: true },
            { label: 'False', value: false },
        ],
        [],
    );

    const filterConditionsRequiredNumberInput = useMemo(
        () => [
            FilterConditionOperatorEnum?.COUNT_LESS_THAN.code,
            FilterConditionOperatorEnum?.COUNT_GREATER_THAN.code,
            FilterConditionOperatorEnum?.COUNT_EQUAL.code,
            FilterConditionOperatorEnum?.COUNT_NOT_EQUAL.code,
        ],
        [FilterConditionOperatorEnum],
    );

    useEffect(() => {
        dispatch(actions.getAvailableFilters({ entity, getAvailableFiltersApi }));
    }, [dispatch, entity, getAvailableFiltersApi]);

    useEffect(() => {
        if (selectedFilter >= currentFilters.length) {
            setSelectedFilter(-1);
            return;
        }

        if (selectedFilter === -1) {
            setFilterGroup(undefined);
            setFilterField(undefined);
            setFilterCondition(undefined);
            setFilterValue(undefined);
            return;
        }

        const field = availableFilters
            .find((f) => f.filterFieldSource === currentFilters[selectedFilter].fieldSource)
            ?.searchFieldData?.find((f) => f.fieldIdentifier === currentFilters[selectedFilter].fieldIdentifier);
        if (!field) return;

        setFilterGroup({
            label: getEnumLabel(searchGroupEnum, currentFilters[selectedFilter].fieldSource),
            value: currentFilters[selectedFilter].fieldSource,
        });
        setFilterField({ label: field.fieldLabel, value: field.fieldIdentifier });
        setFilterCondition({
            label: getEnumLabel(FilterConditionOperatorEnum, currentFilters[selectedFilter].condition),
            value: currentFilters[selectedFilter].condition,
        });

        if (filterConditionsRequiredNumberInput.includes(currentFilters[selectedFilter].condition)) {
            setFilterValue(currentFilters[selectedFilter].value);
            return;
        }

        if (acceptsTypedEntries(field, currentFilters[selectedFilter].condition)) {
            setFilterValue(toTypedEntries(currentFilters[selectedFilter].value));
            return;
        }

        if (checkIfFieldAttributeTypeIsDate(field)) {
            if (field.attributeContentType === AttributeContentType.Date) {
                const dateVal = getFormattedDate(currentFilters[selectedFilter].value);
                setFilterValue(deepCopy(dateVal));
                return;
            }
            if (field.attributeContentType === AttributeContentType.Datetime) {
                const dateTimeVal = getFormattedDateTime(currentFilters[selectedFilter].value);
                setFilterValue(deepCopy(dateTimeVal));
                return;
            }
        }

        if (
            field.type === FilterFieldType.String ||
            field.type === FilterFieldType.Number ||
            field.type === FilterFieldType.Date ||
            field.type === FilterFieldType.Datetime
        ) {
            if (checkIfFieldOperatorIsInterval(currentFilters[selectedFilter].condition)) {
                const duration = getDurationStringFromIso8601String(currentFilters[selectedFilter].value);
                setFilterValue(deepCopy(duration));
                return;
            }
            if (field.type === FilterFieldType.Datetime) {
                const dateTimeVal = getFormattedDateTime(currentFilters[selectedFilter].value);
                setFilterValue(deepCopy(dateTimeVal));
                return;
            }
            if (field.type === FilterFieldType.Date) {
                const dateVal = getFormattedDate(currentFilters[selectedFilter].value);
                setFilterValue(deepCopy(dateVal));
                return;
            }
            setFilterValue(currentFilters[selectedFilter].value);

            return;
        }

        if (field.type === FilterFieldType.Boolean) {
            setFilterValue(booleanOptions.find((f) => !!currentFilters[selectedFilter].value === f.value));
            return;
        }

        if (!field.multiValue) {
            const value = currentFilters[selectedFilter].value;
            const computeLabel = () => {
                if (field.platformEnum) return platformEnums[field.platformEnum][(value ?? '') as string].label;
                if (checkIfFieldAttributeTypeIsDate(field)) return getFormattedDateTime(value);
                return value;
            };
            setFilterValue({ label: computeLabel(), value });
            return;
        }

        const savedValue = currentFilters[selectedFilter].value;
        if (savedValue != null && savedValue !== '') {
            const currentValue: unknown[] = Array.isArray(savedValue) ? savedValue : [savedValue];
            const newFilterValue = currentValue.map((v: unknown) => {
                const value = toListOptionValue(field, v);
                let label: string;
                if (typeof value === 'string') {
                    if (checkIfFieldAttributeTypeIsDate(field)) {
                        label = getFormattedDateTime(value);
                    } else {
                        label = field.platformEnum ? getEnumLabel(platformEnums[field.platformEnum], value) : value;
                    }
                } else if (typeof value === 'number') {
                    label = String(value);
                } else {
                    const name =
                        typeof value === 'object' && value !== null && 'name' in value ? (value as { name?: unknown }).name : undefined;
                    label = name && (typeof name === 'string' || typeof name === 'number') ? String(name) : JSON.stringify(value);
                }
                return { label, value };
            });

            setFilterValue(newFilterValue);
        }
    }, [
        availableFilters,
        currentFilters,
        selectedFilter,
        booleanOptions,
        platformEnums,
        FilterConditionOperatorEnum,
        searchGroupEnum,
        filterConditionsRequiredNumberInput,
    ]);

    const onUpdateFilterClick = useCallback(() => {
        if (!filterGroup || !filterField || !filterCondition) {
            return;
        }

        if (selectedFilter >= currentFilters.length) {
            setSelectedFilter(-1);
            return;
        }

        const isDuplicate = currentFilters.some(
            (f, i) =>
                i !== selectedFilter &&
                f.fieldSource === filterGroup.value &&
                f.fieldIdentifier === filterField.value &&
                f.condition === filterCondition.value,
        );
        if (isDuplicate) {
            dispatch(alertActions.error('A filter with the same field and condition already exists'));
            return;
        }

        const field = availableFilters
            .find((f) => f?.filterFieldSource === filterGroup.value)
            ?.searchFieldData?.find((f) => f?.fieldIdentifier === filterField.value);

        const computeValue = (): unknown => {
            if (filterValue == null || filterValue === '') return undefined;
            if (isTypedEntries(filterValue)) {
                return field && acceptsTypedEntries(field, filterCondition.value)
                    ? toTypedEntriesValue(filterValue, field.type)
                    : undefined;
            }
            if (typeof filterValue === 'number') return filterValue;
            if (typeof filterValue === 'string') {
                if (field?.type && checkIfFieldTypeIsDate(field.type) && checkIfFieldOperatorIsInterval(filterCondition.value)) {
                    return getIso8601StringFromDurationString(filterValue);
                }
                if (field?.attributeContentType && checkIfFieldAttributeTypeIsDate(field)) {
                    return getFormattedUtc(field.attributeContentType, filterValue);
                }
                return field?.type && checkIfFieldTypeIsDate(field.type) ? getFormattedUtc(field.type, filterValue) : filterValue;
            }
            return Array.isArray(filterValue) ? filterValue.map((v) => v.value) : (filterValue as { value?: unknown }).value;
        };
        const value = computeValue();

        const updatedFilterItem: SearchFilterModel = {
            fieldSource: filterGroup.value,
            fieldIdentifier: filterField.value,
            condition: filterCondition.value,
            value: value,
        };

        const newFilters =
            selectedFilter === -1
                ? [...currentFilters, updatedFilterItem]
                : [...currentFilters.slice(0, selectedFilter), updatedFilterItem, ...currentFilters.slice(selectedFilter + 1)];

        dispatch(actions.setCurrentFilters({ entity, currentFilters: newFilters }));
        if (onFilterUpdate) {
            onFilterUpdate(newFilters.map(mapFilterToRequestDto));
            setSelectedFilter(-1);
        }
    }, [
        availableFilters,
        filterGroup,
        filterField,
        filterCondition,
        selectedFilter,
        currentFilters,
        filterValue,
        dispatch,
        entity,
        onFilterUpdate,
    ]);

    const onRemoveFilterClick = useCallback(
        (index: number) => {
            const newFilters = currentFilters.filter((_, i) => i !== index);
            dispatch(actions.setCurrentFilters({ entity, currentFilters: newFilters }));
            setSelectedFilter(-1);
            if (onFilterUpdate) {
                onFilterUpdate(newFilters.map(mapFilterToRequestDto));
            }
        },
        [currentFilters, dispatch, entity, onFilterUpdate],
    );

    const onRemoveFilterValueClick = useCallback(
        (index: number, valueIndex: number) => {
            const filter = currentFilters[index];
            if (!Array.isArray(filter?.value) || filter.value.length <= 1) {
                // The badge goes with its last value, so focus lands on the list rather than on nothing.
                badgeListRef.current?.focus();
                onRemoveFilterClick(index);
                return;
            }
            setChipFocus({ item: index, value: valueIndex });
            const updated = { ...filter, value: filter.value.filter((_, i) => i !== valueIndex) } as SearchFilterModel;
            const newFilters = currentFilters.map((f, i) => (i === index ? updated : f));
            dispatch(actions.setCurrentFilters({ entity, currentFilters: newFilters }));
            setSelectedFilter(-1);
            if (onFilterUpdate) {
                onFilterUpdate(newFilters.map(mapFilterToRequestDto));
            }
        },
        [currentFilters, dispatch, entity, onFilterUpdate, onRemoveFilterClick],
    );

    const toggleFilter = useCallback(
        (index: number) => {
            setSelectedFilter(selectedFilter === index ? -1 : index);
        },
        [selectedFilter],
    );

    const currentFields = useMemo(
        () => availableFilters?.find((f) => f.filterFieldSource === filterGroup?.value)?.searchFieldData,
        [availableFilters, filterGroup],
    );

    const currentField = useMemo(() => currentFields?.find((f) => f.fieldIdentifier === filterField?.value), [filterField, currentFields]);

    const fieldLabelMapsBySource = useMemo(() => {
        const maps = new Map<FilterFieldSource, Map<string, string>>();
        for (const group of availableFilters ?? []) {
            if (group.searchFieldData) {
                maps.set(group.filterFieldSource, buildFieldLabelMap(group.searchFieldData, attributeContentTypeEnum));
            }
        }
        return maps;
    }, [availableFilters, attributeContentTypeEnum]);

    const fieldOptions = useMemo(() => {
        if (!currentFields) return [];
        const labelMap = filterGroup ? fieldLabelMapsBySource.get(filterGroup.value) : undefined;
        // A catalogue may publish a field for ordering alone, with no conditions. Offering it here would be a dead
        // end: picking it leaves the condition list empty and no filter can be built.
        return currentFields
            .filter((f) => f.conditions.length > 0)
            .map((f) => ({ label: labelMap?.get(f.fieldIdentifier) ?? f.fieldLabel, value: f.fieldIdentifier }));
    }, [currentFields, filterGroup, fieldLabelMapsBySource]);

    const isValidValue = useMemo(() => {
        if (acceptsTypedEntries(currentField, filterCondition?.value)) {
            return isTypedEntries(filterValue) && areValidTypedEntries(filterValue, currentField?.type);
        }

        if (checkIfFieldOperatorIsInterval(filterCondition?.value)) return !validateDuration()(filterValue as unknown as string);

        const isRegex =
            filterCondition?.value === FilterConditionOperator.Matches || filterCondition?.value === FilterConditionOperator.NotMatches;
        if (isRegex) {
            return !regexError;
        }

        return true;
    }, [currentField, filterCondition, filterValue, regexError]);

    const objectValueOptions: ObjectValueOptions[] = useMemo(() => {
        if (!currentField) return [];

        if (Array.isArray(currentField?.value)) {
            return currentField?.value?.map((v) => {
                const value = v;
                let label: string;
                if (typeof v === 'string') {
                    if (checkIfFieldAttributeTypeIsDate(currentField)) {
                        label = getFormattedDateTime(v);
                    } else {
                        label = currentField?.platformEnum ? getEnumLabel(platformEnums[currentField.platformEnum], v) : v;
                    }
                } else {
                    label = v?.name || JSON.stringify(v);
                }
                return { label, value };
            });
        }

        return [];
    }, [currentField, platformEnums]);

    const getBadgeContent = useCallback(
        (itemNumber: number, fieldSource: string, fieldCondition: string, label: string, value: string | string[]) => {
            if (isFetchingAvailableFilters || busyBadges) return null;
            return (
                <React.Fragment key={itemNumber}>
                    <button
                        type="button"
                        className="cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-current"
                        onClick={() => toggleFilter(itemNumber)}
                    >
                        <b>{getEnumLabel(searchGroupEnum, fieldSource)}&nbsp;</b>'{label}'&nbsp;
                        {getEnumLabel(FilterConditionOperatorEnum, fieldCondition)}
                        {!Array.isArray(value) && <>&nbsp;{value}</>}
                    </button>
                    {Array.isArray(value) && (
                        <FilterValueChips
                            values={value}
                            filterLabel={label}
                            onRemoveValue={
                                disableBadgeRemove ? undefined : (valueIndex) => onRemoveFilterValueClick(itemNumber, valueIndex)
                            }
                            focusIndex={chipFocus?.item === itemNumber ? chipFocus.value : undefined}
                            onFocusPlaced={clearChipFocus}
                        />
                    )}
                </React.Fragment>
            );
        },
        [
            isFetchingAvailableFilters,
            FilterConditionOperatorEnum,
            searchGroupEnum,
            busyBadges,
            toggleFilter,
            disableBadgeRemove,
            onRemoveFilterValueClick,
            chipFocus,
            clearChipFocus,
        ],
    );

    const renderFilterValueInput = useCallback(() => {
        function renderDurationInput() {
            return (
                <>
                    <TextInput
                        id="valueSelect"
                        type="text"
                        value={(filterValue as ScalarFilterValue)?.toString() ?? ''}
                        onChange={(value) => {
                            setFilterValue(deepCopy(value));
                        }}
                        placeholder="eg. 2d 30m"
                    />
                    <p className="mt-1 text-sm text-content-muted">Duration in format: 0d 0h 0m 0s</p>
                </>
            );
        }
        function renderTextOrDateInput() {
            const isRegex =
                filterCondition?.value === FilterConditionOperator.Matches || filterCondition?.value === FilterConditionOperator.NotMatches;
            type TextInputType = 'text' | 'textarea' | 'number' | 'email' | 'password' | 'date' | 'time' | 'datetime-local';
            let inputType: TextInputType = 'text';
            if (currentField?.attributeContentType && checkIfFieldAttributeTypeIsDate(currentField)) {
                inputType = getFormTypeFromAttributeContentType(currentField.attributeContentType) as TextInputType;
            } else if (currentField?.type) {
                inputType = getFormTypeFromFilterFieldType(currentField.type);
            }
            const isDisabled = !filterField || !filterCondition || noValue[filterCondition.value];
            if (inputType === 'date' || inputType === 'datetime-local') {
                const stringValue = (filterValue as ScalarFilterValue)?.toString() ?? '';
                return (
                    <DatePicker
                        id="valueSelect"
                        value={stringValue ? stringValue.replace(' ', 'T') : ''}
                        onChange={(value) => setFilterValue(deepCopy(value))}
                        disabled={isDisabled}
                        timePicker={inputType === 'datetime-local'}
                    />
                );
            }
            return (
                <>
                    <TextInput
                        id="valueSelect"
                        type={inputType}
                        value={(filterValue as ScalarFilterValue)?.toString() ?? ''}
                        onChange={(value: string) => {
                            setFilterValue(deepCopy(value));

                            if (isRegex) {
                                const error = validatePostgresPosixRegex(value);
                                setRegexError(error);
                            } else {
                                setRegexError('');
                            }
                        }}
                        placeholder={isRegex ? 'Enter regex value' : 'Enter filter value'}
                        disabled={isDisabled}
                        invalid={isRegex && !!regexError}
                    />
                    {isRegex && regexError && (
                        <p role="alert" className="mt-1 text-sm text-danger">
                            {regexError}
                        </p>
                    )}
                </>
            );
        }
        function renderBooleanInput() {
            return (
                <Select
                    id="valueSelect"
                    options={filterField ? (booleanOptions as unknown as { value: OptionValue; label: string }[]) : []}
                    value={filterValue ?? null}
                    onChange={(e: OptionValue | { value: OptionValue; label: string } | null) => {
                        if (e == null) {
                            setFilterValue(undefined);
                            return;
                        }
                        setFilterValue({ label: e, value: e });
                    }}
                    isDisabled={!filterField || !filterCondition || noValue[filterCondition.value]}
                    isSearchable
                />
            );
        }
        function renderDefaultInput() {
            const isLongValue = objectValueOptions.some((o) => o.label.length > 50);
            const isDisabled = !filterField || !filterCondition || noValue[filterCondition.value];
            if (currentField?.multiValue) {
                return (
                    <Select
                        id="valueSelect"
                        options={objectValueOptions}
                        isMulti
                        value={Array.isArray(filterValue) ? (filterValue as { value: string | number; label: string }[]) : []}
                        onChange={(e) => setFilterValue(e ?? undefined)}
                        isClearable
                        isDisabled={isDisabled}
                        isSearchable
                        dropdownWidth={isLongValue ? 400 : undefined}
                    />
                );
            }
            return (
                <Select
                    id="valueSelect"
                    options={objectValueOptions}
                    value={filterValue ?? null}
                    onChange={(e) => setFilterValue(e ?? undefined)}
                    isClearable
                    isDisabled={isDisabled}
                    isSearchable
                    dropdownWidth={isLongValue ? 400 : undefined}
                />
            );
        }
        function renderTypedEntriesInput() {
            const typed = isTypedEntries(filterValue) ? filterValue : { entries: [], draft: '' };
            const pending = toTypedEntry(typed.draft, currentField?.type);
            const isDraftInvalid = pending !== undefined && !isAcceptedTypedEntry(pending, typed, currentField?.type);
            const focusInput = () => typedEntriesInputRef.current?.querySelector('input')?.focus();
            const addDraft = () => {
                if (pending === undefined || isDraftInvalid) return;
                setFilterValue({ ...typed, entries: [...typed.entries, pending], draft: '' });
            };
            return (
                <div ref={typedEntriesInputRef}>
                    <div className="flex gap-2">
                        <div className="min-w-0 flex-1">
                            <TextInput
                                id="valueSelect"
                                type="text"
                                inputMode={currentField?.type === FilterFieldType.Number ? 'numeric' : undefined}
                                value={typed.draft}
                                onChange={(value) => setFilterValue({ ...typed, draft: value })}
                                onKeyDown={(event) => {
                                    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                                    event.preventDefault();
                                    addDraft();
                                }}
                                placeholder="Enter filter value"
                                ariaDescribedBy={isDraftInvalid ? 'valueSelectHelp valueSelectError' : 'valueSelectHelp'}
                                invalid={isDraftInvalid}
                            />
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={pending === undefined || isDraftInvalid}
                            onClick={() => {
                                addDraft();
                                focusInput();
                            }}
                        >
                            Add
                        </Button>
                    </div>
                    {isDraftInvalid && (
                        <p id="valueSelectError" role="alert" className="mt-1 text-sm text-danger">
                            {typedNumberError}
                        </p>
                    )}
                    <p id="valueSelectHelp" className="mt-1 text-sm text-content-muted">
                        Press Enter or select Add to add another value
                    </p>
                    {typed.entries.length > 0 && (
                        <div className="mt-1">
                            <FilterValueChips
                                values={typed.entries}
                                filterLabel={currentField?.fieldLabel}
                                onRemoveValue={(index) => {
                                    setFilterValue({ ...typed, entries: typed.entries.filter((_, i) => i !== index) });
                                    focusInput();
                                }}
                            />
                        </div>
                    )}
                </div>
            );
        }
        function renderNumberInput() {
            const numericValue = Number(filterValue);
            const displayValue = Number.isNaN(numericValue) ? '' : numericValue;

            return (
                <TextInput
                    id="valueSelect"
                    type="number"
                    value={displayValue.toString()}
                    onChange={(value) => {
                        if (value === '' || /^\d+$/.test(value)) {
                            setFilterValue(value === '' ? undefined : Number(value));
                        }
                    }}
                    placeholder="Enter filter value"
                />
            );
        }

        if (filterConditionsRequiredNumberInput.includes(filterCondition?.value as string)) {
            return renderNumberInput();
        }
        if (checkIfFieldOperatorIsInterval(filterCondition?.value) && checkIfFieldTypeIsDate(currentField?.type)) {
            return renderDurationInput();
        }
        if (acceptsTypedEntries(currentField, filterCondition?.value)) {
            return renderTypedEntriesInput();
        }
        if (
            currentField?.type === undefined ||
            currentField?.type === FilterFieldType.String ||
            currentField?.type === FilterFieldType.Date ||
            currentField?.type === FilterFieldType.Datetime ||
            currentField?.type === FilterFieldType.Number
        ) {
            return renderTextOrDateInput();
        }
        if (currentField?.type === FilterFieldType.Boolean) {
            return renderBooleanInput();
        }

        return renderDefaultInput();
    }, [
        booleanOptions,
        currentField,
        filterCondition,
        filterConditionsRequiredNumberInput,
        filterField,
        filterValue,
        objectValueOptions,
        regexError,
    ]);

    function getFilterBadgeValue(f: SearchFilterModel, field: FieldData | undefined): string | string[] {
        function mapArrayValue(v: unknown): string {
            if (field?.platformEnum) return String(platformEnums[field.platformEnum][String(v)]?.label ?? v);
            if (typeof v === 'object' && v !== null && 'name' in v && (v as { name?: unknown }).name) {
                return String((v as { name: unknown }).name);
            }
            if (field?.type && checkIfFieldTypeIsDate(field.type) && checkIfFieldOperatorIsInterval(f.condition)) {
                return getIso8601StringFromDurationString(String(v));
            }
            if (field?.attributeContentType === AttributeContentType.Date) return getFormattedDate(String(v));
            if (field?.attributeContentType === AttributeContentType.Datetime) return getFormattedDateTime(String(v));
            return String(v);
        }

        function mapValue(): string | number | undefined {
            if (f.value == null || f.value === '') return '';
            if (typeof f.value === 'number') return f.value;
            if (field?.type && checkIfFieldTypeIsDate(field.type) && checkIfFieldOperatorIsInterval(f.condition)) {
                return getDurationStringFromIso8601String(String(f.value));
            }
            if (field?.platformEnum) return platformEnums[field.platformEnum][String(f.value)]?.label;
            if (
                field?.attributeContentType === AttributeContentType.Date ||
                (field?.type === FilterFieldType.Date && field?.attributeContentType !== AttributeContentType.Datetime)
            ) {
                return getFormattedDate(f.value);
            }
            if (field?.attributeContentType === AttributeContentType.Datetime || field?.type === FilterFieldType.Datetime) {
                return getFormattedDateTime(f.value);
            }
            return f.value;
        }

        if (field?.type === FilterFieldType.Boolean) return `'${booleanOptions.find((b) => !!f.value === b.value)?.label}'`;
        if (Array.isArray(f.value)) return f.value.map((v) => mapArrayValue(v));
        return `'${mapValue()}'`;
    }

    if (isFetchingAvailableFilters && availableFilters.length === 0) {
        return <FilterWidgetSkeleton title={title} filterGridCols={filterGridCols} hasExtraFilter={!!extraFilterComponent} />;
    }

    return (
        <Widget title={title} busy={isFetchingAvailableFilters} titleSize="large">
            <div className="block w-full text-left">
                <div className="flex flex-row gap-2 mb-4 items-end">
                    <div className={`grid w-full ${filterGridCols === 2 ? 'grid-cols-2 gap-4' : 'grid-cols-4 gap-2'}`}>
                        <Select
                            id="group"
                            label="Filter Field Source"
                            options={availableFilters.map((f) => ({
                                label: getEnumLabel(searchGroupEnum, f.filterFieldSource),
                                value: f.filterFieldSource,
                                description: getEnumDescription(searchGroupEnum, f.filterFieldSource),
                            }))}
                            onChange={(e) => {
                                setFilterGroup({ label: e as string, value: e as FilterFieldSource });
                                setFilterField(undefined);
                                setFilterCondition(undefined);
                                setFilterValue(undefined);
                                setRegexError('');
                            }}
                            value={filterGroup || null}
                            showOptionDescriptionInDropdown
                            showSelectedDescriptionAsHelp
                        />
                        <Select
                            label="Filter Field"
                            id="field"
                            options={fieldOptions}
                            onChange={(e) => {
                                setFilterField({ label: e as string, value: e as string });
                                setFilterCondition(undefined);
                                setFilterValue(undefined);
                                setRegexError('');
                            }}
                            value={filterField || null}
                            isDisabled={!filterGroup}
                            isSearchable
                        />

                        <Select
                            id="conditions"
                            label="Filter Condition"
                            options={
                                filterField
                                    ? currentField?.conditions.map((c) => ({
                                          label: getEnumLabel(FilterConditionOperatorEnum, c),
                                          value: c,
                                          description: getEnumDescription(FilterConditionOperatorEnum, c),
                                      }))
                                    : []
                            }
                            onChange={(e) => {
                                setFilterCondition({ label: e as string, value: e as FilterConditionOperator });
                                setFilterValue(undefined);
                                setRegexError('');
                            }}
                            value={filterCondition || null}
                            isDisabled={!filterField}
                            isSearchable
                            showOptionDescriptionInDropdown
                            showSelectedDescriptionAsHelp
                        />

                        <div>
                            <Label htmlFor="valueSelect">Filter Value</Label>
                            {renderFilterValueInput()}
                        </div>
                    </div>
                    <Button
                        id="addFilter"
                        disabled={
                            !filterField ||
                            !filterCondition ||
                            !isValidValue ||
                            (!noValue[filterCondition.value] && (filterValue == null || filterValue === ''))
                        }
                        requires={requires}
                        onClick={onUpdateFilterClick}
                        className="py-3 min-w-[62px]"
                    >
                        {selectedFilter === -1 ? 'Apply' : 'Update'}
                    </Button>
                </div>
                <fieldset ref={badgeListRef} tabIndex={-1} className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
                    <legend className="sr-only">Applied filters</legend>
                    {currentFilters.map((f, i) => {
                        const field = availableFilters
                            .find((a) => a.filterFieldSource === f.fieldSource)
                            ?.searchFieldData?.find((s) => s.fieldIdentifier === f.fieldIdentifier);
                        const label = field
                            ? (fieldLabelMapsBySource.get(f.fieldSource)?.get(field.fieldIdentifier) ?? field.fieldLabel)
                            : f.fieldIdentifier;
                        const value = getFilterBadgeValue(f, field);
                        return (
                            <Badge
                                key={f.fieldIdentifier + i}
                                color={selectedFilter === i ? 'primary' : 'secondary'}
                                onRemove={disableBadgeRemove ? undefined : () => onRemoveFilterClick(i)}
                                size="medium"
                            >
                                {!isFetchingAvailableFilters && !busyBadges && getBadgeContent(i, f.fieldSource, f.condition, label, value)}
                            </Badge>
                        );
                    })}
                </fieldset>
            </div>
            {extraFilterComponent && (
                <>
                    <div className="border-t border-divider my-4"></div>
                    <div className="mt-4">{extraFilterComponent}</div>
                </>
            )}
        </Widget>
    );
}
