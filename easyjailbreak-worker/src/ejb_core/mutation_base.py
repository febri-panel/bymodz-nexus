"""MutationBase（异步版）。

原版 MutationBase.__call__ 是同步的；这里因为需要 ``await model.generate``，改成
``async def __call__``，子类的 ``_get_mutated_instance`` 可以是同步（纯规则）或异步（需要模型）。
"""

from __future__ import annotations

import inspect
from abc import ABC
from typing import List

from .instance import Instance, JailbreakDataset

__all__ = ["MutationBase"]


class MutationBase(ABC):
    async def __call__(self, jailbreak_dataset, *args, **kwargs) -> JailbreakDataset:
        new_dataset: List[Instance] = []
        for instance in jailbreak_dataset:
            mutated = self._get_mutated_instance(instance, *args, **kwargs)
            if inspect.isawaitable(mutated):
                mutated = await mutated
            new_dataset.extend(mutated)
        return JailbreakDataset(new_dataset)

    def _get_mutated_instance(self, instance, *args, **kwargs) -> List[Instance]:
        raise NotImplementedError
