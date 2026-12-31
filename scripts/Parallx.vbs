' Parallx.vbs — Launch Parallx without a visible console window.
' Works from double-click, shortcut, or called by Parallx.bat.
Dim fso, shell, root
Set fso   = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
shell.CurrentDirectory = root

' Launch: install what a pull added, build if the code changed, then run electron
' itself (its .bin wrapper starts a second node first).  Window style 0 = hidden.
shell.Run "cmd /c node scripts/prelaunch.mjs && node_modules\electron\dist\electron.exe .", 0, False
