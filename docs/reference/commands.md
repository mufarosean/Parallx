# Commands

<!-- Written by scripts/build-reference.mjs from the command descriptors and the manifests. Do not edit: run npm run build. -->

Every command the app and its tools register, with the tool that owns it (`core` is the workbench). A when-clause says when the command is available.

| Id | Title | Owner | Category | Keybinding | When |
|---|---|---|---|---|---|
| `activityLog.copyRecent` | Activity: Copy Timeline to Clipboard | activity-log |  |  |  |
| `agents.newRoutine` | Agents: New Routine… | agents |  |  |  |
| `agents.openRun` | Agents: Watch Run | agents |  |  |  |
| `agents.show` | Agents: Show | agents |  |  |  |
| `agents.showHistory` | Agents: Show History | agents |  |  |  |
| `agents.showRoutines` | Agents: Show Routines | agents |  |  |  |
| `autonomyLog.clear` | Agents: Clear History | agents |  |  |  |
| `autonomyLog.markAllRead` | Agents: Mark History Read | agents |  |  |  |
| `workflows.new` | Workflows: New Workflow | agents |  |  |  |
| `workflows.openEditor` | Workflows: Open Editor | agents |  |  |  |
| `ai-settings.open` | Parallx: Open AI Settings | ai-settings |  |  |  |
| `memory.openDurable` | Parallx: Open Durable Memory | ai-settings |  |  |  |
| `memory.openTodayLog` | Parallx: Open Today's Memory Log | ai-settings |  |  |  |
| `autopilot.act` | Autopilot: Do One Thing (for checks) | autopilot |  |  |  |
| `autopilot.doJob` | Autopilot: Do a Job… | autopilot |  |  |  |
| `autopilot.handBack` | Autopilot: Hand Back | autopilot |  |  |  |
| `autopilot.no` | Autopilot: Answer No | autopilot |  |  |  |
| `autopilot.readScreen` | Autopilot: Read The Screen (for checks) | autopilot |  |  |  |
| `autopilot.stop` | Autopilot: Stop | autopilot |  |  |  |
| `autopilot.takeOver` | Autopilot: Take Over | autopilot |  |  |  |
| `autopilot.yes` | Autopilot: Answer Yes | autopilot |  |  |  |
| `browser.back` | Back | browser | Browser |  |  |
| `browser.bookmark` | Bookmark This Page | browser | Browser |  |  |
| `browser.clearAgentData` | Clear Assistant Browser Data | browser | Browser |  |  |
| `browser.clearData` | Clear Browsing Data | browser | Browser |  |  |
| `browser.closeTab` | Close Tab | browser | Browser |  |  |
| `browser.devTools` | Page Developer Tools | browser | Browser |  |  |
| `browser.find` | Find In Page | browser | Browser |  |  |
| `browser.findNext` | Find Next | browser | Browser |  |  |
| `browser.findPrevious` | Find Previous | browser | Browser |  |  |
| `browser.focusAddress` | Focus Address Bar | browser | Browser |  |  |
| `browser.forward` | Forward | browser | Browser |  |  |
| `browser.goToTab1` | Go to Tab 1 | browser | Browser |  |  |
| `browser.goToTab2` | Go to Tab 2 | browser | Browser |  |  |
| `browser.goToTab3` | Go to Tab 3 | browser | Browser |  |  |
| `browser.goToTab4` | Go to Tab 4 | browser | Browser |  |  |
| `browser.goToTab5` | Go to Tab 5 | browser | Browser |  |  |
| `browser.goToTab6` | Go to Tab 6 | browser | Browser |  |  |
| `browser.goToTab7` | Go to Tab 7 | browser | Browser |  |  |
| `browser.goToTab8` | Go to Tab 8 | browser | Browser |  |  |
| `browser.goToTab9` | Go to the Last Tab | browser | Browser |  |  |
| `browser.moveTabLeft` | Move Tab Left | browser | Browser |  |  |
| `browser.moveTabRight` | Move Tab Right | browser | Browser |  |  |
| `browser.newPrivateTab` | New Private Tab | browser | Browser |  |  |
| `browser.newTab` | New Tab | browser | Browser |  |  |
| `browser.nextTab` | Next Tab | browser | Browser |  |  |
| `browser.openBookmarks` | Bookmarks | browser | Browser |  |  |
| `browser.openHistory` | History | browser | Browser |  |  |
| `browser.openShields` | Blocked Trackers | browser | Browser |  |  |
| `browser.openUrl` | Open Address | browser | Browser |  |  |
| `browser.pinTab` | Pin or Unpin Tab | browser | Browser |  |  |
| `browser.previousTab` | Previous Tab | browser | Browser |  |  |
| `browser.print` | Print… | browser | Browser |  |  |
| `browser.refreshLists` | Refresh Filter Lists | browser | Browser |  |  |
| `browser.reload` | Reload | browser | Browser |  |  |
| `browser.reloadHard` | Reload Without Cache | browser | Browser |  |  |
| `browser.reopenClosedTab` | Reopen Closed Tab | browser | Browser |  |  |
| `browser.savePage` | Save Page As… | browser | Browser |  |  |
| `browser.sendToChat` | Send Page To Chat | browser | Browser |  |  |
| `browser.showDownloads` | Show Downloads | browser | Browser |  |  |
| `browser.toggleBookmarksBar` | Show or Hide Bookmarks Bar | browser | Browser |  |  |
| `browser.toggleReader` | Reader Mode | browser | Browser |  |  |
| `browser.viewSource` | View Page Source | browser | Browser |  |  |
| `browser.zoom` | Zoom | browser | Browser |  |  |
| `browser.zoomIn` | Zoom In | browser | Browser |  |  |
| `browser.zoomOut` | Zoom Out | browser | Browser |  |  |
| `browser.zoomReset` | Reset Zoom | browser | Browser |  |  |
| `budget.addCategory` | Add Category… | budget | Budget |  |  |
| `budget.addGoal` | Add Goal… | budget | Budget |  |  |
| `budget.addHolding` | Add Asset or Debt… | budget | Budget |  |  |
| `budget.addRule` | Add Rule… | budget | Budget |  |  |
| `budget.addSubscription` | Add Subscription… | budget | Budget |  |  |
| `budget.addTransaction` | Add Transaction… | budget | Budget |  |  |
| `budget.exportCsv` | Export Transactions to CSV | budget | Budget |  |  |
| `budget.filterTransactions` | Filter Transactions… | budget | Budget |  |  |
| `budget.importCsv` | Import Transactions from CSV | budget | Budget |  |  |
| `budget.openAccounts` | Open Net Worth and Goals | budget | Budget |  |  |
| `budget.openCashFlow` | Open Trends | budget | Budget |  |  |
| `budget.openCategories` | Open Categories | budget | Budget |  |  |
| `budget.openDashboard` | Open Overview | budget | Budget |  |  |
| `budget.openImportExport` | Open Import / Export | budget | Budget |  |  |
| `budget.openPlan` | Open Plan | budget | Budget |  |  |
| `budget.openReconcile` | Open Reconcile | budget | Budget |  |  |
| `budget.openRecurring` | Open Bills | budget | Budget |  |  |
| `budget.openReviewQueue` | Open Review | budget | Budget |  |  |
| `budget.openRules` | Open Merchants and Rules | budget | Budget |  |  |
| `budget.openSettings` | Open Budget Settings | budget | Budget |  |  |
| `budget.openSubscriptions` | Open Subscriptions | budget | Budget |  |  |
| `budget.openSyncLog` | Open Sync Log | budget | Budget |  |  |
| `budget.openTransactions` | Open Transactions | budget | Budget |  |  |
| `budget.reprocessHistory` | Reprocess History… | budget | Budget |  |  |
| `budget.rereadBankEmails` | Reread Bank Emails… | budget | Budget |  |  |
| `budget.searchRules` | Search Merchants and Rules | budget | Budget |  |  |
| `budget.searchTransactions` | Search Transactions | budget | Budget |  |  |
| `budget.sync` | Sync Now | budget | Budget |  |  |
| `canvas.deletePage` | Canvas: Delete Page | canvas |  |  |  |
| `canvas.deletePageForever` | Canvas: Delete Page Forever… | canvas |  |  |  |
| `canvas.duplicatePage` | Canvas: Duplicate Page | canvas |  |  |  |
| `canvas.emptyTrash` | Canvas: Empty Trash… | canvas |  |  |  |
| `canvas.exportAllPages` | Canvas: Export All Pages as Markdown… | canvas |  |  |  |
| `canvas.exportDatabaseCsv` | Canvas: Export Database as CSV… | canvas |  |  |  |
| `canvas.importCsvToDatabase` | Canvas: Import CSV into Database… | canvas |  |  |  |
| `canvas.manageTemplates` | Canvas: Manage Templates | canvas |  |  |  |
| `canvas.newDatabase` | Canvas: New Database | canvas |  |  |  |
| `canvas.newPage` | Canvas: New Page | canvas |  |  |  |
| `canvas.openFileAsPage` | Canvas: Open As Page | canvas |  |  |  |
| `canvas.renamePage` | Canvas: Rename Page | canvas |  |  |  |
| `canvas.restorePage` | Canvas: Restore Page from Trash | canvas |  |  |  |
| `canvas.saveAsTemplate` | Canvas: Save Page As Template | canvas |  |  |  |
| `canvas.showKeyboardShortcuts` | Canvas: Show Keyboard Shortcuts | canvas |  |  |  |
| `canvas.showTemplatePicker` | Canvas: Show Template Picker | canvas |  |  |  |
| `canvas.storePicturesAsFiles` | Canvas: Store Pictures as Files | canvas |  |  |  |
| `chat.clearPlan` | Chat: Clear Plan | chat |  |  |  |
| `chat.clearSession` | Chat: Clear Session | chat |  |  |  |
| `chat.focus` | Chat: Focus Input | chat |  |  |  |
| `chat.newSession` | Chat: New Session | chat |  |  |  |
| `chat.show` | Chat: Show | chat |  |  |  |
| `chat.stop` | Chat: Stop Response | chat |  |  |  |
| `chat.toggle` | Chat: Toggle Chat Panel | chat |  |  |  |
| `conceptLab.open` | Open Concept Lab | concept-lab | Concept Lab |  |  |
| `calendar.getRegistry` | Get Calendar Sources | core | Calendar |  |  |
| `chat.clearModelCalls` | Clear Model Calls | core | AI |  |  |
| `chat.closeModelCalls` | Close Model Calls | core | AI |  |  |
| `chat.showModelCalls` | Show Model Calls | core | AI |  |  |
| `commands.spoken` | Get Spoken Commands | core | Speech |  |  |
| `edit.copy` | Copy | core | Edit | Ctrl+C |  |
| `edit.cut` | Cut | core | Edit | Ctrl+X |  |
| `edit.find` | Find | core | Edit | Ctrl+F |  |
| `edit.findClose` | Close Find | core | Edit |  |  |
| `edit.findNext` | Find Next | core | Edit |  |  |
| `edit.findPrevious` | Find Previous | core | Edit |  |  |
| `edit.findToggleOption` | Find: Toggle Match Case, Whole Word or Regular Expression | core | Edit |  |  |
| `edit.paste` | Paste | core | Edit | Ctrl+V |  |
| `edit.redo` | Redo | core | Edit | Ctrl+Shift+Z |  |
| `edit.replace` | Replace | core | Edit | Ctrl+H |  |
| `edit.undo` | Undo | core | Edit | Ctrl+Z |  |
| `editor.addSelectionToChat` | Add Selection to Chat | core | AI |  |  |
| `editor.changeEncoding` | Change File Encoding | core | Editor |  |  |
| `editor.showMoreActions` | Show Editor Actions | core | Editor |  |  |
| `editor.toggleWordWrap` | Toggle Word Wrap | core | View | Alt+Z |  |
| `file.newTextFile` | New Text File | core | File | Ctrl+N |  |
| `file.openFile` | Open File… | core | File | Ctrl+O |  |
| `file.revert` | Revert File | core | File |  |  |
| `file.save` | Save | core | File | Ctrl+S | activeEditor |
| `file.saveAll` | Save All | core | File | Ctrl+K S |  |
| `file.saveAs` | Save As… | core | File | Ctrl+Shift+S |  |
| `layout.moveAuxBarLeft` | Move Secondary Sidebar To Left Edge | core | Layout |  |  |
| `layout.moveAuxBarRight` | Move Secondary Sidebar To Right Edge | core | Layout |  |  |
| `layout.movePanelBottom` | Move Panel To Bottom Edge | core | Layout |  |  |
| `layout.movePanelLeft` | Move Panel To Left Edge | core | Layout |  |  |
| `layout.movePanelRight` | Move Panel To Right Edge | core | Layout |  |  |
| `layout.moveSidebarLeft` | Move Primary Sidebar To Left Edge | core | Layout |  |  |
| `layout.moveSidebarRight` | Move Primary Sidebar To Right Edge | core | Layout |  |  |
| `layout.reset` | Reset Layout to Defaults | core | Layout |  |  |
| `layout.resetAuxBarPosition` | Reset Secondary Sidebar To Default Position | core | Layout |  |  |
| `layout.resetPanelPosition` | Reset Panel To Default Position | core | Layout |  |  |
| `layout.resetSidebarPosition` | Reset Primary Sidebar To Default Position | core | Layout |  |  |
| `markdown.editSource` | Markdown: Edit Source | core | Markdown |  |  |
| `markdown.showPreview` | Markdown: Open Preview | core | Markdown |  |  |
| `markdown.showPreviewToSide` | Markdown: Open Preview to the Side | core | Markdown | Ctrl+K V |  |
| `parallx.installDocling` | Set Up Document Reader… | core | Parallx |  |  |
| `part.resize` | Resize Part | core | Layout |  |  |
| `pdf.readAgain` | Read This Document Again | core | PDF |  | activeEditor == 'parallx.editor.pdf' |
| `progress.getRegistry` | Get Progress Providers | core | Progress |  |  |
| `questions.getRegistry` | Get Question Providers | core | Questions |  |  |
| `quickPick.accept` | Accept the Ticked Items | core | Quick Pick |  |  |
| `quickPick.cancel` | Close the Pick | core | Quick Pick |  |  |
| `speech.say` | Say Aloud | core | Speech |  |  |
| `speech.setSpeaker` | Set What Speaks | core | Speech |  |  |
| `view.moveToPanel` | Move View to Panel | core | View |  |  |
| `view.moveToSidebar` | Move View to Sidebar | core | View |  |  |
| `workbench.action.addWidget` | Add Widget to Workbench | core | View |  |  |
| `workbench.action.adoptWidget` | Move Widget to Workbench | core | View |  |  |
| `workbench.action.applyLayout` | Apply Saved Layout | core | View |  |  |
| `workbench.action.closeActiveEditor` | Close Editor | core | Editor | Ctrl+W |  |
| `workbench.action.closeDialog` | Close Dialog | core | View |  |  |
| `workbench.action.closeWindow` | Close Window | core | Window |  |  |
| `workbench.action.container.dock` | Dock Container to Rail | core | View |  |  |
| `workbench.action.container.float` | Float Container | core | View |  |  |
| `workbench.action.container.moveToEdge` | Move Container to Edge | core | View |  |  |
| `workbench.action.copyDiagnostics` | Copy Diagnostics | core | Help |  |  |
| `workbench.action.decreaseTextSize` | Decrease Text Size | core | View | Ctrl+- |  |
| `workbench.action.decreaseViewHeight` | View: Make Focused Area Shorter | core | View | Ctrl+Alt+Shift+ArrowDown |  |
| `workbench.action.decreaseViewWidth` | View: Make Focused Area Narrower | core | View | Ctrl+Alt+Shift+ArrowLeft |  |
| `workbench.action.deleteLayout` | Delete Saved Layout | core | View |  |  |
| `workbench.action.focusActivityBar` | Focus Activity Bar | core | View |  |  |
| `workbench.action.focusFirstEditorGroup` | Focus First Editor Group | core | View | Ctrl+1 |  |
| `workbench.action.focusNextPart` | Focus Next Part | core | View | F6 |  |
| `workbench.action.focusPanel` | Focus into Panel | core | View | Ctrl+` |  |
| `workbench.action.focusPreviousPart` | Focus Previous Part | core | View | Shift+F6 |  |
| `workbench.action.focusSecondEditorGroup` | Focus Second Editor Group | core | View | Ctrl+2 |  |
| `workbench.action.focusSideBar` | Focus into Primary Side Bar | core | View | Ctrl+0 |  |
| `workbench.action.focusStatusBar` | Focus Status Bar | core | View |  |  |
| `workbench.action.focusThirdEditorGroup` | Focus Third Editor Group | core | View | Ctrl+3 |  |
| `workbench.action.gotoLine` | Go to Line/Column… | core | Go | Ctrl+G |  |
| `workbench.action.increaseTextSize` | Increase Text Size | core | View | Ctrl+= |  |
| `workbench.action.increaseViewHeight` | View: Make Focused Area Taller | core | View | Ctrl+Alt+Shift+ArrowUp |  |
| `workbench.action.increaseViewWidth` | View: Make Focused Area Wider | core | View | Ctrl+Alt+Shift+ArrowRight |  |
| `workbench.action.minimizeWindow` | Minimize Window | core | Window |  |  |
| `workbench.action.moveEditorToNextGroup` | Move Editor to Next Group | core | Editor |  |  |
| `workbench.action.moveEditorToPreviousGroup` | Move Editor to Previous Group | core | Editor |  |  |
| `workbench.action.movePartBeside` | Move Part Beside Another | core | View |  |  |
| `workbench.action.movePartToEdge` | Move Part to Edge | core | View |  |  |
| `workbench.action.navigateBack` | Go Back | core | Go | Alt+Left |  |
| `workbench.action.navigateForward` | Go Forward | core | Go | Alt+Right |  |
| `workbench.action.nextEditor` | Open Next Editor | core | Editor | Ctrl+PageDown |  |
| `workbench.action.openAiUserGuide` | AI User Guide | core | Help |  |  |
| `workbench.action.openKeybindings` | Open Keyboard Shortcuts | core | Preferences | Ctrl+K Ctrl+S |  |
| `workbench.action.openRecentItem` | Open Recent Item | core | File |  |  |
| `workbench.action.openSettings` | Open Settings | core | Preferences |  |  |
| `workbench.action.previousEditor` | Open Previous Editor | core | Editor | Ctrl+PageUp |  |
| `workbench.action.quickOpen` | Go to File… | core | View | Ctrl+P |  |
| `workbench.action.renameLayout` | Rename Saved Layout | core | View |  |  |
| `workbench.action.resetPartPlacement` | Reset Part Placement | core | View |  |  |
| `workbench.action.resetTextSize` | Reset Text Size | core | View | Ctrl+Numpad0 |  |
| `workbench.action.saveLayout` | Save Current Layout | core | View |  |  |
| `workbench.action.selectTheme` | Color Theme… | core | Preferences |  |  |
| `workbench.action.showCommands` | Show All Commands | core | View | Ctrl+Shift+P |  |
| `workbench.action.showOnBothSides` | Show This Page on Both Sides | core | Editor |  |  |
| `workbench.action.splitEditor` | Split Editor Right | core | Editor | Ctrl+\ |  |
| `workbench.action.splitEditorOrthogonal` | Split Editor Down | core | Editor |  |  |
| `workbench.action.toggleAuxiliaryBar` | Toggle Right Area | core | View |  |  |
| `workbench.action.toggleMaximizedPanel` | Toggle Maximized Panel | core | View |  |  |
| `workbench.action.toggleMaximizeWindow` | Maximize or Restore Window | core | Window |  |  |
| `workbench.action.togglePanel` | Toggle Bottom Area | core | View | Ctrl+J |  |
| `workbench.action.toggleSidebar` | Toggle Left Area | core | View | Ctrl+B |  |
| `workbench.action.toggleStatusbarVisibility` | Toggle Status Bar Visibility | core | View |  |  |
| `workbench.action.toggleZenMode` | Toggle Zen Mode | core | View | Ctrl+K Z |  |
| `workbench.action.widget.editAppearance` | Edit Widget Appearance | core | View |  |  |
| `workbench.action.widget.moveToEdge` | Move Widget to Edge | core | View |  |  |
| `workbench.action.widget.openSettings` | Widget Settings | core | View |  |  |
| `workbench.action.widget.refresh` | Refresh Widget | core | View |  |  |
| `workbench.action.widget.remove` | Remove Widget | core | View |  |  |
| `workbench.action.widget.returnToDashboard` | Return Widget to Dashboard | core | View |  |  |
| `workbench.action.widget.setContentAlign` | Align Widget Content | core | View |  |  |
| `workbench.view.explorer` | Explorer: Show Explorer | core | View |  |  |
| `workbench.view.show` | View: Show View | core | View |  |  |
| `workspace.addFolderToWorkspace` | Add Folder to Workspace… | core | Workspace |  |  |
| `workspace.closeFolder` | Close Folder | core | Workspace | Ctrl+K Ctrl+F |  |
| `workspace.closeWindow` | Close Window | core | Workspace | Alt+F4 |  |
| `workspace.duplicateWorkspace` | Duplicate Workspace | core | Workspace |  |  |
| `workspace.exportToFile` | Save Workspace to File… | core | Workspace |  |  |
| `workspace.importFromFile` | Open Workspace from File… | core | Workspace |  |  |
| `workspace.openFolder` | Open Folder… | core | Workspace |  |  |
| `workspace.openRecent` | Open Recent Workspace… | core | Workspace |  |  |
| `workspace.removeFolderFromWorkspace` | Remove Folder from Workspace | core | Workspace |  |  |
| `workspace.rename` | Rename Workspace… | core | Workspace |  |  |
| `workspace.save` | Save Workspace | core | Workspace | Ctrl+S |  |
| `workspace.saveAs` | Save Workspace As… | core | Workspace |  |  |
| `workspace.switch` | Switch Workspace | core | Workspace |  |  |
| `textGenerator.newCharacter` | New Character | creations-ai | Creations AI |  |  |
| `textGenerator.newChat` | New Chat | creations-ai | Creations AI |  |  |
| `textGenerator.newStory` | New Story | creations-ai | Creations AI |  |  |
| `textGenerator.newTable` | New Table | creations-ai | Creations AI |  |  |
| `textGenerator.openCharacters` | Characters | creations-ai | Creations AI |  |  |
| `textGenerator.openHome` | Home | creations-ai | Creations AI |  |  |
| `textGenerator.openSettings` | Settings | creations-ai | Creations AI |  |  |
| `textGenerator.openStories` | Stories | creations-ai | Creations AI |  |  |
| `textGenerator.openTables` | Tables | creations-ai | Creations AI |  |  |
| `dashboard.addWidget` | Dashboard: Add Widget… | dashboard |  |  |  |
| `dashboard.newPage` | Dashboard: New Page | dashboard |  |  |  |
| `dashboard.open` | Dashboard: Open | dashboard |  |  |  |
| `dashboard.refreshAll` | Dashboard: Refresh All Widgets | dashboard |  |  |  |
| `diagnostics.runChecks` | Diagnostics: Run Health Checks | diagnostics |  |  |  |
| `explorer.addToChat` | Explorer: Add to Chat | explorer |  |  |  |
| `explorer.collapse` | Explorer: Collapse All | explorer |  |  |  |
| `explorer.copy` | Explorer: Copy | explorer |  |  |  |
| `explorer.copyPath` | Explorer: Copy Path | explorer |  |  |  |
| `explorer.copyRelativePath` | Explorer: Copy Relative Path | explorer |  |  |  |
| `explorer.cut` | Explorer: Cut | explorer |  |  |  |
| `explorer.delete` | Explorer: Delete | explorer |  |  |  |
| `explorer.newFile` | Explorer: New File… | explorer |  |  |  |
| `explorer.newFolder` | Explorer: New Folder… | explorer |  |  |  |
| `explorer.open` | Explorer: Open | explorer |  |  |  |
| `explorer.openToSide` | Explorer: Open to the Side | explorer |  |  |  |
| `explorer.paste` | Explorer: Paste | explorer |  |  |  |
| `explorer.properties` | Explorer: Properties… | explorer |  |  |  |
| `explorer.refresh` | Explorer: Refresh | explorer |  |  |  |
| `explorer.rename` | Explorer: Rename… | explorer |  |  |  |
| `explorer.revealInExplorer` | Explorer: Reveal in Explorer | explorer |  |  |  |
| `explorer.revealInFileExplorer` | Explorer: Reveal in File Explorer | explorer |  |  |  |
| `explorer.toggleHiddenFiles` | Explorer: Toggle Hidden Files | explorer |  |  |  |
| `flashcards.addCards` | Add Cards | flashcards | Flashcards |  |  |
| `flashcards.customStudy` | Custom Study (Work Ahead) | flashcards | Flashcards |  |  |
| `flashcards.generate` | Generate Cards from Source (AI) | flashcards | Flashcards |  |  |
| `flashcards.newCard` | New Card | flashcards | Flashcards |  |  |
| `flashcards.newDeck` | New Deck | flashcards | Flashcards |  |  |
| `flashcards.open` | Open Flashcards | flashcards | Flashcards |  |  |
| `flashcards.reclassifyByType` | Typed Answers for Concept and List Cards | flashcards | Flashcards |  |  |
| `flashcards.stats` | Show Progress & Stats | flashcards | Flashcards |  |  |
| `flashcards.study` | Study Due Cards | flashcards | Flashcards |  |  |
| `flashcards.studyTag` | Study One Tag | flashcards | Flashcards |  |  |
| `habits.addHabit` | Add Habit… | habits | Habits |  |  |
| `habits.cashOut` | Cash Out… | habits | Habits |  |  |
| `habits.open` | Open Habits | habits | Habits |  |  |
| `habits.settings` | Habits Settings | habits | Habits |  |  |
| `home.ask` | Home: Send to Chat | home |  |  |  |
| `home.keepName` | Home: Keep Name | home |  |  |  |
| `home.open` | Home: Open Home | home |  |  |  |
| `home.openItem` | Home: Open Item | home |  |  |  |
| `home.pinItem` | Home: Pin or Unpin Item | home |  |  |  |
| `home.skipName` | Home: Do Not Ask for a Name | home |  |  |  |
| `indexingLog.clear` | Indexing: Clear Log | indexing-log |  |  |  |
| `indexingLog.toggleErrorFilter` | Indexing: Toggle Error Filter | indexing-log |  |  |  |
| `media-organizer.buildPHashes` | Build Perceptual Hashes (find near-duplicates) | media-organizer | Atelier |  |  |
| `media-organizer.cacheStats` | Show Thumbnail Cache Stats | media-organizer | Atelier |  |  |
| `media-organizer.cancelScan` | Cancel Scan | media-organizer | Atelier |  |  |
| `media-organizer.cleanThumbnails` | Clean Orphan Thumbnails | media-organizer | Atelier |  |  |
| `media-organizer.colourStudy` | Colour Study | media-organizer | Atelier |  |  |
| `media-organizer.copyTags` | Copy Tags | media-organizer | Atelier |  |  |
| `media-organizer.createAlbum` | Create Album | media-organizer | Atelier |  |  |
| `media-organizer.dailyStudy` | Daily Study | media-organizer | Atelier |  |  |
| `media-organizer.editImage` | Edit Image | media-organizer | Atelier |  |  |
| `media-organizer.emptyTrash` | Empty Trash | media-organizer | Atelier |  |  |
| `media-organizer.findDuplicates` | Find Duplicates | media-organizer | Atelier |  |  |
| `media-organizer.generateThumbnails` | Generate Thumbnails | media-organizer | Atelier |  |  |
| `media-organizer.importFiles` | Import Files… | media-organizer | Atelier |  |  |
| `media-organizer.moveToTrash` | Move Selected to Trash | media-organizer | Atelier |  |  |
| `media-organizer.newClipProject` | New Clip Project… | media-organizer | Atelier |  |  |
| `media-organizer.openClipEditor` | Open Clip Editor | media-organizer | Atelier |  |  |
| `media-organizer.openClipProject` | Open Clip Project… | media-organizer | Atelier |  |  |
| `media-organizer.openGrid` | Open Library | media-organizer | Atelier |  |  |
| `media-organizer.openSmartAlbum` | Open Smart Album | media-organizer | Atelier |  |  |
| `media-organizer.openTagReview` | Open Tag Review | media-organizer | Atelier |  |  |
| `media-organizer.paintingPlans` | Painting Plans | media-organizer | Atelier |  |  |
| `media-organizer.pasteEdit` | Paste Edit Onto Selected Photos | media-organizer | Atelier |  |  |
| `media-organizer.pasteTags` | Paste Tags | media-organizer | Atelier |  |  |
| `media-organizer.planPainting` | Plan Painting | media-organizer | Atelier |  |  |
| `media-organizer.practiceSession` | Practice Session | media-organizer | Atelier |  |  |
| `media-organizer.rebuildSearchIndex` | Rebuild Search Index | media-organizer | Atelier |  |  |
| `media-organizer.recordGif` | Record Screen… | media-organizer | Atelier |  |  |
| `media-organizer.removeFromOthers` | Remove Marks From Other Photos | media-organizer | Atelier |  |  |
| `media-organizer.removeFromSelected` | Remove Marks From Selected Photos | media-organizer | Atelier |  |  |
| `media-organizer.rescan` | Rescan Library | media-organizer | Atelier |  |  |
| `media-organizer.revealInMO` | Reveal in Atelier | media-organizer | Atelier |  |  |
| `media-organizer.saveSmartAlbum` | Save Current Search as Smart Album | media-organizer | Atelier |  |  |
| `media-organizer.scan` | Scan Directory | media-organizer | Atelier |  |  |
| `media-organizer.showShortcuts` | Keyboard Shortcuts | media-organizer | Atelier |  |  |
| `media-organizer.upscaleSetup` | Set Up Enhance | media-organizer | Atelier |  |  |
| `output.clear` | Output: Clear Log | output |  |  |  |
| `output.toggleTimestamps` | Output: Toggle Timestamps | output |  |  |  |
| `planner.newEvent` | Planner: New Event… | planner |  |  |  |
| `planner.newTask` | Planner: New Task… | planner |  |  |  |
| `planner.open` | Planner: Open | planner |  |  |  |
| `planner.show` | Planner: Show Today | planner |  |  |  |
| `planner.showOverdue` | Planner: Show Overdue Tasks | planner |  |  |  |
| `search.clearResults` | Search: Clear Results | search |  |  |  |
| `search.collapseAll` | Search: Collapse All Results | search |  |  |  |
| `search.expandAll` | Search: Expand All Results | search |  |  |  |
| `search.findInFiles` | Search: Find in Files | search |  |  |  |
| `settings.open` | Parallx: Open Settings | settings |  |  |  |
| `workspace.exportConfig` | Workspace: Export Configuration | settings |  |  |  |
| `workspace.importConfig` | Workspace: Import Configuration | settings |  |  |  |
| `workspace.resetConfig` | Workspace: Reset Configuration | settings |  |  |  |
| `study.addMaterial` | Add Material… | study | Study |  |  |
| `study.attachQuestions` | Attach Questions Database… | study | Study |  |  |
| `study.cashOut` | Cash Out XP… | study | Study |  |  |
| `study.discussInChat` | Discuss in Chat | study | Study |  |  |
| `study.discussUnit` | Discuss a Paper in Chat | study | Study |  |  |
| `study.editQuestion` | Edit Question… | study | Study |  |  |
| `study.exportToDatabase` | Export to a Database… | study | Study |  |  |
| `study.gradeAgain` | Grade Answer Again | study | Study |  |  |
| `study.home.addTask` | Add Task | study | Study |  |  |
| `study.home.moveTask` | Move a Task to Another Day… | study | Study |  |  |
| `study.home.openTask` | Open What a Task Works On | study | Study |  |  |
| `study.home.reorderTask` | Move a Task Up or Down in Its Day | study | Study |  |  |
| `study.home.start` | Start the Next Task of Today | study | Study |  |  |
| `study.home.taskMenu` | Show a Task's Actions | study | Study |  |  |
| `study.home.taskMinutes` | Change the Minutes of a Task | study | Study |  |  |
| `study.home.tickTask` | Tick or Untick a Task | study | Study |  |  |
| `study.importQuestions` | Import Questions… | study | Study |  |  |
| `study.importReport` | Import Examiner's Report… | study | Study |  |  |
| `study.importWorkbook` | Import Workbook of Problems… | study | Study |  |  |
| `study.makeAgain` | Make Questions Again | study | Study |  |  |
| `study.markAnswerRight` | Mark Answer as Right | study | Study |  |  |
| `study.markAnswerWrong` | Mark Answer as Wrong | study | Study |  |  |
| `study.markQuestion` | Mark Question to Come Back To | study | Study |  |  |
| `study.newPlan` | New Plan… | study | Study |  |  |
| `study.newQuiz` | New Quiz… | study | Study |  |  |
| `study.newSubject` | New Subject… | study | Study |  |  |
| `study.nextQuestion` | Next Question | study | Study |  |  |
| `study.open` | Open Study | study | Study |  |  |
| `study.openHome` | Open Home | study | Study |  |  |
| `study.openPapers` | Open Papers | study | Study |  |  |
| `study.openPlan` | Open Plan | study | Study |  |  |
| `study.openProblem` | Open a Problem | study | Study |  |  |
| `study.openProgress` | Open Progress | study | Study |  |  |
| `study.openQuestions` | Open Questions | study | Study |  |  |
| `study.openSubject` | Open a Subject's Papers | study | Study |  |  |
| `study.openUnit` | Open a Paper from an Older Link | study | Study |  |  |
| `study.paper.open` | Open a Paper's Guide, Source, Notes or Work | study | Study |  |  |
| `study.papers.action` | Do Something to a Paper | study | Study |  |  |
| `study.papers.add` | Add a Paper… | study | Study |  |  |
| `study.papers.fileMenu` | Show a Whole-Exam File's Actions | study | Study |  |  |
| `study.papers.openFile` | Open a File of the Whole Exam | study | Study |  |  |
| `study.plan.addBreak` | Add Break… | study | Study |  |  |
| `study.plan.breakMenu` | Show a Break's Actions | study | Study |  |  |
| `study.plan.campaign` | Add Campaign… | study | Study |  |  |
| `study.plan.change` | Change a Setting of the Plan… | study | Study |  |  |
| `study.plan.changeHours` | Change the Hours of a Day… | study | Study |  |  |
| `study.plan.dayMenu` | Show the Actions of a Day of the Plan | study | Study |  |  |
| `study.plan.moveBreakTasks` | Move the Tasks of Days Off… | study | Study |  |  |
| `study.plan.phase` | Show a Phase's Actions | study | Study |  |  |
| `study.plan.pinPaper` | Put a Paper on a Day… | study | Study |  |  |
| `study.plan.removeBreak` | Remove a Break from the Plan | study | Study |  |  |
| `study.plan.replan` | Replan… | study | Study |  |  |
| `study.plan.setDay` | Set a Day's Hours or Take It Off | study | Study |  |  |
| `study.plan.setExam` | Set the Exam Date of a Plan | study | Study |  |  |
| `study.plan.setTimeOff` | Read Time Off from a Calendar | study | Study |  |  |
| `study.plan.settings` | Plan Settings… | study | Study |  |  |
| `study.plan.setWeekday` | Set the Hours of a Day of the Week | study | Study |  |  |
| `study.plan.showWeek` | Show or Hide a Week of the Plan | study | Study |  |  |
| `study.plan.undo` | Undo the Last Replan | study | Study |  |  |
| `study.previousQuestion` | Previous Question | study | Study |  |  |
| `study.problemActions` | Show a Problem's Actions | study | Study |  |  |
| `study.problemNote` | Write a Note on a Problem | study | Study |  |  |
| `study.questions.action` | Do Something to Questions | study | Study |  |  |
| `study.quizDue` | Quiz What Is Due Again | study | Study |  |  |
| `study.quizMissed` | Quiz What a Quiz Missed | study | Study |  |  |
| `study.quizNext` | Go On from a Finished Quiz | study | Study |  |  |
| `study.quizSelection` | Quiz This Selection | study | Study |  |  |
| `study.rateQuiz` | Rate the Problems of a Quiz | study | Study |  |  |
| `study.record.importAgain` | Read the Plans and Papers Again | study | Study |  |  |
| `study.showSolution` | Show or Hide a Problem's Solution | study | Study |  |  |
| `study.start.done` | Finish the Task of the Study Session | study | Study |  |  |
| `study.start.pause` | Pause the Study Timer | study | Study |  |  |
| `study.start.resume` | Resume the Study Timer | study | Study |  |  |
| `study.start.stop` | Stop the Study Session | study | Study |  |  |
| `study.stopMaking` | Stop Making Questions | study | Study |  |  |
| `study.studyDocument` | Study This Document… | study | Study |  |  |
| `study.studyMarked` | Study Marked Questions | study | Study |  |  |
| `study.studySubject` | Study a Subject… | study | Study |  |  |
| `study.studyTogether` | Study Materials Together… | study | Study |  |  |
| `study.subject.fileAction` | Bring a Subject's File into a Tool… | study | Study |  |  |
| `study.subjectActions` | Subject Actions… | study | Study |  |  |
| `study.weakSpots` | Study Weak Spots | study | Study |  |  |
| `terminal.clear` | Terminal: Clear | terminal |  |  |  |
| `terminal.restart` | Terminal: Restart Shell | terminal |  |  |  |
| `theme-editor.open` | Parallx: Appearance | theme-editor |  |  |  |
| `tools.showInstalled` | Tools: Show Tools and Extensions | tool-gallery |  |  |  |
| `voice.check` | Voice: Check How Fast It Is Here | voice |  |  |  |
| `voice.dictate` | Voice: Speak Where the Cursor Is | voice |  |  |  |
| `voice.quiet` | Voice: Stop Speaking | voice |  |  |  |
| `voice.setUp` | Voice: Set Up… | voice |  |  |  |
| `voice.talk` | Voice: Talk with the Chat | voice |  |  |  |
| `worksheet.addTag` | Worksheets: Add Tag to Problem | worksheet |  |  |  |
| `worksheet.askAboutSelection` | Worksheets: Ask About the Selected Cells | worksheet |  |  |  |
| `worksheet.bank` | Worksheets: Open Problem Bank | worksheet |  |  |  |
| `worksheet.bringSheetForward` | Worksheets: Work on This Sheet | worksheet |  |  |  |
| `worksheet.chooseRangeSheet` | Worksheets: Choose the Sheet of a Sheet Range… | worksheet |  |  |  |
| `worksheet.dashboard` | Worksheets: Open Dashboard | worksheet |  |  |  |
| `worksheet.editAsSheet` | Worksheets: Edit As Sheet | worksheet |  |  |  |
| `worksheet.exportSheet` | Worksheets: Export Sheet to Excel | worksheet |  |  |  |
| `worksheet.formatCells` | Worksheets: Format the Selected Cells | worksheet |  |  |  |
| `worksheet.generate` | Worksheets: Generate Items | worksheet |  |  |  |
| `worksheet.generateFromFile` | Worksheets: Generate Items From a File… | worksheet |  |  |  |
| `worksheet.importExcel` | Worksheets: Import from Excel | worksheet |  |  |  |
| `worksheet.importPlan` | Worksheets: Import Plan… | worksheet |  |  |  |
| `worksheet.newCoverageQuizzes` | Worksheets: New Coverage Quizzes… | worksheet |  |  |  |
| `worksheet.newSheet` | Worksheets: New Sheet… | worksheet |  |  |  |
| `worksheet.open` | Worksheets: Open Practice Items | worksheet |  |  |  |
| `worksheet.openQuiz` | Worksheets: Open Quiz | worksheet |  |  |  |
| `worksheet.openScratch` | Worksheets: Open Scratch Sheet | worksheet |  |  |  |
| `worksheet.openSheetRange` | Worksheets: Open the Sheet of a Sheet Range | worksheet |  |  |  |
| `worksheet.plan` | Worksheets: Open Campaign | worksheet |  |  |  |
| `worksheet.practice` | Worksheets: Start Practice Session | worksheet |  |  |  |
| `worksheet.quizPaper` | Worksheets: Quiz a Paper… | worksheet |  |  |  |
| `worksheet.quizzes` | Worksheets: Open Quizzes | worksheet |  |  |  |
| `worksheet.removeTag` | Worksheets: Remove Tag From Problem | worksheet |  |  |  |
| `worksheet.resetSheet` | Worksheets: Reset Sheet | worksheet |  |  |  |
| `worksheet.reviewPaper` | Worksheets: Review a Paper | worksheet |  |  |  |
| `worksheet.settings` | Worksheets: Settings | worksheet |  |  |  |
| `worksheet.showCellsInPage` | Worksheets: Show Selected Cells in a New Page | worksheet |  |  |  |
| `worksheet.showSheetMenu` | Worksheets: Open a Toolbar Menu | worksheet |  |  |  |
| `worksheet.startRoster` | Worksheets: Start Today's Roster | worksheet |  |  |  |
| `workspaceGraph.open` | Open Full Graph | workspace-graph | Workspace Graph |  |  |
| `workspaceGraph.rebuildConceptualLinks` | Rebuild Conceptual Links | workspace-graph | Workspace Graph |  |  |
| `workspaceGraph.refresh` | Refresh | workspace-graph | Workspace Graph |  |  |
