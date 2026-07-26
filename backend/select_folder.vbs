Set objShell = CreateObject("Shell.Application")
Set objFolder = objShell.BrowseForFolder(0, "Wybierz folder projektu lokalnego", &H0001 + &H0010, 0)
If Not objFolder Is Nothing Then
    WScript.Echo objFolder.Self.Path
End If
