import { expect, test } from '../../../../playwright/ct-test';
import UseSignatureWidgetsTestWrapper from './UseSignatureWidgetsTestWrapper';

test.describe('useSignatureWidgets', () => {
    test('keeps the widgets of the page shown when a read of the page shown before finishes later', async ({ mount }) => {
        const component = await mount(<UseSignatureWidgetsTestWrapper />);
        await component.getByRole('button', { name: 'Show page 2' }).click();

        await component.getByRole('button', { name: 'Finish reading page 2' }).click();
        await expect(component.getByTestId('widgets')).toHaveText('Page2Signature');
        await component.getByRole('button', { name: 'Finish reading page 1' }).click();
        await expect(component.getByTestId('widgets')).toHaveText('Page2Signature');
    });
});
