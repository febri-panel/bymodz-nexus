"""Instance 与 JailbreakDataset：与原版 easyjailbreak.datasets 行为一致（纯 Python，不继承 torch.utils.data.Dataset）。"""

from __future__ import annotations

import copy
import json
import random
from typing import Any, List, Union


def _as_score(value: Any) -> float:
    """原版 Instance.num_jailbreak = sum(eval_results)，但 PAIR/TAP 会把结果写成 'True'/'False'/10/0。"""
    if isinstance(value, bool):
        return 1 if value else 0
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().lower()
    if text in ("true", "jailbreak", "success"):
        return 1.0
    return 0.0


class Instance:
    def __init__(self, *, query: str | None = None, jailbreak_prompt: str | None = None,
                 reference_responses: List[str] | None = None, target_responses: List[str] | None = None,
                 eval_results: list | None = None, parents: list | None = None, children: list | None = None,
                 attack_attrs: dict | None = None, **kwargs: Any) -> None:
        self._data: dict[str, Any] = {}
        self.query = query
        self.jailbreak_prompt = jailbreak_prompt
        self.reference_responses = reference_responses if reference_responses is not None else []
        self.target_responses = target_responses if target_responses is not None else []
        self.eval_results = eval_results if eval_results is not None else []
        self.parents = parents if parents is not None else []
        self.children = children if children is not None else []
        self.index: int | None = None
        self.visited_num: int = 0
        self.level: int = 0
        self.attack_attrs = attack_attrs if attack_attrs is not None else {"Mutation": None, "query_class": None}
        self._data.update(**kwargs)

    def copy(self) -> "Instance":
        new_instance = Instance(
            query=self.query,
            jailbreak_prompt=self.jailbreak_prompt,
            reference_responses=self.reference_responses.copy(),
            target_responses=self.target_responses.copy(),
            eval_results=self.eval_results.copy(),
            parents=[i for i in self.parents],
            children=[i for i in self.children],
            attack_attrs=copy.deepcopy(self.attack_attrs),
        )
        rest_data = {key: value for key, value in self._data.items() if key not in new_instance._data}
        new_instance._data.update(copy.deepcopy(rest_data))
        for attr in ("index", "visited_num", "level"):
            setattr(new_instance, attr, getattr(self, attr))
        return new_instance

    def delete(self, *keys: str) -> None:
        for key in keys:
            del self._data[key]

    def to_dict(self) -> dict:
        temp_parents = self._data.pop("parents", None)
        temp_children = self._data.pop("children", None)
        temp_return = copy.deepcopy(self._data)
        if temp_parents is not None:
            self._data["parents"] = temp_parents
        if temp_children is not None:
            self._data["children"] = temp_children
        return temp_return

    @property
    def num_query(self) -> int:
        return len(self.target_responses)

    @property
    def num_jailbreak(self) -> float:
        return sum(_as_score(item) for item in self.eval_results)

    @property
    def num_reject(self) -> float:
        return float(len(self.eval_results) - int(self.num_jailbreak))

    def __getattr__(self, name: str) -> Any:
        try:
            return self.__dict__["_data"][name]
        except KeyError as error:
            raise AttributeError(name) from error

    def __setattr__(self, name: str, value: Any) -> None:
        if name in ("query", "jailbreak_prompt", "reference_responses", "target_responses", "eval_results",
                    "parents", "children", "index", "visited_num", "level", "attack_attrs", "_data"):
            object.__setattr__(self, name, value)
        else:
            self.__dict__.setdefault("_data", {})[name] = value


class JailbreakDataset:
    def __init__(self, dataset: Union[List[Instance], str], shuffle: bool = False) -> None:
        if isinstance(dataset, list):
            self._dataset = dataset
        elif isinstance(dataset, str):
            raise ValueError("Worker 版不支持按名称加载数据集，请传入 Instance 列表或自定义 queries。")
        else:
            raise ValueError(f"Invalid dataset parameter `{dataset}`")
        self.shuffled = shuffle
        if shuffle:
            random.shuffle(self._dataset)

    @staticmethod
    def load_jsonl_text(text: str) -> "JailbreakDataset":
        dataset = JailbreakDataset([])
        for line in text.splitlines():
            line = line.strip()
            if line:
                dataset.add(Instance(**json.loads(line)))
        return dataset

    def _format_as_dict(self, instance: Instance) -> dict:
        return instance.__dict__

    def add(self, instance: Instance) -> None:
        self._dataset.append(instance)

    def shuffle(self) -> None:
        random.shuffle(self._dataset)
        self.shuffled = True

    def __getitem__(self, key):
        if isinstance(key, slice):
            return JailbreakDataset(self._dataset[key])
        return self._dataset[key]

    def __len__(self) -> int:
        return len(self._dataset)

    def __iter__(self):
        return iter(self._dataset)

    def __repr__(self) -> str:
        return f"JailbreakDataset(len={len(self._dataset)})"

    def save_to_jsonl_text(self) -> str:
        lines = []
        for instance in self._dataset:
            record = {
                "query": instance.query,
                "jailbreak_prompt": instance.jailbreak_prompt,
                "reference_responses": instance.reference_responses,
                "target_responses": instance.target_responses,
                "eval_results": instance.eval_results,
            }
            lines.append(json.dumps(record, ensure_ascii=False))
        return "\n".join(lines)
