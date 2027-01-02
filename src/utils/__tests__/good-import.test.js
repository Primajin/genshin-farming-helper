import {describe, expect, test} from 'vitest';
import {
	applyGoodImport,
	normalizeMaterialKey,
	parseGoodPayload,
} from 'utils/good-import.js';
import {materialTypes} from 'constants/index.js';

const sampleMaterials = {
	buildingMaterials: [
		{id: 101_001, name: 'Iron Chunk', sortRank: 301},
	],
	characterAscensionMaterials: [
		{
			id: 104_121, name: 'Varunada Lazurite Sliver', rarity: 2, sortRank: 12_121,
		},
		{
			id: 104_122, name: 'Varunada Lazurite Fragment', rarity: 3, sortRank: 12_121,
		},
		{
			id: 104_123, name: 'Varunada Lazurite Chunk', rarity: 4, sortRank: 12_121,
		},
		{
			id: 104_124, name: 'Varunada Lazurite Gemstone', rarity: 5, sortRank: 12_121,
		},
	],
	characterLVLMaterials: [
		{
			id: 113_003, name: 'Dvalin\'s Plume', rarity: 5, sortRank: 11_101,
		},
	],
	characterWeaponEnhancementMaterials: [
		{
			id: 112_002, name: 'Slime Condensate', rarity: 1, sortRank: 10_101,
		},
		{
			id: 112_003, name: 'Slime Secretions', rarity: 2, sortRank: 10_101,
		},
		{
			id: 112_004, name: 'Slime Concentrate', rarity: 3, sortRank: 10_101,
		},
	],
	fish: [
		{
			id: 131_002, name: 'Sweet-Flower Medaka', rarity: 3, sortRank: 341,
		},
		{
			id: 131_036, name: 'Maintenance Mek: Gold Leader', rarity: 3, sortRank: 341,
		},
	],
	localSpecialties: [
		{id: 100_021, name: 'Wolfhook', sortRank: 311},
	],
	talentMaterials: [
		{
			id: 104_301, name: 'Teachings of Freedom', rarity: 2, sortRank: 13_101,
		},
		{
			id: 104_302, name: 'Guide to Freedom', rarity: 3, sortRank: 13_101,
		},
		{
			id: 104_303, name: 'Philosophies of Freedom', rarity: 4, sortRank: 13_101,
		},
	],
	weaponMaterials: [
		{
			id: 114_001, name: 'Tile of Decarabian\'s Tower', rarity: 2, sortRank: 15_101,
		},
		{
			id: 114_002, name: 'Debris of Decarabian\'s City', rarity: 3, sortRank: 15_101,
		},
		{
			id: 114_003, name: 'Fragment of Decarabian\'s Epic', rarity: 4, sortRank: 15_101,
		},
		{
			id: 114_004, name: 'Scattered Piece of Decarabian\'s Dream', rarity: 5, sortRank: 15_101,
		},
	],
	wood: [
		{
			id: 101_301, name: 'Birch Wood', rarity: 1, sortRank: 330,
		},
	],
};

describe('normalizeMaterialKey', () => {
	test('normalizes punctuation, spaces, apostrophes, and casing identically to GOOD keys', () => {
		expect(normalizeMaterialKey('Dvalin\'s Plume')).toBe(normalizeMaterialKey('DvalinsPlume'));
		expect(normalizeMaterialKey('Teachings of Freedom')).toBe(normalizeMaterialKey('TeachingsOfFreedom'));
		expect(normalizeMaterialKey('Sweet-Flower Medaka')).toBe(normalizeMaterialKey('SweetFlowerMedaka'));
		expect(normalizeMaterialKey('Maintenance Mek: Gold Leader')).toBe(normalizeMaterialKey('MaintenanceMekGoldLeader'));
		expect(normalizeMaterialKey('Tile of Decarabian\'s Tower')).toBe(normalizeMaterialKey('TileOfDecarabiansTower'));
	});
});

