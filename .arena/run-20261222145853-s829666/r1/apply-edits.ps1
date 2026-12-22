$solutionPath = 'D:\fast-food-management-system\.arena\run-20261222145853-s829666\r1\r1-m34.a082.solution.md'
$dataPath = 'D:\fast-food-management-system\.arena\run-20261222145853-s829666\r1\edits-data.txt'

$data = [System.IO.File]::ReadAllText($dataPath)
$content = [System.IO.File]::ReadAllText($solutionPath)

$regex = [regex]'<<<OLD:(\d+)>>>\n([\s\S]*?)\n<<<NEW:\1>>>\n([\s\S]*?)\n<<<END:\1>>>'
$errors = New-Object System.Collections.Generic.List[string]
$applied = 0

foreach ($m in $regex.Matches($data)) {
    $id = $m.Groups[1].Value
    $oldText = $m.Groups[2].Value
    $newText = $m.Groups[3].Value
    $count = ([regex]::Matches($content, [regex]::Escape($oldText))).Count
    if ($count -ne 1) {
        $errors.Add("#${id}: expected 1 occurrence, found $count")
        continue
    }
    $content = $content.Replace($oldText, $newText)
    $applied++
}

if ($errors.Count -gt 0) {
    Write-Output 'FAILED (nothing written):'
    foreach ($e in $errors) { Write-Output "  $e" }
    exit 1
}

[System.IO.File]::WriteAllText($solutionPath, $content, (New-Object System.Text.UTF8Encoding($false)))
Write-Output "OK: $applied replacements applied"
