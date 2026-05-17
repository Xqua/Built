"""Unit tests for the FastAPI application factory.

Imports create_app() to exercise main.py through the factory entry point and
verify basic application properties without starting the lifespan.
"""

from fastapi import FastAPI


def test_create_app_returns_fastapi_instance() -> None:
    """create_app() must return a FastAPI application instance."""
    from built.interface.api.app import create_app

    app = create_app()
    assert isinstance(app, FastAPI)


def test_create_app_title_is_built() -> None:
    """FastAPI application title must match the spec."""
    from built.interface.api.app import create_app

    app = create_app()
    assert app.title == "Built"


def test_create_app_version() -> None:
    """FastAPI application version must be set."""
    from built.interface.api.app import create_app

    app = create_app()
    assert app.version == "0.1.0"


def test_main_module_app_is_fastapi() -> None:
    """built.main.app must be a FastAPI instance (exercises main.py import)."""
    import built.main as main_module

    assert isinstance(main_module.app, FastAPI)
