"""Joins top.html, sample.json and app.js into ../app/index.html. Run: python3 build.py"""
from pathlib import Path
here = Path(__file__).resolve().parent
read = lambda name: (here / name).read_text(encoding="utf-8")
sample = read("sample.json").replace("</", "<\\/")
page = f"{read('top.html')}<script>window.LADLE_SAMPLE={sample}</script>\n<script>{read('app.js')}</script>\n</body>\n</html>\n"
(here.parent / "app" / "index.html").write_text(page, encoding="utf-8")
print("Wrote app/index.html,", len(page) // 1024, "KB")
