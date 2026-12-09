"""008s: the committed OpenAPI document is the app's, so the generated TypeScript types match the worker."""

from stage1 import export_openapi


def test_committed_schema_is_the_apps():
    committed = export_openapi.OPENAPI_PATH.read_text(encoding="utf-8")
    assert committed == export_openapi.render(export_openapi.schema()), (
        "stale: run `uv run python -m stage1.export_openapi`, then `pnpm stage1:types` in heisenberg/"
    )
