import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { Viewer } from './components/Viewer/Viewer.jsx'
import { SourceView } from './components/Viewer/SourceView.jsx'
import { AnnotationPanel } from './components/AnnotationPanel.jsx'
import { TableOfContents } from './components/TableOfContents.jsx'
import { ExportModal } from './components/ExportModal.jsx'
import { FeedbackNotesModal } from './components/FeedbackNotesModal.jsx'
import { AppHeader } from '../../shared/components/AppHeader.jsx'
import { DecisionDialog } from '../../shared/components/DecisionDialog.jsx'
import { SidePanelIcon } from '../../shared/components/HeaderIcons.jsx'
import { useDecisionShortcut } from '../../shared/hooks/useDecisionShortcut.js'
import { useShortcutListKey } from '../../shared/hooks/useShortcutListKey.js'
import { useReviewDecision, isGeneralComment, createGeneralComment } from './hooks/useReviewDecision.js'
import { MarkdownDoneScreen } from './components/DoneScreens.jsx'
import { doneOutcome } from '../../shared/utils/done.js'
import { HashMismatchBanner, DraftBanner } from './components/ReviewBanners.jsx'
import { CanvasTopbar } from './components/CanvasTopbar.jsx'
import { ModeHelp } from './components/ModeHelp.jsx'
import { validateAnnotationImport } from './utils/export.js'
import { getTextStats } from './utils/textStats.js'
import { UpdateBanner } from '../../shared/components/UpdateBanner.jsx'
import { FilesSection, MarkReviewedButton } from './components/FilesSection.jsx'
import { useChangesReview } from './hooks/useChangesReview.js'
import { PAST_LAST, useChangesNavigation } from './hooks/useChangesNavigation.js'
import { useChangedFilesFilter } from './hooks/useChangedFilesFilter.js'
import { useFocusMode } from './hooks/useFocusMode.js'
import { FocusBar, FocusClosing, FocusStepNav } from './components/FocusView.jsx'
import { readPathOf } from './utils/fileVersions.js'
import { useReadViews } from './hooks/useReadViews.js'
import { ChangedFilesPanel } from './components/ChangedFilesPanel.jsx'
import { RepoFileView } from './components/RepoFileView.jsx'
import { useRepoFiles } from './hooks/useRepoFiles.js'
import { changesFacts, groupChangeSections, noteCounts } from './utils/changeSections.js'
import { agentName } from '../../shared/utils/origin.js'
import { initialAnnotationState } from './state/annotationReducer.js'
import { useAutoClose } from '../../shared/hooks/useAutoClose.js'
import { useChangesSidebarWidth } from './hooks/useChangesSidebarWidth.js'
import { useResizablePanel } from '../../shared/hooks/useResizablePanel.js'
import { useServerConnection } from '../../shared/hooks/useServerConnection.js'
import { useAnnotationDraft } from './hooks/useAnnotationDraft.js'
import { useStrayDropGuard } from './hooks/useStrayDropGuard.js'
import { reanchorSourceNotes } from './utils/draftAnchors.js'
import { useSettings } from './hooks/useSettings.js'
import { useCrossFileSearch } from './hooks/useCrossFileSearch.js'
import { useHighlightSync } from './hooks/useHighlightSync.js'
import { useReviewFiles } from './hooks/useReviewFiles.js'
import { useReviewShortcuts } from './hooks/useReviewShortcuts.js'
import { useShiftHeld } from './hooks/useShiftHeld.js'
import { useModeShortcuts } from './hooks/useModeShortcuts.js'
import { SettingsModal } from './components/SettingsModal.jsx'
import { RemoteImagesBar } from './components/RemoteImagesBar.jsx'
import { RemoteImagesContext } from './components/Viewer/remoteImagesContext.js'
import { useRemoteImages } from './hooks/useRemoteImages.js'
import { getItem, setItem } from '../../shared/utils/storage.js'
import { intentOf } from '../../shared/utils/intents.js'
import { plural } from '../../shared/utils/decision.js'
import UnansweredQuestions from '../../shared/threads/UnansweredQuestions.jsx'
import { useMarkdownPreviousRound } from './hooks/useMarkdownPreviousRound.js'
import { usePreviousHighlights } from './hooks/usePreviousHighlights.js'
import { useRoundDiff } from './hooks/useRoundDiff.js'
import { useViewMode } from './hooks/useViewMode.js'
import { shownView } from './utils/roundDiff.js'
import { withAvailableAttachments } from './utils/attachments.js'
import { RoundDiffBar } from './components/RoundDiffBar.jsx'
import { RoundDiffView } from './components/Viewer/RoundDiffView.jsx'
import 'katex/dist/katex.min.css'
import './styles.css'

const NO_FILES = []

function getInitialSidebarCollapsed() {
  return getItem('md-annotator-sidebar-collapsed') === 'true'
}

