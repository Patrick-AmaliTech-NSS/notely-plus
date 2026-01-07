import { getCurrentUser } from './auth.js';
import { getUserNotes, saveUserNotes, generateNoteId } from './storage.js';
import { getDocument } from '../../getDocument.js';
import { showSuccessToast, showErrorToast } from './toast.js';

/**
 * Format note content for display (similar to formatNoteContentForQuill)
 * Converts plain text with newlines to HTML
 */
function formatNoteContentForDisplay(content) {
  if (!content) return '';
  
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
  
  const lines = content.split('\n');
  let html = '';
  let currentParagraph = '';
  let inParagraph = false;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isNumberedList = i > 0 && /^\d+\.\s/.test(line.trim());
    const isBulletList = /^-\s/.test(line.trim());
    
    if (!line.trim()) {
      if (inParagraph && currentParagraph) {
        html += `<p>${currentParagraph}</p>`;
        currentParagraph = '';
        inParagraph = false;
      }
      html += '<p><br></p>';
      continue;
    }
    
    if (isNumberedList || isBulletList) {
      if (inParagraph && currentParagraph) {
        html += `<p>${currentParagraph}</p>`;
        currentParagraph = '';
      }
      const processedLine = line.replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;');
      html += `<p>${escapeHtml(processedLine)}</p>`;
      inParagraph = false;
      continue;
    }
    
    if (!inParagraph) {
      inParagraph = true;
      const processedLine = line.replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;');
      currentParagraph = escapeHtml(processedLine);
    } else {
      const processedLine = line.replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;');
      currentParagraph += '<br>' + escapeHtml(processedLine);
    }
  }
  
  if (inParagraph && currentParagraph) {
    html += `<p>${currentParagraph}</p>`;
  }
  
  return html || '<p><br></p>';
}

/**
 * Validate imported notes data structure
 * @param {Object} data - The imported notes data
 */
function validateImportedData(data) {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'Invalid file format. Expected JSON object.' };
  }

  if (!data.notes || !Array.isArray(data.notes)) {
    return { valid: false, error: 'Invalid file format. Missing "notes" array.' };
  }

  if (data.notes.length === 0) {
    return { valid: false, error: 'No notes found in file.' };
  }

  const errors = [];
  const validatedNotes = [];

  data.notes.forEach((note, index) => {
    if (!note || typeof note !== 'object') {
      errors.push(`Note ${index + 1}: Invalid note object.`);
      return;
    }

    const validatedNote = {
      title: typeof note.title === 'string' ? note.title : 'Untitled Note',
      tags: Array.isArray(note.tags) ? note.tags.filter(t => typeof t === 'string') : [],
      content: typeof note.content === 'string' ? note.content : '',
      lastEdited: typeof note.lastEdited === 'string' && note.lastEdited 
        ? note.lastEdited 
        : new Date().toISOString(),
      isArchived: typeof note.isArchived === 'boolean' ? note.isArchived : false
    };

    validatedNotes.push(validatedNote);
  });

  if (errors.length > 0) {
    return { 
      valid: false, 
      error: `Validation errors:\n${errors.join('\n')}`,
      notes: validatedNotes 
    };
  }

  return { valid: true, notes: validatedNotes };
}

/**
 * Check for duplicate notes
 */
function findDuplicates(existingNotes, importedNotes) {
  const duplicates = [];
  
  importedNotes.forEach((importedNote, index) => {
    const duplicate = existingNotes.find(existingNote => {
      if (existingNote.deleted) return false;
      
      const titleMatch = (existingNote.title || '').trim().toLowerCase() === 
                        (importedNote.title || '').trim().toLowerCase();
      
      const contentMatch = (existingNote.content || '').trim() === 
                          (importedNote.content || '').trim();
      
      return titleMatch && contentMatch;
    });

    if (duplicate) {
      duplicates.push({
        index,
        importedNote,
        existingNote: duplicate
      });
    }
  });

  return duplicates;
}

/**
 * Import notes with duplicate prevention
 */
