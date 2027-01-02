// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 90: ACTIVATION
// activate, deactivate, __testables. The shape is Flashcards' SECTION 15,
// copied so the two extensions start and stop the same way.
// ═══════════════════════════════════════════════════════════════════════════════

let _activated = false;

/** Open the database and run `<toolPath>/db/migrations`. Copied from Flashcards' ensureDatabase. */
async function ensureDatabase(api) {
  const openResult = await api.database.open();
  if (openResult?.error) {
    console.error('[Study] Database open failed:', openResult.error.message);
    return false;
  }
  const toolPath = String(api.env?.toolPath || '');
  const sep = toolPath.includes('\\') ? '\\' : '/';
  const migrationsDir = toolPath + sep + 'db' + sep + 'migrations';
  const res = await api.database.migrate(migrationsDir);
  if (res?.error) {
    console.error('[Study] Migration failed:', res.error.message);
    return false;
  }
  return true;
}

/**
 * The context the register functions see: what they push is owned by
 * activation `token` (stOwn), so it is disposed by the host or by
 * deactivate, whichever runs first, and a registration that resolves after
 * Study went off is disposed at once instead of leaking.
 */
function stOwnedContext(context, token) {
  return {
    subscriptions: {
      push: (...disposables) => {
        for (const d of disposables) stOwn(context, token, d);
        return disposables.length;
      },
    },
  };
}

export async function activate(api, context) {
  if (_activated) return;
  _activated = true;
  _stActivation += 1;
  const token = _stActivation;
  _api = api;

  if (!api.database) {
    console.error('[Study] api.database unavailable; cannot activate.');
    return;
  }
  _dbBridge = api.database;
  const ok = await ensureDatabase(api);
  // Turned off while the database opened: nothing registers.
  if (!ok || token !== _stActivation) return;

  injectStyles();
  const owned = stOwnedContext(context, token);

  owned.subscriptions.push(
    api.views.registerViewProvider('study.materials', {
      createView: (container) => createSidebarView(container),
    }),
  );

  owned.subscriptions.push(
    api.editors.registerEditorProvider('study', {
      createEditorPane: (container, input) => createEditorPane(container, input),
    }),
  );

  registerPlaces(owned);
  registerLanding(owned);
  registerCommands(owned);
  registerPapers(owned);
  registerQuestions(owned);
  registerSessionCommands(owned);
  registerSelectionAction(owned, 0, token);
  registerQuestionProviders(owned, 0, token);
  registerSubjectCommands(owned);
  registerSubjects(owned, token);
  registerPlans(owned, token);
  registerPlan(owned);
  registerPhases(owned);
  registerTaskQuizzes(owned);
  registerRecordImport(owned, token);
  registerTakeOver(owned, token);
  registerHome(owned, token);
  registerPaperCard(owned);
  registerProgress(owned, 0, token);
  registerUnits(owned, token);
  registerWork(owned, token);
  registerRatingListener(owned, token);
  registerDashboardWidget(owned);
  registerHomeCard(owned);
  registerLinks(owned);
  registerCompanion(owned);
  registerChatTools(owned);
  registerPlanChat(owned);
  registerDayLoads(owned, token);
  registerCalendar(owned, 0, token);
  registerStart(owned, token);
  registerBank(owned);

  console.log('[Study] activated');
}