function getInitialTocCollapsed() {
  return getItem('md-annotator-toc-collapsed') === 'true'
}

// The closing step lies past every file, so no tree entry is current and K goes back to the last file.
const focusCurrent = (step) => step?.kind === 'closing' ? undefined : step?.path ?? null
const focusFollowed = (step) => step?.kind === 'closing' ? PAST_LAST : step?.path ?? null
// "2 annotations and 1 reply", leaving out what is zero.
const decisionTitle = (notes, replies) => [notes > 0 && plural(notes, 'annotation'), replies > 0 && plural(replies, 'reply', 'replies')].filter(Boolean).join(' and ')

function FileStats({ content }) {
  const { lines, words, readingTime } = getTextStats(content)
  return (
    <span className="status-facts">
      {lines} lines &middot; {words} words &middot; ~{readingTime} min read
    </span>
  )
}

export default function App() {
  const [selectedAnnotationId, setSelectedAnnotationId] = useState(null)
  const [status, setStatus] = useState('Loading...')
  const { settings, updateSetting, resetSettings } = useSettings()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(getInitialSidebarCollapsed)
  const [tocCollapsed, setTocCollapsed] = useState(getInitialTocCollapsed)
  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [notesModalOpen, setNotesModalOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState(null)
  // The decision dialog, with the choice it opens on, or null while closed.
  const [decisionDialog, setDecisionDialog] = useState(null)
  const decisionOpen = decisionDialog !== null
  const [focusThread, setFocusThread] = useState(null)
  const [toast, setToast] = useState(null)
  const [pinpointMode, setPinpointMode] = useState(() => settings.defaultMode === 'pinpoint')
  const shiftHeld = useShiftHeld()
  const viewerRef = useRef(null)
  const toastTimerRef = useRef(null)
  const notesShownRef = useRef(false)
  const errorTimerRef = useRef(null)

  const setErrorStatus = useCallback((msg) => {
    setStatus(msg)
    if (errorTimerRef.current) {clearTimeout(errorTimerRef.current)}
    errorTimerRef.current = setTimeout(() => {
      setStatus(prev => (prev === msg ? '' : prev))
      errorTimerRef.current = null
    }, 5000)
  }, [])

  useEffect(() => {
    return () => {
      if (errorTimerRef.current) {clearTimeout(errorTimerRef.current)}
    }
  }, [])

  const showToast = useCallback((message) => {
    if (toastTimerRef.current) {clearTimeout(toastTimerRef.current)}
    setToast(message)
    toastTimerRef.current = setTimeout(() => setToast(null), 2500)
  }, [])

  const {
    files,
    filesDispatch,
    activeFileIndex,
    setActiveFileIndex,
    origin,
    serverConfig,
    openFile,
    reloadActiveFile,
  } = useReviewFiles({ viewerRef, setStatus, setErrorStatus })
  const [viewMode, setViewMode] = useViewMode(activeFileIndex)

  // Derived state from active file
  const activeFile = files[activeFileIndex] || null
  const remoteImages = useRemoteImages(activeFile?.path, settings.remoteImages)
  // Plain-text files (YAML, JSON, logs, ...) have no meaningful rendered view
  const isPlainTextFile = activeFile?.isPlainText || false
  const isChanges = activeFile?.kind === 'changes'
  const roundDiff = useRoundDiff(activeFile)
  const effectiveViewMode = shownView(viewMode, { plainText: isPlainTextFile, roundDiff })
  const activeAnnState = activeFile?.annState || initialAnnotationState
  const { annotations } = activeAnnState
  const blocks = activeFile?.blocks || []
  const filePath = activeFile?.path || ''
  const totalAnnotationCount = files.reduce((sum, f) =>
    sum + f.annState.annotations.filter(a => a.type !== 'NOTES').length, 0
  )
  // The active file's general comment is what the decision dialog's summary edits.
  const generalComment = annotations.find(isGeneralComment) ?? null
  const decisionNoteIntents = files.flatMap(f => f.annState.annotations)
    .filter(a => a.type !== 'NOTES' && a !== generalComment)
    .map(intentOf)
  const notesGroups = files
    .map(f => ({
      filePath: f.path,
      notes: f.annState.annotations.filter(a => a.type === 'NOTES')
    }))
    .filter(g => g.notes.length > 0)

  // Cross-file search (only active for multi-file sessions)
  const crossFileSearchState = useCrossFileSearch(files)
  const isMultiFile = files.length > 1
  const pickChangesView = useCallback((view) => updateSetting('changesView', view), [updateSetting])
  const changesReview = useChangesReview({ defaultView: settings.changesView, onPickView: pickChangesView })
  const activeBlocks = activeFile?.blocks
  const changeSections = useMemo(() => (isChanges && activeBlocks ? groupChangeSections(activeBlocks) : null), [isChanges, activeBlocks])
  const changeNotes = useMemo(() => (changeSections ? noteCounts(changeSections, annotations) : null), [changeSections, annotations])
  // The Changes view keeps blocks with a note out of its folds.
  const notedBlocks = useMemo(() => new Set(annotations.map((ann) => ann.blockId).filter(Boolean)), [annotations])
  const readViews = useReadViews({ sections: changeSections, review: changesReview })
  const repoFiles = useRepoFiles()
  const [repoFilePath, setRepoFilePath] = useState(null)
  const closeRepoFile = useCallback(() => setRepoFilePath(null), [])
  const filesFilter = useChangedFilesFilter()
  const setFocusOn = useCallback((on) => updateSetting('changesFocus', on), [updateSetting])
  const focusMode = useFocusMode({
    sections: changeSections,
    isShown: filesFilter.isShown,
    on: settings.changesFocus,
    setOn: setFocusOn,
    available: isChanges && effectiveViewMode === 'preview' && filesFilter.scope === 'changes' && !repoFilePath,
    markReviewed: changesReview.markReviewed,
  })
  const { active: focusActive, goToPath: focusGoToPath, goToBlock: focusGoToBlock } = focusMode
  const clearFilesFilter = filesFilter.clear
  // A file of the repository gives way to the walkthrough when a changed file is picked, with the mouse or J and K, or a note in the panel; focus mode opens its first step.
  const onChangesNavigate = useCallback((path) => {
    closeRepoFile()
    if (focusActive) { focusGoToPath(path) }
  }, [closeRepoFile, focusActive, focusGoToPath])
  const changesNav = useChangesNavigation({
    sections: changeSections,
    expand: changesReview.expand,
    onCycleView: readViews.cycle,
    onNavigate: onChangesNavigate,
    followed: focusActive ? focusFollowed(focusMode.step) : undefined,
    isShown: focusActive ? filesFilter.isShown : undefined,
  })
  useEffect(() => { closeRepoFile() }, [selectedAnnotationId, closeRepoFile])
  // A note picked in the panel or with N shows its Read view and, with focus mode on, opens the step that shows it, also from the source view.
  const focusOn = Boolean(settings.changesFocus)
  const revealNote = useCallback((ann) => {
    const shown = readViews.reveal(ann)
    if (!focusOn || !ann.blockId || ann.targetType === 'source') { return shown }
    const readPath = readPathOf(ann.blockId)
    const where = readPath ? focusGoToPath(readPath) : focusGoToBlock(ann.blockId)
    if (where === 'filtered') { clearFilesFilter() }
    return focusActive ? where !== 'none' || shown : shown
  }, [readViews, focusOn, focusActive, focusGoToPath, focusGoToBlock, clearFilesFilter])
  // A quote of the last round located in the panel opens its step first.
  const revealBlock = useCallback((blockId) => {
    if (!focusActive) { return }
    if (focusGoToBlock(blockId) === 'filtered') { clearFilesFilter() }
  }, [focusActive, focusGoToBlock, clearFilesFilter])
  const backToChanges = useCallback(() => {
    const path = repoFilePath
    setRepoFilePath(null)
    // The file view and its button unmount, so focus goes back to the file's row in the tree.
    requestAnimationFrame(() => document.querySelector(`[data-repo-path="${CSS.escape(path)}"]`)?.focus())
  }, [repoFilePath])
  // The Read views' blocks join the walkthrough's wherever notes are placed, listed or sent.
  const readBlocks = isChanges ? readViews.blocks : NO_FILES
  const withReadBlocks = useMemo(() => (readBlocks.length > 0 ? [...(activeBlocks ?? []), ...readBlocks] : null), [activeBlocks, readBlocks])
  const reviewBlocks = withReadBlocks ?? blocks

  const handleCrossFileSelectResult = useCallback((fileIndex) => {
    if (fileIndex !== activeFileIndex) {
      setActiveFileIndex(fileIndex)
    }
  }, [activeFileIndex, setActiveFileIndex])

  const crossFileSearchProps = useMemo(() => {
    if (!isMultiFile) { return null }
    // Reorder results so the active file's matches appear first
    const reordered = [...crossFileSearchState.results].sort((a, b) => {
      if (a.fileIndex === activeFileIndex) { return -1 }
      if (b.fileIndex === activeFileIndex) { return 1 }
      return a.fileIndex - b.fileIndex
    })
    return {
      ...crossFileSearchState,
      results: reordered,
      onSelectResult: handleCrossFileSelectResult,
    }
  }, [isMultiFile, crossFileSearchState, handleCrossFileSelectResult, activeFileIndex])

  // Dispatch annotation actions to active file
  const annDispatch = useCallback((annAction) => {
    filesDispatch({ type: 'ANN', fileIndex: activeFileIndex, annAction })
  }, [activeFileIndex, filesDispatch])

  const previous = useMarkdownPreviousRound(files.length > 0)
  const openDecisionOn = useCallback((choice) => setDecisionDialog({ choice }), [])
  const { decision, submitted, approvedNoteCount, sentReplyCount, finish, decidePrimary } = useReviewDecision({
    files, activeFileIndex, annDispatch, setErrorStatus, extraBlocks: readBlocks,
    replyCount: previous.replyCount, unanswered: previous.unanswered, openDialog: openDecisionOn,
  })
  const decisionItemCount = totalAnnotationCount + previous.replyCount

  useStrayDropGuard()

  // Draft auto-save and restore
  const { draftBanner, restoreDraft, dismissDraft } = useAnnotationDraft({
    annotations,
    contentHash: activeFile?.contentHash,
    fileId: activeFile?.fileId,
    submitted,
    enabled: settings.keepDrafts,
  })

  const clearSelection = useCallback(() => setSelectedAnnotationId(null), [])

  useHighlightSync({
    viewerRef,
    annState: activeAnnState,
    activeFileIndex,
    viewMode: effectiveViewMode,
    onFileChange: clearSelection,
  })

  useEffect(() => {
    setItem('md-annotator-sidebar-collapsed', sidebarCollapsed)
  }, [sidebarCollapsed])

  useEffect(() => {
    setItem('md-annotator-toc-collapsed', tocCollapsed)
  }, [tocCollapsed])

  const effectivePinpointMode = shiftHeld ? !pinpointMode : pinpointMode

  const toggleToc = useCallback(() => {
    setTocCollapsed(prev => !prev)
  }, [])

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed(prev => !prev)
  }, [])

  // Show feedback notes modal once after annotations are loaded
  useEffect(() => {
    if (notesShownRef.current || files.length === 0) {return}
    const hasNotes = files.some(f =>
      f.annState.annotations.some(a => a.type === 'NOTES')
    )
    if (hasNotes) {
      notesShownRef.current = true
      setNotesModalOpen(true)
    }
  }, [files])

  // Auto-save annotations to server (debounced, scoped to active file)
  useEffect(() => {
    if (submitted || !activeFile) {return}

    const timer = setTimeout(async () => {
      try {
        await fetch('/api/annotations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ annotations, fileIndex: activeFileIndex })
        })
      } catch (_err) {
        // Silent failure
      }
    }, 500)

    return () => clearTimeout(timer)
  }, [annotations, submitted, activeFileIndex, activeFile])

  // Adding an annotation leaves the panel in whatever state the user chose —
  // reopening it here would pull focus away from what they are reading.
  const handleAddAnnotation = useCallback((ann) => {
    annDispatch({ type: 'ADD', annotation: ann })
  }, [annDispatch])

  const handleSaveGeneralComment = useCallback((text) => {
    if (!generalComment) {
      if (text) { annDispatch({ type: 'ADD', annotation: createGeneralComment(text) }) }
    } else if (text) {
      annDispatch({ type: 'EDIT', id: generalComment.id, annotationType: 'COMMENT', text })
    } else {
      annDispatch({ type: 'DELETE', id: generalComment.id })
    }
  }, [annDispatch, generalComment])

  const handleDeleteAnnotation = useCallback((id) => {
    annDispatch({ type: 'DELETE', id })
    setSelectedAnnotationId(prev => prev === id ? null : prev)
  }, [annDispatch])

  const handleEditAnnotation = useCallback((id, annotationType, text, label, intent, attachments) => {
    annDispatch({ type: 'EDIT', id, annotationType, text, label, intent, attachments })
  }, [annDispatch])

  const handlePanelEdit = useCallback((id) => {
    const ann = annotations.find(a => a.id === id)
    if (!ann) {return}
    // Global comments and insertions have no highlight DOM — editing is handled inline in the panel
    if (ann.targetType === 'global' || ann.type === 'INSERTION') {
      setSelectedAnnotationId(id)
      setSidebarCollapsed(false)
      return
    }
    if (isChanges && revealNote(ann)) {
      setTimeout(() => viewerRef.current?.openEditToolbar(ann), 200)
      setSelectedAnnotationId(id)
      return
    }
    // Switch to the matching view mode before opening the toolbar
    const needsSource = ann.targetType === 'source'
    const targetMode = needsSource ? 'source' : 'preview'
    if (effectiveViewMode !== targetMode) {
      setViewMode(targetMode)
      setTimeout(() => {
        viewerRef.current?.openEditToolbar(ann)
      }, 200)
    } else {
      viewerRef.current?.openEditToolbar(ann)
    }
    setSelectedAnnotationId(id)
    setSidebarCollapsed(false)
  }, [annotations, effectiveViewMode, isChanges, revealNote, setViewMode])

  const applyDraft = useCallback((restored, verb = 'Restored', note = '') => {
    viewerRef.current?.clearAllHighlights()
    annDispatch({ type: 'RESTORE', annotations: restored })
    setTimeout(() => {
      viewerRef.current?.restoreHighlights(restored)
    }, 100)
    showToast(`${verb} ${restored.length} annotation${restored.length !== 1 ? 's' : ''}${note}`)
  }, [annDispatch, showToast])

  // Notes restored or imported into a walkthrough wait for the Read views they sit in. Highlights there are stored by
  // element index, which other Read views shift, so they always re-anchor against the page as it is now.
  const [awaitingRead, setAwaitingRead] = useState(null)

  const handleImportAnnotations = useCallback((jsonData) => {
    const result = validateAnnotationImport(jsonData)
    if (!result.valid) {
      alert(`Import failed: ${result.error}`)
      return
    }
    if (result.annotations.length === 0) {
      alert('No annotations found in file')
      return
    }
    if (result.contentHash && activeFile?.contentHash &&
        result.contentHash !== activeFile.contentHash) {
      const proceed = window.confirm(
        'File content has changed since these annotations were exported. ' +
        'Annotations may not align correctly.\n\nImport anyway?'
      )
      if (!proceed) {return}
    }
    if (result.filePath && filePath && result.filePath !== filePath) {
      const proceed = window.confirm(
        `These annotations were exported from "${result.filePath}" ` +
        `but current file is "${filePath}".\n\nImport anyway?`
      )
      if (!proceed) {return}
    }
    if (annotations.length > 0) {
      const proceed = window.confirm(
        `This will replace ${annotations.length} existing annotation(s) ` +
        `with ${result.annotations.length} imported annotation(s). ` +
        `Undo history will be lost.\n\nContinue?`
      )
      if (!proceed) {return}
    }
    if (isChanges) {
      setAwaitingRead({ annotations: result.annotations, verb: 'Imported' })
      setViewMode('preview')
      return
    }
    applyDraft(result.annotations, 'Imported')
  }, [activeFile, filePath, annotations, isChanges, applyDraft, setViewMode])

  // Source view notes re-anchor against the file's lines, all others against the rendered preview.
  const reanchorDraft = useCallback((draftAnnotations) => {
    const lines = reanchorSourceNotes(draftAnnotations, activeFile?.content ?? '')
    return isPlainTextFile ? lines : viewerRef.current?.reanchorAnnotations?.(lines) ?? lines
  }, [activeFile, isPlainTextFile])

  // A changed file's draft restored in the source view waits for the preview, which has the blocks to search.
  const [draftAwaitingPreview, setDraftAwaitingPreview] = useState(null)
  useEffect(() => {
    if (!draftAwaitingPreview || effectiveViewMode !== 'preview') {return}
    setDraftAwaitingPreview(null)
    applyDraft(draftAwaitingPreview.reanchor ? reanchorDraft(draftAwaitingPreview.annotations) : draftAwaitingPreview.annotations, 'Restored', draftAwaitingPreview.note)
  }, [draftAwaitingPreview, effectiveViewMode, applyDraft, reanchorDraft])

  const { settle: settleReadViews } = readViews
  useEffect(() => {
    if (!awaitingRead || effectiveViewMode !== 'preview' || !settleReadViews(awaitingRead.annotations)) {return}
    setAwaitingRead(null)
    applyDraft(reanchorDraft(awaitingRead.annotations), awaitingRead.verb, awaitingRead.note)
  }, [awaitingRead, effectiveViewMode, settleReadViews, applyDraft, reanchorDraft])

  const handleRestoreDraft = useCallback(async () => {
    const draft = restoreDraft()
    if (draft.annotations.length === 0) {return}
    // An attached image is pruned a day after its upload, a draft can outlive it.
    const { annotations, dropped } = await withAvailableAttachments(draft.annotations)
    const note = dropped > 0 ? `, ${dropped} attached image${dropped !== 1 ? 's' : ''} no longer available` : ''
    if (isChanges) {
      setAwaitingRead({ annotations, verb: 'Restored', note })
      setViewMode('preview')
    } else if (effectiveViewMode === 'changes' || (draft.fileChanged && effectiveViewMode === 'source' && !isPlainTextFile)) {
      // The changes view draws no notes, so a restore there waits for the preview like one from the source view.
      setDraftAwaitingPreview({ annotations, reanchor: draft.fileChanged, note })
      setViewMode('preview')
    } else if (!draft.fileChanged) {
      applyDraft(annotations, 'Restored', note)
    } else {
      applyDraft(reanchorDraft(annotations), 'Restored', note)
    }
  }, [restoreDraft, applyDraft, reanchorDraft, effectiveViewMode, isPlainTextFile, isChanges, setViewMode])

  // Undo, redo and search act on the notes on the page, which the read-only changes view does not draw.
  const inChangesView = effectiveViewMode === 'changes'
  const leaveChangesView = useCallback(() => {
    if (inChangesView) { setViewMode('preview') }
    return inChangesView
  }, [inChangesView, setViewMode])

  const handleUndo = useCallback(() => {
    leaveChangesView()
    annDispatch({ type: 'UNDO' })
  }, [annDispatch, leaveChangesView])

  const handleRedo = useCallback(() => {
    leaveChangesView()
    annDispatch({ type: 'REDO' })
  }, [annDispatch, leaveChangesView])

  const handleSelectAnnotation = useCallback((id) => {
    setSelectedAnnotationId(id)
  }, [])

  const handleSelectFile = useCallback((index) => {
    if (index === activeFileIndex) {return}
    setActiveFileIndex(index)
    filesDispatch({ type: 'MARK_OPENED', fileIndex: index })
  }, [activeFileIndex, setActiveFileIndex, filesDispatch])

  // A card from another file opens that file first; the selection follows once it is shown.
  const handleOpenNote = useCallback((fileIndex, id) => {
    handleSelectFile(fileIndex)
    setTimeout(() => setSelectedAnnotationId(id), 150)
  }, [handleSelectFile])

  // A thread's text sits in the preview of its file, so locating it may switch both.
  const showThreadFile = useCallback((path) => {
    const index = files.findIndex(f => f.path === path)
    if (index !== -1) { handleSelectFile(index) }
    setViewMode('preview')
  }, [files, handleSelectFile, setViewMode])
  const locateThread = usePreviousHighlights({
    threads: previous.threads, path: filePath, blocks, enabled: effectiveViewMode === 'preview' && !submitted, showFile: showThreadFile, revealBlock,
  })

  const handleOpenSearch = useCallback(() => {
    const left = leaveChangesView()
    if (crossFileSearchProps) {
      crossFileSearchState.openSearch()
    } else if (left) {
      setTimeout(() => viewerRef.current?.openSearch(), 200)
    } else {
      viewerRef.current?.openSearch()
    }
  }, [crossFileSearchProps, crossFileSearchState, leaveChangesView])

  useReviewShortcuts({ onSearch: handleOpenSearch, onUndo: handleUndo, onRedo: handleRedo })
  const pickMode = useCallback((mode) => setPinpointMode(mode === 'pinpoint'), [])
  useModeShortcuts({ disabled: submitted || settingsTab !== null || decisionOpen || exportModalOpen, onChange: pickMode })

  const openDecision = useCallback(() => setDecisionDialog({ choice: null }), [])
  const closeDecision = useCallback(() => setDecisionDialog(null), [])
  useDecisionShortcut(openDecision, !submitted && settingsTab === null)
  const openShortcuts = useCallback(() => setSettingsTab('shortcuts'), [])
  useShortcutListKey(openShortcuts, !submitted && settingsTab === null && !decisionOpen)

  const finishFromDialog = (result) => {
    setDecisionDialog(null)
    finish(result)
  }
  const answerQuestions = () => {
    setDecisionDialog(null)
    setSidebarCollapsed(false)
    setFocusThread({ handle: previous.unanswered[0].handle })
  }

  const { serverGone, reconnectState } = useServerConnection({ submitted })

  const { state: autoCloseState, keepOpen } = useAutoClose(submitted, settings.autoCloseDelay)
  const { width: panelWidth, handleMouseDown: handlePanelResize } = useResizablePanel('md-annotator-panel-width', 340, 1)
  const { width: tocWidth, customized: tocCustomized, handleMouseDown: handleTocResize } = useResizablePanel('md-annotator-toc-width', 220, -1)
  const changesSidebarWidth = useChangesSidebarWidth({ files: changeSections?.files ?? NO_FILES, width: tocWidth, customized: tocCustomized, reserved: sidebarCollapsed ? 0 : panelWidth })

  const exportModal = (
    <ExportModal
      isOpen={exportModalOpen}
      onClose={() => setExportModalOpen(false)}
      annotations={annotations}
      blocks={reviewBlocks}
      filePath={filePath}
      contentHash={activeFile?.contentHash}
      onToast={showToast}
    />
  )

  const outcome = doneOutcome({
    decision,
    serverGone,
    notes: decision === 'approved' ? approvedNoteCount : totalAnnotationCount,
    replies: sentReplyCount
  })
  if (outcome) {
    return (
      <div className="app-shell">
        <MarkdownDoneScreen
          outcome={outcome}
          files={files}
          replies={sentReplyCount}
          origin={origin}
          target={isMultiFile ? `${files.length} files` : filePath}
          countdown={autoCloseState}
          onKeepOpen={keepOpen}
          reconnecting={reconnectState === 'reconnecting'}
        />
      </div>
    )
  }

  const hasAnyHashMismatch = files.some(f => f.hashMismatch)

  return (
    <div className="app-shell">
      {hasAnyHashMismatch && <HashMismatchBanner onReload={reloadActiveFile} />}
      {draftBanner && (
        <DraftBanner draft={draftBanner} onRestore={handleRestoreDraft} onDismiss={dismissDraft} />
      )}
      <AppHeader
        leading={!isPlainTextFile && (
          <button
            type="button"
            onClick={toggleToc}
            className="btn btn-icon header-icon-btn"
            title={tocCollapsed ? 'Show table of contents' : 'Hide table of contents'}
            aria-label={tocCollapsed ? 'Show table of contents' : 'Hide table of contents'}
          >
            <SidePanelIcon side="left" />
          </button>
        )}
        source={isChanges ? 'changes' : isPlainTextFile ? 'text' : 'markdown'}
        target={isChanges ? (activeFile?.label ?? filePath) : filePath}
        facts={changeSections ? changesFacts(changeSections.files) : isMultiFile ? `file ${activeFileIndex + 1} of ${files.length}` : null}
        origin={origin}
        onOpenShortcuts={openShortcuts}
        onOpenSettings={() => setSettingsTab('general')}
        panelCollapsed={sidebarCollapsed}
        onTogglePanel={toggleSidebar}
        decision={{
          itemCount: decisionItemCount,
          title: decisionItemCount > 0 ? `Send ${decisionTitle(totalAnnotationCount, previous.replyCount)}` : 'Approve as-is',
          dialogOpen: decisionOpen,
          onPrimary: decidePrimary,
          onOpenDialog: openDecision,
        }}
      />

      <main className="app-main">
        {isChanges && changeSections && (
          <>
            <ChangedFilesPanel
              sections={changeSections}
              counts={changeNotes}
              reviewed={changesReview.reviewed}
              current={focusActive ? focusCurrent(focusMode.step) : changesNav.current}
              onSelect={changesNav.select}
              filter={filesFilter}
              onToggleReviewed={(path) => changesReview.markReviewed(path, !changesReview.reviewed.has(path))}
              width={changesSidebarWidth}
              collapsed={tocCollapsed}
              repo={{ ...repoFiles, current: repoFilePath, onOpen: setRepoFilePath }}
            />
            {!tocCollapsed && <div className="panel-splitter" onMouseDown={(e) => handleTocResize(e, changesSidebarWidth)} />}
          </>
        )}
        {!isChanges && (!isPlainTextFile || isMultiFile) && (
          <>
            <TableOfContents
              blocks={isPlainTextFile ? [] : blocks}
              viewKey={effectiveViewMode}
              annotations={annotations}
              collapsed={tocCollapsed}
              width={tocWidth}
              fileName={isMultiFile ? activeFile?.path.split(/[\\/]/).pop() : null}
              filesSection={isMultiFile && (
                <FilesSection files={files} activeFileIndex={activeFileIndex} onSelectFile={handleSelectFile} />
              )}
              footer={isMultiFile && (
                <MarkReviewedButton
                  reviewed={!!activeFile?.reviewed}
                  onToggle={() => filesDispatch({ type: 'SET_REVIEWED', fileIndex: activeFileIndex, reviewed: !activeFile?.reviewed })}
                />
              )}
            />
            {!tocCollapsed && (
              <div
                className="panel-splitter"
                onMouseDown={handleTocResize}
              />
            )}
          </>
        )}
        <RemoteImagesContext.Provider value={remoteImages.context}>
        <div className={`viewer-wrapper canvas-surface${repoFilePath ? ' is-repo-file' : ''}${focusActive ? ' is-focus-mode' : ''}`}>
          {isChanges && changeSections && (
            <FocusBar focus={focusMode} />
          )}
          {focusActive && <FocusStepNav focus={focusMode} />}
          <CanvasTopbar
            shiftHeld={shiftHeld}
            pinpointMode={effectivePinpointMode}
            onPinpointModeChange={setPinpointMode}
            showViewToggle={!isPlainTextFile}
            viewMode={effectiveViewMode}
            onViewModeChange={setViewMode}
            onUndo={handleUndo}
            canUndo={activeAnnState.history.length > 0}
          />
          <RemoteImagesBar hosts={remoteImages.hosts} onAllow={remoteImages.allow} />
          {roundDiff && (
            <RoundDiffBar diff={roundDiff} active={effectiveViewMode === 'changes'} onToggle={(on) => setViewMode(on ? 'changes' : 'preview')} />
          )}
          {effectiveViewMode === 'changes' && (
            <RoundDiffView diff={roundDiff} plantumlServerUrl={serverConfig.plantumlServerUrl} krokiServerUrl={serverConfig.krokiServerUrl} />
          )}
          {effectiveViewMode === 'preview' && (
            <Viewer
              key={activeFile?.path || 'empty'}
              ref={viewerRef}
              blocks={reviewBlocks}
              annotations={annotations}
              onAddAnnotation={handleAddAnnotation}
              onEditAnnotation={handleEditAnnotation}
              onDeleteAnnotation={handleDeleteAnnotation}
              onSelectAnnotation={handleSelectAnnotation}
              onOpenFile={openFile}
              pinpointMode={effectivePinpointMode}
              plantumlServerUrl={serverConfig.plantumlServerUrl}
              krokiServerUrl={serverConfig.krokiServerUrl}
              selectedAnnotationId={selectedAnnotationId}
              crossFileSearch={crossFileSearchProps}
              toolHints={settings.toolHints}
              changes={changeSections ? {
                ...changesReview,
                sections: changeSections,
                select: changesNav.select,
                read: readViews,
                noted: notedBlocks,
                agent: agentName(origin) ?? 'the agent',
                focus: focusActive ? {
                  step: focusMode.step,
                  reveal: focusMode.reveal,
                  go: focusMode.go,
                  closing: (
                    <FocusClosing
                      files={changeSections.files.filter(filesFilter.isShown)}
                      reviewed={changesReview.reviewed}
                      noteCount={totalAnnotationCount}
                      onJump={focusGoToPath}
                      decision={{ itemCount: decisionItemCount, title: decisionItemCount > 0 ? `Send ${decisionTitle(totalAnnotationCount, previous.replyCount)}` : 'Approve as-is', dialogOpen: decisionOpen, onPrimary: decidePrimary, onOpenDialog: openDecision }}
                    />
                  ),
                } : null,
              } : null}
            />
          )}
          {effectiveViewMode === 'source' && (
            <SourceView
              key={`source-${activeFile?.path || 'empty'}`}
              ref={viewerRef}
              content={activeFile?.content || ''}
              annotations={annotations}
              onAddAnnotation={handleAddAnnotation}
              onEditAnnotation={handleEditAnnotation}
              onDeleteAnnotation={handleDeleteAnnotation}
              onSelectAnnotation={handleSelectAnnotation}
            />
          )}
          {repoFilePath && <RepoFileView key={repoFilePath} path={repoFilePath} onBack={backToChanges} />}
        </div>
        </RemoteImagesContext.Provider>
        {!sidebarCollapsed && (
          <div
            className="panel-splitter"
            onMouseDown={handlePanelResize}
          />
        )}
        <AnnotationPanel
          files={files}
          activeFileIndex={activeFileIndex}
          annotations={annotations}
          blocks={reviewBlocks}
          selectedAnnotationId={selectedAnnotationId}
          onSelect={handleSelectAnnotation}
          onReveal={isChanges ? revealNote : undefined}
          onOpenNote={handleOpenNote}
          onEdit={handlePanelEdit}
          onDelete={handleDeleteAnnotation}
          onExport={() => setExportModalOpen(true)}
          onImport={handleImportAnnotations}
          generalComment={generalComment}
          onSaveGeneralComment={handleSaveGeneralComment}
          generalDisabled={settingsTab !== null || decisionOpen || exportModalOpen}
          approves={totalAnnotationCount === 0}
          collapsed={sidebarCollapsed}
          width={panelWidth}
          previous={previous}
          onLocateThread={locateThread}
          focusThread={focusThread}
        />
      </main>

      <footer className="app-status">
        <span className="status-help" role="status">{status || (settings.toolHints && <ModeHelp pinpoint={effectivePinpointMode} />)}</span>
        {activeFile?.content && (
          <FileStats content={activeFile.content} />
        )}
      </footer>

      {exportModal}

      <FeedbackNotesModal
        isOpen={notesModalOpen}
        onClose={() => setNotesModalOpen(false)}
        notesGroups={notesGroups}
        totalFiles={files.length}
      />

      {decisionOpen && (
        <DecisionDialog
          origin={origin}
          noteIntents={decisionNoteIntents}
          generalText={generalComment ? generalComment.text : null}
          replies={previous.replyCount}
          info={previous.replyCount > 0 ? `${plural(previous.replyCount, 'pending reply', 'pending replies')} to round ${previous.round} ${previous.replyCount === 1 ? 'goes' : 'go'} out with this.` : null}
          initialChoice={decisionDialog.choice}
          warning={previous.unanswered.length > 0 && <UnansweredQuestions threads={previous.unanswered} round={previous.round} onAnswer={answerQuestions} />}
          onSubmit={finishFromDialog}
          onClose={closeDecision}
        />
      )}

      <SettingsModal
        isOpen={settingsTab !== null}
        initialSection={settingsTab ?? undefined}
        onClose={() => setSettingsTab(null)}
        settings={settings}
        updateSetting={updateSetting}
        resetSettings={resetSettings}
      />

      <UpdateBanner />
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
