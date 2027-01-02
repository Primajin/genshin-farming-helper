import {
	act,
	fireEvent,
	render,
	screen,
} from '@testing-library/react';
import {
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from 'vitest';
import Main from 'components/pages/main.jsx';
import storage from 'utils/local-storage.js';

vi.mock('data', async () => {
	const {materials} = await vi.importActual('__tests__/__mocks__/data.js');
	return {
		default: {
			...materials,
		},
	};
});

vi.mock('data-rare', async () => {
	const {materialsRare} = await vi.importActual('__tests__/__mocks__/data.js');
	return {
		default: {
			...materialsRare,
		},
	};
});

vi.mock('presets', async () => {
	const {presets} = await vi.importActual('__tests__/__mocks__/presets.js');
	return {
		default: {
			...presets,
		},
	};
});

describe('GOOD inventory import', () => {
	beforeEach(() => {
		localStorage.clear();
	});

	test('imports pasted GOOD JSON when tracker is empty and preserves multi-tier counts', async () => {
		render(<Main/>);

		await act(() => {
			fireEvent.click(screen.getByLabelText('Import .GOOD inventory'));
		});

		const textarea = screen.getByLabelText('GOOD JSON content');
		const checkbox = screen.getByLabelText('Also add untracked materials from file');
		expect(checkbox.checked).toBe(true);

		const goodJson = JSON.stringify({
			format: 'GOOD',
			version: 2,
			source: 'Inventory_Kamera',
			materials: {
				TeachingsOfFreedom: 15,
				GuideToFreedom: 10,
				PhilosophiesOfFreedom: 4,
				DvalinsPlume: 6,
			},
		});

		await act(() => {
			fireEvent.change(textarea, {target: {value: goodJson}});
		});

		await act(() => {
			fireEvent.click(screen.getByRole('button', {name: 'Import'}));
		});

		expect(screen.getByRole('status').textContent).toBe('Import complete: added 2.');

		const saved = storage.load();
		expect(saved.helpers['104301']).toMatchObject({
			category: 'TALENT',
			tierOne: 15,
			tierOneLock: true,
			tierTwo: 10,
			tierTwoLock: true,
			tierThree: 4,
		});
		expect(saved.helpers['113003']).toMatchObject({
			category: 'LEVEL',
			tierOne: 6,
		});

		await act(() => {
			fireEvent.click(screen.getByLabelText('Close modal'));
		});

		const values = screen.getAllByTestId(/value-tier-/v).map(node => node.textContent);
		expect(values).toEqual(['15', '10', '4', '6']);
	});

	test('updates existing tracked items without adding untracked materials by default', async () => {
		storage.save({
			helpers: {
				104_303: {
					category: 'TALENT',
					tierOne: 0,
					tierOneGoal: 9,
					tierOneLock: false,
					tierTwo: 0,
					tierTwoGoal: 63,
					tierTwoLock: false,
					tierThree: 0,
					tierThreeGoal: 114,
					tierThreeLock: false,
					tierFour: 0,
					tierFourGoal: '',
				},
			},
		});

		render(<Main/>);

		expect(screen.getAllByTestId(/value-tier-/v).map(node => node.textContent)).toEqual(['0', '0', '0']);

		await act(() => {
			fireEvent.click(screen.getByLabelText('Import .GOOD inventory'));
		});

		const checkbox = screen.getByLabelText('Also add untracked materials from file');
		expect(checkbox.checked).toBe(false);

		const goodJson = JSON.stringify({
			format: 'GOOD',
			version: 2,
			source: 'Inventory_Kamera',
			materials: {
				TeachingsOfFreedom: 12,
				GuideToFreedom: 5,
				PhilosophiesOfFreedom: 2,
				Wolfhook: 30,
			},
		});

		await act(() => {
			fireEvent.change(screen.getByLabelText('GOOD JSON content'), {target: {value: goodJson}});
		});

		await act(() => {
			fireEvent.click(screen.getByRole('button', {name: 'Import'}));
		});

		expect(screen.getByRole('status').textContent).toBe('Import complete: updated 1.');
		expect(screen.getAllByTitle('Remove item')).toHaveLength(1);
		expect(screen.getAllByTestId(/value-tier-/v).map(node => node.textContent)).toEqual(['12', '5', '2']);
		expect(storage.load().helpers['104303'].tierThreeGoal).toBe(114);
	});

	test('imports GOOD data from a selected .good file', async () => {
		render(<Main/>);

		await act(() => {
			fireEvent.click(screen.getByLabelText('Import .GOOD inventory'));
		});

		const fileContent = JSON.stringify({
			format: 'GOOD',
			version: 2,
			source: 'Inventory_Kamera',
			materials: {
				Wolfhook: 19,
			},
		});
		const file = new File([fileContent], 'genshinData_GOOD_2026_01_01.good', {type: 'application/json'});
		const fileInput = screen.getByLabelText(/Choose \.GOOD/v);

		await act(async () => {
			fireEvent.change(fileInput, {target: {files: [file]}});
		});

		expect(screen.getByText('genshinData_GOOD_2026_01_01.good')).toBeTruthy();

		await act(() => {
			fireEvent.click(screen.getByRole('button', {name: 'Import'}));
		});

		expect(screen.getByRole('status').textContent).toBe('Import complete: added 1.');
		expect(storage.load().helpers['100021'].tierOne).toBe(19);
	});

	test('shows validation errors for invalid JSON and non-GOOD payloads', async () => {
		render(<Main/>);

		await act(() => {
			fireEvent.click(screen.getByLabelText('Import .GOOD inventory'));
		});

		const textarea = screen.getByLabelText('GOOD JSON content');
		const importButton = screen.getByRole('button', {name: 'Import'});

		await act(() => {
			fireEvent.change(textarea, {target: {value: 'not valid json'}});
		});
		await act(() => {
			fireEvent.click(importButton);
		});
		expect(screen.getByRole('alert').textContent).toBe('Invalid JSON syntax.');

		await act(() => {
			fireEvent.change(textarea, {target: {value: JSON.stringify({format: 'UNKNOWN', version: 1})}});
		});
		await act(() => {
			fireEvent.click(importButton);
		});
		expect(screen.getByRole('alert').textContent).toContain('Unsupported format');
	});

	test('shows helpful message when no tracked or supported materials match', async () => {
		storage.save({
			helpers: {
				100_021: {
					category: 'LOCAL',
					tierOne: 3,
					tierOneGoal: '',
					tierOneLock: false,
					tierTwo: 0,
					tierTwoGoal: '',
					tierTwoLock: false,
					tierThree: 0,
					tierThreeGoal: '',
					tierThreeLock: false,
					tierFour: 0,
					tierFourGoal: '',
				},
			},
		});

		render(<Main/>);

		await act(() => {
			fireEvent.click(screen.getByLabelText('Import .GOOD inventory'));
		});

		const textarea = screen.getByLabelText('GOOD JSON content');
		const importButton = screen.getByRole('button', {name: 'Import'});

		await act(() => {
			fireEvent.change(textarea, {
				target: {
					value: JSON.stringify({
						format: 'GOOD',
						version: 2,
						materials: {DvalinsPlume: 5},
					}),
				},
			});
		});
		await act(() => {
			fireEvent.click(importButton);
		});
		expect(screen.getByRole('status').textContent).toContain('No tracked items matched');

		await act(() => {
			fireEvent.change(textarea, {
				target: {
					value: JSON.stringify({
						format: 'GOOD',
						version: 2,
						materials: {Mora: 100_000},
					}),
				},
			});
		});
		await act(() => {
			fireEvent.click(importButton);
		});
		expect(screen.getByRole('status').textContent).toContain('No supported materials were found');
	});
});
