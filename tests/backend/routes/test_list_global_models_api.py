from unittest.mock import patch
from flask import Flask
import pytest

from data_formulator.routes.agents import agent_bp


@pytest.mark.parametrize("route", ["/list-global-models", "/check-available-models"])
def test_routes_project_current_pc_model_state(route):
    app = Flask(__name__)
    app.register_blueprint(agent_bp)
    result = [{"id": "text.generate", "model": "Nimi", "status": "unavailable"}]
    with patch("data_formulator.routes.agents.call_host", return_value=iter([result])) as host:
        response = app.test_client().get("/api/agent" + route)
    assert response.status_code == 200
    assert response.json["data"] == result
    host.assert_called_once_with("analysis.models", {})
