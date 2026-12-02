import json
from unittest.mock import patch

import pytest

from data_formulator.agents.client_utils import Client, stream_chunks, turn_input


def test_unicode_tool_history_round_trip():
    messages = [
        {"role": "user", "content": "按中文列名分组"},
        {"role": "assistant", "tool_calls": [{"id": "rows", "function": {
            "name": "group_rows", "arguments": '{"列":"地区"}',
        }}]},
        {"role": "tool", "tool_call_id": "rows", "content": '{"上海":2}'},
    ]
    with patch("data_formulator.agents.client_utils.call_host", return_value=iter([{
        "items": [{"type": "text", "text": "上海有两行"}], "finishReason": "stop",
    }])) as host:
        result = Client().get_completion(messages)
    operation, spec = host.call_args.args
    assert operation == "analysis.complete"
    assert spec["messages"][1]["turnItems"][0]["output"]["toolCall"]["arguments"] == {"列": "地区"}
    item = spec["messages"][2]["turnItems"][0]["toolResult"]
    assert item["toolName"] == "group_rows" and json.loads(item["result"]) == {"上海": 2}
    assert result.choices[0].message.content == "上海有两行"


def test_stream_keeps_ordered_model_output_for_next_turn():
    events = [
        {"type": "delta", "itemIndex": 0, "text": "生成"},
        {"type": "reasoning-continuity", "itemIndex": 1, "carrier": {
            "kind": "provider-state", "version": 1, "payload": [1, 7, 9],
        }},
        {"type": "tool-call", "itemIndex": 2, "toolCall": {
            "id": "chart", "name": "visualize", "arguments": {"字段": "地区"},
        }},
        {"type": "completed", "finishReason": "tool-calls"},
    ]
    chunks = list(stream_chunks(events))
    items = chunks[-1].choices[0].delta.nimi_output_items
    assert [s["type"] for s in items] == ["text", "reasoning-continuity", "tool-call"]
    assert chunks[-1].choices[0].finish_reason == "tool_calls"
    result = turn_input([{"role": "assistant", "nimi_output_items": items}], [], Client().image_part)
    assert result["messages"][0]["turnItems"][1]["output"]["carrier"]["payload"] == [1, 7, 9]


def test_truncated_stream_fails_before_tool_execution():
    with pytest.raises(RuntimeError, match="without a completed turn"):
        list(stream_chunks(iter([{"type": "delta", "itemIndex": 0, "text": "partial"}])))
