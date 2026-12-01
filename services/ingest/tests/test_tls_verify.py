"""The expired-certificate exception for proverkanaceni.mk stays narrow."""
import ssl
from datetime import date

import archiver


def test_other_chains_fully_verified():
    assert archiver.tls_verify("kam", date(2026, 12, 2)) is True


def test_exception_ends_after_the_date():
    assert archiver.tls_verify("zito", date(2026, 12, 16)) is True


def test_exception_skips_only_dates():
    ctx = archiver.tls_verify("zito", date(2026, 12, 2))
    assert isinstance(ctx, ssl.SSLContext)
    assert ctx.verify_mode == ssl.CERT_REQUIRED and ctx.check_hostname
    assert ctx.verify_flags & archiver._X509_V_FLAG_NO_CHECK_TIME