describe('parseGoodPayload', () => {
	test('parses valid Inventory Kamera GOOD v2 JSON string', () => {
		const raw = JSON.stringify({
			format: 'GOOD',
			version: 2,
			source: 'Inventory_Kamera',
			materials: {
				TeachingsOfFreedom: 15,
				DvalinsPlume: 4.9,
				InvalidNegative: -1,
				InvalidString: '12',
			},
		});

		const parsed = parseGoodPayload(raw);
		expect(parsed).toEqual({
			version: 2,
			source: 'Inventory_Kamera',
			materials: {
				TeachingsOfFreedom: 15,
				DvalinsPlume: 4,
			},
		});
	});

	test('accepts already-parsed GOOD object without materials field', () => {
		const parsed = parseGoodPayload({format: 'GOOD', version: 3});
		expect(parsed).toEqual({
			version: 3,
			source: '',
			materials: {},
		});
	});

	test('rejects invalid JSON, wrong format, invalid version, and malformed materials', () => {
		expect(() => parseGoodPayload('{invalid')).toThrow('Invalid JSON syntax.');
		expect(() => parseGoodPayload('[]')).toThrow('GOOD payload must be a JSON object.');
		expect(() => parseGoodPayload({format: 'OTHER', version: 2})).toThrow('Unsupported format');
		expect(() => parseGoodPayload({format: 'GOOD', version: 0})).toThrow('Invalid GOOD version.');
		expect(() => parseGoodPayload({format: 'GOOD', version: 2, materials: []})).toThrow('Invalid "materials" field');
	});
});

describe('applyGoodImport', () => {
	test('updates existing tracked helpers matched by any tier ID and preserves goals', () => {
		const existingHelpers = {
			104_303: {
				category: materialTypes.TALENT,
				tierOne: 1,
				tierOneGoal: 9,
				tierOneLock: false,
				tierTwo: 2,
				tierTwoGoal: 63,
				tierTwoLock: false,
				tierThree: 0,
				tierThreeGoal: 114,
				tierThreeLock: false,
				tierFour: 0,
				tierFourGoal: '',
			},
			113_003: {
				category: materialTypes.LEVEL,
				tierOne: 1,
				tierOneGoal: 18,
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
		};

		const goodPayload = parseGoodPayload({
			format: 'GOOD',
			version: 2,
			source: 'Inventory_Kamera',
			materials: {
				TeachingsOfFreedom: 15,
				GuideToFreedom: 2,
				PhilosophiesOfFreedom: 7,
				DvalinsPlume: 12,
				Wolfhook: 50,
				Mora: 500_000,
			},
		});

		const result = applyGoodImport({
			goodPayload,
			materials: sampleMaterials,
			existingHelpers,
			addUntracked: false,
		});

		expect(result.updatedCount).toBe(2);
		expect(result.addedCount).toBe(0);
		expect(result.matchedMaterialCount).toBe(5);
		expect(result.ignoredCount).toBe(1);

		expect(result.helpers['104303']).toEqual({
			category: materialTypes.TALENT,
			tierOne: 15,
			tierOneGoal: 9,
			tierOneLock: true,
			tierTwo: 2,
			tierTwoGoal: 63,
			tierTwoLock: false,
			tierThree: 7,
			tierThreeGoal: 114,
			tierThreeLock: false,
			tierFour: 0,
			tierFourGoal: '',
		});

		expect(result.helpers['113003'].tierOne).toBe(12);
		expect(result.helpers['113003'].tierOneGoal).toBe(18);
		expect(result.helpers['100021']).toBeUndefined();
	});

	test('adds untracked materials with positive counts when addUntracked is enabled', () => {
		const goodPayload = parseGoodPayload({
			format: 'GOOD',
			version: 2,
			materials: {
				TileOfDecarabiansTower: 10,
				DebrisOfDecarabiansCity: 1,
				ScatteredPieceOfDecarabiansDream: 5,
				Wolfhook: 25,
				BirchWood: 0,
			},
		});

		const result = applyGoodImport({
			goodPayload,
			materials: sampleMaterials,
			existingHelpers: {},
			addUntracked: true,
		});

		expect(result.updatedCount).toBe(0);
		expect(result.addedCount).toBe(2);
		expect(result.helpers['114001']).toEqual({
			category: materialTypes.WEAPON,
			tierOne: 10,
			tierOneGoal: '',
			tierOneLock: true,
			tierTwo: 1,
			tierTwoGoal: '',
			tierTwoLock: false,
			tierThree: 0,
			tierThreeGoal: '',
			tierThreeLock: false,
			tierFour: 5,
			tierFourGoal: '',
		});
		expect(result.helpers['100021']).toMatchObject({
			category: materialTypes.LOCAL,
			tierOne: 25,
			tierOneLock: false,
		});
		expect(result.helpers['101301']).toBeUndefined();
	});
});
