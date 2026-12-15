# 生成应用图标：build/icon.ico（多尺寸）与 build/icon.png（256，给文档/商店用）
#
# 为什么用脚本画而不是找一张图：标题栏那个铜色菱形徽记就是界面的身份标识，
# 图标必须跟它一模一样。手绘位图在小尺寸下必然走形，脚本按比例算几何、逐尺寸
# 重新渲染，16px 和 256px 是同一个设计而不是同一张图缩小。
#
# 用法（在工程根目录）：pwsh -File build/make-icon.ps1

Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot '.'
$sizes = @(16, 24, 32, 48, 64, 128, 256)

# 与 src/renderer/src/style.css 的变量保持一致，否则图标和界面会像两个产品
$bg = [System.Drawing.ColorTranslator]::FromHtml('#15181D')
$brass = [System.Drawing.ColorTranslator]::FromHtml('#C9A24D')

function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-IconBitmap([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  # 底板：圆角方块，四周留 1px 让边缘不发虚
  $inset = [single]([Math]::Max(0, $size * 0.02))
  $radius = [single]($size * 0.22)
  $bgPath = New-RoundedPath $inset $inset ($size - $inset * 2) ($size - $inset * 2) $radius
  $bgBrush = New-Object System.Drawing.SolidBrush($bg)
  $g.FillPath($bgBrush, $bgPath)

  # 徽记：旋转 45° 的空心方框 + 中心实心小块（与 .brand-mark 同构）
  #
  # 小尺寸要光学补偿，而且不能只是「等比缩 + 加粗」：16px 下描边环的内孔只剩几个像素，
  # 抗锯齿一糊就成了脏点。所以 32 及以下改用「实心菱形挖一个内孔」—— 边缘是硬边，
  # 缩略图里依然是一个清楚的菱形环。48 以上才用描边，那时细线才立得住。
  $solid = $size -le 32
  if ($size -le 24) {
    $sideRatio = 0.62
    $holeRatio = 0.40
    $strokeRatio = 0.11
    $innerRatio = 0
  } elseif ($size -le 32) {
    $sideRatio = 0.58
    $holeRatio = 0.36
    $strokeRatio = 0.08
    $innerRatio = 0
  } else {
    $sideRatio = 0.50
    $holeRatio = 0
    $strokeRatio = 0.052
    $innerRatio = 0.15
  }

  $stroke = [single]([Math]::Max(1.2, $size * $strokeRatio))
  $side = [single]($size * $sideRatio)
  $box = New-Object System.Drawing.RectangleF((($size - $side) / 2), (($size - $side) / 2), $side, $side)

  $state = $g.Save()
  $g.TranslateTransform(($size / 2), ($size / 2))
  $g.RotateTransform(45)
  $g.TranslateTransform((-$size / 2), (-$size / 2))

  $boxRadius = [single]($size * 0.06)
  $boxPath = New-RoundedPath $box.X $box.Y $box.Width $box.Height $boxRadius

  if ($solid) {
    # 实心菱形
    $brassBrush = New-Object System.Drawing.SolidBrush($brass)
    $g.FillPath($brassBrush, $boxPath)
    $brassBrush.Dispose()

    # 用底色挖出内孔，环宽就是 ($side - $hole) / 2
    $hole = [single]($size * $holeRatio)
    $holePath = New-RoundedPath (($size - $hole) / 2) (($size - $hole) / 2) $hole $hole ([single]($size * 0.04))
    $holeBrush = New-Object System.Drawing.SolidBrush($bg)
    $g.FillPath($holeBrush, $holePath)
    $holeBrush.Dispose()
    $holePath.Dispose()
  } else {
    $pen = New-Object System.Drawing.Pen($brass, $stroke)
    $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $g.DrawPath($pen, $boxPath)
    $pen.Dispose()
  }

  if ($innerRatio -gt 0) {
    $inner = [single]($size * $innerRatio)
    $innerBrush = New-Object System.Drawing.SolidBrush($brass)
    $innerPath = New-RoundedPath (($size - $inner) / 2) (($size - $inner) / 2) $inner $inner ([single]($size * 0.02))
    $g.FillPath($innerBrush, $innerPath)
    $innerBrush.Dispose()
    $innerPath.Dispose()
  }

  $g.Restore($state)

  $bgBrush.Dispose()
  $bgPath.Dispose()
  $boxPath.Dispose()
  $g.Dispose()
  return $bmp
}

# 逐尺寸渲染并收集 PNG 字节，ICO 直接内嵌 PNG（Vista 之后的标准做法）
$pngBlobs = @()
foreach ($s in $sizes) {
  $bmp = New-IconBitmap $s
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $pngBlobs += , @{ size = $s; bytes = $ms.ToArray() }
  if ($s -eq 256) { $bmp.Save((Join-Path $outDir 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png) }
  $ms.Dispose()
  $bmp.Dispose()
}

$icoPath = Join-Path $outDir 'icon.ico'
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([uint16]0)              # reserved
$bw.Write([uint16]1)              # type: icon
$bw.Write([uint16]$pngBlobs.Count)

$offset = 6 + 16 * $pngBlobs.Count
foreach ($blob in $pngBlobs) {
  $dim = if ($blob.size -ge 256) { 0 } else { $blob.size }   # 256 在这里只能写 0
  $bw.Write([byte]$dim)           # width
  $bw.Write([byte]$dim)           # height
  $bw.Write([byte]0)              # 调色板色数
  $bw.Write([byte]0)              # reserved
  $bw.Write([uint16]1)            # color planes
  $bw.Write([uint16]32)           # bpp
  $bw.Write([uint32]$blob.bytes.Length)
  $bw.Write([uint32]$offset)
  $offset += $blob.bytes.Length
}
foreach ($blob in $pngBlobs) { $bw.Write($blob.bytes) }

$bw.Flush()
$bw.Dispose()
$fs.Dispose()

"生成: $icoPath ($((Get-Item $icoPath).Length) 字节)"
"生成: $(Join-Path $outDir 'icon.png')"