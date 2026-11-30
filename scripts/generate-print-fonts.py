"""Optional asset authoring tool. App/build do not require Python or FontTools."""
from pathlib import Path
import sys
root = Path(__file__).resolve().parent.parent
local_tool = root / '.preview' / 'fonttools'
if local_tool.exists():
    sys.path.insert(0, str(local_tool))
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
for weight, name in [(400, 'regular'), (700, 'bold')]:
    font = TTFont(root / 'assets/fonts/manrope-variable.ttf')
    static = instantiateVariableFont(font, {'wght': weight}, inplace=True, updateFontNames=True)
    assert 'fvar' not in static
    target = root / ('assets/fonts/manrope-print-' + name + '.ttf')
    static.save(target)
    print(target.name, target.stat().st_size)