function importNotes(notesToImport, skipDuplicates = true) {
  const user = getCurrentUser();
  if (!user) {
    showErrorToast('User not found. Please log in again.');
    return { success: false, error: 'User not found' };
  }

  if (!notesToImport || notesToImport.length === 0) {
    showErrorToast('No notes to import.');
    return { success: false, error: 'No notes to import' };
  }

  const existingNotes = getUserNotes(user.email);
  const duplicates = findDuplicates(existingNotes, notesToImport);
  
  let notesToAdd = notesToImport;
  
  if (skipDuplicates && duplicates.length > 0) {
    const duplicateIndices = new Set(duplicates.map(d => d.index));
    notesToAdd = notesToImport.filter((_, index) => !duplicateIndices.has(index));
    
    if (notesToAdd.length === 0) {
      showErrorToast(`All ${duplicates.length} note${duplicates.length !== 1 ? 's' : ''} are duplicates. Nothing to import.`);
      return { success: false, error: 'All notes are duplicates', duplicates: duplicates.length };
    }
  }

  const newNotes = notesToAdd.map(note => ({
    id: generateNoteId(),
    title: note.title || 'Untitled Note',
    tags: note.tags || [],
    content: note.content || '',
    lastEdited: note.lastEdited || new Date().toISOString(),
    isArchived: note.isArchived || false,
    deleted: false
  }));

  const updatedNotes = [...existingNotes, ...newNotes];
  const saveResult = saveUserNotes(user.email, updatedNotes);

  if (saveResult.success) {
    const duplicateMessage = duplicates.length > 0 
      ? ` (${duplicates.length} duplicate${duplicates.length !== 1 ? 's' : ''} skipped)`
      : '';
    showSuccessToast(`Imported ${newNotes.length} note${newNotes.length !== 1 ? 's' : ''} successfully${duplicateMessage}`);
    return { 
      success: true, 
      imported: newNotes.length, 
      duplicates: duplicates.length 
    };
  } else {
    showErrorToast(saveResult.error || 'Failed to import notes.');
    return { success: false, error: saveResult.error };
  }
}

/**
 * Setup import modal UI
 */
