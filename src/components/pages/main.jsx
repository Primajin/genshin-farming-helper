/* global window, document */
/** @jsxImportSource @emotion/react */
import {
	useCallback,
	useEffect,
	useState,
} from 'react';
import {Global, css} from '@emotion/react';
import materials from 'data';
import materialsRare from 'data-rare';
import presets from 'presets';
import storage from 'utils/local-storage.js';
import theme from 'theme/index.js';
import {breakpoints, up} from 'utils/theming.js';
import {fullscreenElement, toggleFullscreen} from 'utils/fullscreen.js';
import {applyGoodImport, parseGoodPayload} from 'utils/good-import.js';
import {getConsecutiveTierIds} from 'utils/materials.js';
import {releaseWakeLock, requestWakeLock} from 'utils/wake-lock.js';
import ItemCategories from 'components/organisms/item-categories.jsx';
import ImportModal from 'components/organisms/import-modal.jsx';
import PresetModal from 'components/organisms/preset-modal.jsx';
import FarmHelper from 'components/organisms/farm-helper.jsx';

const globalStyles = css`
	*, *::before, *::after {
		box-sizing: border-box;
	}

	body {
		background: transparent top center url("https://genshin.hoyoverse.com/_nuxt/img/poster.47f71d4.jpg") no-repeat fixed;
		background-size: cover;
		margin: 0;
		padding: 0;
		font-family: sans-serif;
		text-align: center;
		user-select: none;
	}

	.material-symbols-outlined {
		font-family: 'Material Symbols Outlined Variable', emoji;
		font-weight: normal;
		font-style: normal;
		font-size: 24px; /* Preferred icon size */
		display: inline-block;
		line-height: 1;
		text-transform: none;
		letter-spacing: normal;
		word-wrap: normal;
		white-space: nowrap;
		direction: ltr;

		/* Support for all WebKit browsers. */
		-webkit-font-smoothing: antialiased;
		/* Support for Safari and Chrome. */
		text-rendering: optimizeLegibility;

		/* Support for Firefox. */
		-moz-osx-font-smoothing: grayscale;

		/* Support for IE. */
		font-feature-settings: 'liga';

		cursor: pointer;

		font-variation-settings: 'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24;

		&.fill {
			font-variation-settings: 'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 24;
		}
	}

	input {
		clip: rect(0, 0, 0, 0);
		clip-path: inset(50%);
		height: 1px;
		overflow: hidden;
		position: absolute;
		white-space: nowrap;
		width: 1px;
	}

	main {
		position: absolute;
		top: 0;
		z-index: 1;
		left: 50%;
		margin: 0 auto;
		width: 100%;
		transform: translateX(-50%);
		padding: 15px 0;

		${up('sm')} {
			max-width: 90%;
		}

		${up('xl')} {
			max-width: ${breakpoints.get('xl')}px;
		}

		section {
			margin-top: 20px;
			min-width: 155px;

			&:empty {
				margin-top: 0;
			}
		}
	}
`;

const video = css`
	height: 100%;
	width: 100%;
	position: fixed;
	top: 0;
	z-index: 0;

	video {
		object-fit: cover;
		width: 100%;
		height: 100%;
	}
`;

const toggleFloat = css`
	margin: 0;
	transform: rotate(90deg);
`;

const metaKeys = css`
	margin: 0;
	position: absolute;
	top: 15px;
`;

const toggleWakeLock = css`
	left: 20px;
`;

const toggleFullScreen = css`
	right: 20px;
`;

const openImport = css`
	right: 60px;
`;

const helperList = css`
		display: flex;
		flex-wrap: wrap;
		justify-content: space-around;

		${up('md')} {
			justify-content: space-between;
		}
`;

