"""Fail in CI, not on deploy, if the app cannot be imported or built."""

from credlayer.main import create_app


def test_create_app_imports_and_registers_screen_route():
    app = create_app()
    schema_paths = app.openapi()["paths"]
    assert "/api/v1/screen" in schema_paths