export async function deactivate() {
  // Work on a sheet that is open is kept first, while Study can still write.
  await stFlushSheets();
  _activated = false;
  // A new token: everything started under the old one stops quietly when
  // it resumes (stIsCurrent), whatever the host does next.
  _stActivation += 1;
  // The host disposes context.subscriptions too, before or after this; each
  // owned disposable runs once. Then what lives in module state goes:
  // in-flight generation stops, pending retries never fire, marking still
  // queued does nothing, bus listeners are dropped, and the styles go.
  stDisposeOwned();
  stCancelRuns();
  stClearRetryTimers();
  _stGrades.clear();
  _stSessionActions.clear();
  bus.clear();
  if (typeof document !== 'undefined' && document.getElementById) {
    const style = document.getElementById('study-styles');
    if (style) style.remove();
  }
  _stStyleInjected = false;
  if (_ratingListener && typeof document !== 'undefined' && document.removeEventListener) {
    document.removeEventListener('parallx:card-rated', _ratingListener);
  }
  _ratingListener = null;
  _questionRegistry = null;
  _picked = [];
  _stSeenProviders.clear();
  stSubjectsReset();
  stPlansReset();
  stRecordImportReset();
  stTakeOverReset();
  stProgressReset();
  stCalReset();
  _stTies = [];
  stBarReset();
  stWorkReset();
  stUnitsReset();
  stSetupClose();
  _stSubjectOpener = null;
  _dbBridge = null;
  _api = null;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 91: TESTABLES
// ═══════════════════════════════════════════════════════════════════════════════

export const __testables = {
  // 77: the bank for the chat, his pages and Home
  registerBank, stEveryBankRow, stBankReport, stCellsPage, stWorkTool, stBankBlock, stBlockPick, stBlockTitle, stHomeQuizCard, stHomeQuizItem, stHomeQuizzes, stWrittenProblems, stWrittenWorkbook, stWriteMaterial, stWriteProblemsAsk,
  /** Bind a fake api without activating (jsdom tests of the pane and sidebar). */
  __setApi: (api) => { _api = api; _dbBridge = api?.database || null; },
  stActivation,
  stIsCurrent,
  stIsStopped,
  // 40/50/60: the surfaces, for jsdom tests over the real bundle
  injectStyles,
  stRepeatLineText,
  createSidebarView,
  createEditorPane,
  stOpenPane,
  stOpenSetup,
  stDeleteMaterial,
  // 60-pane: setup, Test marking, review
  stCountScopeQuestions,
  stSetupCountText,
  // 23-sheets, 23-takeover, 18-sheet-xp: problems, their work, and the record taken over
  stDeleteBank, stCloseGoneSessionTabs, stBankDeal, stBankExamOrder, stBankKindChoices, stBankFilterWords, stBankSetPaper, stBankSetTags, stBankHide, stWaitingQuizzes, stQuizOnDay, stImportWorkbook, stPlaceBankQuestions,
  stQuestionsFilterOf, stQuestionsRouteOf, stQuestionsPaperChoices, stQuizPlanOf,
  stBankWord, stBankDue, stBankFilter, stBankPick, stBankCounts, stQuizName, stBankRows, stStartQuiz, stQuizOfKey, stHeldByQuizzes,
  stWorkForQuiz, stSheetWorkOfQuiz, stKeepSheetAttempt, stRateSheetItem, stFollowSheetRatings, stSheetWorkReport, stQuizClockWords, stSheetCellsText, stQuizProgress, stOpenProblem, stQuizItemResult, stExamPoints, stExamMarks, stSetExamPoints, stItemRight, stMissedName, stListSessionItems,
  stListProblems, stProblemSheet, stAddProblems, stOpenSheetWork, stLatestSheetWork, stSaveSheetWork, stDiscardSheetWork, stSetSheetWorkAside, stAddSheetSeconds, stSheetSecondsByDay,
  stSetTag, stSetQuestionNote, stSheetXp, stSheetXpOf, stCashOut, stTakeOver, stListQuestions, stListSessions, stListMarkedQuestions, stSetMarked,
  stBankOriginText,
  stItemAnswered,
  stTestQuestion,
  stStoredVerdict,
  stQueueTestGrade,
  stPendingGrades,
  stEnsureTestGrades,
  stCancelRuns,
  stErrText,
  stSentence,
  stRunFor,
  // 35-making, 55-making-view: a session filled as questions arrive
  stListFrom,
  stAskList,
  stUnitMapped,
  stInterleaveConcepts,
  stFeedSession,
  stFillSession,
  stRequireModel,
  stIsNoModel,
  stStartOrSay,
  stPlanFor,
  stElapsedText,
  stLiveRun,
  // 22-text-material: notes files as material
  stTextParts,
  stIsTextPath,
  stHasSections,
  stIngestTextFile,
  stIngestDocument,
  ST_DOCUMENT_EXTS,
  // 72-his-work: his misses for the chat tools, and Discuss in Chat
  stHisAnswer,
  stRightAnswerOf,
  stMissOf,
  stMissLines,
  stDiscussPrompt,
  stItemAsShown,
  stDiscussInChat,
  stResultsMissText,
  stWeakSpotMissText,
  // 00-header
  el,
  icon,
  cfg,
  stNow,
  stWorkspaceRoot,
  stFsPathOf,
  stUriOf,
  stTruncate,
  stEsc,
  bus,
  onDataChanged,
  ST_FORMATS,
  ST_TYPED,
  AGAIN, HARD, GOOD, EASY,
  MIN, DAY,
  ST_ICON_HTML,
  // 10-model (the pure model, docs/STUDY_BUILD_SPEC.md §4)
  stConceptState,
  stApplyAnswer,
  stConceptIsCleanIn,
  stFormatClass,
  stResolveFormat,
  stDrawSession,
  stCoverage,
  stSessionSummary,
  stMissedStatusText,
  stRepeatFill,
  stNoteRestatesPoint,
  stStripLeadingHeading,
  stContextPlan,
  stChunkPages,
  stSkeleton,
  stAnchorOnPage,
  stFindAnchorPage,
  stHeadingsFromPages,
  stSectionsFromOutline,
  stExtractJsonArray,
  stExtractJsonObject,
  stNormalizeRubric,
  stNormalizeVerdict,
  stScoreVerdict,
  stMapVerdictToRating,
  stVerdictLabel,
  stRatingWord,
  stNormalizeFormula,
  stFormulaMatches,
  stNumericMatches,
  stClozeMatches,
  stValidateQuestion,
  stDistractorPrompts,
  stParseQuestionFile,
  stParseExaminerReport,
  stMatchReportToQuestions,
  stInterleaveMaterials,
  stMasteryFromCardRating,
  // 12-subject-model: a subject's record, the pure part
  ST_SUBJECT_ROLES, ST_SUBJECT_ROLE_LABELS, ST_SUBJECT_KEPT,
  stSubjectColumns, stSubjectRoleColumn, stSubjectGuessMapping, stSubjectResultCell, stSubjectMeansRight, stSubjectResultOfItem,
  stSubjectUnitNames, stSubjectCounts, stSubjectUnitChanges, stSubjectItems, stSubjectUnitsFromListing,
  stSyllabusFromReply, stSyllabusPapers, stSyllabusUser, stMaterialsPlace, stMaterialsMove, stMaterialsAll, stWorkspaceFilesUnder, stWorkspaceDocuments, stPlanSpread, stPlanTasks, stTodayWhere, stTodayMinutes, stTodayTarget, stTodayParts, stTodayMarkKey, stTodayIdsOf, stMaterialWholeKind, stMaterialPaperOf, stMaterialPaperKind,
  stSubjectLocalDate, stSubjectLocalDateTime, stSubjectMinutes, stSubjectLogValues,
  // 14-progress-model: Progress, the pure part
  ST_PROGRESS_STATES, ST_PROGRESS_WORDS, ST_PROGRESS_ALSO,
  stProgressFold, stProgressAliases, stProgressMatch, stProgressCountsOf, stProgressQuestionState, stProgressQuestions,
  stHomeCard, stHomeSubjectItems, ST_HOME_FIRST_STEP, stPlanPace, stPlanPaceWords,
  stProgressBuild, stProgressWeakestFirst, stProgressBarName, stProgressPartName, stProgressCountText, stProgressCountsLine, stProgressUnmatchedText, stProgressFilterByResult,
  // 15-unit-model, 31-unit-material, 67-unit-view: a unit's material
  ST_UNIT_MATERIAL, stUnitRelative, stUnitPageSrc, stUnitFileSrc, stUnitParse, stUnitKey, stUnitItems, stUnitEntry, stUnitAdd, stUnitRemove,
  stUnitMoved, stUnitRetitled, stUnitStem, stUnitProposals, stUnitPageWhere, stUnitFileWhere, stUnitKindOf, stUnitCountsLine,
  stUnitCandidates, stUnitFollowMoves, stUnitsReset, registerUnits,
  // 13-plan-model: a plan, the pure part
  ST_PLAN_WEEKDAYS, ST_PLAN_PLANS, ST_PLAN_KINDS, ST_PLAN_RULE_CELLS,
  ST_PLAN_FOLLOWS, ST_PLAN_WORDS, stPlanFollow, stPlanFollowSettled, stPlanDoneWords,
  stUnitHolds, stUnitWords, stSubjectUnitsFromFolder,
  // 16-work-model, 32-work: the Work Log's rows from the tools' reports and Study's own clocks
  ST_WORK_CELLS, ST_WORK_READING, ST_WORK_DISCUSSION, ST_WORK_TASKS, stWorkUnitIndex, stWorkMinutes, stWorkWanted, stWorkGone, stWorkUnticked, stWorkTicksLeft, stWorkRowValues, stWorkCellKey, stWorkSame, stWorkDecide, stWorkTimeWords, stWorkBreakdown, stWorkByUnit,
  stWorkSources, stWorkSyncSubject, stWorkSync, stWorkTouch, stWorkKeep, stReadingTargets, stReadingLook, stChatLook, stWorkTieChat, stWorkUnitOfQuestion, stDiscussUnitPrompt, stCmdDiscussUnit, registerWork, stWorkReset,
  stPlanDayNumber, stPlanDateOfNumber, stPlanDateOf, stPlanAddDays, stPlanDaysBetween, stPlanWeekday, stPlanDateWords, stPlanSpanWords,
  stPlanHours, stPlanWeekdaysOf, stPlanRules, stPlanDays, stPlanTotals, stPlanGoalOf, stPlanGoalWords, stPlanHoursPerDay, stPlanPhases, stPlanFitWords,
  stPlanContradictions, stPlanReconcile, stPlanWrittenOfAdds, stPlanDoneByDate, stPlanView, stPlanDayTitle,
  // 29-plan-carry: a plan of before, in canvas databases, followed until the record has it
  stListPlans, stPlanColumns, stPlanSyncNow, stPlanFlush, stPlanEnqueue, stPlansOfSubject, registerPlans, stPlansReset, stPlanToday, stOpenPlan,
  // 18-day-model, 21-record, 21-record-import: Study's own record of papers, plans, days and tasks
  ST_PHASE_WORK, stPhaseRuleOf, stPhaseLoad, stPhaseLay, stPhaseRelay, stPhaseDates, stPhaseNeed, stPhaseSplit, stPhaseNameOf, stPhasesCan, stPhaseWaitWords, stPhaseFilter, stPhaseLineOf, stPhaseHas, stFormFitWords, stPhaseRefills, stPhaseRows, stPhaseCountOf, stPhaseDoWords, stPhaseChoices, stPhaseProblem, stPlanFileRead, stPlanFileWrite, stRecPhasesSet, stRecPlanEdit, stRecCatchUp, stPlanLayNow, stSuggestPhases, stFormPlan, stCarrySkips,
  ST_TASK_KINDS, stDayMonday, stDayWeekOf, stDayWeeks, stDayPhaseOn, stDayDaysToGo, stDayBreakOn, stDayRuleHours, stDayEffective, stDayWeek, stDayMinutesOf, stDayTaskDone,
  stDayHoursThisWeek, stDayOrdered, stDayReorder, stDayOrdAfter, stDayCarried, stDayClosed, stDayNextStudyDay, stDayPlanHours, stDaySoFar, stDayTaskFromWords, stDayWordsOfId, stDayRuleFromBlocks,
  ST_REC_TASKS, stRecordChanged, onRecordChanged, stRecPapers, stRecPaper, stRecPaperByName, stRecPaperUpsert, stRecPapersRemovedExcept, stRecRekeyClocks, stAttachQuestionsTo, stPapersItemMenuItems, stPapersWholeName, stRecQuestionsFollow, stCmdAttachQuestions, stRecPaperFiles, stRecPaperFilesSet, stRecFileReached,
  stRecPlan, stRecPlans, stRecPlanOfSubject, stRecKeptRead, stPlansAll, stCmdOpenPlan, stRecDay, stRecDaySet, stRecDayClear,
  stRecTask, stRecTasks, stRecTasksBetween, stRecCarried, stRecTaskAdd, stRecTaskUpdate, stRecTaskTick, stRecTaskUntick, stRecTaskToggle, stRecTaskReorder, stRecTaskMoveBy, stRecTaskMove, stRecTaskRemove, stRecTaskKeep, stRecTaskRestore,
  stRecLog, stRecLogUpsert, stRecLogRemove, stRecLogSetMinutes, stRecSoFar, stRecHoursThisWeek, stRecImportStates, stRecSweep,
  stRecordImport, stRecImportUpgradeOp, stRecordImportSoon, registerRecordImport, stRecordImportReset, stRecFilesOfSubject,
  // 13-replan-model, 21-record: Plan's rules (the week's line, Replan and its Undo, a break, a paper on a day, New Plan)
  stIsPick, stHomeAddTask, stPickWords, stPickOfWords, stRepeatDays, stRepeatChoices, stHomeAddOn, stHomeRemoveSeries, stTodaySize,
  stWeekLine, stWeekLineWords, stPlanOver, stReplanOverWords, stDayDoneMinutesIn, stHoursFigure, stPlanSpare, stPlanWeeks, stDayRefusal, stTaskMine, stReplanOrder, stReplanPlace, stReplanLeftWords, stBreakMoves, stBreakStayWords, stNewPlanTimeOff,   stXpOf, stXpTurned, stXpFullDays, stXpRow, ST_XP, stXpLogged, stXpCents, ST_REWARDS, stRewardFacts, stRewardsEarned, stRecXp, stStudiedByDay, stStudiedIn, stRecStudied,
  stProgressWeeks, stProgressPapers, stProgressToolPapers, stProgressQuizzes, stProgressLoad, stCmdCashOut, stCmdQuizDue,
  stReplanMovable, stReplan, stReplanScoped, stPlanDayOfWords, stPlanChangeOf, stReplanSnapshot, stReplanRestores, stReplanLines, stBreakOf, stBreakProblem, stBreakSpanWords, stPinPaperPicks,
  stNewPlanWeek, stNewPlanProblem, stNewPlanStudyDays, stRecWaiting, stHomeUnitsOf, stCloseDoneQuizzes, stRecMovePreview, stRecMoveRework, stHomeMoveTask, stMaterialKindIn, stSetupDirsOf, stSubjectFoldersSet, stSetupInOrder, stRenameQuiz, stRecPlanBefore, stRecPlanCarry, stRecPlanTakeBack, stTaskQuizOf, stRecPhaseRemove, stTaskQuizOpen, stTaskQuizDone, stTaskAutoTitle, stNewPlanMaterial, stNewPlanMake, stSetupPaperOf, stSetupPapers, stSetupNameOf, stSetupIsNotes, stSetupOrder, stSetupFolderOf, stSetupQuestionsOf, stSetupRead, stSetupMake, stSetupCounts, stQuizOnDay, stPlanTaskLists,
  // 61-task-rows, 64-new-plan, 66-plan: the day's rows Home and Plan share, New Plan, Plan
  stTaskView, stTaskMoveDays, stTaskRows, stRecordPage, stNewPlanWeekOf, stCmdNewPlan, stPlanSetDay, stPlanPinPaper, stPlanReplan, stPlanAddBreak, stPlanLoad, stPlanFirstShown, stPlanStrip, stPlanPane, renderPlan, registerPlan,
  // 61-page-parts, 64-new-plan, 66-plan, 66-plan-ask: the second round (one header, a refusal said, New Plan's preview, the plan's settings)
  ST_VIEWS, stSay, stPageParts, stViewNav, stStudyHead, stPageEmpty, stHomeNoneWords, stNewPlanPreview, stNewPlanOrdered, stNewPlanFormOf, stPlanWeekRows, stPlanWeekFill, stPlanSpareWords, stPlanSetting, stPlanUndo, stPlanRemoveBreak, stPlanBreakPreview, stHomeMoveTask, registerCompanion,
  stRecDayOffToggle, stRecPlanCreate, stRecBreakAdd, stRecBreakRemove, stRecBreakKeep, stRecBreakRestore, stRecPlanSet, stRecSettingsKeep, stRecSettingsLay, stPlanSettingsProblem, stProgressReady, stRecPinPaper, stRecReplanPreview, stRecReplanApply, stRecUndoOf, stRecReplanUndo,
  // 18-home-model, 61-paper-card, 61-home: Home, drawn from the record
  stHomeDate, stHomeDayName, stHomeHours, stHomeNum, stHomePaperOfDay, stHomePapersOfDay, stHomeHeadLine, stHomeWeekHours, stHomeWeeks, stHomeStrip, stHomeRows, stHomeStartKind, stHomeSoFar,
  stHomeDraftTask, stHomeCardModel, stHomePlanSettled, stHomeCanOpen, stHomeHas, stHomeUnitsOf, stHomeOpenTaskNow, stHomeRemoveTask, stHomeMinutesWords, stWorkHolders, stWorkCanOpen, stWorkOpen, stPaperOpenTool, _stProgressProviders, stLandsOnHome, stIsStudyEditor, stPaperGroups, stPaperDoors, stPaperCardData, stPaperOpen, stPaperCard, stOpenHome,
  // 61-paper-card, 62-papers, 21-record: doors through the tools' own words, what they saved, and ties by hand
  stTiesLoad, stPaperGroupKeys, stPaperProvidersFor, stPaperOpenSaved, stPapersTieChoices, stPapersTie, stRecTies, stRecTieSet, stRecTieClear,
  // 18-papers-model, 62-papers, 62-new-subject, 27-export: Papers, New Subject on the record, Export to a Database…
  stPaperStanding, stPaperNext, stPaperDayWords, stPaperLine, stPaperSections, stPaperReorder, stPaperOrdAfter, stPaperExportPlan, stTaskExportPlan,
  // 28-progress: the providers as they are now
  registerProgress, stProgressReset, stProgressWant, stProgressProviders, stProgressOpenItems,
  // 27-subject-record, 20-data: subjects and their questions on Study's own record
  stInsertQuestions, stImportedToQuestion, stListSubjects, stSubjectsShown, stCreateSubjectRecord, stRemoveSubject, stQuestionsReconcile, stSubjectScope, stScopeUnitFilter, registerSubjects, stSubjectsReset,
  // 70-integration: state and pure helpers
  stPicked,
  stSetPicked,
  stScopeOf,
  stSectionForPage,
  stPdfOfOpenEditors,
  stPathOfEditor,
  stConceptQuestion,
  stBestTypedQuestion,
  stCardsForMissed,
  stQuestionsInScope,
  stDayLoadsFor,
  stWeakRowsFrom,
  stFindMaterial,
  stParsePages,
  // 70-integration: the api-bound surface (needs activate or __setApi first)
  stSessionNeedsGeneration,
  stStartSession,
  stShowSource,
  stCardsTaker,
  stSendMissed,
  stSessionContext,
  stQuizSelection,
  stPickWorkspaceFile,
  stDayLoads,
  stWeakSpotRows,
  stLoadConcept,
  stIsBankQuestion,
  stQuestionAnswerText,
  stLastDrawItems,
  stMissedCardGroups,
  stCloseSourceEditor,
  stPathArg,
  stRetryLater,
  stClearRetryTimers,
  stCmdAddMaterial,
  stCmdImportQuestions,
  stCmdImportReport,
  stCmdStudyTogether,
  // 10-model, 20-data, 30-ai: the pipeline (guarded with typeof so the bundle never throws when one is missing)
  stScopeQuestionCount: typeof stScopeQuestionCount === 'function' ? stScopeQuestionCount : undefined,
  stScopeStats: typeof stScopeStats === 'function' ? stScopeStats : undefined,
  stPagePartition: typeof stPagePartition === 'function' ? stPagePartition : undefined,
  stSpreadOrder: typeof stSpreadOrder === 'function' ? stSpreadOrder : undefined,
  stMaterialLabelFor: typeof stMaterialLabelFor === 'function' ? stMaterialLabelFor : undefined,
  stLineOfStem: typeof stLineOfStem === 'function' ? stLineOfStem : undefined,
  stContextSizesFor: typeof stContextSizesFor === 'function' ? stContextSizesFor : undefined,
  stQuestionAnswerable: typeof stQuestionAnswerable === 'function' ? stQuestionAnswerable : undefined,
  stProviderRefOf: typeof stProviderRefOf === 'function' ? stProviderRefOf : undefined,
  stQuestionKeys: typeof stQuestionKeys === 'function' ? stQuestionKeys : undefined,
  stConceptsForSections: typeof stConceptsForSections === 'function' ? stConceptsForSections : undefined,
  stEnsureBank: typeof stEnsureBank === 'function' ? stEnsureBank : undefined,
  stNextDraw: typeof stNextDraw === 'function' ? stNextDraw : undefined,
  stGenerateQuestions: typeof stGenerateQuestions === 'function' ? stGenerateQuestions : undefined,
  stGradeTyped: typeof stGradeTyped === 'function' ? stGradeTyped : undefined,
  stSyncProviders: typeof stSyncProviders === 'function' ? stSyncProviders : undefined,
  stRunNumericCheck: typeof stRunNumericCheck === 'function' ? stRunNumericCheck : undefined,
  stNumericSolutionSafe: typeof stNumericSolutionSafe === 'function' ? stNumericSolutionSafe : undefined,
  stNumericScript: typeof stNumericScript === 'function' ? stNumericScript : undefined,
  ST_NUMERIC_WRAPPER: typeof ST_NUMERIC_WRAPPER === 'string' ? ST_NUMERIC_WRAPPER : undefined,
};