const fab = css`
	position: fixed;
	bottom: 30px;
	right: 30px;
	width: 60px;
	height: 60px;
	border-radius: 50%;
	background: linear-gradient(135deg, ${theme.fab.start} 0%, ${theme.fab.end} 100%);
	color: white;
	border: none;
	box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
	cursor: pointer;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 32px;
	font-weight: bold;
	transition: all 0.3s ease;
	z-index: 999;

	&:hover {
		transform: scale(1.1);
		box-shadow: 0 6px 25px rgba(0, 0, 0, 0.5);
	}

	&:active {
		transform: scale(0.95);
	}
`;

const {actions} = theme;

// Helper function to create initial farm helpers from storage
function createInitialFarmHelpers() {
	const storageState = storage.load();
	const savedHelpers = storageState?.helpers;
	if (savedHelpers && Object.keys(savedHelpers).length > 0) {
		return Object.entries(savedHelpers).map(([itemId, config]) => ({
			itemId,
			config,
			category: config.category,
		}));
	}

	return [];
}

// Helper function to load initial presets from storage
function createInitialPresets() {
	const storageState = storage.load();
	return storageState?.presets ?? [];
}

export default function Main() {
	const [farmHelperData, setFarmHelperData] = useState(createInitialFarmHelpers);
	const [activePresets, setActivePresets] = useState(createInitialPresets);
	const [floatGroups, setFloatGroups] = useState(false);
	const [fullScreen, setFullScreen] = useState(false);
	const [wakeLockSentinel, setWakeLockSentinel] = useState(null);
	const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);
	const [isImportModalOpen, setIsImportModalOpen] = useState(false);
	const [importRevision, setImportRevision] = useState(0);

	const onRemove = itemId => {
		const storageState = storage.load();
		const savedHelpers = storageState?.helpers ?? {};
		delete savedHelpers[itemId];

		// Deactivate any presets that included this material
		const currentPresets = storageState?.presets ?? [];
		const newPresets = currentPresets.filter(presetKey => {
			const [type, presetIdString] = presetKey.split('.', 2);
			const presetId = Number(presetIdString);
			const preset = findPreset(type, presetId);
			if (!preset) {
				return false;
			}

			// Check if any item in this preset matches the removed helper
			return !preset.items.some(item => {
				const material = findMaterial(item.id);
				if (!material) {
					return false;
				}

				// Check exact match
				if (String(item.id) === itemId) {
					return true;
				}

				// Check multi-tier match (preset item might be a different tier of the same material)
				const tierIds = getConsecutiveTierIds(item.id, getAllMaterialsFlat());
				return tierIds.length > 1 ? String(tierIds[0]) === itemId : false;
			});
		});

		storage.save({...storageState, helpers: savedHelpers, presets: newPresets});
		setActivePresets(newPresets);
		setFarmHelperData(previousHelpers => previousHelpers.filter(previousHelper => previousHelper.itemId !== itemId));
	};

	// Create the FarmHelper components from the data
	const farmHelperList = farmHelperData.map(({itemId, config, category}) => {
		const goalKey = `${config?.tierOneGoal || ''}-${config?.tierTwoGoal || ''}-${config?.tierThreeGoal || ''}-${config?.tierFourGoal || ''}`;
		const key = `${itemId}-${goalKey}-${importRevision}`;

		return (
			<FarmHelper
				key={key}
				category={category}
				config={config}
				itemId={itemId}
				materials={materials}
				onRemove={onRemove}
			/>
		);
	});

	/**
	 * @typedef {object} ConfigObject
	 * @property {string} category Helper category.
	 * @property {number} tierOne Current tier-one count.
	 * @property {number | string} tierOneGoal Target tier-one count.
	 * @property {boolean} tierOneLock Whether tier one is locked.
	 * @property {number} tierTwo Current tier-two count.
	 * @property {number | string} tierTwoGoal Target tier-two count.
	 * @property {boolean} tierTwoLock Whether tier two is locked.
	 * @property {number} tierThree Current tier-three count.
	 * @property {number | string} tierThreeGoal Target tier-three count.
	 * @property {boolean} tierThreeLock Whether tier three is locked.
	 * @property {number} tierFour Current tier-four count.
	 * @property {number | string} tierFourGoal Target tier-four count.
	 */

	/**
	 Add a new helper with the given item.
	 @param {{config?: ConfigObject, itemId: string, category: string}} helper The helper definition to add.
	 */
	const addHelperWithItem = useCallback(helper => {
		const {config, itemId, category} = helper;

		const storageState = storage.load();
		const savedHelpers = storageState?.helpers ?? {};

		// If item already exists, don't add duplicate
		if (Object.hasOwn(savedHelpers, itemId)) {
			return;
		}

		// Create default config if not provided
		const defaultConfig = config || {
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
		};

		const newHelpers = {...savedHelpers, [itemId]: defaultConfig};
		storage.save({...storageState, helpers: newHelpers});

		setFarmHelperData(previousHelpers =>
			[
				...previousHelpers,
				{itemId, config: defaultConfig, category},
			]);
	}, []);

	/**
	 Handle radio-button clicks in the item picker. Unchecks the radio immediately so it can be re-selected after removal.
	 @param {React.ChangeEvent<HTMLInputElement>} event The radio-button change event.
	 */
	const onChange = event => {
		const itemName = event.target.value;
		const [category, itemId] = itemName.split('.', 2);
		// Uncheck immediately so the same radio can be re-selected if the helper is later removed
		event.target.checked = false;
		addHelperWithItem({itemId, category});
	};

	// Helper to get all materials as a flat array
	const getAllMaterialsFlat = () => [
		...materials.buildingMaterials,
		...materials.characterAscensionMaterials,
		...materials.characterLVLMaterials,
		...materials.characterWeaponEnhancementMaterials,
		...materials.fish,
		...materials.localSpecialties,
		...materials.talentMaterials,
		...materials.weaponMaterials,
		...materials.wood,
	];

	// Helper to find material by ID
	const findMaterial = materialId => getAllMaterialsFlat().find(m => m.id === materialId);

	// Helper to find material category by ID
	const findMaterialCategory = materialId => {
		const material = findMaterial(materialId);
		if (!material) {
			return null;
		}

		// Determine category based on material type
		if (materials.talentMaterials.includes(material)) {
			return 'TALENT';
		}

		if (materials.weaponMaterials.includes(material)) {
			return 'WEAPON';
		}

		if (materials.characterWeaponEnhancementMaterials.includes(material)) {
			return 'ENHANCEMENT';
		}

		if (materials.characterAscensionMaterials.includes(material)) {
			return 'ASCENSION';
		}

		if (materials.characterLVLMaterials.includes(material)) {
			return 'LEVEL';
		}

		if (materials.localSpecialties.includes(material)) {
			return 'LOCAL';
		}

		if (materials.fish.includes(material)) {
			return 'FISH';
		}

		if (materials.wood.includes(material)) {
			return 'WOOD';
		}

		return materials.buildingMaterials.includes(material) ? 'BUILDING' : null;
	};

	// Helper to group preset items by sortRank and process them
	const groupPresetItems = presetItems => {
		const grouped = {};

		for (const item of presetItems) {
			const material = findMaterial(item.id);
			if (!material) {
				continue;
			}

			const {sortRank} = material;
			// Group by sortRank only (not item.id) to combine tiers of the same material
			const groupKey = String(sortRank);
			grouped[groupKey] ||= [];

			grouped[groupKey].push({
				...item,
				rarity: Number(material.rarity),
			});
		}

		// For each group, find the highest rarity item to use as the base
		const processed = [];
		for (const items of Object.values(grouped)) {
			const uniqueRarities = new Set(items.map(item => item.rarity));
			const hasDifferentRarities = uniqueRarities.size > 1;

			if (hasDifferentRarities) {
				items.sort((a, b) => b.rarity - a.rarity);

				const highestTier = items[0];
				const lowestTier = items.at(-1);
				const category = findMaterialCategory(highestTier.id);

				if (!category) {
					continue;
				}

				processed.push({
					id: lowestTier.id, // Use lowest tier ID as the canonical key
					category,
					tiers: items.map((item, index) => ({
						tierIndex: items.length - 1 - index, // Reverse: lowest rarity = tier 0
						count: item.count,
					})),
				});
			} else {
				for (const item of items) {
					const category = findMaterialCategory(item.id);
					if (category) {
						processed.push({
							id: item.id,
							category,
							tiers: [{
								tierIndex: 0,
								count: item.count,
							}],
						});
					}
				}
			}
		}

		return processed;
	};

	/**
	Convert the helpers object from storage into the array format used by React state.
	*/
	const rebuildHelperList = useCallback(savedHelpers => {
		const newHelpers = [];
		for (const [itemId, config] of Object.entries(savedHelpers)) {
			newHelpers.push({
				itemId,
				config,
				category: config.category,
			});
		}

		return newHelpers;
	}, []);

	// Helper to find preset by type and ID
	const findPreset = useCallback((type, id) => {
		if (type === 'character') {
			return presets.characters.find(c => c.id === id);
		}

		return type === 'weapon' ? presets.weapons.find(w => w.id === id) : presets.fishingRods.find(r => r.id === id);
	}, []);

	// Helper to find if any tier of a material exists in helpers
	const findExistingHelperForMaterial = (savedHelpers, materialId) => {
		const materialIdString = String(materialId);

		// First check exact match
		if (Object.hasOwn(savedHelpers, materialIdString)) {
			return {itemId: materialIdString, helper: savedHelpers[materialIdString]};
		}

		// For multi-tier materials, check all tiers
		// Multi-tier materials have consecutive IDs (e.g., 104101, 104102, 104103, 104104)
		const material = findMaterial(materialId);
		if (!material) {
			return null;
		}

		const tierIds = getConsecutiveTierIds(materialId, getAllMaterialsFlat());

		// Only check other tiers if this is a multi-tier material
		if (tierIds.length <= 1) {
			return null;
		}

		for (const tierId of tierIds) {
			const tierIdString = String(tierId);
			if (tierIdString !== materialIdString && Object.hasOwn(savedHelpers, tierIdString)) {
				return {itemId: tierIdString, helper: savedHelpers[tierIdString]};
			}
		}

		return null;
	};

	/**
	Add or remove a preset's materials from the helpers object (mutates `savedHelpers` in place).
	*/
	const applyPresetToHelpers = useCallback((preset, isAdding, savedHelpers) => {
		const groupedItems = groupPresetItems(preset.items);
		let isHelpersModified = false;

		if (isAdding) {
			for (const groupedItem of groupedItems) {
				const itemId = String(groupedItem.id);
				const {category, tiers} = groupedItem;
				const existing = findExistingHelperForMaterial(savedHelpers, groupedItem.id);

				if (existing) {
					const tierFields = ['tierOneGoal', 'tierTwoGoal', 'tierThreeGoal', 'tierFourGoal'];
					const updatedConfig = {...existing.helper};

					for (const tier of tiers) {
						const currentGoal = existing.helper[tierFields[tier.tierIndex]] || 0;
						updatedConfig[tierFields[tier.tierIndex]] = currentGoal + tier.count;
					}

					savedHelpers[existing.itemId] = updatedConfig;
				} else {
					savedHelpers[itemId] = {
						category,
						tierFour: 0,
						tierFourGoal: tiers.find(t => t.tierIndex === 3)?.count || '',
						tierOne: 0,
						tierOneGoal: tiers.find(t => t.tierIndex === 0)?.count || '',
						tierOneLock: false,
						tierThree: 0,
						tierThreeGoal: tiers.find(t => t.tierIndex === 2)?.count || '',
						tierThreeLock: false,
						tierTwo: 0,
						tierTwoGoal: tiers.find(t => t.tierIndex === 1)?.count || '',
						tierTwoLock: false,
					};
				}

				isHelpersModified = true;
			}
		} else {
			for (const groupedItem of groupedItems) {
				const existing = findExistingHelperForMaterial(savedHelpers, groupedItem.id);

				if (!existing) {
					continue;
				}

				const tierFields = ['tierOneGoal', 'tierTwoGoal', 'tierThreeGoal', 'tierFourGoal'];
				const updatedConfig = {...existing.helper};

				for (const tier of groupedItem.tiers) {
					const currentGoal = existing.helper[tierFields[tier.tierIndex]] || 0;
					const newGoal = Math.max(0, currentGoal - tier.count);
					updatedConfig[tierFields[tier.tierIndex]] = newGoal === 0 ? '' : newGoal;
				}

				const hasProgress = updatedConfig.tierOne || updatedConfig.tierTwo
					|| updatedConfig.tierThree || updatedConfig.tierFour;
				const hasAnyGoal = updatedConfig.tierOneGoal || updatedConfig.tierTwoGoal
					|| updatedConfig.tierThreeGoal || updatedConfig.tierFourGoal;

				if (!hasProgress && !hasAnyGoal) {
					delete savedHelpers[existing.itemId];
				} else {
					savedHelpers[existing.itemId] = updatedConfig;
				}

				isHelpersModified = true;
			}
		}

		return isHelpersModified;
	}, [groupPresetItems, findExistingHelperForMaterial]);

	/**
	Toggle a preset on/off. Loads storage once, computes all changes, then saves atomically.
	*/
	const onPresetChange = useCallback(event => {
		const {value} = event.target;
		const [type, presetIdString] = value.split('.', 2);
		const presetId = Number(presetIdString);

		const preset = findPreset(type, presetId);
		if (!preset) {
			return;
		}

		// Load storage ONCE - all modifications happen on this snapshot
		const storageState = storage.load();
		const currentPresets = storageState?.presets ?? [];
		const wasActive = currentPresets.includes(value);
		const isAdding = !wasActive;

		// Compute new presets list
		const newPresets = wasActive
			? currentPresets.filter(p => p !== value)
			: [...currentPresets, value];

		// Compute new helpers
		const savedHelpers = storageState?.helpers ? {...storageState.helpers} : {};
		applyPresetToHelpers(preset, isAdding, savedHelpers);

		// Save everything atomically
		storage.save({...storageState, presets: newPresets, helpers: savedHelpers});

		// Update React state
		setActivePresets(newPresets);
		setFarmHelperData(rebuildHelperList(savedHelpers));
	}, [findPreset, applyPresetToHelpers, rebuildHelperList]);

	const onGoodImport = useCallback((jsonText, {addUntracked}) => {
		const goodPayload = parseGoodPayload(jsonText);
		const storageState = storage.load();
		const existingHelpers = storageState?.helpers ?? {};
		const result = applyGoodImport({
			goodPayload,
			materials,
			existingHelpers,
			addUntracked,
		});

		if (result.updatedCount > 0 || result.addedCount > 0) {
			storage.save({...storageState, helpers: result.helpers});
			setFarmHelperData(rebuildHelperList(result.helpers));
			setImportRevision(previous => previous + 1);
		}

		return result;
	}, [rebuildHelperList]);

	// Initialize empty storage on first mount if nothing has been saved yet
	useEffect(() => {
		if (!storage.load()) {
			storage.save({});
		}
	}, []);

	useEffect(() => {
		const setFullScreenState = () => {
			document.fullscreenElement = fullscreenElement;
			const isFullScreen = document.fullscreenElement !== null;
			setFullScreen(isFullScreen);
		};

		// Register eventListener once
		document.addEventListener('fullscreenchange', setFullScreenState);

		return () => {
			document.removeEventListener('fullscreenchange', setFullScreenState);
		};
	}, []);

	const isWidthLarger768 = window?.innerWidth > 768;

	const handleWakeLock = async () => {
		if (wakeLockSentinel) {
			const releasedWakeLockSentinel = await releaseWakeLock(wakeLockSentinel);
			setWakeLockSentinel(releasedWakeLockSentinel);
		} else {
			const requestedWakeLockSentinel = await requestWakeLock(wakeLockSentinel);
			setWakeLockSentinel(requestedWakeLockSentinel);
		}
	};

	const handleFullscreen = () => {
		toggleFullscreen();
	};

	const hasItems = farmHelperList.length > 0;

	const handleFloatChange = () => {
		setFloatGroups(!floatGroups);
	};

	const disabledKeys = farmHelperData.flatMap(({itemId}) => {
		const tierIds = getConsecutiveTierIds(Number(itemId), getAllMaterialsFlat());
		return tierIds.map(String);
	});

	const videoBackground
		= (
			<div css={video}>
				<video disablePictureInPicture disableRemotePlayback autoPlay loop muted poster='https://genshin.hoyoverse.com/_nuxt/img/poster.47f71d4.jpg'>
					<source src='https://genshin.hoyoverse.com/_nuxt/videos/bg.3e78e80.mp4' type='audio/mp4'/>
				</video>
			</div>
		);

	const stackToggle = (
		<button
			className='material-symbols-outlined'
			css={[actions, toggleFloat]}
			title={floatGroups ? 'Click to stack items' : 'Click to float items'}
			aria-label={floatGroups ? 'Stack items' : 'Float items'}
			type='button'
			onClick={handleFloatChange}
		>
			{floatGroups ? 'full_stacked_bar_chart' : 'stacked_bar_chart'}
		</button>
	);

	return (
		<>
			<Global styles={globalStyles}/>
			{isWidthLarger768 ? videoBackground : null}
			<main>
				{!isWidthLarger768 && (
					<button
						className='material-symbols-outlined'
						css={[actions, metaKeys, toggleWakeLock]}
						title={wakeLockSentinel ? 'Allow screen to sleep' : 'Keep screen awake'}
						aria-label={wakeLockSentinel ? 'Allow screen to sleep' : 'Keep screen awake'}
						type='button'
						onClick={handleWakeLock}
					>
						{wakeLockSentinel ? 'bedtime' : 'bedtime_off'}
					</button>
				)}
				<button
					className='material-symbols-outlined'
					css={[actions, metaKeys, openImport]}
					title='Import .GOOD inventory'
					aria-label='Import .GOOD inventory'
					type='button'
					onClick={() => setIsImportModalOpen(true)}
				>
					upload_file
				</button>
				<button
					className='material-symbols-outlined'
					css={[actions, metaKeys, toggleFullScreen]}
					title={fullScreen ? 'Exit fullscreen' : 'Make fullscreen'}
					aria-label={fullScreen ? 'Exit fullscreen' : 'Make fullscreen'}
					type='button'
					onClick={handleFullscreen}
				>
					{fullScreen ? 'fullscreen_exit' : 'fullscreen'}
				</button>
				{hasItems ? stackToggle : null}
				<div css={floatGroups ? helperList : undefined}>
					{farmHelperList}
					{hasItems ? Array.from({length: 6}, (_, index) => <section key={`spacer-${index}`}/>) : null}
				</div>
				<ItemCategories list={disabledKeys} materials={materialsRare} onChangeProp={onChange}/>
			</main>
			<button
				css={fab}
				type='button'
				title='Add preset'
				aria-label='Add preset'
				onClick={() => setIsPresetModalOpen(true)}
			>
				+
			</button>
			<PresetModal
				isOpen={isPresetModalOpen}
				activePresets={activePresets}
				onClose={() => setIsPresetModalOpen(false)}
				onPresetChange={onPresetChange}
			/>
			<ImportModal
				isOpen={isImportModalOpen}
				hasTrackedItems={hasItems}
				onClose={() => setIsImportModalOpen(false)}
				onImport={onGoodImport}
			/>
		</>
	);
}
