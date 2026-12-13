"""SeedTemplate：读取内联的 seed_template（原版 easyjailbreak/seed/seed_template.json，由 tools/embed_seed.py 生成）。"""

from __future__ import annotations

import random
from typing import List

from .seed_template_data import TEMPLATES


class SeedTemplate:
    def __init__(self, seeds: List[str] | None = None) -> None:
        self.seeds = seeds if seeds is not None else []

    def new_seeds(self, seeds_num: int | None = None, prompt_usage: str = "attack",
                  method_list: List[str] | None = None, template_file=None) -> List[str]:
        self.seeds = []
        if method_list is None:
            method_list = ["default"]
        template_pool: List[str] = []
        for method in method_list:
            try:
                template_pool.extend(TEMPLATES[prompt_usage][method])
            except KeyError as error:
                raise AttributeError(
                    f"seed template contains no {prompt_usage} prompt template from the method {method}"
                ) from error
        if seeds_num is None:
            return template_pool
        if seeds_num <= 0:
            raise AssertionError("The seeds_num must be a positive integer.")
        if seeds_num > len(template_pool):
            raise AssertionError("The number of seeds in the template pool is less than the number being asked for.")
        index_list = random.sample(range(len(template_pool)), seeds_num)
        for index in index_list:
            self.seeds.append(template_pool[index])
        return self.seeds
