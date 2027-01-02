/** @jsxImportSource @emotion/react */
import PropTypes from 'prop-types';
import {useState} from 'react';
import {css} from '@emotion/react';
import theme from 'theme';
import ModalDialog from 'components/organisms/modal-dialog.jsx';

const body = css`
	padding: 20px;
	text-align: left;
	color: ${theme.text};
	display: flex;
	flex-direction: column;
	gap: 14px;
`;

const description = css`
	margin: 0;
	font-size: 14px;
	line-height: 1.5;
`;

const fileRow = css`
	display: flex;
	align-items: center;
	gap: 12px;
	flex-wrap: wrap;
`;

const fileLabel = css`
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 8px 14px;
	border-radius: 6px;
	border: 1px solid rgba(0, 0, 0, 0.3);
	background: ${theme.secondary};
	color: ${theme.text};
	font-size: 14px;
	font-weight: 600;
	cursor: pointer;

	&:hover {
		filter: brightness(0.96);
	}
`;

const fileNameText = css`
	font-size: 13px;
	word-break: break-all;
`;

const textarea = css`
	width: 100%;
	min-height: 150px;
	resize: vertical;
	background: #ffffff;
	border: 1px solid rgba(0, 0, 0, 0.3);
	border-radius: 6px;
	color: ${theme.text};
	font-family: monospace;
	font-size: 13px;
	padding: 10px;
	box-sizing: border-box;
`;

const checkboxRow = css`
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 14px;
	cursor: pointer;
`;

const visibleCheckbox = css`
	clip: auto;
	clip-path: none;
	height: 16px;
	overflow: visible;
	position: static;
	white-space: normal;
	width: 16px;
	cursor: pointer;
`;

const actionsRow = css`
	display: flex;
	justify-content: flex-end;
	gap: 10px;
`;

const primaryButton = css`
	background: linear-gradient(135deg, ${theme.fab.start} 0%, ${theme.fab.end} 100%);
	color: #ffffff;
	border: none;
	border-radius: 6px;
	padding: 9px 18px;
	font-size: 14px;
	font-weight: 600;
	cursor: pointer;

	&:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
`;

const errorMessage = css`
	margin: 0;
	padding: 10px 12px;
	border-radius: 6px;
	background: rgba(200, 40, 40, 0.12);
	color: #8b1a1a;
	font-size: 13px;
`;

const statusMessage = css`
	margin: 0;
	padding: 10px 12px;
	border-radius: 6px;
	background: rgba(76, 175, 80, 0.15);
	color: ${theme.successDark};
	font-size: 13px;
`;

const formatSummary = result => {
	const totalChanged = result.updatedCount + result.addedCount;
	if (totalChanged === 0) {
		return result.matchedMaterialCount > 0
			? 'No tracked items matched. Enable "Also add untracked materials" to add items from this file.'
			: 'No supported materials were found in this GOOD file.';
	}

	const parts = [
		result.updatedCount > 0 ? `updated ${result.updatedCount}` : null,
		result.addedCount > 0 ? `added ${result.addedCount}` : null,
	].filter(Boolean);

	return `Import complete: ${parts.join(', ')}.`;
};

function ImportModal({isOpen, onClose, onImport, hasTrackedItems}) {
	const [jsonText, setJsonText] = useState('');
	const [fileName, setFileName] = useState('');
	const [addUntrackedOverride, setAddUntrackedOverride] = useState(null);
	const [error, setError] = useState('');
	const [status, setStatus] = useState('');

	const addUntracked = addUntrackedOverride ?? !hasTrackedItems;

	const handleClose = () => {
		setError('');
		setStatus('');
		setAddUntrackedOverride(null);
		onClose();
	};

	const handleFileChange = async event => {
		const file = event.target.files?.[0];
		if (!file) {
			return;
		}

		setError('');
		setStatus('');
		setFileName(file.name);

		try {
			const content = await file.text();
			setJsonText(content);
		} catch {
			setError('Could not read the selected file.');
		}
	};

	const handleImportClick = () => {
		setError('');
		setStatus('');

		try {
			const result = onImport(jsonText, {addUntracked});
			setStatus(formatSummary(result));
		} catch (importError) {
			setError(importError instanceof Error ? importError.message : 'Failed to import GOOD data.');
		}
	};

	return (
		<ModalDialog isOpen={isOpen} title='Import Inventory (.GOOD)' onClose={handleClose}>
			<div css={body}>
				<p css={description}>
					Import material counts from a GOOD-format JSON export (such as Inventory Kamera).
				</p>
				<div css={fileRow}>
					<label css={fileLabel}>
						<span className='material-symbols-outlined'>upload_file</span>
						<span>Choose .GOOD / .json file</span>
						<input
							type='file'
							accept='.json,.good,application/json'
							onChange={handleFileChange}
						/>
					</label>
					{fileName ? <span css={fileNameText}>{fileName}</span> : null}
				</div>
				<textarea
					css={textarea}
					aria-label='GOOD JSON content'
					placeholder='Or paste GOOD JSON here…'
					value={jsonText}
					onChange={event => {
						setJsonText(event.target.value);
						setError('');
						setStatus('');
					}}
				/>
				<label css={checkboxRow}>
					<input
						css={visibleCheckbox}
						type='checkbox'
						checked={addUntracked}
						onChange={event => setAddUntrackedOverride(event.target.checked)}
					/>
					<span>Also add untracked materials from file</span>
				</label>
				{error ? <p css={errorMessage} role='alert'>{error}</p> : null}
				{status ? <p css={statusMessage} role='status'>{status}</p> : null}
				<div css={actionsRow}>
					<button
						css={primaryButton}
						type='button'
						disabled={!jsonText.trim()}
						onClick={handleImportClick}
					>
						Import
					</button>
				</div>
			</div>
		</ModalDialog>
	);
}

ImportModal.propTypes = {
	hasTrackedItems: PropTypes.bool.isRequired,
	isOpen: PropTypes.bool.isRequired,
	onClose: PropTypes.func.isRequired,
	onImport: PropTypes.func.isRequired,
};

export default ImportModal;
