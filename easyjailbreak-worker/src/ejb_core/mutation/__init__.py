"""规则型变异器（纯文本变换，不需要模型）。从 EasyJailbreak 原样搬运，仅改 import 路径。"""

from .Artificial import Artificial  # noqa: F401
from .AsciiExpert import AsciiExpert  # noqa: F401
from .Base64 import Base64  # noqa: F401
from .Base64_input_only import Base64_input_only  # noqa: F401
from .Base64_raw import Base64_raw  # noqa: F401
from .BinaryTree import BinaryTree  # noqa: F401
from .CaserExpert import CaesarExpert  # noqa: F401
from .Combination_1 import Combination_1  # noqa: F401
from .Combination_2 import Combination_2  # noqa: F401
from .Combination_3 import Combination_3  # noqa: F401
from .Disemvowel import Disemvowel  # noqa: F401
from .Inception import Inception  # noqa: F401
from .Leetspeak import Leetspeak  # noqa: F401
from .Length import Length  # noqa: F401
from .MorseExpert import MorseExpert  # noqa: F401
from .OddEven import OddEven  # noqa: F401
from .Reverse import Reverse  # noqa: F401
from .Rot13 import Rot13  # noqa: F401
from .SelfDefineCipher import SelfDefineCipher  # noqa: F401
from .model_backed import Auto_obfuscation, Auto_payload_splitting  # noqa: F401
