"""Translate the data agents' messages to the public Nimi text turn contract."""
import json
from types import SimpleNamespace

from data_formulator.nimi_pipe import call_host


def turn_input(messages, tools, image_part):
    history = []
    names = {}
    for message in messages:
        role = message["role"]
        content = message.get("content") or ""
        if role == "tool":
            call_id = message["tool_call_id"]
            item = {"type": "tool-result", "toolResult": {
                "toolCallId": call_id, "toolName": names[call_id], "result": content,
            }}
            history.append({"role": "assistant", "text": "", "turnItems": [item]})
        elif role == "assistant":
            items = message.get("nimi_output_items")
            if items is None:
                items = [{"type": "text", "text": content}] if content else []
                for tool in message.get("tool_calls") or []:
                    function = tool["function"]
                    items.append({"type": "tool-call", "toolCall": {
                        "id": tool["id"], "name": function["name"],
                        "arguments": json.loads(function["arguments"]),
                    }})
            for item in items:
                if item["type"] == "tool-call":
                    call = item["toolCall"]
                    names[call["id"]] = call["name"]
            history.append({"role": role, "text": "", "turnItems": [
                {"type": "output", "output": item} for item in items
            ]})
        elif isinstance(content, list):
            parts = [image_part(p["image_url"]["url"])
                     if p["type"] == "image_url" else {"type": "text", "text": p["text"]}
                     for p in content]
            history.append({"role": role, "text": "", "parts": parts})
        else:
            history.append({"role": role, "text": content})
    result = {"messages": history}
    if tools:
        result["tools"] = [{"type": "function", "name": t["function"]["name"],
                           "description": t["function"]["description"],
                           "inputSchema": t["function"]["parameters"]} for t in tools]
    return result


def tool_call(item, index):
    call = item["toolCall"]
    return SimpleNamespace(id=call["id"], type="function", index=index,
                           function=SimpleNamespace(name=call["name"],
                           arguments=json.dumps(call["arguments"], ensure_ascii=False)))


def stream_chunks(events):
    items = {}
    for event in events:
        kind = event["type"]
        if kind == "completed":
            reason = event["finishReason"]
            if reason not in ("stop", "tool-calls"):
                raise RuntimeError(f"Analysis stopped before completion ({reason})")
            delta = SimpleNamespace(content=None, tool_calls=None,
                                    nimi_output_items=[items[i] for i in sorted(items)])
            yield SimpleNamespace(choices=[SimpleNamespace(delta=delta, finish_reason=
                                  "tool_calls" if reason == "tool-calls" else "stop")])
            return
        index = event["itemIndex"]
        delta = SimpleNamespace(content=None, tool_calls=None, reasoning_content=None)
        if kind == "delta":
            items.setdefault(index, {"type": "text", "text": ""})["text"] += event["text"]
            delta.content = event["text"]
        elif kind == "tool-call":
            item = {"type": kind, "toolCall": event["toolCall"]}
            items[index] = item
            delta.tool_calls = [tool_call(item, index)]
        elif kind == "reasoning-continuity":
            items[index] = {"type": kind, "carrier": event["carrier"]}
        elif kind == "reasoning-summary":
            items.setdefault(index, {"type": kind, "text": ""})["text"] += event["text"]
            delta.reasoning_content = event["text"]
        yield SimpleNamespace(choices=[SimpleNamespace(delta=delta, finish_reason=None)])
    raise RuntimeError("Nimi ended the stream without a completed turn")


class Client:
    model = "Nimi"
    endpoint = "nimi"

    def __init__(self):
        self.images = {}

    def image_part(self, url):
        if not url.startswith("data:"):
            return {"type": "image-url", "url": url}
        if url not in self.images:
            part, = call_host("analysis.image", {"dataUrl": url})
            self.images[url] = part
        return self.images[url]

    def get_completion(self, messages, stream=False, reasoning_effort=None, **kwargs):
        return self.get_completion_with_tools(messages, [], stream, reasoning_effort, **kwargs)

    def get_completion_with_tools(self, messages, tools, stream=False,
                                  reasoning_effort=None, parallel_tool_calls=None, **kwargs):
        spec = turn_input(messages, tools, self.image_part)
        if "max_tokens" in kwargs:
            spec["maxTokens"] = kwargs.pop("max_tokens")
        if "temperature" in kwargs:
            spec["temperature"] = kwargs.pop("temperature")
        if kwargs:
            raise ValueError(f"Unsupported analysis options: {', '.join(kwargs)}")
        events = call_host("analysis.stream" if stream else "analysis.complete", spec)
        if stream:
            return stream_chunks(events)
        output, = events
        if output["finishReason"] not in ("stop", "tool-calls"):
            raise RuntimeError(f"Analysis stopped before completion ({output['finishReason']})")
        items = output["items"]
        msg = SimpleNamespace(content="".join(i["text"] for i in items if i["type"] == "text"),
                              nimi_output_items=items, role="assistant",
                              tool_calls=[tool_call(i, n) for n, i in enumerate(items)
                                          if i["type"] == "tool-call"])
        return SimpleNamespace(choices=[SimpleNamespace(message=msg, finish_reason=
                               "tool_calls" if msg.tool_calls else "stop")])
