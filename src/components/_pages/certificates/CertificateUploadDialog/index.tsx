import CertificateAttributes from 'components/CertificateAttributes';
import { useEffect, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import type { CertificateDetailResponseModel, RaProfileSimplifiedModel } from 'types/certificate';
import { actions as customAttributesActions, selectors as customAttributesSelectors } from '../../../../ducks/customAttributes';
import type { AttributeRequestModel } from '../../../../types/attributes';
import { InspectedEntryKind, Resource } from 'types/openapi';
import { collectFormAttributes } from '../../../../utils/attributes/attributes';
import AttributeEditor from '../../../Attributes/AttributeEditor';
import FileUpload from '../../../Input/FileUpload/FileUpload';
import TabLayout from '../../../Layout/TabLayout';
import ProgressButton from '../../../ProgressButton';
import Button from 'components/Button';
import Container from 'components/Container';
import { useUploadPreview } from 'utils/useUploadPreview';
import OperationAttributesEditor from '../OperationAttributesEditor';
import { useOperationAttributes } from '../OperationAttributesEditor/useOperationAttributes';

type FormValues = Record<string, never>;

type Props = {
    onCancel: () => void;
    onUpload: (data: {
        fileContent: string;
        customAttributes?: Array<AttributeRequestModel>;
        identifyAttributes?: Array<AttributeRequestModel>;
        certificate?: CertificateDetailResponseModel;
    }) => void;
    okButtonTitle?: string;
    showCustomAttributes?: boolean;
    identifyRaProfile?: RaProfileSimplifiedModel;
};

export default function CertificateUploadDialog({
    onCancel,
    onUpload,
    okButtonTitle = 'Upload',
    showCustomAttributes = true,
    identifyRaProfile,
}: Readonly<Props>) {
    const dispatch = useDispatch();
    const identify = useOperationAttributes('identify', identifyRaProfile?.uuid, identifyRaProfile?.authorityInstanceUuid);

    const { preview, error, load, clear } = useUploadPreview(InspectedEntryKind.Certificate);
    const [fileContent, setFileContent] = useState('');

    const secondaryResourceCustomAttributes = useSelector(customAttributesSelectors.secondaryResourceCustomAttributes);

    useEffect(() => {
        if (showCustomAttributes) {
            dispatch(customAttributesActions.listSecondaryResourceCustomAttributes(Resource.Certificates));
        }
    }, [dispatch, showCustomAttributes]);

    const methods = useForm({
        mode: 'onTouched',
        defaultValues: {},
    });

    const { control, handleSubmit, formState } = methods;
    const allFormValues = useWatch({ control });

    const onSubmit = () => {
        onUpload({
            fileContent: fileContent,
            customAttributes: showCustomAttributes
                ? collectFormAttributes('customUploadCertificate', secondaryResourceCustomAttributes, allFormValues)
                : [],
            identifyAttributes: identify.collect(allFormValues),
            certificate: preview,
        });
    };

    const attributeTabs = [
        ...(showCustomAttributes
            ? [
                  {
                      title: 'Custom Attributes',
                      content: <AttributeEditor id="customUploadCertificate" attributeDescriptors={secondaryResourceCustomAttributes} />,
                  },
              ]
            : []),
        ...(identify.descriptors.length > 0
            ? [{ title: 'Identify Attributes', content: <OperationAttributesEditor attributes={identify} /> }]
            : []),
    ];

    return (
        <FormProvider {...methods}>
            <form onSubmit={handleSubmit(onSubmit)}>
                <div className="space-y-4">
                    <FileUpload
                        editable
                        fileType={'certificate'}
                        error={error}
                        // The content being replaced must be neither shown nor uploadable.
                        onContentChange={() => {
                            setFileContent('');
                            clear();
                        }}
                        onFileContentLoaded={(fileContent) => {
                            setFileContent(fileContent);
                            load(fileContent);
                        }}
                    />

                    {preview && <CertificateAttributes certificate={preview} />}

                    {attributeTabs.length > 0 && <TabLayout noBorder tabs={attributeTabs} onlyActiveTabContent={false} />}

                    <Container className="flex-row justify-end modal-footer" gap={4}>
                        <Button variant="outline" onClick={onCancel} disabled={formState.isSubmitting} type="button">
                            Cancel
                        </Button>
                        <ProgressButton
                            title={okButtonTitle}
                            inProgressTitle={okButtonTitle}
                            inProgress={formState.isSubmitting}
                            disabled={!formState.isValid || !fileContent || identify.isFetching}
                        />
                    </Container>
                </div>
            </form>
        </FormProvider>
    );
}