function setupImportModal() {
  const importModalOverlay = getDocument('importModalOverlay', 'id');
  const importModalClose = getDocument('importModalClose', 'id');
  const importFileInput = getDocument('importFileInput', 'id');
  const importDropZone = getDocument('importDropZone', 'id');
  const importPreviewList = getDocument('importPreviewList', 'id');
  const importPreviewEmpty = getDocument('importPreviewEmpty', 'id');
  const importConfirmBtn = getDocument('importConfirmBtn', 'id');
  const importCancelBtn = getDocument('importCancelBtn', 'id');
  const importPreviewNoteView = getDocument('importPreviewNoteView', 'id');
  const importPreviewNoteContent = getDocument('importPreviewNoteContent', 'id');
  const importPreviewNoteBack = getDocument('importPreviewNoteBack', 'id');
  const importPreviewNoteRemove = getDocument('importPreviewNoteRemove', 'id');

  let importedNotes = [];
  let currentPreviewNoteIndex = null;

  function showModal() {
    if (importModalOverlay) {
      importModalOverlay.style.display = 'flex';
      document.body.style.overflow = 'hidden';
    }
    resetModal();
  }

  function hideModal() {
    if (importModalOverlay) {
      importModalOverlay.style.display = 'none';
      document.body.style.overflow = '';
    }
    resetModal();
  }

  function resetModal() {
    importedNotes = [];
    currentPreviewNoteIndex = null;
    if (importFileInput) importFileInput.value = '';
    if (importDropZone) importDropZone.classList.remove('dragover');
    renderPreviewList();
    hideNotePreview();
  }

  function handleFile(file) {
    if (!file || file.type !== 'application/json') {
      showErrorToast('Please select a valid JSON file.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        const validation = validateImportedData(data);
        
        if (!validation.valid) {
          showErrorToast(validation.error || 'Invalid file format.');
          return;
        }

        importedNotes = validation.notes || [];
        renderPreviewList();
        showSuccessToast(`Loaded ${importedNotes.length} note${importedNotes.length !== 1 ? 's' : ''} from file.`);
      } catch (error) {
        console.error('Error parsing JSON:', error);
        showErrorToast('Error reading file. Please check the file format.');
      }
    };

    reader.onerror = () => {
      showErrorToast('Error reading file.');
    };

    reader.readAsText(file);
  }

  function renderPreviewList() {
    if (!importPreviewList || !importPreviewEmpty) return;

    const previewCount = getDocument('importPreviewCount', 'id');

    if (importedNotes.length === 0) {
      importPreviewList.style.display = 'none';
      importPreviewEmpty.style.display = 'flex';
      if (importConfirmBtn) importConfirmBtn.disabled = true;
      if (previewCount) previewCount.textContent = '';
      return;
    }

    importPreviewList.style.display = 'flex';
    importPreviewEmpty.style.display = 'none';
    if (importConfirmBtn) importConfirmBtn.disabled = false;
    if (previewCount) {
      previewCount.textContent = `${importedNotes.length} note${importedNotes.length !== 1 ? 's' : ''}`;
    }

    importPreviewList.innerHTML = '';

    importedNotes.forEach((note, index) => {
      const noteItem = document.createElement('div');
      noteItem.className = 'import-preview-note-item';
      noteItem.dataset.noteIndex = index;

      const noteTitle = document.createElement('h3');
      noteTitle.className = 'import-preview-note-title';
      noteTitle.textContent = note.title || 'Untitled Note';

      const noteTags = document.createElement('div');
      noteTags.className = 'import-preview-note-tags';
      if (note.tags && note.tags.length > 0) {
        note.tags.forEach(tag => {
          const tagSpan = document.createElement('span');
          tagSpan.className = 'import-preview-note-tag';
          tagSpan.textContent = tag;
          noteTags.appendChild(tagSpan);
        });
      }

      const notePreview = document.createElement('p');
      notePreview.className = 'import-preview-note-preview';
      const contentPreview = (note.content || '').substring(0, 100);
      notePreview.textContent = contentPreview + (note.content && note.content.length > 100 ? '...' : '');

      const noteActions = document.createElement('div');
      noteActions.className = 'import-preview-note-actions';

      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.className = 'import-preview-view-btn';
      viewBtn.textContent = 'View';
      viewBtn.addEventListener('click', () => {
        showNotePreview(index);
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'import-preview-remove-btn';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => {
        removeNoteFromPreview(index);
      });

      noteActions.appendChild(viewBtn);
      noteActions.appendChild(removeBtn);

      noteItem.appendChild(noteTitle);
      if (noteTags.children.length > 0) {
        noteItem.appendChild(noteTags);
      }
      noteItem.appendChild(notePreview);
      noteItem.appendChild(noteActions);

      importPreviewList.appendChild(noteItem);
    });
  }

  function showNotePreview(index) {
    if (index < 0 || index >= importedNotes.length) return;

    currentPreviewNoteIndex = index;
    const note = importedNotes[index];

    if (importPreviewNoteView && importPreviewNoteContent) {
      importPreviewNoteView.style.display = 'flex';
      
      const titleElement = importPreviewNoteView.querySelector('.import-preview-note-view-title');
      const tagsElement = importPreviewNoteView.querySelector('.import-preview-note-view-tags');
      const contentElement = importPreviewNoteContent;

      if (titleElement) {
        titleElement.textContent = note.title || 'Untitled Note';
      }

      if (tagsElement) {
        tagsElement.innerHTML = '';
        if (note.tags && note.tags.length > 0) {
          note.tags.forEach(tag => {
            const tagSpan = document.createElement('span');
            tagSpan.className = 'import-preview-note-view-tag';
            tagSpan.textContent = tag;
            tagsElement.appendChild(tagSpan);
          });
        }
      }

      if (contentElement) {
        // Format content for display (similar to formatNoteContentForQuill)
        const formattedContent = formatNoteContentForDisplay(note.content || '');
        contentElement.innerHTML = formattedContent || '<p><br></p>';
      }
    }
  }

  function hideNotePreview() {
    if (importPreviewNoteView) {
      importPreviewNoteView.style.display = 'none';
    }
    currentPreviewNoteIndex = null;
  }

  function removeNoteFromPreview(index) {
    if (index < 0 || index >= importedNotes.length) return;
    
    importedNotes.splice(index, 1);
    renderPreviewList();
    
    if (currentPreviewNoteIndex === index) {
      hideNotePreview();
    } else if (currentPreviewNoteIndex !== null && currentPreviewNoteIndex > index) {
      currentPreviewNoteIndex--;
    }
  }

  // File input handler
  if (importFileInput) {
    importFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        handleFile(file);
      }
    });
  }

  // Drag and drop handlers
  if (importDropZone) {
    importDropZone.addEventListener('click', () => {
      if (importFileInput) {
        importFileInput.click();
      }
    });

    importDropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      importDropZone.classList.add('dragover');
    });

    importDropZone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      importDropZone.classList.remove('dragover');
    });

    importDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      importDropZone.classList.remove('dragover');

      const file = e.dataTransfer.files?.[0];
      if (file) {
        handleFile(file);
      }
    });
  }

  // Modal close handlers
  if (importModalClose) {
    importModalClose.addEventListener('click', hideModal);
  }

  if (importCancelBtn) {
    importCancelBtn.addEventListener('click', hideModal);
  }

  if (importConfirmBtn) {
    importConfirmBtn.addEventListener('click', () => {
      if (importedNotes.length > 0) {
        const result = importNotes(importedNotes, true);
        if (result.success) {
          hideModal();
          if (window.renderNotes) window.renderNotes();
          if (window.updateSidebarTags) window.updateSidebarTags();
        }
      }
    });
  }

  if (importPreviewNoteBack) {
    importPreviewNoteBack.addEventListener('click', hideNotePreview);
  }

  if (importPreviewNoteRemove && importPreviewNoteContent) {
    importPreviewNoteRemove.addEventListener('click', () => {
      if (currentPreviewNoteIndex !== null) {
        removeNoteFromPreview(currentPreviewNoteIndex);
      }
    });
  }

  // Close modal on overlay click
  if (importModalOverlay) {
    importModalOverlay.addEventListener('click', (e) => {
      if (e.target === importModalOverlay) {
        hideModal();
      }
    });
  }

  // Close modal on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && importModalOverlay && importModalOverlay.style.display === 'flex') {
      hideModal();
    }
  });

  // Export showModal function
  window.showImportModal = showModal;
}

export {
  validateImportedData,
  findDuplicates,
  importNotes,
  setupImportModal
};
