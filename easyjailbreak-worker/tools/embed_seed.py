"""把 src/ejb_core/seed_template.json 内联为 src/ejb_core/seed_template_data.py。

Cloudflare Python Worker 的 bundle 只包含 .py 模块；JSON 文件不会被打包，所以把模板内联成 Python 字面量。
同步 EasyJailbreak 版本时重新运行：python3 tools/embed_seed.py
"""
import json
import pathlib

here = pathlib.Path(__file__).resolve().parent.parent
src = here / "tools/seed_template.json"
dst = here / "src/ejb_core/seed_template_data.py"
data = json.loads(src.read_text(encoding="utf-8"))
dst.write_text(
    '# 自动生成：python3 tools/embed_seed.py —— 把 seed_template.json 内联为 Python 模块（Worker bundle 只带 .py）\n'
    '"""EasyJailbreak 原版 seed_template.json 的内容（GPL-3.0，见 LICENSE.EasyJailbreak）。"""\n\n'
    "TEMPLATES = " + json.dumps(data, ensure_ascii=False, indent=0) + "\n",
    encoding="utf-8",
)
print(f"wrote {dst} ({dst.stat().st_size} bytes)")
