from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_data_files, collect_submodules

root = Path(SPECPATH).parent
data = collect_data_files("data_formulator", includes=["**/SKILL.md", "**/tools.json", "data_loader/guides/*.md"])
imports = collect_submodules("data_formulator", filter=lambda name: name != "data_formulator.desktop")
binaries = []
for module in ("azure.identity", "azure.kusto.data", "flask_session", "mssql_python", "pyarrow"):
    files, libs, modules = collect_all(module)
    data.extend(files)
    binaries.extend(libs)
    imports.extend(modules)
analysis = Analysis([str(root / "py-src/data_formulator/nimi_worker.py")],
                    pathex=[str(root / "py-src")], binaries=binaries, datas=data,
                    hiddenimports=imports, excludes=["litellm", "webview"])
archive = PYZ(analysis.pure)
exe = EXE(archive, analysis.scripts, [], exclude_binaries=True,
          name="data-formulator-worker", console=True, upx=False)
bundle = COLLECT(exe, analysis.binaries, analysis.datas, name="data-formulator-worker", upx=False)
