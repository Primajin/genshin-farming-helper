import {materialTypes} from 'constants/index.js';

const CATEGORY_ENTRIES = [
	['talentMaterials', materialTypes.TALENT],
	['weaponMaterials', materialTypes.WEAPON],
	['characterWeaponEnhancementMaterials', materialTypes.ENHANCEMENT],
	['characterAscensionMaterials', materialTypes.ASCENSION],
	['characterLVLMaterials', materialTypes.LEVEL],
	['localSpecialties', materialTypes.LOCAL],
	['fish', materialTypes.FISH],
	['wood', materialTypes.WOOD],
	['buildingMaterials', materialTypes.BUILDING],
];

const MULTI_TIER_CATEGORIES = new Set([
	materialTypes.ENHANCEMENT,
	materialTypes.WEAPON,
	materialTypes.TALENT,
	materialTypes.ASCENSION,
]);

const TIER_VALUE_FIELDS = ['tierOne', 'tierTwo', 'tierThree', 'tierFour'];
const TIER_LOCK_FIELDS = ['tierOneLock', 'tierTwoLock', 'tierThreeLock'];

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 Normalize a material name or GOOD key into a lowercase alphanumeric lookup key.
 @param {string} name The material name or GOOD key.
 @returns {string} Normalized alphanumeric key.
 */
export const normalizeMaterialKey = name => String(name)
	.normalize('NFD')
	.replaceAll(/\p{Diacritic}/gv, '')
	.replaceAll(/[^0-9a-z]/giv, '')
	.toLowerCase();

/**
 Parse and validate a GOOD (Genshin Open Object Description) JSON payload.
 @param {string | object} input Raw JSON text or parsed GOOD object.
 @returns {{version: number, source: string, materials: Record<string, number>}} Parsed GOOD payload.
 */
export const parseGoodPayload = input => {
	let parsed;
	if (typeof input === 'string') {
		try {
			parsed = JSON.parse(input);
		} catch {
			throw new Error('Invalid JSON syntax.');
		}
	} else {
		parsed = input;
	}

	if (!isPlainObject(parsed)) {
		throw new Error('GOOD payload must be a JSON object.');
	}

	if (parsed.format !== 'GOOD') {
		throw new Error('Unsupported format: expected "format": "GOOD".');
	}

	if (typeof parsed.version !== 'number' || !Number.isFinite(parsed.version) || parsed.version < 1) {
		throw new Error('Invalid GOOD version.');
	}

	const rawMaterials = parsed.materials;
	if (rawMaterials !== undefined && !isPlainObject(rawMaterials)) {
		throw new Error('Invalid "materials" field: expected an object mapping material keys to counts.');
	}

	const materials = {};
	if (rawMaterials) {
		for (const [key, count] of Object.entries(rawMaterials)) {
			if (typeof count === 'number' && Number.isFinite(count) && count >= 0) {
				materials[key] = Math.floor(count);
			}
		}
	}

	return {
		version: parsed.version,
		source: typeof parsed.source === 'string' ? parsed.source : '',
		materials,
	};
};

const createEmptyHelperConfig = category => ({
	category,
	tierFour: 0,
	tierFourGoal: '',
	tierOne: 0,
	tierOneGoal: '',
	tierOneLock: false,
	tierThree: 0,
	tierThreeGoal: '',
	tierThreeLock: false,
	tierTwo: 0,
	tierTwoGoal: '',
	tierTwoLock: false,
});

const buildMaterialIndex = materials => {
	const byNormalizedName = new Map();
	const allMaterials = [];

	for (const [collectionKey, category] of CATEGORY_ENTRIES) {
		const list = materials?.[collectionKey] ?? [];
		for (const material of list) {
			allMaterials.push({material, category});
			const key = normalizeMaterialKey(material.name);
			if (!byNormalizedName.has(key)) {
				byNormalizedName.set(key, {material, category});
			}
		}
	}

	return {byNormalizedName, allMaterials};
};

const getTierGroup = (entry, allMaterials) => {
	if (!MULTI_TIER_CATEGORIES.has(entry.category)) {
		return [entry.material];
	}

	return allMaterials
		.filter(candidate => candidate.material.sortRank === entry.material.sortRank)
		.map(candidate => candidate.material)
		.toSorted((a, b) => a.id - b.id);
};

/**
 Apply parsed GOOD material counts onto saved farming helpers.
 @param {{
	goodPayload: {materials: Record<string, number>},
	materials: object,
	existingHelpers?: Record<string, object>,
	addUntracked?: boolean,
 }} options Parameters controlling how parsed GOOD data is merged into helpers.
 @returns {{
	helpers: Record<string, object>,
	updatedCount: number,
	addedCount: number,
	matchedMaterialCount: number,
	ignoredCount: number,
 }} Updated helpers map and import summary counts.
 */
export const applyGoodImport = ({
	goodPayload,
	materials,
	existingHelpers = {},
	addUntracked = false,
}) => {
	const {byNormalizedName, allMaterials} = buildMaterialIndex(materials);
	const groupedUpdates = new Map();
	let matchedMaterialCount = 0;
	let ignoredCount = 0;

	for (const [rawKey, count] of Object.entries(goodPayload.materials ?? {})) {
		const entry = byNormalizedName.get(normalizeMaterialKey(rawKey));
		if (!entry) {
			ignoredCount += 1;
			continue;
		}

		matchedMaterialCount += 1;
		const tiers = getTierGroup(entry, allMaterials);
		const tierIndex = tiers.findIndex(item => item.id === entry.material.id);
		if (tierIndex === -1 || tierIndex >= TIER_VALUE_FIELDS.length) {
			continue;
		}

		const groupId = String(tiers[0].id);
		if (!groupedUpdates.has(groupId)) {
			groupedUpdates.set(groupId, {
				category: entry.category,
				tiers,
				tierCounts: new Map(),
			});
		}

		groupedUpdates.get(groupId).tierCounts.set(tierIndex, count);
	}

	const nextHelpers = {...existingHelpers};
	let updatedCount = 0;
	let addedCount = 0;

	for (const [groupId, group] of groupedUpdates) {
		const existingKey = group.tiers
			.map(item => String(item.id))
			.find(id => Object.hasOwn(nextHelpers, id));

		if (existingKey) {
			const updatedConfig = {...nextHelpers[existingKey]};
			for (const [tierIndex, count] of group.tierCounts) {
				updatedConfig[TIER_VALUE_FIELDS[tierIndex]] = count;
				if (tierIndex < group.tiers.length - 1 && count >= 3) {
					updatedConfig[TIER_LOCK_FIELDS[tierIndex]] = true;
				}
			}

			nextHelpers[existingKey] = updatedConfig;
			updatedCount += 1;
		} else if (addUntracked) {
			const hasPositiveCount = group.tierCounts.values().some(count => count > 0);
			if (!hasPositiveCount) {
				continue;
			}

			const newConfig = createEmptyHelperConfig(group.category);
			for (const [tierIndex, count] of group.tierCounts) {
				newConfig[TIER_VALUE_FIELDS[tierIndex]] = count;
				if (tierIndex < group.tiers.length - 1 && count >= 3) {
					newConfig[TIER_LOCK_FIELDS[tierIndex]] = true;
				}
			}

			nextHelpers[groupId] = newConfig;
			addedCount += 1;
		}
	}

	return {
		helpers: nextHelpers,
		updatedCount,
		addedCount,
		matchedMaterialCount,
		ignoredCount,
	};
};
