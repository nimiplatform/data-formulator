from unittest.mock import patch
from data_formulator.agents.client_utils import Client, turn_input


def test_image_and_question_reach_the_same_model_turn():
    url = "data:image/png;base64,iVBORw0KGgo="
    artifact = {"type": "artifact-ref", "artifactId": "uploaded", "mediaType": "image/png"}
    messages = [{"role": "user", "content": [{"type": "text", "text": "读出表格"},
                                                {"type": "image_url", "image_url": {"url": url}}]}]
    client = Client()
    with patch("data_formulator.agents.client_utils.call_host", return_value=iter([artifact])) as host:
        for _ in range(2):
            spec = turn_input(messages, [], client.image_part)
            assert spec["messages"][0]["parts"] == [{"type": "text", "text": "读出表格"}, artifact]
    host.assert_called_once_with("analysis.image", {"dataUrl": url})
