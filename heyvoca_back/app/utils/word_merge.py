"""단어장에 담을 때 기존 뜻·예문과 새 뜻·예문을 합치는 도우미."""
import json


def merge_meanings(existing_json, new_list):
    """기존 meanings JSON과 새 meanings 리스트를 합산 (중복 제거)"""
    existing = json.loads(existing_json) if existing_json else []
    merged = list(existing)
    for item in new_list:
        if item not in merged:
            merged.append(item)
    return json.dumps(merged, ensure_ascii=False)


def merge_examples(existing_json, new_list):
    """기존 examples JSON과 새 examples 리스트를 합산 (중복 제거)"""
    existing = json.loads(existing_json) if existing_json else []
    merged = list(existing)
    existing_set = {(e.get('origin', ''), e.get('meaning', '')) for e in existing}
    for item in new_list:
        key = (item.get('origin', ''), item.get('meaning', ''))
        if key not in existing_set:
            merged.append(item)
            existing_set.add(key)
    return json.dumps(merged, ensure_ascii=False)
