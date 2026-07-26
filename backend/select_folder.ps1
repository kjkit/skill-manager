Add-Type -AssemblyName System.Windows.Forms
$f = New-Object System.Windows.Forms.FolderBrowserDialog
$f.Description = 'Wybierz folder projektu lokalnego'
$f.ShowNewFolderButton = $true
$topmostForm = New-Object System.Windows.Forms.Form
$topmostForm.TopMost = $true
$topmostForm.StartPosition = 'CenterScreen'
$topmostForm.Width = 0
$topmostForm.Height = 0
$topmostForm.ShowInTaskbar = $false
$result = $f.ShowDialog($topmostForm)
if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $f.SelectedPath
}
$topmostForm.Dispose()
