import { getCurrentUser } from './auth.js';
import { getUserNotes } from './storage.js';
import { getDocument } from '../../getDocument.js';
import { showSuccessToast, showErrorToast } from './toast.js';

/**
 * Export all notes as JSON file
 * Does not include user email
 */
function exportAllNotes() {
  const user = getCurrentUser();
  if (!user) {
    showErrorToast('User not found. Please log in again.');
    return;
  }

  const userNotes = getUserNotes(user.email);
  
  if (!userNotes || userNotes.length === 0) {
    showErrorToast('No notes to export.');
    return;
  }

  // Filter out deleted notes and remove user-specific data
  const notesToExport = userNotes
    .filter(note => !note.deleted)
    .map(note => {
      const { id, title, tags, content, lastEdited, isArchived } = note;
      return {
        title: title || 'Untitled Note',
        tags: tags || [],
        content: content || '',
        lastEdited: lastEdited || new Date().toISOString(),
        isArchived: isArchived || false
      };
    });

  const exportData = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    notes: notesToExport
  };

  downloadJSON(exportData, `notes-export-${new Date().toISOString().split('T')[0]}.json`);
  showSuccessToast(`Exported ${notesToExport.length} note${notesToExport.length !== 1 ? 's' : ''} successfully`);
}

/**
 * Export selected notes as JSON file
 */
function exportSelectedNotes(selectedNoteIds) {
  if (!selectedNoteIds || selectedNoteIds.length === 0) {
    showErrorToast('Please select at least one note to export.');
    return;
  }

  const user = getCurrentUser();
  if (!user) {
    showErrorToast('User not found. Please log in again.');
    return;
  }

  const userNotes = getUserNotes(user.email);
  const notesToExport = userNotes
    .filter(note => selectedNoteIds.includes(note.id) && !note.deleted)
    .map(note => {
      const { id, title, tags, content, lastEdited, isArchived } = note;
      return {
        title: title || 'Untitled Note',
        tags: tags || [],
        content: content || '',
        lastEdited: lastEdited || new Date().toISOString(),
        isArchived: isArchived || false
      };
    });

  if (notesToExport.length === 0) {
    showErrorToast('No valid notes selected for export.');
    return;
  }

  const exportData = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    notes: notesToExport
  };

  downloadJSON(exportData, `notes-export-selected-${new Date().toISOString().split('T')[0]}.json`);
  showSuccessToast(`Exported ${notesToExport.length} note${notesToExport.length !== 1 ? 's' : ''} successfully`);
}

/**
 * Download JSON data as a file
 */
function downloadJSON(data, filename) {
  const jsonString = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Setup export section UI
 */
function setupExportSection() {
  const exportSection = getDocument('exportSection', 'id');
  if (!exportSection) return;

  const exportAllBtn = getDocument('exportAllBtn', 'id');
  const exportSelectedBtn = getDocument('exportSelectedBtn', 'id');
  const importNotesBtn = getDocument('importNotesBtn', 'id');
  const exportNotesList = getDocument('exportNotesList', 'id');
  const exportSelectedConfirmBtn = getDocument('exportSelectedConfirmBtn', 'id');
  const exportSelectedCancelBtn = getDocument('exportSelectedCancelBtn', 'id');

  let selectedNoteIds = [];

  function renderNotesForSelection() {
    if (!exportNotesList) return;

    const user = getCurrentUser();
    if (!user) return;

    const userNotes = getUserNotes(user.email);
    const activeNotes = userNotes.filter(note => !note.deleted && !note.isArchived);

    if (activeNotes.length === 0) {
      exportNotesList.innerHTML = '<p class="export-empty-message">No notes available to export.</p>';
      return;
    }

    exportNotesList.innerHTML = '';
    selectedNoteIds = [];

    activeNotes.forEach(note => {
      const noteItem = document.createElement('div');
      noteItem.className = 'export-note-item';
      noteItem.dataset.noteId = note.id;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.id = `export-note-${note.id}`;
      checkbox.className = 'export-note-checkbox';
      checkbox.addEventListener('change', (e) => {
        if (e.target.checked) {
          selectedNoteIds.push(note.id);
        } else {
          selectedNoteIds = selectedNoteIds.filter(id => id !== note.id);
        }
        updateExportSelectedButton();
      });

      const label = document.createElement('label');
      label.htmlFor = `export-note-${note.id}`;
      label.className = 'export-note-label';

      const noteTitle = document.createElement('span');
      noteTitle.className = 'export-note-title';
      noteTitle.textContent = note.title || 'Untitled Note';

      const noteTags = document.createElement('div');
      noteTags.className = 'export-note-tags';
      if (note.tags && note.tags.length > 0) {
        note.tags.forEach(tag => {
          const tagSpan = document.createElement('span');
          tagSpan.className = 'export-note-tag';
          tagSpan.textContent = tag;
          noteTags.appendChild(tagSpan);
        });
      }

      label.appendChild(noteTitle);
      if (noteTags.children.length > 0) {
        label.appendChild(noteTags);
      }

      noteItem.appendChild(checkbox);
      noteItem.appendChild(label);
      exportNotesList.appendChild(noteItem);
    });

    updateExportSelectedButton();
  }

  function updateExportSelectedButton() {
    if (exportSelectedConfirmBtn) {
      const count = selectedNoteIds.length;
      exportSelectedConfirmBtn.disabled = count === 0;
      exportSelectedConfirmBtn.textContent = count > 0 
        ? `Export Selected (${count})` 
        : 'Export Selected';
    }
  }

  function showExportSelectedView() {
    if (exportSection) {
      exportSection.classList.add('show-selected-view');
      renderNotesForSelection();
    }
  }

  function hideExportSelectedView() {
    if (exportSection) {
      exportSection.classList.remove('show-selected-view');
      selectedNoteIds = [];
    }
  }

  if (exportAllBtn) {
    exportAllBtn.addEventListener('click', () => {
      exportAllNotes();
    });
  }

  if (exportSelectedBtn) {
    exportSelectedBtn.addEventListener('click', () => {
      showExportSelectedView();
    });
  }

  if (exportSelectedConfirmBtn) {
    exportSelectedConfirmBtn.addEventListener('click', () => {
      if (selectedNoteIds.length > 0) {
        exportSelectedNotes(selectedNoteIds);
        hideExportSelectedView();
      }
    });
  }

  if (exportSelectedCancelBtn) {
    exportSelectedCancelBtn.addEventListener('click', () => {
      hideExportSelectedView();
    });
  }

  if (importNotesBtn) {
    importNotesBtn.addEventListener('click', () => {
      if (window.showImportModal) {
        window.showImportModal();
      }
    });
  }
}

export {
  exportAllNotes,
  exportSelectedNotes,
  setupExportSection
};
