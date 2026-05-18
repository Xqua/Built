from built.interface.api.app import create_app

# Exposed as the ASGI entry point: uvicorn built.main:app
app = create_app()
