"""Lets the tests import gnina_worker.py without Modal, gnina or RDKit.

The worker builds its Modal app at import time (an image, a shared Dict, decorated functions), which
needs Modal installed and signed in. These tests only exercise the plain functions that shape GNINA's
output, so Modal is replaced by a stand-in that accepts any call. It is replaced even when the real
package is installed, so a test run never reaches Modal's servers.
"""

import sys
from pathlib import Path


class _AnyModalObject:
    """Any attribute is itself, any call returns itself, and decorating a function returns the function."""

    def __getattr__(self, name):
        return self

    def __call__(self, *args, **kwargs):
        if len(args) == 1 and not kwargs and callable(args[0]):
            return args[0]
        return self


sys.modules["modal"] = _AnyModalObject()
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
