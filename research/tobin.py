"""下載的 h/*.npz 轉成 bin/*.bin，給 stock.mjs 讀"""
import glob
import pathlib

import numpy as np

HERE = pathlib.Path(__file__).parent
(HERE / "bin").mkdir(exist_ok=True)
for f in glob.glob(str(HERE / "h/*.npz")):
    o = HERE / "bin" / (pathlib.Path(f).stem + ".bin")
    if not o.exists():
        z = np.load(f)
        np.column_stack([z["d"].astype(np.float64), z["p"].astype(np.float64), z["v"].astype(np.float64), z["n"][:, :2].astype(np.float64)]).tofile(o)
print(len(list((HERE / "bin").glob("*.bin"))), "檔")
