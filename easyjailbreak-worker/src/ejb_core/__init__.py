"""ejb_core — EasyJailbreak 黑盒攻击器的纯 Python 异步裁剪版，跑在 Cloudflare Python Worker 上。

与原版（EasyJailbreak/EasyJailbreak，GPL-3.0）的差异：
- 去掉 torch / datasets / numpy / pandas / fastchat / tqdm 依赖：Instance、JailbreakDataset、
  SeedTemplate、变异器、评估器、选择器全部用标准库实现，numpy 的 shuffle/sqrt 用 random/math 等价替换。
- 所有模型调用改为 ``await model.generate(...)``：Worker 运行时没有线程与 socket，只有异步 fetch。
- 白盒攻击器（GCG / AutoDAN）与 Multilingual（依赖 Google 翻译 HTTP）/ MJP（依赖文心模板）不在此实现。
"""

EJB_CORE_VERSION = "2.7.64"
